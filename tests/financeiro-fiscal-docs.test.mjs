import test from 'node:test';
import assert from 'node:assert/strict';
import { apurarEmpresa, filaFiscal, simularVenda } from '../src/lib/financeiro/fiscal.js';
import { avisosDocumentos, documentosFinanceiros } from '../src/lib/financeiro/documentos.js';
import { exemploFiscal } from '../src/review/financeiroFiscal.js';

const hoje = '2026-12-21';
const dados = () => ({ ...exemploFiscal(hoje), acesso:{usuario:'teste',fiscal:true,documentos:true} });

test('as duas permissões são independentes e negadas por padrão', () => {
  const d = dados();
  d.acesso = {usuario:'teste', pessoas:true, exportar:true};
  assert.deepEqual(filaFiscal(d),[]);
  assert.deepEqual(avisosDocumentos(d,hoje),[]);
  assert.deepEqual(documentosFinanceiros(d,hoje),{documentos:[],veiculos:[]});
  d.acesso.documentos = true;
  d.documentos.push({...d.documentos[0],id:'pessoal',titularTipo:'pessoa'});
  const docs = documentosFinanceiros(d,hoje,'impresilk').documentos;
  assert.ok(docs.length && docs.every(i => i.empresa === 'impresilk' && i.id !== 'pessoal'));
  assert.equal(filaFiscal(d).length,0);
});

test('nota parcial deduplicada, operação mista retida e nota substituída fora do indicador', () => {
  const d = dados();
  d.notas.push({...d.notas[0]});
  const n = filaFiscal(d);
  assert.equal(n.length,5);
  assert.equal(n.find(i => i.os === '9001').saldo,3600);
  assert.equal(n.find(i => i.os === '9002').situacao,'Validar com contabilidade');
  assert.equal(n.find(i => i.os === '9005').emitir,false);
  assert.equal(n.filter(i => i.emitir).length,3);
  assert.equal(filaFiscal(d,'universo',{},'atelie').length,1);
  assert.equal(filaFiscal(d,'todas',{inicio:'2026-12-22',fim:'2026-12-22'}).length,0);
});

test('uma entrega ou ausência de nota não prova obrigação, nem saldo zero', () => {
  const d = dados();
  d.notas=[{id:'os-1',os:'1',empresa:'impresilk',entrega:hoje,data:hoje,obrigacao:null,valor:12,documentado:null,itens:[]}];
  const [n] = filaFiscal(d);
  assert.equal(n.emitir,false);
  assert.equal(n.saldo,null);
  assert.equal(n.situacao,'Falta documento');
});

test('NCM incompleta, sem XML ou produto transformado sem parecer ficam para validação', () => {
  for (const ajuste of [{ncm:'1234567'},{ncmValidado:false},{transformado:true},{xml:''}]) {
    const d = dados();
    Object.assign(d.notas[0].itens[0], ajuste);
    assert.equal(filaFiscal(d)[0].situacao,'Validar com contabilidade');
  }
});

test('RBT12 por CNPJ, base completa e simulação em centavos, sem alterar a carga', () => {
  const [e,u] = dados().empresas;
  const base = apurarEmpresa(e,'2026-12');
  assert.equal(base.ok,true);
  assert.equal(base.rbt,900000);
  assert.equal(base.historico.length,12);
  assert.equal(base.tax,8500);
  assert.equal(base.oficial,null);
  assert.equal(base.distancia,900000);
  const cenario = {preco:1000,custo:300,desconto:100,prazo:20,taxa:2};
  const antes = JSON.stringify(e);
  const resultado = simularVenda(base,'I',cenario);
  assert.equal(resultado.reserva,73.8);
  assert.equal(resultado.caixa,808.2);
  assert.equal(resultado.resultado,508.2);
  assert.ok(simularVenda(base,'V',cenario).motivo);
  assert.ok(simularVenda(base,'I',{...cenario,taxa:-1}).motivo);
  assert.equal(JSON.stringify(e),antes);
  assert.equal(apurarEmpresa(u,'2026-12').ok,false);
  assert.equal(apurarEmpresa({...e,validade:'2026-12-01'},'2026-12').ok,false);
  assert.equal(apurarEmpresa({...e,meses:e.meses.slice(0,-2).concat(e.meses.at(-1))},'2026-12').ok,false);
});

test('veículos do mesmo modelo têm CRLV distintos, com semáforo de toda a ficha', () => {
  const d = dados();
  const [a,b] = documentosFinanceiros(d,hoje).veiculos;
  assert.equal(a.nome,b.nome);
  assert.equal(a.nivel,'ok');
  assert.equal(b.nivel,'proximo');
  assert.equal(a.itens.find(i => i.crlv).arquivoId,'previa-crlv-0');
  assert.equal(b.itens.find(i => i.crlv).arquivoId,'previa-crlv-1');
  d.veiculos[0].obrigatorios=[];
  assert.equal(documentosFinanceiros(d,hoje).veiculos[0].nivel,'conferir');
});

