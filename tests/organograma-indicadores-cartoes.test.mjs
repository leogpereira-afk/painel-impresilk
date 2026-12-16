import test from 'node:test';
import assert from 'node:assert/strict';
import { indexarResultados, reais, valorPessoa } from '../src/components/organograma/indicadores-cartoes.mjs';
import { estrutura } from '../src/components/organograma/estrutura.mjs';
import { moverNaLinha } from '../src/components/organograma/linhas.mjs';
import { compactar, recompor } from '../src/components/organograma/persistencia.mjs';
import { equipeDoMapa } from '../supabase/functions/painel-organograma/resultados.mjs';

const fontes = () => ({
  vendasPendentes: 0,
  entregasPendentes: 0,
  pessoas: [
    { id: 'a', vendas: { centavos: 12456, quantidade: 2 }, entregas: { centavos: 900, quantidade: 1 } },
    { id: 'b', vendas: null, entregas: { centavos: 100, quantidade: 1 } },
    { id: 'c', vendas: { centavos: 0, quantidade: 0 }, entregas: { centavos: 0, quantidade: 0 } },
  ],
  setores: [
    { setorId: 'comercial', total: 2, informados: 1, centavos: 440012 },
    { setorId: 'arte', total: 1, informados: 1, centavos: 260000 },
  ],
});
const setores = [
  { id: 'comercial', equipe: [{ rhId: 'b' }, { rhId: 'a' }] },
  { id: 'arte', equipe: [{ rhId: 'c' }] },
];

test('cartões e aba detalhada usam os mesmos valores e não atribuem salários às pessoas', () => {
  const dados = fontes();
  dados.pessoas[0].salario = 888888;
  const { pessoas, totais } = indexarResultados(setores, dados);
  const comercial = totais.get('comercial');
  assert.equal(comercial.salarios, reais(440012));
  assert.equal(comercial.parcial, true);
  assert.equal(comercial.vendas, reais(12456));
  assert.equal(comercial.entregas, reais(1000));
  assert.deepEqual(Object.keys(pessoas.get('a')), ['vendas', 'entregas']);
  assert.equal(pessoas.get('a').vendas.quantidade, 2);
  assert.equal(totais.get('arte').parcial, false);
  assert.equal(totais.get('arte').vendas, reais(0));
  assert.equal(totais.get('arte').entregas, reais(0));
});

test('distingue falta de vínculo, salário ausente, serviço pendente, falha de consulta e zero', () => {
  const dados = fontes();
  dados.setores[1].informados = 0;
  dados.setores[1].centavos = 0;
  dados.pessoas[0].entregas.centavos = null;
  dados.vendasPendentes = null;
  const { totais } = indexarResultados(setores, dados);
  assert.equal(totais.get('arte').salarios, 'Sem valor');
  assert.equal(totais.get('comercial').entregas, 'A conferir');
  assert.equal(totais.get('comercial').vendas, 'Indisponível');
  assert.equal(valorPessoa(null, true, false), 'Sem vínculo');
  assert.equal(valorPessoa(null, false, false), 'Sem registro');
  assert.equal(valorPessoa({ centavos: null }, false, false), 'A conferir');
  assert.equal(valorPessoa({ centavos: 0 }, true, false), reais(0));
  assert.equal(valorPessoa({ centavos: 0 }, true, true), 'Indisponível');
  assert.equal(indexarResultados(setores, null).totais.size, 0);
});

test('a transferência salva muda os totais de ambos os cartões e mantém o rateio e os IDs', () => {
  const quadro = estrutura({
    comercial: [
      ['a', 'Pessoa A'],
      ['b', 'Pessoa B'],
    ],
    arte: [['c', 'Pessoa C']],
  });
  const fichas = quadro.pessoas.map((p, i) => ({ id: p.id, salario: [2000, 3100, 4200][i] }));
  for (const p of quadro.pessoas) p.rhId = p.id;
  const medir = (estado) => {
    const doc = compactar(estado);
    const { setores } = equipeDoMapa(doc, fichas);
    const { estado: salvo } = recompor(quadro, doc);
    const cartoes = salvo.setores.map((s) => ({
      id: s.id,
      equipe: salvo.pessoas.filter((p) => p.setorId === s.id),
    }));
    const { totais, pessoas } = indexarResultados(cartoes, { ...fontes(), setores });
    assert.equal(pessoas.get('a').entregas.centavos, 900);
    assert.doesNotMatch(JSON.stringify(doc), /centavos|salarios|entregas/);
    return ['comercial', 'arte'].map((id) => {
      const s = totais.get(id);
      return [s.salarios, s.vendas, s.entregas];
    });
  };
  assert.deepEqual(medir(quadro), [
    [reais(510000), reais(12456), reais(1000)],
    [reais(420000), reais(0), reais(0)],
  ]);
  assert.deepEqual(medir(moverNaLinha(quadro, 'a', 'arte', '', '2025-01-01T00:00:00Z')), [
    [reais(310000), '—', reais(100)],
    [reais(620000), reais(12456), reais(900)],
  ]);
});
