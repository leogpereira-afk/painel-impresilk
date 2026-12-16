import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularProntidao, totalizarProntidao } from '../src/lib/prontidao-licitacoes.mjs';
import { criarCarteira } from '../src/lib/carteira-local-licitacoes.mjs';
import { visaoLicitacoes } from '../src/lib/licitacoes-workspace.mjs';
import { documentosProntidao } from '../src/review/prontidao-licitacoes.mjs';

const hoje = '2026-12-14', titularId = 'empresa-a';
const documentos = documentosProntidao((id, dados) => ({ ...dados, id, titularId, titularTipo:'empresa',
  tipo:'documento', usoLicitacoes:true, estado:'ativo' }), hoje);
const geral = (itens = documentos, opcoes={}) => calcularProntidao({documentos:itens, titularId, hoje, ...opcoes});
const doc = documentos[0];
const versao = { id:'v1', anexos:[{id:'pdf1'},{id:'pdf2'}] };
const edital = { id:'ed1', validade:'2026-12-28' };
const kit = {id:'kit1', titularId, licitacaoId:edital.id};
const req = {id:'r1', categoria:'CND', descricao:'Regularidade fiscal', documentoId:doc.id,
  versaoId:versao.id, arquivoId:'pdf1', snapshot:{titularId, emissao:doc.emissao, validade:doc.validade, estado:'ativo'}};
const porEdital = (requisitos, opcoes={}) => geral([{...doc, versoes:[versao]}], {edital, kits:[{...kit,requisitos}], ...opcoes}).todos;

