import * as comandoLicitacao from '../supabase/functions/_shared/licitacoes-comando.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {transformSync} from 'esbuild';
import * as acesso from '../supabase/functions/_shared/patrimonio-acesso.mjs';
import * as agenda from '../supabase/functions/_shared/licitacoes-agenda.mjs';
import * as documentos from '../supabase/functions/_shared/documentos.mjs';

const codigo=transformSync(readFileSync(new URL('../supabase/functions/painel-ativos/index.ts',import.meta.url),'utf8').replace(/^import .*;\s*$/gm,''),{loader:'ts',format:'esm',target:'es2022'}).code;
const inicial={id:'edital-ficticio',tipo:'licitacao',nome:'Edital fictício',status:'avaliar',responsavel:'Equipe fictícia',validade:'2026-11-20',atualizadoEm:'2026-11-01T10:00:00.000Z',campoFuturo:{manter:true},acompanhamento:{proximaAcao:'Revisar',prazoAcao:'2026-11-04',checklist:[{id:'doc',texto:'Conferir documento',feito:false}],decisao:'',resultado:'',valorContratado:0,campoFuturo:'preservar'}};
function ambiente({uploadFalha=false,rpcFalha=false,respostaPerdida=false,revogarAoEnviar=false,perms=['licitacoes','calendario-empresa']}={}){
 let handler,revogado=false;const registros=new Map([[inicial.id,structuredClone(inicial)]]),arquivos=new Map([[inicial.id,new Uint8Array([1,2,3])]]),uploads=[];
 const sb={from(){const filtros=[];const resultado=()=>({error:null,data:[...registros.values()].map(registro=>({id:registro.id,colecao:'ativo',registro})).filter(r=>filtros.every(([k,v])=>r[k]===v))});const q={select(){return q;},eq(k,v){filtros.push([k,v]);return q;},order(){return q;},range(){return q;},maybeSingle:async()=>({...resultado(),data:resultado().data[0]??null}),then:(a,b)=>Promise.resolve(resultado()).then(a,b),upsert:async()=>({error:{message:'metadados recusados'}})};return q;},
 async rpc(nome,args){assert.equal(nome,'painel_registro_gravar');const atual=registros.get(args.p_id)||null;if(rpcFalha)return {error:{code:'40001',message:'concorrência'}};if(JSON.stringify(atual)!==JSON.stringify(args.p_anterior))return {error:{code:'40001',message:'conflito'}};registros.set(args.p_id,structuredClone(args.p_registro));if(respostaPerdida)throw new Error('Resposta perdida após commit');return {error:null,data:structuredClone(args.p_registro)};},
 storage:{from(){return {async upload(chave,bytes,opcoes){uploads.push({chave,opcoes});if(uploadFalha)return {error:{message:'upload recusado'}};arquivos.set(chave,new Uint8Array(bytes));if(revogarAoEnviar)revogado=true;return {error:null};},async download(chave){const bytes=arquivos.get(chave);return bytes?{data:{type:'application/pdf',arrayBuffer:async()=>bytes.buffer},error:null}:{error:{message:'ausente'}};},async remove(){assert.fail('Não remover bytes quando o commit é incerto');}};}}};
 vm.runInNewContext(codigo,{...acesso,...agenda,...documentos,...comandoLicitacao,Deno:{env:{get:()=>'teste'},serve:fn=>handler=fn},createClient:()=>sb,verificarJwt:async()=>({sub:'pessoa-ficticia',perms}),crachaRevogado:async()=>revogado,Response,Request,crypto,atob,btoa,Uint8Array,console:{error(){}}});
 return {registros,arquivos,uploads,async chamar(corpo){const r=await handler(new Request('https://teste.invalid',{method:'POST',headers:{authorization:'Bearer teste','content-type':'application/json'},body:JSON.stringify(corpo)}));return {status:r.status,body:await r.json()};}};
}
const salvar=(a,item,arquivo)=>a.chamar({action:'salvar',item,versao:item.atualizadoEm,arquivo});
const arquivo={base64:'BAUG',mime:'application/pdf',nome:'novo.pdf'};
test('duas fichas abertas: a segunda não desfaz decisão/checklist da primeira; campos futuros permanecem',async()=>{
 const a=ambiente(),abaA=structuredClone(inicial),abaB=structuredClone(inicial);abaA.acompanhamento.checklist[0].feito=true;abaA.acompanhamento.decisao='Conferido';
 const r=await salvar(a,abaA);assert.equal(r.status,200);assert.deepEqual(r.body.item.campoFuturo,{manter:true});assert.equal(r.body.item.acompanhamento.campoFuturo,'preservar');
 abaB.responsavel='Equipe B';assert.equal((await salvar(a,abaB)).status,409);assert.equal(a.registros.get(inicial.id).acompanhamento.checklist[0].feito,true);
 assert.equal((await a.chamar({action:'salvar',item:inicial})).status,409);
});
test('limites de preparação recusam sem truncar e sem gravar',async()=>{
 for(const [campo,texto] of [['proximaAcao','x'.repeat(501)],['decisao','x'.repeat(2001)],['resultado','x'.repeat(2001)],['checklist',[{id:'c',texto:'x'.repeat(301),feito:false}]]]){const a=ambiente(),item=structuredClone(inicial);item.acompanhamento[campo]=texto;const r=await salvar(a,item);assert.equal(r.status,422,campo);assert.deepEqual(a.registros.get(inicial.id),inicial);}
});
test('anexo só é anunciado junto do commit e preserva bytes e ponteiro anterior',async()=>{
 const a=ambiente();a.registros.get(inicial.id).temArquivo=true;a.registros.get(inicial.id).arquivoNome='anterior.pdf';const item=structuredClone(a.registros.get(inicial.id));
 const r=await salvar(a,item,arquivo);assert.equal(r.status,200);assert.equal(r.body.item.arquivoNome,'novo.pdf');assert.equal(r.body.item.temArquivo,true);assert.notEqual(r.body.item.arquivoEdital.chave,inicial.id);assert.equal(a.uploads[0].opcoes.upsert,false);assert.deepEqual([...a.arquivos.get(inicial.id)],[1,2,3]);assert.equal(r.body.item.arquivosEdital[0].chave,inicial.id);
 const l=await a.chamar({action:'lerArquivo',id:inicial.id});assert.equal(l.status,200);assert.equal(l.body.base64,arquivo.base64);assert.equal(l.body.nome,'novo.pdf');
 const anterior=await a.chamar({action:'lerArquivo',id:inicial.id,arquivoId:'legado'});assert.equal(anterior.status,200);assert.equal(anterior.body.base64,'AQID');assert.equal(anterior.body.nome,'anterior.pdf');
 assert.equal((await a.chamar({action:'lerArquivo',id:inicial.id,arquivoId:'caminho-de-outro-documento'})).status,404);
});
test('falha de upload ou CAS mantém ficha anterior; resposta perdida não apaga arquivo confirmado',async()=>{
 for(const opcoes of [{uploadFalha:true},{rpcFalha:true},{respostaPerdida:true}]){const a=ambiente(opcoes),r=await salvar(a,structuredClone(inicial),arquivo);assert.ok(r.status>=400);assert.equal(a.uploads.length,1);assert.deepEqual([...a.arquivos.get(inicial.id)],[1,2,3]);if(opcoes.respostaPerdida){const salvo=a.registros.get(inicial.id);assert.equal(salvo.arquivoNome,'novo.pdf');assert.ok(a.arquivos.has(salvo.arquivoEdital.chave));}else assert.deepEqual(a.registros.get(inicial.id),inicial);}
});
test('anexo avulso exige versão e revogação após upload impede o commit',async()=>{
 const a=ambiente();assert.equal((await a.chamar({action:'guardarArquivo',id:inicial.id,...arquivo})).status,409);assert.equal(a.uploads.length,0);
 const b=ambiente({revogarAoEnviar:true});assert.equal((await salvar(b,structuredClone(inicial),arquivo)).status,401);assert.deepEqual(b.registros.get(inicial.id),inicial);
});

