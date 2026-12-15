import test from 'node:test';
import assert from 'node:assert/strict';
import { lerPlanilhaIndustrias, previaIndustrias, confirmarSelecao } from '../src/lib/importar-industrias.mjs';
import { importarUnidades } from '../src/lib/licitacoes-industrias.mjs';
import { consultarCarteiraIndustrias, projetarCarteira } from '../src/services/importar-industrias.js';

const master = { usuario: 'demo', master: true };
const vendedor = { usuario: 'demo', permissoes: ['licitacoes', 'orcamentos'], vendedorId: '101' };
const arquivo = (texto, nome = 'exemplo.csv') => new File([texto], nome);
const csv = texto => lerPlanilhaIndustrias(arquivo(texto));
const cnpj = '00EXEMPL000106';
const selecao = (...linhas) => new Set(linhas.map(l => l.registro.id));

test('CSV brasileiro, aspas, BOM, contatos e produtos de interesse preservam o que foi informado', async () => {
  const { linhas, avisos } = await csv('\ufeffRazão social;CNPJ;ID cliente;Contato;Setor;Telefone;Produto;Campo extra\r\n"Modelo; Sul";00.EXE.MPL/0001-06;001;Exemplo;Compras;+55 00 0000-0000;ACM;x');
  const l = linhas[0], r = l.registro;
  assert.equal(l.erro, undefined);
  assert.equal(r.nome, 'Modelo; Sul');
  assert.equal(r.cnpj, cnpj);
  assert.equal(r.clienteId, '001');
  assert.equal(r.contatos[0].area, 'Compras');
  assert.equal(r.produtos[0].estado, 'oportunidade');
  assert.match(avisos[0], /Campo extra/);
  assert.equal(r.status, 'andamento');
});

test('nomes iguais não vinculam filiais, CNPJ inválido e nome sem identificador ficam bloqueados', async () => {
  const { linhas } = await csv('Nome,CNPJ,ID cliente\nUnidade,,EX-1\nUnidade,,EX-2\nNome,,\nFora,00000000000000,\n=exemplo,,EX-9');
  const previa = previaIndustrias(linhas, []);
  assert.equal(confirmarSelecao(previa, selecao(linhas[0], linhas[1])).length, 2);
  assert.match(previa[2].erro, /Falta/);
  assert.match(previa[3].erro, /CNPJ/);
  assert.match(previa[4].erro, /fórmulas/);
});

test('duplicatas exigem escolha, conflito de ID e CNPJ impede confirmação e não altera edições', async () => {
  const { linhas } = await csv('Nome;CNPJ;ID cliente\nA;' + cnpj + ';c1\nA;' + cnpj + ';c1');
  const previa = previaIndustrias(linhas, []);
  assert.ok(previa.every(l => l.repetidos.length === 2));
  assert.throws(() => confirmarSelecao(previa, selecao(...linhas)), /duplicidades/);
  const itens = importarUnidades([], confirmarSelecao(previa, selecao(linhas[1])), () => 'demo', '2026-12-14');
  assert.equal(itens.length, 1);
  itens[0].nome = 'Nome corrigido';
  const atualizada = previaIndustrias(linhas, itens);
  assert.match(atualizada[0].erro, /Conflito em nome/);
  assert.throws(() => confirmarSelecao(atualizada, selecao(linhas[0])));
  assert.equal(itens[0].nome, 'Nome corrigido');
  linhas[1].registro.cnpj = '12ABC34501DE35';
  assert.ok(previaIndustrias(linhas, []).every(l => l.erro?.includes('Conflito')));
  assert.match(previaIndustrias(linhas, itens)[1].erro, /ID e CNPJ/);
});

test('bloqueia planilhas ilegíveis, cabeçalhos ambíguos e excesso de tamanho antes da leitura', async () => {
  await assert.rejects(csv('Nome;CNPJ;CNPJ\nD;;'), /repetidas/);
  await assert.rejects(csv('Nome;CNPJ\n"aberta;'), /Aspas/);
  await assert.rejects(csv('Nome;Cidade\nD;Exemplo'), /modelo/);
  await assert.rejects(lerPlanilhaIndustrias({ name: 'a.xlsx', size: 3 * 1024 * 1024 }), /2 MB/);
  await assert.rejects(lerPlanilhaIndustrias(arquivo('inválido', 'a.xlsx')), /XLSX/);
});

function dadosComerciais() {
  const os = { id: 'OS-1', numero: 'EX-1', dataAprovacao: '2026-12-03', tipo: 'Normal', clienteId: 'c1', valor: 1, itens: [{ produtoId: 'p1', quantidade: 5 }] };
  return {
    escopo: { gestor: true, ids: null },
    base: { clientes: [{ id: 'c1', nome: 'Exemplo', documento: cnpj }, { id: 'c2', nome: 'Exemplo' }],
      ordens: [os, { ...os, id: 'OS-2', cancelada: true }, { ...os, id: 'OS-3', tipo: 'Retrabalho' },
        { ...os, id: 'OS-4', dataAprovacao: null }, { ...os, id: 'OS-5', clienteId: '', cliente: 'Exemplo' },
        { ...os, id: 'OS-6', clienteId: '', cnpj }, { ...os, id: 'OS-7', clienteId: 'nao-autorizado' }] },
    catalogo: { produtos: [{ id: 'p1', nome: 'Prova', categoria: 'Teste' }] },
  };
}