test('prontidão soma os requisitos em vez de fazer a média das porcentagens',()=>{
  const valor = geral([...documentos.slice(0,8), ...documentos.slice(13,15)]);
  assert.equal(valor.certidoes.rotulo,'75%');
  assert.equal(valor.atestados.rotulo,'100%');
  assert.deepEqual([valor.todos.atendidos,valor.todos.total,valor.todos.percentual],[8,10,80]);
  assert.deepEqual([geral().todos.atendidos,geral().todos.total],[15,19]);
  assert.equal(geral().seguranca.pendentes,1);
  assert.equal(geral().empresa.pendentes,1);
});
test('alertas de vencimento acompanham o calendário de Brasília e o vencido reduz a prontidão',()=>{
  const docs = [1,7,15,30,0,-1].map(dias=>({...doc, validade:new Date(Date.parse(hoje)+dias*86400000).toISOString().slice(0,10)}));
  assert.deepEqual(docs.map(d=>geral([d]).todos.itens[0].prazo),['Amanhã','Até 7 dias','Até 15 dias','Até 30 dias','Hoje','Vencido']);
  assert.deepEqual(docs.map(d=>geral([d]).todos.percentual),[100,100,100,100,100,0]);
});
test('arquivo individual, emissão, ausência de vencimento e assinatura são conferidos',()=>{
  for(const dados of [{temArquivo:false,linkOficial:'https://drive.google.com/drive/folders/pasta'},
    {temArquivo:false,linkOficial:'https://exemplo.com'}, {emissao:'2027-01-15'},{emissao:''},{validade:''},
    {semVencimento:true}, {observacao:'Aguardando assinatura.'}]) assert.equal(geral([{...doc,...dados}]).todos.percentual,0);
  assert.equal(geral([{...doc,semVencimento:true,validade:''}]).todos.percentual,100);
});
test('não considera pessoas, documentos alheios, encerrados ou sem vínculo',()=>{
  for (const dados of [{titularTipo:'pessoa'}, {titularId:'outra'}, {estado:'cancelado'}, {origem:'incendio'},
    {usoLicitacoes:false,kitItemId:null,responsavelKit:null}]) assert.equal(geral([{...doc,...dados}]).todos.total,0);
  assert.equal(porEdital([req],{titularId:'outra'}).total,0);
  assert.equal(porEdital([{...req,restrito:true}]).rotulo,'A conferir');
});
test('sem requisitos, dispensa justificada, classificação e base de cálculo incompleta',()=>{
  assert.equal(porEdital([]).rotulo,'A conferir');
  assert.equal(porEdital([{...req,dispensado:true,justificativa:''}]).rotulo,'A conferir');
  assert.equal(porEdital([{...req,dispensado:true,justificativa:'Dispensa expressa no anexo'}]).rotulo,'Não se aplica');
  assert.equal(porEdital([req],{edital:{id:edital.id}}).rotulo,'A conferir');
  const outro = {...doc,nome:'Especial',categoria:'Outro',responsavelKit:'',kitItemId:''};
  const desconhecido = geral([outro]).todos;
  assert.equal(desconhecido.incertos,1);
  assert.equal(geral([outro],{classificacoes:{[desconhecido.itens[0].id]:'empresa'}}).empresa.percentual,100);
  assert.equal(totalizarProntidao([...Array(200).fill({grupo:'empresa'}),{grupo:'empresa',motivo:'pendente'}]).percentual,99);
});
test('anexos e múltiplas versões não duplicam o mesmo requisito do kit',()=>{
  assert.equal(porEdital([req,{...req,arquivoId:'pdf2'}]).total,1);
  assert.equal(porEdital([req,{...req,id:'r2',documentoId:''}]).percentual,50);
  assert.equal(porEdital([{...req,arquivoId:'inexistente'}]).percentual,0);
  assert.equal(porEdital([req],{kits:[{...kit,estado:'lixeira',requisitos:[req]}]}).total,0);
});
test('a renovação no acervo não altera a versão do edital e o prazo adicional só pode ampliar o mínimo',()=>{
  const curto = {...req,snapshot:{...req.snapshot,validade:'2026-12-19'}};
  assert.equal(geral([doc]).todos.percentual,100);
  assert.equal(porEdital([curto]).percentual,0);
  assert.equal(porEdital([curto],{dataExigida:'2026-12-16'}).percentual,0);
  assert.equal(porEdital([req],{dataExigida:'2027-12-01'}).percentual,0);
});
test('conferência de assinatura vale apenas para a versão que foi verificada',()=>{
  const assinado = {...req,descricao:'Documento assinado'};
  const valor = porEdital([assinado]);
  assert.equal(valor.percentual,0);
  const confirmacoes = new Set([valor.itens[0].revisao]);
  assert.equal(porEdital([assinado],{confirmacoes}).percentual,100);
  assert.equal(porEdital([{...assinado,arquivoId:'pdf2'}],{confirmacoes}).percentual,0);
  const arquivos = [{...doc,versoes:[{...versao,observacao:'Aguardando assinatura.'}]}];
  assert.equal(porEdital([assinado],{confirmacoes,documentos:arquivos}).percentual,0);
});
test('carteira isolada por sessão com proteção contra alteração concorrente e ID duplicado',()=>{
  const original = [{id:'unidade',setores:[]}];
  const carteira=criarCarteira(original), antes=carteira.ler();
  let chamadas=0;
  carteira.assinar(()=>chamadas++);
  const proxima = [...antes,{id:'filial'}];
  carteira.substituir(antes,proxima);
  proxima[0].setores.push('Compras');
  assert.equal(carteira.ler()[0].setores.length,0);
  assert.equal(original[0].setores.length,0);
  assert.throws(()=>carteira.substituir(antes,[]),/mudou/);
  assert.throws(()=>carteira.substituir(carteira.ler(),[original[0],original[0]]),/duplicados/);
  carteira.encerrar();
  assert.equal(chamadas,2);
  assert.deepEqual(carteira.ler(),[]);
  assert.throws(()=>carteira.substituir(carteira.ler(),[]),/encerrada/);
});
test('links diretos para novas abas e compatibilidade com favoritos antigos',()=>{
  for (const visao of ['industrias','atas','documentos','empresas','resultados'])
    assert.equal(visaoLicitacoes(new URLSearchParams({visao})),visao);
  assert.equal(visaoLicitacoes(new URLSearchParams({aba:'documentos'})),'documentos');
});
test('modelos só entram na referência geral com confirmação e não duplicam o documento depois do vínculo',()=>{
  const base = geral([doc]);
  assert.equal(base.todos.total,1);
  assert.ok(base.modelos.some(i=>i.id==='cnd-estadual'));
  const referencias=['cnd-estadual','cnd-estadual'];
  const faltante = geral([doc],{referencias});
  assert.equal(faltante.todos.percentual,50);
  assert.equal(faltante.certidoes.pendentes,1);
  const atendido = geral([doc,documentos[1]],{referencias});
  assert.deepEqual([atendido.todos.total,atendido.todos.percentual],[2,100]);
  assert.equal(porEdital([req],{referencias}).total,1);
});

test('exigência específica de NR continua valendo no edital, sem penalizar o kit geral', () => {
  const ids = ['nr-10','nr-11','nr-12','nr-18','nr-20','nr-33'];
  for (const id of ids) {
    const nome = id.toUpperCase();
    const registro = { ...doc, nome, categoria:nome, kitItemId:id, versoes:[versao] };
    const sujeito = { ...req, categoria:nome, descricao:'Treinamento específico' };
    const ausente = geral([], {referencias:[id]});
    assert.equal(ausente.todos.total, 0);
    assert.ok(!ausente.modelos.some(m => m.id === id));
    assert.equal(geral([{...registro,temArquivo:false}]).todos.total, 0);
    assert.equal(geral([registro]).todos.total, 0);
    const calcular = requisito => geral([registro], {edital, kits:[{...kit, requisitos:[requisito]}]}).seguranca;
    assert.equal(calcular(sujeito).percentual, 100);
    assert.equal(calcular({...sujeito,documentoId:''}).percentual, 0);
    assert.equal(calcular({...sujeito,snapshot:{...req.snapshot,validade:'2026-12-19'}}).percentual, 0);
  }
});