const editarComando = (a, versao, campos = {}, item = {}) => a.chamar({
  action:'salvar', versao,
  item:{ id:inicial.id, nome:inicial.nome, tipo:'licitacao', status:'participar',
    comando:{ versao:1, etapa:'precificacao', ...campos }, ...item },
});

test('comando por item mantém agenda, anexo e checklist, com transição assinada somente pelo servidor', async () => {
  const a = ambiente();
  const ant = a.registros.get(inicial.id);
  ant.temArquivo = true;
  ant.arquivoEdital = {id:'x', chave:'exemplo'};
  const ordem = {id:crypto.randomUUID(), recebido:0, solicitado:null, quantidade:1.0023};
  const r = await editarComando(a, inicial.atualizadoEm, {ordens:[ordem], preco:{lance:0.0001}},
    {acompanhamento:{valorContratado:12.05}});
  assert.equal(r.status, 200);
  const primeiro = r.body.item;
  assert.equal(primeiro.acompanhamento.valorContratado, 12.05);
  assert.deepEqual(primeiro.acompanhamento.checklist, inicial.acompanhamento.checklist);
  assert.deepEqual(primeiro.arquivoEdital, ant.arquivoEdital);
  assert.equal(primeiro.validade, inicial.validade);
  assert.deepEqual(primeiro.comando.historico, [{em:primeiro.atualizadoEm,autor:'pessoa-ficticia',de:'analise',para:'precificacao'}]);
  assert.deepEqual(primeiro.comando.ordens, [ordem]);
  assert.equal((await editarComando(a, inicial.atualizadoEm)).status, 409);
  const legado = {tipo:'licitacao', id:inicial.id, nome:inicial.nome, status:'participar', atualizadoEm:primeiro.atualizadoEm};
  const segundo = (await salvar(a, legado)).body.item;
  assert.deepEqual(segundo.comando, primeiro.comando);
  const terceiro = (await salvar(a, {...legado, status:'perdida', atualizadoEm:segundo.atualizadoEm})).body.item;
  assert.equal(terceiro.comando.etapa,'perdida');
  assert.equal(terceiro.comando.historico.length, 2);
  assert.equal(terceiro.comando.historico[1].de,'precificacao');
  assert.equal(terceiro.comando.preco.lance, 0.0001);
  assert.deepEqual(terceiro.comando.ordens, [ordem]);
});

