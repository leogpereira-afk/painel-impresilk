import test from 'node:test';
import assert from 'node:assert/strict';
import { vendasDoMes } from '../supabase/functions/painel-organograma/vendas.mjs';

const mes = '2024-02';
const pessoas = [
  { id: 'rh-a', idPessoa: '000011' },
  { id: 'rh-b', idPessoa: '000022' },
  { id: 'rh-c', idPessoa: '000033', vinculo: 'v3' },
  { id: 'rh-d', idPessoa: '000044' },
];
const os = (id, dados = {}) => ({
  id,
  valor: '12.34',
  data: '2024-01-15',
  dataAprovacao: '2024-02-29',
  tipo: 'NORMAL',
  empresaNome: 'Impresilk',
  vendedor: 'Código A',
  valorConfirmado: true,
  ...dados,
});
const historia = (id, dados = {}) => ({
  id,
  valor: 15,
  vendedor: 'Código A',
  atualizado_em: '2024-03-01T12:00:00Z',
  comercial: { tipo: 'normal', empresaNome: 'Universo', dataAprovacao: '2024-02-12', ...dados },
});

// A mesma fronteira da consulta real, sem credenciais, rede ou cadastros.
function simular() {
  const fontes = {
    comercial_catalogo: {
      completo: true,
      vendedores: [
        { id: 'v1', nome: 'Código A' },
        { id: 'v2', nome: 'Código B' },
        { id: 'v3', nome: 'Código C' },
      ],
    },
    comercial_carga_status: {
      janelas: {
        ordens_aprovacao: [
          { desde: '2024-01-01', ate: '2024-02-28', concluidaEm: '2024-03-01' },
          { desde: '2024-02-29', ate: '2024-03-31', concluidaEm: '2024-04-01' },
        ],
      },
    },
    ordens: { valor: [] },
    painel_registros: null,
    painel_ordens: [],
    acesso_papel: [
      { vendedor_id: 'Codigo A', conta: { colaborador_id: 'rh-a', id_pessoa: '000011', usuario: 'u1' } },
      { vendedor_id: 'v2', conta: { colaborador_id: 'rh-b', id_pessoa: '000022', usuario: 'u2' } },
    ],
  };
  function from(tabela) {
    assert.ok(['painel_registros', 'painel_cache', 'painel_ordens', 'acesso_papel'].includes(tabela));
    const filtros = {};
    let linhas = fontes[tabela];
    const ler = (data) => (tabela === fontes.falha ? { error: Error('Falha') } : { data });
    return {
      select(campos) {
        assert.doesNotMatch(campos, /\*|cliente|itens|salario|foto|cpf|cnpj|email/i);
        return this;
      },
      eq(k, v) {
        filtros[k] = v;
        return this;
      },
      in(k, ids) {
        assert.equal(k, 'id');
        return ler(linhas.filter((o) => ids.includes(String(o.id))));
      },
      gte(k, v) {
        assert.equal(k, 'comercial->>dataAprovacao');
        linhas = linhas.filter((o) => o.comercial.dataAprovacao >= v);
        return this;
      },
      lt(k, v) {
        assert.equal(k, 'comercial->>dataAprovacao');
        linhas = linhas.filter((o) => o.comercial.dataAprovacao < v);
        return this;
      },
      order(k) {
        assert.equal(k, tabela === 'acesso_papel' ? 'conta_id' : 'id');
        return this;
      },
      range(i, j) {
        if (tabela === 'acesso_papel')
          assert.deepEqual(filtros, { sistema: 'painel', ativo: true, 'conta.ativo': true });
        return ler(linhas.slice(i, j + 1));
      },
      single() {
        return ler(fontes[filtros.chave]);
      },
      maybeSingle() {
        assert.deepEqual(filtros, { colecao: 'comercial_config', id: 'regras' });
        return ler(fontes.painel_registros);
      },
    };
  }
  return { fontes, consultar: (lista = pessoas) => vendasDoMes({ from }, mes, lista) };
}

test('soma o líquido por aprovação uma vez, conserva zero vinculado e separa valor inválido de vínculo ausente', async () => {
  const { fontes, consultar } = simular();
  fontes.ordens.valor = [
    os('1'),
    os('2', { vendedor: 'Código B', valor: '7.90' }),
    os('3', { vendedorErpId: 'v3', valor: 0.01 }),
    os('4', { cancelada: true }),
    os('5', { tipo: 'cortesia' }),
    os('6', { dataAprovacao: null }),
    os('7', { dataAprovacao: '2024-02-30' }),
    os('8', { dataAprovacao: '2024-03-01' }),
    os('9', { valor: -1 }),
    os('10', { valorConfirmado: false }),
    os('11', { valor: 0, valorBruto: 4, desconto: 5 }),
    os('12', { vendedor: 'Sem vínculo' }),
    os('13', { empresaNome: 'Outra empresa' }),
    os('14', { dataAprovacao: '2024-02-01T09:00:00Z', valor: 0.02 }),
  ];
  fontes.painel_ordens = [historia(1), historia(2, { cancelada: true })];
  const r = await consultar();
  assert.deepEqual(
    r.porPessoa,
    new Map([
      ['rh-a', { quantidade: 2, centavos: 1502 }],
      ['rh-b', { quantidade: 0, centavos: 0 }],
      ['rh-c', { quantidade: 1, centavos: 1 }],
    ])
  );
  assert.equal(r.pendentes, 1);
  assert.equal(r.inconsistentes, 3);
});

