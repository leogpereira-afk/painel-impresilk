import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {hoje} from '../supabase/functions/painel-financeiro/acesso.mjs';
import {documentosFinanceiros} from '../src/lib/financeiro/documentos.js';
import {recortarLote} from '../supabase/functions/painel-financeiro/fontes.mjs';

// Mesma porta do servidor, JWT real, banco fictício em memória, sem rede.
const {outputFiles} = await build({
  stdin:{
    resolveDir:fileURLToPath(new URL('../supabase/functions/painel-financeiro/', import.meta.url)),
    contents:"import './index.ts'; export { assinarJwt } from '../_shared/cripto.ts';",
  },
  bundle:true, write:false, platform:'neutral', format:'iife', globalName:'fin',
  plugins:[{name:'banco-teste',setup(b){
    b.onResolve({filter:/^https:\/\/esm\.sh\/@supabase\/supabase-js@/},() => ({path:'teste',namespace:'teste'}));
    b.onLoad({filter:/.*/,namespace:'teste'},() => ({contents:'export const createClient = () => banco;'}));
  }}],
});
const fonte = 'export function iniciar(Deno,banco){\n'+outputFiles[0].text+'\nreturn fin; }';
const {iniciar} = await import('data:text/javascript;base64,'+Buffer.from(fonte).toString('base64'));
const data = hoje(), ano = data.slice(0,4), mes = data.slice(0,7), em = data+'T00:00:00Z';
const permissoes = ['financeiro','financeiro-fiscal','financeiro-pessoas','financeiro-conferencia','financeiro-exportar','documentos','bancos'];
const usuario = 'operador-exemplo';
const baixar = {acao:'arquivo',empresa:'impresilk',arquivoId:'crlv-a',baixar:true};
const consulta = {acao:'consulta',empresa:'impresilk'};
const acesso = {acao:'acesso'};
const empresa = 'Impresilk';
const origem = (colecao,id,registro) => ({colecao,id,registro:{...registro,id}});
const veiculo = (id,placa) => origem('ativo',id,{tipo:'veiculo',nome:'Modelo demonstrativo',especificacao:{placa,ano:'2020'}});
const controle = (id,ficha,placa,extra={}) => origem('ativo',id,{
  tipo:'documento',categoria:'CRLV / licenciamento',nome:'CRLV '+ano,identificacao:placa,
  titularId:'i',estado:'ativo',ativoIds:[ficha],temArquivo:true,arquivoNome:'teste.pdf',
  validade:ano+'-12-31',atualizadoEm:em,
  observacao:'Consulta de '+data.split('-').reverse().join('/')+'. CRLV '+ano+' conferido no Portal MG.\nCONTEUDO-PRIVADO',
  ...extra,
});
function lote() {
  const base = {valor:100,saldo:75,empresa,parcela:'1',vencimento:data,emissao:data,
    pagamentos:[{id:'b1',data,valor:25,principal:25}],historico:true,abatimento:0};
  return {
    data,atualizadoEm:em,
    financeiro:{data,
      receber:[{...base,id:'r',pedido:'33',ordemId:'o',clienteId:'c',cliente:'Cliente demonstrativo',nota:'NFe 123'},
        {...base,id:'r2',empresa:'Universo',cliente:'OUTRA-EMPRESA',pagamentos:[]}],
      pagar:[{...base,id:'p',tipo:'despesa',contaERP:'2.9.5',fornecedorId:'f',fornecedor:'Fornecedor fictício'},
        {...base,id:'folha',tipo:'pessoal',contaERP:'2.1.4',fornecedor:'RESTRITO-FOLHA',
          pagamentos:[{id:'b2',data,valor:25,principal:25}]}],
    },
    rh:{data,pessoas:[{id:'pessoa-1',nome:'RESTRITO-DADOS',setor:'A',matricula:'CONTEUDO-PRIVADO'}],
      pagamentos:[{id:'mubi-b2',pessoaId:'pessoa-1',tipo:'folha',documento:'folha',descricao:'Salário',empresa,
        valor:25,data,vinculo:'Título validado pelo RH'}],aConferir:[],
      custos:[{pessoaId:'pessoa-1',empresa,mes,valor:100,documento:'folha',rubrica:'Salário'}]},
    comercial:{data,ordens:[{ordemId:'o',pedido:'33',cliente:'Cliente demonstrativo',clienteId:'c',empresa,
      liquido:96,custo:30,revisar:false,vendedora:'Vendedora de teste',data,entrega:data,privado:'CONTEUDO-PRIVADO'}]},
  };
}
function ambiente(perms = permissoes) {
  const cache = lote();
  const banco = {
    acesso_conta:[{usuario,id:'conta1',tipo:'pessoa',ativo:true,trocar_senha:false,colaborador_id:'c1'}],
    acesso_papel:[{conta_id:'conta1',ativo:true,sistema:'painel',permissoes:perms}],
    painel_contas:[{usuario,permissoes:perms}],
    painel_organograma_versoes:[{versao:1,documento:{schema:1,fora:[],
      setores:[{id:'financeiro',nome:'Financeiro e RH',ativo:true}],
      pessoas:[{id:'c1',setorId:'financeiro',ausente:false}]}}],
    registros:[
      {colecao:'colaboradores',apagado:false,id:'c1',area:'a1',situacao:'ativo',empresa},
      {colecao:'areas',apagado:false,id:'a1',nome:'Financeiro'},
      {colecao:'status',apagado:false,id:'ativo',ativo:'true'},
    ],
    dre_analises_diarias:[{id:true,titular:'TITULAR-DRE',corte:data,atualizado_em:em,pacote:gzipSync(JSON.stringify({ok:true,fonte:cache})).toString('base64')}],
    painel_fiscal_emitentes:[{empresa:'impresilk',cnpj:'00000000000001'}],
    painel_fiscal_meses:[{empresa:'impresilk',mes,ate:data,atualizado_em:em,dados:{
      nfe:1,nfse:0,revenda:0,producao:3500,servicos:0,outras:0,retencoes:0,canceladas:0,canceladasNfe:0,
      canceladasNfse:0,excluidas:0,revisar:0,competencia:1,
    }}],
    painel_cache:[{chave:'bancos',atualizado_em:em,valor:[{id:'b',conta:empresa,banco:'Exemplo',saldo:999,pix:'CONTEUDO-PRIVADO'}]}],
    painel_registros:[
      origem('documentos_titulares','i',{tipo:'empresa',nome:empresa}),
      origem('documentos_titulares','pf',{tipo:'pessoa',nome:'CONTEUDO-PRIVADO'}),
      veiculo('a','DEM1B22'),veiculo('b','DEM3A33'),
      controle('crlv-a','a','DEM1B22'),controle('crlv-b','b','DEM3A33'),
      controle('privado','b','DEM3A33',{titularId:'pf',nome:'CONTEUDO-PRIVADO'}),
      origem('documentos_requisitos','req',{estado:'aplicavel',categoria:'CRLV / licenciamento',titularId:'i',documentoId:'crlv-a'}),
    ],
  };
  const chamadas = [], colecoesConsultadas = [], arquivos = [], logs = [];
  const op = {revogado:false};
  const sb = {
    rpc:async (nome,params) => {
      if (nome === 'acesso_revogado') return {data:op.revogado};
      if (nome === 'dre_analises_permitido') {
        assert.equal(params.p_usuario,'TITULAR-DRE');
        return {data:!op.dreRevogada};
      }
      assert.equal(nome,'porta_registrar');
      logs.push(params);
      return {error:op.logFalha};
    },
    storage:{from(bucket){
      assert.equal(bucket,'painel-arquivos');
      return {
        async list(pasta,{search}) {return {data:op.sumiu?[]:[{name:search,id:'teste',metadata:{mimetype:'application/pdf',size:20}}]};},
        async download(chave){
          arquivos.push(chave); op.depois?.();
          return {data:new Blob(['%PDF-1.6 '+chave])};
        },
      };
    }},
    from(tabela) {
      chamadas.push(tabela); op.lendo?.(tabela);
      let linhas = banco[tabela];
      assert.ok(linhas, 'Tabela inesperada '+tabela);
      const q = {
        select(){return q;},
        order(){return q;},
        limit(n){linhas=linhas.slice(0,n);return q;},
        eq(c,v){
          if (tabela==='painel_registros' && c==='colecao') colecoesConsultadas.push(v);
          linhas=linhas.filter(r=>r[c]===v);
          return q;
        },
        range(i,j){linhas=linhas.slice(i,j+1);return q;},
        maybeSingle:async()=>({data:linhas[0]||null,error:linhas.length>1}),
        then(cb){return Promise.resolve({data:linhas,count:linhas.length}).then(cb);},
      };
      return q;
    },
  };
  let atender;
  const env = {get: chave => chave === 'PAINEL_AUTH_MASTER_USUARIO' ? 'direcao-exemplo' : 'teste-local'};
  const {assinarJwt} = iniciar({env,serve:f=>{atender=f;}},sb);
  const chamar = async (body=consulta,sessao={},opcoes={}) => {
    const token = await assinarJwt({sub:usuario,master:false,perms,...sessao},opcoes.segredo || 'teste-local',opcoes.segs);
    return atender(new Request('https://teste.invalid',{method:'POST',
      headers:{Authorization:'Bearer '+token,...opcoes.headers},body:JSON.stringify(body)}));
  };
  return {op,banco,arquivos,chamadas,colecoesConsultadas,logs,chamar,atender};
}