test('comando exige licitação existente, permissão e fonte de pesquisa intocada', async () => {
  const a=ambiente(), versao=inicial.atualizadoEm;
  assert.equal((await editarComando(ambiente({perms:[]}), versao)).status,403);
  assert.equal((await editarComando(a, versao, {}, {id:undefined})).status,422);
  assert.equal((await editarComando(ambiente({perms:['*']}), versao, {}, {tipo:'veiculo'})).status,422);
  const origemPesquisa={orgao:'Órgão modelo',processo:'002/2030',item:'01',lote:'',relatorioId:'modelo',itemId:'abc',pendente:false};
  const semAgenda = ambiente({perms:['licitacoes']});
  semAgenda.registros.get(inicial.id).origemPesquisa=origemPesquisa;
  assert.equal((await editarComando(semAgenda, versao)).status,403);
  assert.equal((await semAgenda.chamar({action:'remover', id:inicial.id})).status,403);
  assert.ok(semAgenda.registros.has(inicial.id));
  a.registros.get(inicial.id).origemPesquisa=origemPesquisa;
  assert.equal((await editarComando(a, versao, {item:'03'})).status,422);
  const salvo=await editarComando(a, versao, {item:'01',lote:'A'});
  assert.equal(salvo.status,200);
  assert.equal(salvo.body.item.comando.item,undefined);
  assert.equal(salvo.body.item.comando.lote,'A');
  assert.deepEqual(salvo.body.item.origemPesquisa,origemPesquisa);
});

test('prévia inválida, história adulterada ou contrato inválido não gravam dados nem anexo',async()=>{
  for(const [campos,item] of [
    [{etapa:'ganha'}], [{historico:[]}], [{versao:2}], [{preco:{lance:'12,00'}}],
    [{}, {acompanhamento:{valorContratado:-1}}], [{}, {acompanhamento:{valorContratado:1.001}}],
    [{}, {acompanhamento:{prazoAcao:'2030-02-29'}}], [{}, {acompanhamento:{checklist:[null]}}],
    [{}, {comando:null}], [{}, {acompanhamento:{valorContratado:'valor'}}],
  ]){
    const a=ambiente();
    const r=await editarComando(a,inicial.atualizadoEm,campos,item);
    assert.equal(r.status,422);
    assert.deepEqual(a.registros.get(inicial.id),inicial);
    assert.equal(a.uploads.length,0);
  }
});

test('conflito no commit ou perda de resposta preserva uma única transição',async()=>{
  const ocupado=ambiente({rpcFalha:true});
  assert.equal((await editarComando(ocupado,inicial.atualizadoEm)).status,409);
  assert.deepEqual(ocupado.registros.get(inicial.id),inicial);
  const interrompido=ambiente({respostaPerdida:true});
  assert.equal((await editarComando(interrompido,inicial.atualizadoEm)).status,500);
  assert.equal((await editarComando(interrompido,inicial.atualizadoEm)).status,409);
  assert.equal(interrompido.registros.get(inicial.id).comando.historico.length,1);
});
