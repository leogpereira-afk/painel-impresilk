import test from 'node:test';
import assert from 'node:assert/strict';
import { entregasDoMes } from '../supabase/functions/painel-organograma/entregas.mjs';

const pessoas = [
  { id: 'a', idPessoa: '111111' },
  { id: 'b', idPessoa: '222222' },
  { id: 'c', idPessoa: null },
];
const grupo = (a = 6000, b = 4000) => ({
  cota: 10000,
  liderId: '111111',
  membros: [
    { pessoaId: '111111', papel: 'lider', cota: a },
    { pessoaId: '222222', papel: 'ajudante', cota: b },
  ],
});
const inteira = (id, extras = {}) => ({
  id,
  numero: id,
  fim: '2026-12-12',
  valor: '1.000,50',
  grupos: [grupo()],
  equipe: ['111111', '222222'],
  ...extras,
});
const mes = '2026-12';

// Resultados já projetados. As verificações do filtro e das colunas impedem
// consultas indiscriminadas ao PCP e à base comercial.
function banco({ os = [], selos = [], erp = [], auto = [], mudou = [], falha = false } = {}) {
  const chamadas = [];
  return {
    chamadas,
    from(tabela) {
      assert.ok(['pcp_registros', 'painel_ordens'].includes(tabela));
      const q = { tabela };
      chamadas.push(q);
      return {
        select(campos) {
          assert.doesNotMatch(campos, /\*|cliente|nome|salario|foto|finalizadoPor|\bregistro(,|$)/i);
          q.campos = campos;
          return this;
        },
        eq(k, v) {
          q[k] = v;
          return this;
        },
        or(v) {
          q.or = v;
          return this;
        },
        ilike(k, v) {
          assert.equal(k, 'registro->>finalizadoPor');
          assert.equal(v, 'Mubisys%');
          q.auto = true;
          return this;
        },
        filter(k, op, v) {
          assert.equal(k, 'registro->erpAlteracoes');
          assert.equal(op, 'cs');
          assert.deepEqual(JSON.parse(v), [{ campos: [{ campo: 'valorTotal' }] }]);
          q.mudou = true;
          return this;
        },
        in(k, ids) {
          q.ids = ids;
          q.k = k;
          return this;
        },
        order(k) {
          q.ordem = k;
          return this;
        },
        range(de, ate) {
          if (falha) return { data: null, error: { message: 'detalhes privados' } };
          let linhas;
          if (tabela === 'painel_ordens') {
            assert.equal(q.campos, 'numero,valor');
            assert.equal(q.k, 'numero');
            linhas = erp;
          } else {
            assert.equal(q.apagado, false);
            if (q.colecao === 'performance_fechamentos') linhas = selos;
            else {
              assert.equal(q.colecao, 'os');
              assert.ok(q.or || q.ids);
              linhas = q.auto ? auto : q.mudou ? mudou : os;
            }
          }
          if (q.ids) linhas = linhas.filter((r) => q.ids.includes(r[q.k]));
          return { data: linhas.slice(de, ate + 1), error: null };
        },
      };
    },
  };
}

test('selo mensal usa última revisão, centavos oficiais, perda sem pontos e nenhuma O.S. viva', async () => {
  const r = {
    id: 'os1',
    dia: '2026-12-10',
    confirmado: true,
    valor: 10.01,
    membros: [
      { chave: '222222', percentual: 50 },
      { chave: '111111', percentual: 50 },
    ],
  };
  const f = { id: 'f1', de: '2026-12-01', ate: '2026-12-31', revisao: '1', registros: [r] };
  const sb = banco({
    os: [inteira('viva')],
    selos: [
      { ...f, id: 'f2', revisao: '10', registros: [r, { ...r, id: 'os2', perda: 'retrabalho_instalacao' }] },
      { ...f, revisao: '9', registros: [{ ...r, valor: 999 }] },
    ],
  });
  const { porPessoa, pendentes } = await entregasDoMes(sb, mes, pessoas);
  assert.deepEqual(porPessoa.get('a'), { quantidade: 2, centavos: 501 });
  assert.deepEqual(porPessoa.get('b'), { quantidade: 2, centavos: 500 });
  assert.equal(porPessoa.has('c'), false);
  assert.equal(pendentes, 0);
  assert.ok(sb.chamadas.every((q) => q.colecao === 'performance_fechamentos'));
});