test('recusa senha provisória, vínculo inexistente, área errada, papel ausente, expiração e acesso geral', async () => {
  const a = ambiente();
  assert.equal((await a.chamar(acesso,{},{segredo:'outra'})).status,401);
  assert.equal((await a.chamar(acesso,{},{segs:-5})).status,401);
  assert.equal((await a.chamar(acesso,{},{headers:{'x-token':'robo'}})).status,403);
  for(const sessao of [{perms:['*'],master:true},{perms:['*']},{perms:[]},{trocarSenha:true},{sis:'dre'}]) {
    assert.equal((await a.chamar(acesso,sessao)).status,403);
  }
  for(const alterar of [
    b=>b.registros[1].nome='Direção',b=>b.registros[0].saida=data,b=>b.registros[0].area=null,
    b=>b.registros[0].empresa='Inexistente',b=>b.registros[2].ativo='false',b=>b.registros[1].apagado=true,
    b=>b.acesso_conta[0].tipo='funcao',b=>b.acesso_conta[0].tipo='terceirizado',b=>b.acesso_conta[0].tipo=null,
    b=>b.acesso_conta[0].trocar_senha=true,b=>b.acesso_conta[0].ativo=false,b=>b.acesso_conta[0].valido_ate='2020-01-01',
    b=>b.acesso_conta[0].colaborador_id=null,b=>b.acesso_papel[0].ativo=false,b=>b.acesso_papel[0].login='outro',
    b=>b.acesso_papel[0].permissoes=['*'],b=>b.painel_contas[0].permissoes=['*'],
  ]) {
    const e=ambiente(); alterar(e.banco);
    assert.equal((await e.chamar()).status,403,String(alterar));
    assert.ok(!e.chamadas.includes('dre_analises_diarias'));
  }
});
test('somente a Direção titular ativa tem acesso completo sem fazer parte do setor Financeiro', async () => {
  const e = ambiente(['*']);
  const sessao = {sub:'direcao-exemplo',master:true,sis:'painel'};
  e.banco.acesso_conta[0].usuario = sessao.sub;
  e.banco.acesso_conta[0].colaborador_id = null;
  e.banco.registros = [];
  e.banco.painel_contas = [];
  e.banco.painel_organograma_versoes = [];

  const resposta = await e.chamar(acesso,sessao);
  assert.equal(resposta.status,200);
  assert.deepEqual((await resposta.json()).acesso,{
    usuario:sessao.sub,pessoas:true,fiscal:true,conferencia:true,exportar:true,documentos:true,bancos:true,
  });
  const carteira = await e.chamar({acao:'consulta',empresa:'todas'},sessao);
  assert.equal(carteira.status,200);
  const dados = await carteira.json();
  assert.ok(dados.titulos.some(t=>t.empresa==='impresilk'));
  assert.ok(dados.titulos.some(t=>t.empresa==='universo'));
  assert.equal((await e.chamar(baixar,sessao)).status,200);

  for (const outra of [{sub:usuario}, {master:false}, {sis:'dre'}, {trocarSenha:true}]) {
    assert.equal((await e.chamar(acesso,{...sessao,...outra})).status,403);
  }
  e.banco.acesso_papel[0].ativo=false;
  assert.equal((await e.chamar(acesso,sessao)).status,403);
  e.banco.acesso_papel[0].ativo=true;
  e.op.revogado=true;
  assert.equal((await e.chamar(acesso,sessao)).status,403);
});