test('sem verde ou abertura para placa, titular ou exercício inconclusivos, cópia antiga ou indisponível', () => {
  for(const ajuste of [{identificacao:'DEM2A02'}, {exercicio:'2025'}, {titularId:'titular-1'},
    {somenteHistorico:true}, {arquivoAcessivel:false}, {arquivoId:null}, {observacao:''}]) {
    const d = dados();
    Object.assign(d.documentos[0],ajuste);
    const {documentos,veiculos}=documentosFinanceiros(d,hoje);
    const crlv=documentos.find(i => i.id === 'crlv-0');
    assert.equal(crlv.arquivoId,null);
    assert.notEqual(crlv.nivel,'ok');
    assert.notEqual(veiculos[0].nivel,'ok');
  }
});

test('avisos de 30 dias ou zero, vencimento, atraso, renovação e reconsulta sem disparo repetido', () => {
  const d=dados();
  const doc = d.documentos.find(i=>i.id==='cnd');
  d.documentos=[doc,{...doc}];
  const avisos=() => avisosDocumentos(d,hoje);
  assert.equal(avisos().length,1);
  assert.equal(avisos()[0].nivel,'atrasado');
  assert.equal(avisos()[0].aviso,'Aviso pendente');
  assert.equal(avisos()[0].chave,avisos()[0].chave);
  d.documentos=[doc];
  doc.validade='2026-12-20';
  assert.equal(avisos()[0].motivo,'Vencido há 1 dia');
  doc.validade='2027-01-20';
  assert.equal(avisos()[0].nivel,'proximo');
  doc.validade='2027-01-21';
  assert.equal(avisos().length,0);
  doc.alertaDias=0;
  doc.validade='2026-12-22';
  assert.equal(avisos().length,0);
  doc.validade=hoje;
  assert.equal(avisos()[0].nivel,'hoje');
  doc.validade='2027-11-20';
  assert.equal(avisos().length,0);
});

test('o acesso ao Drive pode ser aberto para conferência, sem verde automático', () => {
  const d=dados();
  Object.assign(d.documentos[0],{drive:true, arquivoAcessivel:false});
  const {documentos,veiculos}=documentosFinanceiros(d,hoje);
  const crlv=documentos.find(i=>i.id==='crlv-0');
  assert.equal(crlv.arquivoId,'previa-crlv-0');
  assert.equal(crlv.nivel,'conferir');
  assert.equal(veiculos[0].nivel,'conferir');
});

test('renderização da ficha, cópias e acesso restrito no mesmo runtime JSX do Painel', async () => {
  const {buildSync}=await import('esbuild');
  const {createRequire}=await import('node:module');
  const {runInNewContext}=await import('node:vm');
  const {createElement}=await import('react');
  const {renderToStaticMarkup}=await import('react-dom/server');
  const saida = buildSync({
    stdin:{contents:"export {default as Doc} from './src/components/financeiro/Documentos.jsx'; export {default as Fiscal} from './src/components/financeiro/Fiscal.jsx';", resolveDir:process.cwd()},
    bundle:true, platform:'node', format:'cjs', packages:'external', write:false, jsx:'automatic', loader:{'.css':'empty'},
  });
  const modulo={exports:{}};
  runInNewContext(saida.outputFiles[0].text,{module:modulo,require:createRequire(import.meta.url)});
  const {Doc,Fiscal}=modulo.exports;
  const props={dados:dados(),hoje,empresa:'todas',periodo:{inicio:hoje,fim:hoje}};
  const tela=(componente,foco)=>renderToStaticMarkup(createElement(componente,{...props,foco}));
  const frota=tela(Doc);
  assert.match(frota,/DEM1A01/);
  assert.match(frota,/DEM2A02/);
  assert.match(frota,/Ver cópia/);
  assert.doesNotMatch(frota,/Baixar PDF/);
  props.dados.acesso.exportar=true;
  assert.match(tela(Doc),/Baixar PDF/);
  assert.match(tela(Doc,'cnd'),/Vencido há 2 dias/);
  assert.match(tela(Fiscal,'nf-1'),/Contrato da O.S. 9001/);
  props.busca='9001';
  props.periodo={inicio:'2026-11-01',fim:'2026-11-30'};
  assert.match(tela(Fiscal,'nf-1'), /fora do período selecionado/);
  props.dados.acesso={};
  for(const componente of [Doc,Fiscal]){
    assert.match(tela(componente),/Acesso restrito/);
    assert.doesNotMatch(tela(componente),/DEM1A01|Papelaria|9001|veículo/i);
  }
});