test('mês aberto filtra no banco e em Brasília, exclui internas, baixas administrativas e duplas contagens', async () => {
  const sb = banco({
    os: [
      inteira('ok', { fim: '2027-01-01T02:59:00Z' }),
      inteira('anterior', { fim: '2026-12-01T01:00:00Z' }),
      inteira('seguinte', { fim: '2027-01-01T03:00:00Z' }),
      inteira('anterior-lancada', { lancada: '2026-11-30' }),
      inteira('interna', { tipo: 'interno' }),
      inteira('cancelada', { cancelada: true }),
      inteira('auto'),
      inteira('auto2', { baixa: '2026-12-12' }),
      inteira('auto3', { baixa: '2026-12-12', statusERP: 'cancelada', lancada: '2026-12-10' }),
      inteira('semfim', { fim: null, lancada: '2026-12-12' }),
      inteira('retirada', { classificacao: 'retirada' }),
      inteira('adm', { classificacao: 'baixa_administrativa' }),
      inteira('reaberta'),
    ],
    auto: [{ id: 'auto' }],
    selos: [{ id: 'f', de: '2026-11-01', ate: '2026-11-30', inteiras: [{ id: 'reaberta' }] }],
  });
  const { porPessoa, pendentes } = await entregasDoMes(sb, mes, pessoas);
  assert.deepEqual(porPessoa.get('a'), { quantidade: 1, centavos: 60030 });
  assert.deepEqual(porPessoa.get('b'), { quantidade: 1, centavos: 40020 });
  assert.equal(pendentes, 0);
  const filtro = sb.chamadas.find((q) => q.colecao === 'os').or;
  assert.match(filtro, /finalizadaEm.gte.2026-12-01/);
  assert.match(filtro, /data.lt.2027-01-02/);
  assert.match(filtro, /conferenciasEntrega.like.\*2026-12-/);
});

test('líquido único ERP, alteração preservada no PCP, equipe com 0% e retrabalho', async () => {
  const sb = banco({
    os: [
      inteira('ok'),
      inteira('mudou', { valor: 7, grupos: [grupo(10000, 0)] }),
      inteira('perda', { retrabalho: true, etapaOrigem: 'Instalação' }),
    ],
    mudou: [{ id: 'mudou' }],
    erp: [
      { numero: 'ok', valor: 25 },
      { numero: 'mudou', valor: 90 },
    ],
  });
  const { porPessoa, pendentes } = await entregasDoMes(sb, mes, pessoas);
  assert.deepEqual(porPessoa.get('a'), { quantidade: 3, centavos: 2200 });
  assert.deepEqual(porPessoa.get('b'), { quantidade: 2, centavos: 1000 });
  assert.equal(pendentes, 0);
});

test('sem valor ou rateio confirmado conta participação por ID e sinaliza total indisponível', async () => {
  const sb = banco({
    os: [
      inteira('ja'),
      inteira('r1', { grupos: [] }),
      inteira('r2', { desatualizada: true }),
      inteira('r3', { conferirRH: true }),
      inteira('r4', { valor: null }),
      inteira('r5', { grupos: [grupo(6000, 3000)] }),
      inteira('r6', { equipe: ['111111'] }),
      inteira('r7', { equipe: ['apelido'], grupos: [] }),
      inteira('r8'),
    ],
    erp: [
      { numero: 'r8', valor: 80 },
      { numero: 'r8', valor: 50 },
    ],
  });
  const { porPessoa, pendentes } = await entregasDoMes(sb, mes, pessoas);
  assert.deepEqual(porPessoa.get('a'), { quantidade: 8, centavos: null });
  assert.deepEqual(porPessoa.get('b'), { quantidade: 7, centavos: null });
  assert.equal(pendentes, 8);
});