test('delegação nominal fora do setor dá consulta e cartões à conta ativa indicada', async () => {
  const e = ambiente();
  e.banco.registros[1].nome = 'Gestão';
  e.banco.painel_organograma_versoes[0].documento.pessoas[0].setorId = 'comercial';
  e.banco.painel_registros.push({colecao:'financeiro_delegacoes',id:'outra-conta',registro:{ativo:true}});
  assert.equal((await e.chamar(acesso)).status,403);

  const delegacao = {colecao:'financeiro_delegacoes',id:'conta1',registro:{ativo:true}};
  e.banco.painel_registros.push(delegacao);
  const resp = await e.chamar(acesso);
  assert.equal(resp.status,200);
  assert.deepEqual((await resp.json()).acesso,{
    usuario,pessoas:false,fiscal:false,conferencia:true,exportar:false,documentos:false,bancos:false,
  });
  const dados = await (await e.chamar()).json();
  assert.doesNotMatch(JSON.stringify(dados),/RESTRITO-FOLHA|RESTRITO-DADOS|CONTEUDO-PRIVADO/);
  assert.equal((await e.chamar(baixar)).status,403);
  assert.equal((await e.chamar(acesso,{perms:['*']})).status,403);
  e.banco.registros[2].ativo = 'false';
  assert.equal((await e.chamar(acesso)).status,403);
  e.banco.registros[2].ativo = 'true';
  delegacao.registro.ativo = false;
  assert.equal((await e.chamar(acesso)).status,403);
});