test('traz páginas seguintes e respeita mudança de aprovação ou confirmação mais recente da O.S.', async () => {
  const { fontes, consultar } = simular();
  fontes.painel_ordens = Array.from({ length: 502 }, (_, i) => historia(String(i)));
  fontes.painel_ordens.push(historia('movida', { dataAprovacao: '2024-01-29' }));
  fontes.ordens.valor = [os('movida'), os('1', { cancelada: true, atualizado_em: '2024-03-03T12:00:00Z' })];
  const r = await consultar();
  assert.deepEqual(r.porPessoa.get('rh-a'), { quantidade: 501, centavos: 751500 });
});

test('configuração pelo login e vínculo de seis dígitos são explícitos, divergências de identidade ficam pendentes', async () => {
  const { fontes, consultar } = simular();
  fontes.painel_registros = { vinculos: { u2: 'v1' } };
  fontes.acesso_papel[0].conta.id_pessoa = '000022';
  fontes.acesso_papel.push({ vendedor_id: 'v2', conta: { id_pessoa: '000044' } });
  fontes.ordens.valor = [os('a'), os('b', { vendedor: 'Código B' })];
  const r = await consultar();
  assert.equal(r.porPessoa.has('rh-a'), false);
  assert.equal(r.porPessoa.get('rh-b').quantidade, 1);
  assert.equal(r.porPessoa.get('rh-d').quantidade, 1);
  const duplicado = await consultar([...pessoas, { id: 'rh-e', idPessoa: '000044' }]);
  assert.equal(duplicado.pendentes, 1);
});

test('nomes pessoais, rótulos ambíguos e vínculos disputados não atribuem vendas', async () => {
  const { fontes, consultar } = simular();
  fontes.comercial_catalogo.vendedores.push({ id: 'v4', nome: 'Código B' });
  fontes.acesso_papel.push({ vendedor_id: 'v1', conta: { colaborador_id: 'rh-d' } });
  fontes.ordens.valor = [
    os('1'),
    os('2', { vendedor: 'Código B' }),
    os('3', { vendedorErpId: 'v2' }),
    os('4', { vendedorErpId: 'obsoleto' }),
  ];
  const r = await consultar();
  assert.equal(r.pendentes, 3);
  assert.deepEqual(r.porPessoa.get('rh-b'), { quantidade: 1, centavos: 1234 });
  assert.equal(r.porPessoa.has('rh-a'), false);
  assert.equal(r.porPessoa.has('rh-d'), false);
  fontes.acesso_papel = [];
  const semVinculo = await consultar([{ id: 'rh-a', nome: 'Código A' }]);
  assert.equal(semVinculo.pendentes, 4);
  assert.equal(semVinculo.porPessoa.size, 0);
});

test('não declara vendas zeradas quando o histórico, os vínculos ou a cobertura estão incompletos', async () => {
  for (const falha of ['painel_cache', 'painel_ordens', 'acesso_papel', 'painel_registros']) {
    const { fontes, consultar } = simular();
    fontes.falha = falha;
    await assert.rejects(consultar(), /incompleta/);
  }
  const { fontes, consultar } = simular();
  fontes.comercial_carga_status.janelas.ordens_aprovacao.pop();
  await assert.rejects(consultar(), /incompleta/);
  await assert.rejects(vendasDoMes({}, '2024-13', pessoas), /incompleta/);
});

test('preserva o bruto da fonte mais nova, identifica empresa ausente e ignora empresa fora do escopo', async () => {
  const { fontes, consultar } = simular();
  fontes.ordens.valor = [
    os('1', { valorBruto: 1 }),
    os('2', { empresaNome: '' }),
    os('3', { empresaNome: 'Outro grupo' }),
  ];
  fontes.painel_ordens = [{ ...historia('1'), bruto: 20, desconto: 5 }];
  const r = await consultar();
  assert.deepEqual(r.porPessoa.get('rh-a'), { quantidade: 1, centavos: 1500 });
  assert.equal(r.inconsistentes, 1);
  assert.equal(r.pendentes, 0);
});