test('ID duplicado no RH não recebe entrega nem altera a cota de quem tem vínculo único', async () => {
  const sb = banco({ os: [inteira('ok')] });
  const { porPessoa, pendentes } = await entregasDoMes(sb, mes, [
    ...pessoas,
    { id: 'd', idPessoa: '222222' },
  ]);
  assert.deepEqual([...porPessoa], [['a', { quantidade: 1, centavos: 60030 }]]);
  assert.equal(pendentes, 1);
});

test('conferência por item usa apenas a parcela do mês, mesmo no cancelamento de saldo', async () => {
  const itens = [
    { uid: 'i', qtde: 3, subtotal: 75 },
    { uid: 'j', qtde: 1, subtotal: 25 },
  ];
  const conf = (id, dia, qtde) => ({
    id,
    dia,
    alocacao: { grupos: [grupo(5000, 5000)] },
    itens: [{ chave: 'uid:i', identidade: '["","","","3",""]', qtde }],
  });
  const os = inteira('parcial', {
    valor: 100.01,
    itens,
    fim: null,
    cancelada: true,
    conferencias: [conf('d2', '2026-12-01', 2), conf('d1', '2026-11-30', 1), conf('d3', '2027-01-01', 1)],
  });
  const { porPessoa, pendentes } = await entregasDoMes(banco({ os: [os] }), mes, pessoas);
  assert.deepEqual(porPessoa.get('a'), { quantidade: 1, centavos: 2501 });
  assert.deepEqual(porPessoa.get('b'), { quantidade: 1, centavos: 2500 });
  assert.equal(pendentes, 0);
  const invalida = await entregasDoMes(banco({ os: [{ ...os, itens: [] }] }), mes, pessoas);
  assert.equal(invalida.pendentes, 1);
  assert.equal(invalida.porPessoa.get('a').quantidade, 0);
});

test('paginação, erro de fonte e mês inválido não viram resultados parciais silenciosos', async () => {
  const sb = banco({ os: Array.from({ length: 201 }, (_, i) => inteira(String(i), { valor: 1 })) });
  const { porPessoa } = await entregasDoMes(sb, mes, pessoas);
  assert.deepEqual(porPessoa.get('a'), { quantidade: 201, centavos: 12060 });
  await assert.rejects(entregasDoMes(banco({ falha: true }), mes, pessoas), /Falha ao consultar entregas/);
  await assert.rejects(entregasDoMes(sb, '2026-12,or', pessoas), /Mês inválido/);
});

test('participação fora do RH não transfere sua parte nem expõe os dados do fechamento', async () => {
  const registro = {
    id: 's1',
    dia: '2026-12-01',
    valor: 300,
    confirmado: true,
    membros: [
      { chave: '111111', percentual: 60 },
      { chave: '999999', percentual: 40 },
    ],
  };
  const selo = {
    id: 'f',
    de: '2026-12-01',
    ate: '2026-12-31',
    revisao: '1',
    registros: [
      registro,
      { ...registro, id: 's2', valor: null, membros: [{ chave: '222222', percentual: 100 }] },
    ],
  };
  const { porPessoa, pendentes } = await entregasDoMes(banco({ selos: [selo] }), mes, pessoas);
  assert.deepEqual(
    [...porPessoa],
    [
      ['a', { quantidade: 1, centavos: 18000 }],
      ['b', { quantidade: 1, centavos: null }],
    ]
  );
  assert.equal(pendentes, 2);
});

test('confirma a cota final de duas equipes antes de ratear o líquido', async () => {
  const os = inteira('os1', {
    valor: 100,
    equipe: ['111111', '222222', '333333'],
    grupos: [
      { ...grupo(5000, 5000), cota: 3333 },
      { liderId: '333333', cota: 6667, membros: [{ pessoaId: '333333', papel: 'lider', cota: 10000 }] },
    ],
  });
  const { porPessoa, pendentes } = await entregasDoMes(banco({ os: [os] }), mes, [
    ...pessoas,
    { id: 'd', idPessoa: '333333' },
  ]);
  assert.deepEqual(
    [...porPessoa],
    [
      ['a', { quantidade: 1, centavos: 1667 }],
      ['b', { quantidade: 1, centavos: 1666 }],
      ['d', { quantidade: 1, centavos: 6667 }],
    ]
  );
  assert.equal(pendentes, 0);
});