test('taxas do ERP usam a baixa confirmada da conta original e respeitam empresa e permissão', async () => {
  const e = ambiente(['financeiro','financeiro-conferencia']);
  const fonte = lote();
  const base = fonte.financeiro.pagar[0];
  const taxa = (id,empresa,valor,extra={})=>({...base,id,empresa,contaERP:'2.10.5',historico:true,
    pagamentos:[{id:'baixa-'+id,data,valor}],...extra});
  fonte.financeiro.pagar.push(
    taxa('taxa-i','Impresilk',6.28),
    taxa('taxa-u','Universo',14.59),
    taxa('incerta','Impresilk',999,{apurar:true}),
    taxa('sem-historico','Impresilk',999,{historico:false}),
    taxa('outra','Impresilk',999,{contaERP:'2.10.7'}),
  );
  e.banco.dre_analises_diarias[0].pacote=gzipSync(JSON.stringify({ok:true,fonte})).toString('base64');
  const resp = await e.chamar({acao:'consulta',empresa:'todas'});
  assert.equal(resp.status,200);
  const dados = await resp.json();
  assert.deepEqual(dados.taxasCartao.map(t=>[t.empresa,t.valor]),[['impresilk',6.28],['universo',14.59]]);
  assert.deepEqual(dados.taxasCartaoEmRevisao.map(t=>t.tituloId),['incerta','sem-historico']);
  assert.deepEqual(dados.cartoes,[]);
  const recorte = await (await e.chamar(consulta)).json();
  assert.deepEqual(recorte.taxasCartao.map(t=>t.empresa),['impresilk']);
  const restrito = await (await e.chamar(consulta,{perms:['financeiro']})).json();
  assert.deepEqual(restrito.taxasCartao,[]);
  assert.deepEqual(restrito.taxasCartaoEmRevisao,[]);
});

