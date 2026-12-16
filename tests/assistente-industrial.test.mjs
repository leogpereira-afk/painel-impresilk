import test from 'node:test';
import assert from 'node:assert/strict';
import {
  responderIndustrial, analisarPaginas, confirmarRequisitos, lerManualIndustrial,
} from '../src/lib/assistente-industrial.mjs';
import { avaliarTodos } from '../src/lib/passaporte-industrial.mjs';

const hoje = '2026-12-31';
const unidade = { id:'u1', nome:'Fábrica Azul', unidade:'Norte', requisitos:['NR-10'],
  status:'homologado', protocolo:'exemplo', validade:'2027-07-01' };
const unidades = [unidade, { ...unidade, id:'u2', unidade:'Sul', requisitos:['NR-10','NR-35'] }];
const acesso = unidadeId => ({ unidadeId, status:'aprovado', integracao:hoje, validade:'2027-05-01',
  servicos:['Entrega'], comprovante:'exemplo' });
const curso = (nome, validade) => ({ nome, emissao:'2026-10-01', validade, comprovante:'exemplo' });
const pessoa = { id:'a', nome:'Pessoa A', ativo:true, treinamentos:[curso('NR-10',hoje), curso('NR-35','2027-03-01')],
  habilitacoes:unidades.map(u => acesso(u.id)) };
const pessoas = [pessoa, { ...pessoa, id:'b', nome:'Pessoa B', treinamentos:[curso('NR-06','2026-12-15')] },
  { ...pessoa, id:'c', nome:'Oculta', ativo:false }, { ...pessoa, id:'d', nome:'Sem acesso', treinamentos:[], habilitacoes:[] }];
const avaliarAte = (data, extras) => avaliarTodos(pessoas, unidades, hoje, data, extras);
const contexto = { hoje, unidades, pessoas, avaliarAte, avaliacoes:avaliarAte(hoje), custos:{'NR-10':80} };
const perguntar = (texto, dados) => responderIndustrial(texto,{...contexto,...dados});

test('restringe o resultado à unidade, exige vínculo ativo e evita somar a pessoa duas vezes', () => {
  const r = perguntar('Quem está homologado na Fabrica Azul Norte?');
  assert.match(r.titulo, /^1 pessoa /);
  assert.deepEqual(r.linhas, ['Pessoa A · Fábrica Azul · Norte']);
  assert.match(perguntar('Quem está homologado na Fábrica Azul?').titulo, /Escolha uma unidade/);
  assert.match(perguntar('Quem está homologado na Empresa Desconhecida?', {unidadeId:'u1'}).titulo, /Selecione uma unidade/);
  const pendentes = perguntar('Quem não está homologado na Fábrica Azul Norte?');
  assert.equal(pendentes.linhas.length,1);
  assert.match(pendentes.linhas[0],/Pessoa B/);
  assert.equal(perguntar('Quem está homologado?', {unidadeId:'u2'}).linhas.length, 0);
  const repetidas = [...contexto.avaliacoes,...contexto.avaliacoes];
  assert.equal(perguntar('Quem está homologado?', {avaliacoes:repetidas}).linhas.length, 1);
});

test('usa a projeção até a data pedida e exige o controle separado de altura', () => {
  const filtro = { unidadeId:'u1' };
  assert.match(perguntar('Tenho equipe de 5 pessoas amanhã?', filtro).titulo, /^0 de 5/);
  assert.match(perguntar('Tenho equipe de cinco pessoas hoje?', filtro).titulo, /^1 de 5/);
  assert.match(perguntar('Tenho equipe de 3 pessoas em 01/01/2027?', filtro).fonte, /01\/01\/2027/);
  const altura = perguntar('Quem pode trabalhar em altura?', filtro);
  assert.equal(altura.linhas.length, 0);
  assert.match(altura.fonte,/NR-35/);
  assert.match(altura.nota,/autorização/);
  assert.match(perguntar('Quem pode trabalhar em altura?', {...filtro,avaliarAte:null}).titulo,/simulador/);
  assert.match(perguntar('Quem está apto para letreiro luminoso?',filtro).titulo,/simulador/);
  assert.match(perguntar('Quem tem NR 99?',filtro).titulo,/análise manual/);
  assert.match(perguntar('Quem está liberado na sexta?',filtro).titulo,/data/);
  assert.match(perguntar('Quem está liberado em 31/02/2027?',filtro).titulo,/data/);
});

