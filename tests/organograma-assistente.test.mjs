import test from 'node:test';
import assert from 'node:assert/strict';
import { responder } from '../src/components/organograma/assistente.mjs';
import { estrutura } from '../src/components/organograma/estrutura.mjs';
import { avaliar } from '../src/components/organograma/organograma-motor.mjs';

const em = '2026-03-13T15:35:00Z';
function montar() {
  const e = estrutura({
    arte: [
      ['a', 'Alda', 'Desenho'],
      ['b', 'Davi Lopes', 'Desenho'],
    ],
    pintura: [['c', 'Davi Lima']],
    comercial: [
      ['d', 'Cris'],
      ['e', 'Nina'],
      ['f', 'Raul'],
    ],
    laser: [['g', 'Luz']],
    financeiro: [['h', 'Eva']],
  });
  const setor = (id) => e.setores.find((s) => s.id === id);
  const pessoa = (id) => e.pessoas.find((p) => p.id === id);
  pessoa('a').skills = ['Pintura'];
  pessoa('a').ausente = true;
  pessoa('b').skills = ['Revisão'];
  setor('arte').skills = ['Pintura', 'Revisão'];
  e.cobertura = [
    { titularId: 'b', substitutoId: 'c' },
    { titularId: 'c', substitutoId: 'a' },
  ];
  setor('financeiro').alvo = 3;
  e.vagas = [
    { setorId: 'financeiro', quantidade: 2, cargo: 'Assistente', aberta: true },
    { setorId: 'comercial', quantidade: 3, cargo: 'Vendas', aberta: false },
  ];
  return avaliar(
    e,
    {
      fontes: [
        { id: 'erp', em, ok: true },
        { id: 'pcp', em: '2026-03-13T12:00:00Z', ok: true },
      ],
      metricas: [
        {
          id: 'vendas',
          setorId: 'comercial',
          fonte: 'erp',
          nome: 'Vendas',
          valor: 175,
          unidade: 'R$',
          porPessoa: { d: 35, e: 140, f: 0 },
        },
        {
          id: 'fila',
          setorId: 'comercial',
          fonte: 'erp',
          nome: 'Fila',
          valor: 15,
          carga: true,
          porPessoa: { d: 2, e: 13 },
        },
        {
          id: 'fila',
          setorId: 'arte',
          fonte: 'pcp',
          nome: 'Fila de arte',
          valor: 72,
          carga: true,
          porPessoa: { a: 12, b: 60 },
        },
        { id: 'atrasadas', setorId: 'producao', fonte: 'erp', nome: 'Atrasos', valor: 8 },
      ],
    },
    em
  ).setores;
}
const respostas = (q, setores = montar()) => responder(q, setores).resultados;
const detalhe = (q) =>
  respostas(q)
    .map((r) => r.detalhe)
    .join(' ');

test('Valores individuais, inclusive zero, nunca usam o total ou a média da equipe', () => {
  assert.match(detalhe('Quais as vendas da Cris?'), /Cris.*35,00/);
  assert.doesNotMatch(detalhe('Quais as vendas da Cris?'), /175,00/);
  assert.match(detalhe('Vendas do Raul?'), /Raul.*0,00/);
  assert.match(detalhe('Qual a carga da Cris?'), /Cris.*\b2\b/);
  assert.match(detalhe('Qual a carga do Raul?'), /sem dado/i);
  assert.doesNotMatch(detalhe('Qual a carga do Raul?'), /5 itens/);
  assert.deepEqual(respostas('Quais as vendas da Joana?'), []);
  assert.match(detalhe('Quais as vendas do mês?'), /175,00/);
});

test('Dados antigos não se apresentam como medição atual, nem em resposta individual', () => {
  for (const q of ['Quais os indicadores da Arte?', 'Qual a carga de Davi Lopes?', 'Qual a carga na Arte?']) {
    assert.match(detalhe(q), /desatualizad/i);
    assert.doesNotMatch(detalhe(q), /\b(72|60|36)\b/);
  }
});