test('Gestão exige lotação financeira ativa por ID e cargo cadastrado no RH. Gestores e RH isolados ficam de fora',async()=>{
  function gestao() {
    const a=ambiente(['financeiro']);
    a.banco.registros[1].nome='Gestão';
    a.banco.registros[0].cargo='c2';
    a.banco.registros.push({colecao:'cargos',id:'c2',apagado:false,nome:'Assistente Financeiro',area:'a1'});
    return a;
  }
  assert.equal((await gestao().chamar(acesso)).status,200);
  for(const alterar of [
    (m,b)=>b.registros[3].nome='Assistente de RH',(m,b)=>b.registros[3].area='outra',
    (m,b)=>b.registros[3].apagado=true,(m,b)=>b.registros[0].cargo=null,
    m=>m.setores[0].ativo=false,m=>m.setores[0].nome='Direção',m=>m.pessoas[0].setorId='diretoria',
    m=>m.pessoas[0].id='outra',m=>m.pessoas.push(m.pessoas[0]),m=>m.fora.push('c1'),
    m=>m.pessoas[0].ausente=true,(m,b)=>b.painel_organograma_versoes=[]
  ]){
    const a=gestao();
    alterar(a.banco.painel_organograma_versoes[0].documento,a.banco);
    assert.equal((await a.chamar()).status,403,String(alterar));
    assert.ok(!a.chamadas.includes('dre_analises_diarias'));
  }
});
test('permissão de documentos do Financeiro limita a consulta empresarial e não habilita download',async()=>{
  const e=ambiente(['financeiro','financeiro-documentos']);
  const r=await (await e.chamar()).json();
  assert.equal(r.documentos.length,2);
  assert.equal(r.acesso.exportar,false);
  assert.equal((await e.chamar(baixar)).status,403);
  assert.equal((await e.chamar({...baixar,baixar:false})).status,200);
});
test('não aceita parâmetros de escopo, credenciais alternativas, ações de escrita ou origem externa', async () => {
  const e=ambiente();
  for (const corpo of [{acao:'salvar'},{...consulta,pessoas:true},{...consulta,empresa:'outra'},
    {...baixar,arquivoId:'../outro'}, {...baixar,caminho:'arquivo'}, {...consulta,extra:'x'.repeat(2048)}]) {
    assert.equal((await e.chamar(corpo)).status,400);
  }
  assert.equal((await e.atender(new Request('https://teste.invalid'))).status,405);
  assert.equal(e.chamadas.length,0);
});
test('consulta inicial nunca retorna carteira, e revogação ou log indisponível interrompem consulta', async () => {
  const e=ambiente();
  assert.deepEqual(Object.keys(await (await e.chamar(acesso)).json()),['acesso']);
  assert.ok(!e.chamadas.includes('dre_analises_diarias'));
  e.op.revogado=null;assert.equal((await e.chamar()).status,403);
  e.op.revogado=false;e.op.logFalha=true;
  assert.equal((await e.chamar()).status,503);
  assert.ok(!e.chamadas.includes('dre_analises_diarias'));
});
test('projeção básica elimina folha e seus títulos, fiscais, documentos e contas bancárias', async () => {
  const e=ambiente(['financeiro']);
  const r=await e.chamar();
  assert.equal(r.status,200);
  assert.match(r.headers.get('cache-control'),/no-store/);
  const d=await r.json();
  assert.deepEqual(d.titulos.map(t=>t.id),['p','r']);
  assert.equal(d.titulos[1].baixas[0].principal,25);
  assert.equal(d.titulos[1].saldo,75);
  assert.equal(d.titulos[1].documento,'');
  assert.equal(d.titulos[1].vendedor,'Vendedora de teste');
  assert.deepEqual([d.vendas[0].valor,d.vendas[0].margem],[96,66]);
  assert.doesNotMatch(JSON.stringify(d),/RESTRITO|CONTEUDO-PRIVADO|OUTRA-EMPRESA|NFe 123|TITULAR-DRE/);
  assert.ok(!e.chamadas.some(k=>['painel_fiscal_meses','painel_cache'].includes(k)));
  assert.equal(e.chamadas.filter(k=>k==='painel_registros').length,e.colecoesConsultadas.length);
  assert.ok(e.colecoesConsultadas.every(k=>k==='financeiro_delegacoes'));
  assert.equal((await e.chamar(baixar)).status,403);
  assert.equal(e.arquivos.length,0);
});
test('projeção avançada separa empresa, baixa, custo por competência e nota sem confirmação', async () => {
  const e=ambiente();
  const d=await (await e.chamar()).json();
  assert.equal(d.eventos.length,2);
  assert.equal(d.eventos[0].baixaId,'b2');
  assert.equal(d.eventos[1].custoCompetencia,true);
  assert.equal(d.notas[0].obrigacao,null);
  assert.equal(d.notas[0].documentado,null);
  assert.equal(d.empresas[0].meses[0].dados.producao,3500);
  assert.equal(d.titulos[2].documento,'NFe 123');
  assert.deepEqual(d.bancos,[{id:'b',banco:'Exemplo',empresa:'impresilk'}]);
  assert.equal(d.documentos.length,2);
  assert.equal(d.documentos[0].arquivoAcessivel,true);
  assert.doesNotMatch(JSON.stringify(d),/CONTEUDO-PRIVADO|OUTRA-EMPRESA|pacote|conteudo/);
  assert.equal(e.logs.length,1);
  assert.doesNotMatch(JSON.stringify(e.logs),/RESTRITO|CONTEUDO-PRIVADO/);
});
test('pagamento repetido, soma sem ID e divergência não são válidos', () => {
  const d=lote(), p={pessoas:true};
  d.financeiro.pagar.push(d.financeiro.pagar[0]);
  assert.throws(()=>recortarLote(d,'todas',p));
  const f=lote(); f.financeiro.receber[1].pagamentos=f.financeiro.receber[0].pagamentos;
  assert.throws(()=>recortarLote(f,'todas',p));
  const g=lote(); g.rh.pagamentos[0].valor=99;
  assert.deepEqual(recortarLote(g,'todas',p).eventos,[]);
});
test('origem indisponível não vira saldo confirmado, nem recupera dados de outra empresa',async()=>{
  const e=ambiente(['financeiro']);
  e.banco.dre_analises_diarias[0].pacote='inválido';
  const a=await (await e.chamar()).json();
  assert.deepEqual(a.titulos,[]);
  assert.equal(a.fontes[0].situacao,'indisponivel');
  e.banco.painel_cache.push({chave:'recebiveis',atualizado_em:em,valor:[
    {empresaNome:'Universo',id:'res',cliente:'OUTRA-EMPRESA',vencimento:data,situacao:'aberto',valor:10,valorTitulo:10},
    {empresaNome:'Impresilk',id:'ok',cliente:'Cliente',vencimento:data,situacao:'aberto',valor:10,valorTitulo:10},
  ]});
  const parcial=await (await e.chamar()).json();
  assert.deepEqual(parcial.titulos.map(t=>t.id),['ok']);
  assert.equal(parcial.fontes[0].situacao,'parcial');
});
test('duas placas com o mesmo modelo, PDF direto e sem acesso lateral',async()=>{
  const e=ambiente();
  const resposta=await e.chamar(baixar);
  assert.equal(resposta.status,200);
  assert.equal(resposta.headers.get('content-type'),'application/pdf');
  assert.equal(await resposta.text(),'%PDF-1.6 crlv-a');
  assert.equal(await (await e.chamar({...baixar,arquivoId:'crlv-b'})).text(),'%PDF-1.6 crlv-b');
  assert.equal((await e.chamar({...baixar,empresa:'universo'})).status,403);
  assert.equal((await e.chamar({...baixar,arquivoId:'privado'})).status,403);
  assert.deepEqual(e.arquivos,['crlv-a','crlv-b']);
  const sem=ambiente(['financeiro','documentos']);
  assert.equal((await sem.chamar(baixar)).status,403);
  assert.equal((await sem.chamar({...baixar,baixar:false})).status,200);
});
test('cópia antiga, placa divergente, conflito de vínculos e revogação durante download são recusados',async()=>{
  for(const alterar of [
    r=>r.nome='CRLV 2019',r=>r.identificacao='DEM3A33',r=>r.ativoIds=['a','b'],
    r=>r.observacao='sem confirmação',r=>r.categoria='crlv / licenciamento',
  ]){
    const e=ambiente(); alterar(e.banco.painel_registros[4].registro);
    assert.equal((await e.chamar(baixar)).status,403);
    assert.equal(e.arquivos.length,0);
  }
  const e=ambiente();
  e.op.depois=()=>{e.banco.acesso_papel[0].permissoes=['financeiro'];};
  assert.equal((await e.chamar(baixar)).status,403);
  const f=ambiente(); f.op.sumiu=true;
  const d=await (await f.chamar()).json();
  assert.equal(d.documentos[0].arquivoAcessivel,false);
});
test('Drive confirmado só na abertura autorizada, sem parâmetros privados',async()=>{
  const e=ambiente();
  const r=e.banco.painel_registros[4].registro;
  r.temArquivo=false;
  r.linkOficial='https://drive.google.com/file/d/arquivo-de-teste/view?usp=privado';
  const d=await (await e.chamar()).json();
  assert.doesNotMatch(JSON.stringify(d),/drive.google.com|arquivo-de-teste/);
  assert.equal(d.documentos[0].drive,true);
  assert.deepEqual(await (await e.chamar({...baixar,baixar:false})).json(),{drive:'https://drive.google.com/file/d/arquivo-de-teste/view'});
  assert.equal((await e.chamar(baixar)).status,403);
  r.linkOficial='https://outro.invalid/file/d/arquivo-de-teste/view';
  assert.equal((await e.chamar({...baixar,baixar:false})).status,403);
});

