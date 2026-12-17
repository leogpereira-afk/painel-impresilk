import assert from 'node:assert/strict';
import test from 'node:test';
import read from 'read-excel-file/node';
import { gerarExcelComando, gerarPDFComando, prepararRelatorioComando, MAX_FICHAS, LIMITE_PDF } from '../src/lib/licitacoes-relatorios-comando.mjs';

const linha = (x={})=>({
  orgao:'Município de Exemplo',processo:'0008/2098',produto:'Placa & teste',rotulo:'Em análise',item:{responsavel:'SIGILO_EQUIPE'},
  prioridade:'Hoje',tipoPrazo:'Proposta',prazo:'2098-06-01T08:59',pendencias:['PRIVADO_DOSSIE'],bloqueios:['PRIVADO_BLOQUEIO'],
  comando:{item:'007',lote:'09',codigoItem:'0018',propostaEm:'2098-06-01T08:59',sessaoEm:'2098-06-01T09:00',
    driveUrl:'https://drive.example/PRIVADO_DOC',observacoes:'PRIVADO_NOTA',protocolo:'PRIVADO_RECIBO',preco:{referencia:12.7891},ordens:[{recebido:98455}]},
  proximaAcao:'PRIVADO_ACAO',financeiro:{},preparo:true,referencia:91234.96,preco:{piso:152.9871,margem:21.35}, ...x
});
const opcoes = (linhas=[linha()],modoReuniao=false)=>({linhas,todas:[linha({orgao:'PRIVADO_FORA'})],modoReuniao,
  agora:'2098-06-01T07:45',titulo:'SIGILO_TITULO',filtros:'SIGILO_FILTRO'});
const pdf=o=>Buffer.from(gerarPDFComando(o)).toString('latin1');
const excel=o=>Buffer.from(gerarExcelComando(o));
const ler=async bytes=>Object.fromEntries((await read(bytes)).map(({sheet,data})=>[sheet,data]));
const valor=(aba,chave)=>aba.find(([nome])=>nome===chave)?.[1];

test('reunião não contém segredos em células, abas, metadados ou no PDF e respeita os filtros',async()=>{
  const o=opcoes(undefined,true);
  const bytes=excel(o), abas=await ler(bytes);
  assert.deepEqual(Object.keys(abas),['Resumo','Carteira']);
  assert.deepEqual(abas.Carteira[1],['Município de Exemplo','0008/2098','09','007','Placa & teste','Em análise','Hoje','Proposta','2098-06-01 08:59',1]);
  for(const arquivo of [bytes.toString('utf8'),pdf(o),JSON.stringify(prepararRelatorioComando(o))]){
    assert.doesNotMatch(arquivo,/SIGILO|PRIVADO|91234|91\.234|152\.9871|98455|12\.7891|comprovante|drive\.example|SILK_ESTIMATIVA/);
    assert.match(arquivo,/0008\/2098/);
  }
});

test('Excel real conserva IDs textuais, números, valores por unidade e separa os prazos',async()=>{
  const o=opcoes(), bytes=excel(o), abas=await ler(bytes);
  assert.equal(bytes.toString('ascii',0,2),'PK');
  assert.deepEqual(Object.keys(abas),['Resumo','Carteira','Prazos','Preços','Resultados','Execução']);
  assert.deepEqual(abas.Prazos[1].slice(0,6),['Município de Exemplo','0008/2098','09','007','2098-06-01 08:59','2098-06-01 09:00']);
  assert.deepEqual(abas.Preços[1].slice(8,11),[12.7891,152.9871,null]);
  assert.ok(Math.abs(abas.Preços[1][11]-.2135)<1e-10);
  assert.equal(valor(abas.Resumo,'Referência em preparo'),91234.96);
  assert.equal(valor(abas.Resumo,'Taxa de vitória'),null);
  for(const arquivo of [bytes.toString('utf8'),pdf(o)]){
    assert.doesNotMatch(arquivo,/PRIVADO|98455|drive\.example|\/URI|ExternalLink/);
    assert.match(arquivo,/SIGILO_FILTRO/);
  }
});

