import test from 'node:test';
import assert from 'node:assert/strict';
import { atenderOrganograma } from '../supabase/functions/painel-organograma/consulta.mjs';
import { gravarGestor } from '../supabase/functions/painel-organograma/gestor.mjs';
import { resultadosDoMes } from '../supabase/functions/painel-organograma/resultados.mjs';
import { gestoresDisponiveis } from '../src/components/organograma/cadastro.mjs';

const sessao = { sub: 'login', exp: Date.now() / 1000 + 300, master: true };
const troca = {
  action: 'alterarGestor',
  pessoaId: 'alvo',
  anterior: 'antigo',
  gestorId: 'novo',
  versao: 3,
  versaoRH: 0,
};
const mes = { action: 'resultados', mes: '2025-04', versao: 3 };
const documento = {
  setores: [
    { id: 's', ativo: true },
    { id: 't', ativo: false },
  ],
  pessoas: ['a', 'b', 'c', 'd'].map((id) => ({ id, setorId: id === 'd' ? 't' : 's' })),
  fora: ['c'],
};
async function pedir(body, deps = {}) {
  const req = new Request('https://example.invalid/', { method: 'POST', body: JSON.stringify(body) });
  const resposta = await atenderOrganograma(req, {
    autenticar: () => sessao,
    revogado: () => false,
    administrador: () => 'autor',
    carregar: () => ({ pessoas: [{ id: 'alvo' }] }),
    lerMapa: () => ({ documento, versao: 3, salvoEm: '2025-04-01T14:00:00Z' }),
    ...deps,
  });
  assert.match(resposta.headers.get('Cache-Control'), /no-store/);
  return { status: resposta.status, valor: await resposta.json() };
}

test('acesso à chefia e aos resultados exige sessão da Direção, não revogada e com administração do RH', async () => {
  for (const body of [troca, mes]) {
    for (const [status, deps] of [
      [401, { autenticar: () => null }],
      [401, { revogado: () => true }],
      [403, { autenticar: () => ({ ...sessao, master: 'true' }) }],
      [403, { administrador: () => null }],
      [
        503,
        {
          administrador: () => {
            throw Error('interno');
          },
        },
      ],
    ]) {
      let chamado = false;
      const marcar = () => {
        chamado = true;
      };
      const r = await pedir(body, { ...deps, alterarGestor: marcar, resultados: marcar });
      assert.equal(r.status, status);
      assert.equal(chamado, false);
      assert.doesNotMatch(JSON.stringify(r.valor), /interno/);
    }
  }
});
test('a consulta comum continua em modo restrito quando falha a leitura do perfil adicional', async () => {
  const r = await pedir(
    { action: 'consultar' },
    {
      administrador: () => {
        throw Error();
      },
    }
  );
  assert.equal(r.status, 200);
  assert.equal(r.valor.podeGerirRH, false);
  assert.equal(r.valor.acessoRHIndisponivel, true);
});
test('troca envia só os campos previstos à função do RH e confirma revisão nova, inclusive para remoção', async () => {
  for (const gestorId of ['novo', null]) {
    let chamada;
    const sb = {
      rpc: (nome, args) => {
        chamada = { nome, args };
        return { data: { status: 200, pessoaId: 'alvo', gestorId, versaoRH: 1, registro: 'privado' } };
      },
    };
    const r = await pedir(
      { ...troca, gestorId },
      { alterarGestor: (p, autor) => gravarGestor(sb, p, autor) }
    );
    assert.deepEqual(chamada, {
      nome: 'painel_organograma_gestor',
      args: {
        p_pessoa: 'alvo',
        p_gestor: gestorId,
        p_anterior: 'antigo',
        p_versao: 3,
        p_versao_rh: 0,
        p_autor: 'autor',
      },
    });
    assert.deepEqual(r, { status: 200, valor: { pessoaId: 'alvo', gestorId, versaoRH: 1 } });
  }
});
test('rejeita campos alheios, autor forjado, autoatribuição, meses inválidos e composição salarial forjada', async () => {
  for (const body of [
    { ...troca, autor: 'x' },
    { ...troca, gestorId: 'alvo' },
    { ...troca, gestorId: 'antigo' },
    { ...troca, versaoRH: -1 },
    { ...mes, mes: '2025-13' },
    { ...mes, pessoas: ['a'] },
    { ...mes, versao: 0 },
  ])
    assert.equal((await pedir(body)).status, 400);
  for (const status of [409, 422, 200]) {
    const r = await pedir(troca, {
      alterarGestor: () => ({ status, registro: 'privado', pessoaId: 'alvo', gestorId: 'novo', versaoRH: 0 }),
    });
    assert.equal(r.status, status === 200 ? 503 : status);
    assert.doesNotMatch(JSON.stringify(r.valor), /privado/);
  }
  assert.equal((await pedir({ ...mes, versao: 1 })).status, 409);
});
test('usa apenas setores salvos e ativos, exclui inativos, marca salário parcial e distingue fonte ausente de zero', async () => {
  const fichas = ['a', 'b', 'c', 'd', 'e'].map((id, i) => ({
    id,
    idPessoa: '12345' + i,
    salario: i === 1 ? '0' : '1300.51',
  }));
  const consulta = {
    select() {
      return this;
    },
    eq() {
      return this;
    },
    or() {
      return this;
    },
    order() {
      return this;
    },
    range() {
      return { data: fichas };
    },
  };
  const sb = {
    from(t) {
      if (t !== 'registros') throw Error('offline');
      return consulta;
    },
  };
  const r = await pedir(mes, { resultados: (m, d) => resultadosDoMes(sb, m, d) });
  assert.deepEqual(r, {
    status: 200,
    valor: {
      mes: mes.mes,
      semSetor: 2,
      setores: [{ setorId: 's', centavos: 130051, informados: 1, total: 2 }],
      pessoas: ['a', 'b'].map((id) => ({ id, vendas: null, entregas: null })),
      vendasPendentes: null,
      entregasPendentes: null,
      inconsistentes: null,
    },
  });
});
test('opções de gestor excluem subordinados indiretos, ciclos preexistentes e inativos', () => {
  const pessoas = [null, 0, 1, null, 5, 4, null].map((gestor, uid) => ({ uid, gestor, id: 'p' + uid }));
  assert.deepEqual(
    gestoresDisponiveis(pessoas, 'p0', new Set(['p3'])).map((p) => p.id),
    ['p6']
  );
});