test('revalida acesso durante consulta e rejeita a origem sem titular autorizado',async()=>{
  const e=ambiente(['financeiro']);
  e.op.lendo=tabela=>{
    if(tabela==='dre_analises_diarias') e.banco.acesso_conta[0].ativo=false;
  };
  const r=await e.chamar();
  assert.equal(r.status,403);
  assert.doesNotMatch(await r.text(),/t[ií]tulos|Cliente demonstrativo/);
  const f=ambiente(['financeiro']); f.op.dreRevogada=true;
  const d=await (await f.chamar()).json();
  assert.equal(d.fontes[0].situacao,'indisponivel');
  assert.equal(f.chamadas.filter(t=>t==='dre_analises_diarias').length,1);
  assert.deepEqual(d.titulos,[]);
});

test('o vínculo com o RH prevalece mesmo se um título não tiver conta de folha',()=>{
  for(const fonte of ['pagamentos','aConferir']){
    const d=lote();
    d.rh[fonte].push({documento:'p',id:'teste'});
    const resposta=recortarLote(d,'impresilk',{pessoas:false});
    assert.deepEqual(resposta.titulos.map(t=>t.id),['r']);
    assert.deepEqual(resposta.eventos,[]);
  }
  const f=lote();
  f.rh.pagamentos=[{...f.rh.pagamentos[0],valor:75,id:'aberto-folha',tipo:'pendente'}];
  const {eventos}=recortarLote(f,'impresilk',{pessoas:true});
  assert.equal(eventos.length,1);
  assert.equal(eventos[0].pendente,true);
  assert.equal(eventos[0].baixaId,'');
  f.rh.pagamentos[0].id='mubi-b2';
  assert.deepEqual(recortarLote(f,'impresilk',{pessoas:true}).eventos,[]);
});