test('somas excluem duplicatas e anulações. Execução usa o saldo tratado e preserva zero e ausências',async()=>{
  const ganho=linha({preparo:false,ganha:true,decidida:true,valorGanho:150,contratado:100,financeiro:{faturado:35.41,recebido:0,parado:35.41}});
  const o=opcoes([ganho,{...ganho,duplicada:true},{...ganho,comando:{situacaoResultado:'anulado'},decidida:false},
    linha({preparo:false,perdida:true,decidida:true}),linha({preparo:false,ganha:true,decidida:false}),linha({referencia:null})]);
  const abas=await ler(excel(o));
  assert.equal(valor(abas.Resumo,'Vitórias comprovadas'),150);
  assert.equal(valor(abas.Resumo,'Contratado'),100);
  assert.equal(valor(abas.Resumo,'Recebido'),0);
  assert.equal(valor(abas.Resumo,'Taxa de vitória'),.5);
  assert.equal(valor(abas.Resumo,'Referência em preparo'),null);
  assert.equal(valor(abas.Resumo,'Dinheiro parado'),35.41);
  assert.equal(abas.Execução.length,6);
  assert.equal(abas.Execução[2][6],null);
  assert.equal(abas.Carteira[2][10],'Sim');
  assert.equal(abas.Resultados[4][5],'A comprovar');
  assert.match(pdf(o),/50% de vitórias/);
});

test('a falta de prazo não é preenchida com data da captação e nem com uma sessão fictícia',async()=>{
  const o=opcoes([linha({data:'2098-08-19',prazo:'',tipoPrazo:''})],true);
  assert.equal((await ler(excel(o))).Carteira[1][8],null);
  assert.doesNotMatch(pdf(o),/19\/08\/2098/);
  assert.match(pdf(o),/A confirmar/);
});

test('conteúdo do edital é texto literal. Não há fórmula, macro, relação externa ou ação PDF',async()=>{
  const valores=['=1+1','+123','-001','@SUM(A1)','X</t></is></c><f>BAD</f>','(x) \\ /test ()'];
  const o=opcoes(valores.map(produto=>linha({produto})));
  const bytes=excel(o);
  assert.doesNotMatch(bytes.toString('utf8'),/<f[ >]|vbaProject|External"|<hyperlink|<macroSheet/);
  assert.deepEqual((await ler(bytes)).Carteira.slice(1).map(r=>r[4]),valores);
  assert.doesNotMatch(pdf(o),/\/OpenAction|\/JavaScript/);
  assert.ok(pdf(o).includes('\\(x\\)'));
});

test('PDF executivo paginado mantém o recorte completo nas somas e explicita limite da listagem',async()=>{
  const total=LIMITE_PDF+3;
  const o=opcoes(Array.from({length:total},(_,i)=>linha({orgao:'Órgão '+i,processo:'id-'+(i+1)+'-fim',referencia:1.01})));
  const doc=pdf(o);
  assert.ok(doc.startsWith('%PDF-1.4')&&doc.endsWith('%%EOF'));
  assert.match(doc,/100 de 103 fichas/);
  assert.match(doc,/104,03/);
  assert.match(doc,/id-100-fim/);
  assert.doesNotMatch(doc,/id-101-fim/);
  const pagina=doc.match(/\/Type \/Page /g).length;
  assert.ok(pagina>1);
  const offset=Number(doc.match(/startxref\n(\d+)/)[1]);
  assert.equal(doc.slice(offset,offset+4),'xref');
  for (const m of doc.matchAll(/\/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)) assert.equal(+m[1],m[2].length);
  assert.equal((await ler(excel(o))).Carteira.length,total+1);
});

test('limites explícitos impedem arquivos vazios e recortes excessivos',()=>{
  for (const gerar of [gerarExcelComando,gerarPDFComando]) {
    assert.throws(()=>gerar(opcoes([])),RangeError);
    assert.throws(()=>gerar(opcoes(Array(MAX_FICHAS+1).fill(linha()))),RangeError);
  }
});