test('RH e UV restringem o resultado ao setor pedido, inclusive nas competências', () => {
  assert.deepEqual(
    respostas('Quem pode cobrir RH?').map((r) => r.setor),
    ['financeiro']
  );
  assert.deepEqual(
    respostas('Quem pode cobrir UV?').map((r) => r.setor),
    ['laser']
  );
  assert.deepEqual(respostas('Quem sabe revisão no RH?'), []);
  assert.doesNotMatch(detalhe('O que precisa de atenção no RH?'), /Atrasos/);
});

test('Nome ambíguo pede esclarecimento e nome completo seleciona o titular correto', () => {
  const setores = montar();
  const r = responder('Quem substitui Davi?', setores);
  assert.deepEqual(r.resultados, []);
  assert.match(r.vazio, /nome completo|mais de uma pessoa/i);
  assert.match(detalhe('Quem substitui Davi Lopes?'), /Davi Lopes.*Davi Lima/);
  assert.match(detalhe('Quem substitui Davi na Arte?'), /Davi Lopes.*Davi Lima/);
  assert.deepEqual(respostas('Quem substitui Joana?'), []);
});

test('Setores que compartilham uma abreviação exigem o nome completo', () => {
  const setores = montar();
  setores.find((s) => s.id === 'arte').nome = 'Corte e impressão';
  setores.find((s) => s.id === 'pintura').nome = 'Corte e pintura';
  const r = responder('Quem pode cobrir Corte?', setores);
  assert.deepEqual(r.resultados, []);
  assert.match(r.vazio, /nome completo do setor/i);
  assert.deepEqual(
    respostas('Quem pode cobrir Corte e pintura?', setores).map((x) => x.setor),
    ['pintura']
  );
});

test('Cobertura distingue a relação geral dos postos sem substituto disponível', () => {
  assert.match(detalhe('Quem substitui quem?'), /Davi Lopes.*Davi Lima/);
  assert.match(detalhe('Quem está sem substituto na Arte?'), /Alda/);
  assert.doesNotMatch(detalhe('Quem está sem substituto na Arte?'), /Davi Lopes/);
  assert.match(detalhe('Quem está sem substituto na Pintura?'), /Davi Lima.*sem substituto/);
});

test('Vagas abertas não incluem vagas encerradas nem áreas apenas com carga conhecida', () => {
  assert.deepEqual(
    respostas('Há vagas abertas?').map((r) => r.setor),
    ['financeiro']
  );
  assert.match(detalhe('Quantas vagas estão abertas no RH?'), /2/);
  assert.match(detalhe('Quais vagas estão abertas no Comercial?'), /nenhuma vaga/i);
  assert.deepEqual(
    respostas('Onde falta gente?').map((r) => r.setor),
    ['financeiro']
  );
});

test('Competência de pessoa ausente não implica disponibilidade para assumir a tarefa', () => {
  assert.match(detalhe('Quem sabe pintura?'), /Alda.*ausente/i);
  assert.match(detalhe('Quem tem competência em pintura?'), /Alda.*ausente/i);
  assert.match(detalhe('Quais competências faltam na Arte?'), /Pintura.*Alda.*ausente/i);
  const setores = montar();
  setores.find((s) => s.id === 'laser').equipe[0].skills = ['Gravação'];
  assert.deepEqual(
    respostas('Quais competências faltam?', setores).map((r) => r.setor),
    ['arte']
  );
});

test('Explica a ausência de cada indicador sem misturar fontes antigas e dados ainda não integrados', () => {
  const setores = montar();
  setores
    .find((s) => s.id === 'arte')
    .metricas.push(
      { nome: 'Aceite', valor: null, nota: 'Falta evento de aprovação' },
      { nome: 'Conferência', valor: null, nota: 'Falta lista de revisões' }
    );
  const r = respostas('O que falta integrar na Arte?', setores);
  assert.match(r[0].detalhe, /Fila de arte.*desatualizados.*Aceite.*aprovação.*Conferência.*revisões/);
});