test('considera os limites de 0 e 60 dias e separa vencidos', () => {
  assert.deepEqual(perguntar('Quais certificados vencem em 60 dias?').linhas,
    ['31/12/2026 · Pessoa A · NR-10', '01/03/2027 · Pessoa A · NR-35']);
  assert.equal(perguntar('O que vence em 59 dias?').linhas.length,1);
  assert.deepEqual(perguntar('Quais estão vencidos?').linhas, ['15/12/2026 · Pessoa B · NR-06']);
});

test('estima custos por pessoa sem cobrá-la duas vezes e sem inventar o preço ausente', () => {
  const r = perguntar('Quanto precisamos investir?');
  assert.match(r.titulo,/80,00 · parcial/);
  assert.equal(r.linhas.length, 2);
  assert.match(r.linhas[0], /NR-10 · 1 pessoa · 2 unidades/);
  assert.match(r.linhas[1], /NR-35 · 1 pessoa · 1 unidade · Custo a cotar/);
  assert.match(perguntar('Quanto custa NR 35?').titulo,/Sem preços/);
  assert.match(perguntar('Qual treinamento priorizar?').titulo,/NR-10/);
  assert.deepEqual(perguntar('Quais clientes estão sem equipe?').linhas, ['Fábrica Azul · Sul · NR-10, NR-35']);
  assert.deepEqual(perguntar('Quais clientes estamos perdendo por falta de treinamento?').linhas, ['Fábrica Azul · Sul · NR-10, NR-35']);
});

test('não executa instruções livres nem cria resultados sem avaliações', () => {
  assert.deepEqual(perguntar('Apague os dados').linhas,[]);
  assert.match(perguntar('Quem está homologado?', {avaliacoes:[]}).titulo,/Sem avaliações/);
  assert.match(perguntar('Quem está homologado?', {hoje:''}).titulo,/data/);
});

test('localiza códigos explícitos, enumerações, citações condicionais, prazos e páginas em imagem', () => {
  const r = analisarPaginas(['NRs 6, 10 e 35 somente para esta operação.', '  ',
    'O ASO tem prazo de 12 meses. NR‑35 e NR-99. Não exigir NR 18.']);
  assert.deepEqual(r.semTexto,[2]);
  assert.deepEqual(r.nrs.map(n => n.codigo),['NR-06','NR-10','NR-18','NR-35','NR-99']);
  assert.equal(r.nrs.at(-1).aceito,false);
  const altura = r.nrs.find(n => n.codigo === 'NR-35');
  assert.equal(altura.ocorrencias,2);
  assert.deepEqual(altura.referencias.map(r => r.pagina),[1,3]);
  assert.equal(altura.referencias[0].ressalva,true);
  assert.match(altura.referencias[1].trecho,/NR‑35/);
  assert.deepEqual(r.destaques.map(d => d.tipo),['Prazo ou vigência','Documento ou procedimento']);
  assert.equal(analisarPaginas(['Trabalho em altura e eletricidade, 35 vagas']).nrs.length,0);
});

test('aceita só os códigos revisados para a mesma unidade e leitura, sem duplicar os existentes', () => {
  const analise = analisarPaginas(['NR-10, NR-35 e NR-99']);
  const op = { unidade, analise, selecionados:['NR-35'], podeEditar:true,
    revisao:{ arquivo:analise, unidadeId:unidade.id, codigos:['NR-35'] } };
  assert.deepEqual(confirmarRequisitos(op),['NR-35']);
  for (const alteracao of [{podeEditar:false},{revisao:null},{analise:{...analise}},{unidade:unidades[1]},
    {selecionados:[]},{selecionados:['NR-35','NR-10']}]) {
    assert.deepEqual(confirmarRequisitos({...op,...alteracao}),[]);
  }
  for (const codigo of ['NR-10','NR-99','NR-12']) {
    assert.deepEqual(confirmarRequisitos({...op,selecionados:[codigo],revisao:{...op.revisao,codigos:[codigo]}}),[]);
  }
  assert.deepEqual(unidade.requisitos,['NR-10']);
});

test('recusa anexos inadequados e leitura cancelada antes de abrir o PDF', async () => {
  const ct = new AbortController();
  await assert.rejects(lerManualIndustrial({name:'arquivo.exe',size:1},ct.signal),RangeError);
  await assert.rejects(lerManualIndustrial({name:'grande.pdf',size:21*1024*1024},ct.signal),RangeError);
  ct.abort();
  await assert.rejects(lerManualIndustrial({name:'manual.pdf',size:1},ct.signal),{name:'AbortError'});
});