test('vendas vinculadas por ID ou CNPJ com aprovação, sem converter funil em homologação ou venda', () => {
  const crm = { cards: [{ id: 'a', clienteId: 'c2' }, { id: 'b', cliente: 'Exemplo' }] };
  const { linhas } = projetarCarteira(master, dadosComerciais(), crm, '2026-12-14');
  assert.deepEqual(linhas[0].registro.produtos.map(p => p.ordemId), ['OS-1', 'OS-6']);
  assert.equal(linhas[0].registro.produtos[0].nome, 'Prova');
  assert.equal(linhas[0].registro.produtos[0].quantidade, 5);
  assert.deepEqual(linhas[1].registro.produtos, []);
  assert.deepEqual(linhas[1].registro.crmIds, ['a']);
  assert.ok(linhas.every(l => l.registro.status === 'andamento'));
  const p = dadosComerciais();
  p.base.ordens[0].cnpj = '12ABC34501DE35';
  assert.match(projetarCarteira(master, p, crm, '2026-12-14').linhas[0].erro, /CNPJ divergente/);
});

test('restrição de carteira difere de acesso permitido sem registros e fonte indisponível', async () => {
  const restrito = { usuario: 'demo', permissoes: ['licitacoes'] };
  await assert.rejects(consultarCarteiraIndustrias(restrito, true), { status: 403 });
  assert.throws(() => projetarCarteira(vendedor, dadosComerciais(), null), { status: 403 });
  assert.throws(() => projetarCarteira(master, { escopo: { gestor: true, ids: null } }), /indisponível/);
  const p = dadosComerciais();
  p.base.clientes = [];
  assert.equal(projetarCarteira(master, p, null).linhas.length, 0);
});

test('demonstração consulta somente fontes locais e respeita recorte de vendedor', async t => {
  const rede = t.mock.method(globalThis, 'fetch', () => { throw Error('Rede não permitida'); });
  const a = await consultarCarteiraIndustrias(vendedor, true);
  const b = await consultarCarteiraIndustrias({ ...vendedor, vendedorId: '102' }, true);
  assert.ok(a.linhas.some(l => l.registro.crmIds.length && l.registro.produtos.length));
  assert.ok(!b.linhas.some(l => l.registro.clienteId === 'c1'));
  assert.equal(rede.mock.callCount(), 0);
});
function xml(s){return String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');}
function zipStore(files){
 const locais=[],diretorio=[];let offset=0;
 for(const [name,value] of Object.entries(files)){
  const nome=Buffer.from(name),body=Buffer.from(value);let crc=0xffffffff;
  for(const byte of body){crc^=byte;for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  crc=(crc^0xffffffff)>>>0;
  const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt32LE(crc,14);local.writeUInt32LE(body.length,18);local.writeUInt32LE(body.length,22);local.writeUInt16LE(nome.length,26);
  const dir=Buffer.alloc(46);dir.writeUInt32LE(0x02014b50,0);dir.writeUInt16LE(20,4);dir.writeUInt16LE(20,6);dir.writeUInt32LE(crc,16);dir.writeUInt32LE(body.length,20);dir.writeUInt32LE(body.length,24);dir.writeUInt16LE(nome.length,28);dir.writeUInt32LE(offset,42);
  locais.push(local,nome,body);diretorio.push(dir,nome);offset+=local.length+nome.length+body.length;
 }
 const dir=Buffer.concat(diretorio),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(dir.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...locais,dir,end]);
}
function xlsxFicticio(){
 const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
 const body=[['Nome','CNPJ'],['Modelo',cnpj]].map((row,r)=>`<row r="${r+1}">${row.map((v,c)=>v===null||v===undefined?'':`<c r="${String.fromCharCode(65+c)}${r+1}" t="inlineStr"><is><t>${xml(v)}</t></is></c>`).join('')}</row>`).join('');
 return zipStore({
  '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
  '_rels/.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  'xl/workbook.xml':`<workbook xmlns="${ns}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Indústrias" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/worksheets/sheet1.xml':`<worksheet xmlns="${ns}"><sheetData>${body}</sheetData></worksheet>`,
 });
}

test('o leitor de XLSX processa a primeira aba de um arquivo sintético em memória', async () => {
  const { linhas } = await lerPlanilhaIndustrias(arquivo(xlsxFicticio(), 'modelo.xlsx'));
  assert.equal(linhas.length, 1);
  assert.equal(linhas[0].erro, undefined);
  assert.equal(linhas[0].registro.cnpj, cnpj);
});

test('recusa carteira de outro vendedor e desconsidera registros explicitamente fora de escopo', () => {
  const p = dadosComerciais();
  p.escopo = { gestor: false, ids: ['102'], vendedorId: '102' };
  assert.throws(() => projetarCarteira(vendedor, p, null), { status: 403 });
  p.escopo = { gestor: false, ids: ['101'], vendedorId: '101' };
  p.base.clientes[1].naCarteira = false;
  p.base.ordens[0].vendedorErpId = '102';
  p.base.ordens[5].empresaNome = 'Outra origem';
  const crm = { cards: [{ id: 'card', clienteId: 'c1', responsavelId: '102' }] };
  const { linhas } = projetarCarteira(vendedor, p, crm, '2026-12-14');
  assert.equal(linhas.length, 1);
  assert.deepEqual(linhas[0].registro.produtos, []);
  assert.deepEqual(linhas[0].registro.crmIds, []);
});