test('placa repetida e troca de versão durante a leitura não entregam cópia',async()=>{
  const e=ambiente();
  e.banco.painel_registros[3].registro.especificacao.placa='dem-1B22';
  assert.equal((await e.chamar(baixar)).status,403);
  assert.equal(e.arquivos.length,0);
  const f=ambiente();
  f.op.depois=()=>{f.banco.painel_registros[4].registro.atualizadoEm=data+'T10:00:00Z';};
  const r=await f.chamar(baixar);
  assert.equal(r.status,403);
  assert.doesNotMatch(await r.text(),/%PDF/);
});

test('acervo e tela só liberam o verde com veículo, requisito, exercício e PDF confirmados',async()=>{
  const e=ambiente();
  for(const i of [4,5]) e.banco.painel_registros[i].registro.validade=new Date(Date.parse(data)+90*86400000).toISOString().slice(0,10);
  const situacao=async()=>documentosFinanceiros(await (await e.chamar()).json(),data).veiculos.map(v=>v.nivel);
  assert.deepEqual(await situacao(),['ok','conferir']);
  e.op.sumiu=true;
  assert.deepEqual(await situacao(),['conferir','conferir']);
  e.op.sumiu=false;
  e.banco.painel_registros.push(origem('documentos_requisitos','ipva',{
    estado:'aplicavel',categoria:'IPVA',titularId:'i',
  }));
  assert.deepEqual(await situacao(),['conferir','conferir']);
});
