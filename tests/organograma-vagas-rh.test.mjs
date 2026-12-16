import test from 'node:test';
import assert from 'node:assert/strict';
import { atenderOrganograma } from '../supabase/functions/painel-organograma/consulta.mjs';
import { vagasDoRH } from '../supabase/functions/painel-organograma/vagas.mjs';
import { conferirMapa } from '../supabase/functions/painel-organograma/modelo.mjs';
import { organogramaRemoto } from '../src/components/organograma/supabase.mjs';

const vaga = { titulo: 'Operador', areaId: 'a', status: 'Aberta', quantidade: '3', empresa: 'Impresilk' };
const publicada = { titulo: 'Operador', area: 'Produção', status: 'Aberta', quantidade: 3 };

// Simula o recorte e a paginação do PostgREST, conferindo os filtros em cada pedido.
function banco(vagas, areas = [{ id: 'a', nome: 'Produção' }], falhar = () => false) {
  return {
    from(tabela) {
      assert.equal(tabela, 'registros');
      const filtros = {};
      let campos, ordem, situacoes, empresas;
      return {
        select(projecao) {
          campos = projecao;
          return this;
        },
        eq(chave, valor) {
          filtros[chave] = valor;
          return this;
        },
        in(chave, valores) {
          assert.equal(chave, 'registro->>status');
          situacoes = valores;
          return this;
        },
        or(filtro) {
          empresas = filtro;
          return this;
        },
        order(chave) {
          ordem = chave;
          return this;
        },
        range(inicio, fim) {
          const { colecao, apagado } = filtros;
          assert.ok(['vagas', 'areas'].includes(colecao));
          assert.equal(apagado, false);
          assert.equal(ordem, 'id');
          const chaves =
            colecao === 'areas' ? ['nome'] : ['titulo', 'areaId', 'status', 'quantidade', 'empresa'];
          const esperados = chaves.map((k) => k + ':registro->>' + k);
          if (colecao === 'areas') esperados.push('id');
          assert.deepEqual(new Set(campos.split(',')), new Set(esperados));
          let linhas = areas;
          if (colecao === 'vagas') {
            assert.deepEqual(new Set(situacoes), new Set(['Aberta', 'Em triagem']));
            assert.deepEqual(
              new Set(empresas.split(',')),
              new Set([
                'registro->>empresa.eq.Impresilk',
                'registro->>empresa.is.null',
                'registro->>empresa.eq.""',
              ])
            );
            linhas = vagas.filter(
              (v) => situacoes.includes(v.status) && (!v.empresa || v.empresa === 'Impresilk')
            );
          } else {
            assert.equal(empresas, undefined);
            assert.equal(situacoes, undefined);
          }
          if (falhar(colecao, inicio)) return { error: Error('detalhe privado') };
          return { data: linhas.filter((v) => !v.apagado).slice(inicio, fim + 1) };
        },
      };
    },
  };
}

test('vagas do RH incluem abertas e em triagem, somente da empresa ou sem empresa e sem campos privados', async () => {
  const lista = await vagasDoRH(
    banco([
      { ...vaga, id: 'privado', salario: 99, candidatos: ['privado'] },
      { ...vaga, empresa: '', titulo: 'Arte', status: 'Em triagem', quantidade: null, areaId: 'ausente' },
      { ...vaga, empresa: null, titulo: 'Apoio', quantidade: undefined },
      { ...vaga, status: 'Encerrada' },
      { ...vaga, status: 'Pausada' },
      { ...vaga, empresa: 'Outra empresa' },
      { ...vaga, apagado: true },
    ])
  );
  assert.deepEqual(lista, [
    { ...publicada, titulo: 'Apoio', quantidade: 1 },
    publicada,
    { titulo: 'Arte', area: 'Área não informada', status: 'Em triagem', quantidade: 1 },
  ]);
});

test('lê todas as páginas de áreas e vagas e não entrega uma lista parcial se uma página falhar', async () => {
  const areas = Array.from({ length: 1001 }, (_, i) => ({ id: 'a' + i, nome: 'Área ' + i }));
  const vagas = areas.map((a, i) => ({ ...vaga, titulo: 'Cargo ' + i, areaId: a.id, quantidade: 2 }));
  const lista = await vagasDoRH(banco(vagas, areas));
  assert.equal(lista.length, 1001);
  assert.equal(new Set(lista.map((v) => v.titulo)).size, 1001);
  assert.equal(lista.find((v) => v.titulo === 'Cargo 1000').area, 'Área 1000');
  assert.equal(
    lista.reduce((n, v) => n + v.quantidade, 0),
    2002
  );
  for (const colecao of ['areas', 'vagas']) {
    await assert.rejects(vagasDoRH(banco(vagas, areas, (c, inicio) => colecao === c && inicio > 0)));
  }
});

test('zero, fração, número negativo e valor inválido não viram uma vaga ou uma lista vazia', async () => {
  assert.deepEqual(await vagasDoRH(banco([])), []);
  for (const quantidade of [0, '0', -1, '1.5', '2 pessoas', '9007199254740992']) {
    await assert.rejects(vagasDoRH(banco([vaga, { ...vaga, quantidade }])));
  }
});

const sessao = { sub: 'teste', master: true, exp: Date.now() / 1000 + 600 };
function enviar(opcoes, deps) {
  return atenderOrganograma(new Request('https://teste.invalid/organograma', opcoes), {
    autenticar: () => sessao,
    revogado: () => false,
    administrador: () => 'autor',
    carregar: () => ({
      pessoas: [{ id: 'a', nome: 'Pessoa A', area: 'Gestão', setor: 'Comercial', cargo: 'Apoio' }],
      areas: ['Gestão'],
      data: 'hoje',
    }),
    lerMapa: () => null,
    ...deps,
  });
}
const consultar = (deps) => enviar({ method: 'POST', body: JSON.stringify({ action: 'consultar' }) }, deps);

test('vagas exigem Direção e administração do RH e nem são consultadas se a autorização falhar', async () => {
  let leituras = 0;
  const vagasRH = () => {
    leituras++;
    return [publicada];
  };
  for (const [status, deps] of [
    [401, { revogado: () => true }],
    [403, { autenticar: () => ({ ...sessao, master: false }) }],
    [200, { administrador: () => null }],
    [200, { administrador: undefined }],
    [
      200,
      {
        administrador: () => {
          throw Error('indisponível');
        },
      },
    ],
  ]) {
    const res = await consultar({ ...deps, vagasRH });
    assert.equal(res.status, status);
    assert.equal(Object.hasOwn(await res.json(), 'vagasRH'), false);
  }
  assert.equal(leituras, 0);
});

test('falha no RH informa indisponibilidade e preserva o quadro, lista vazia confirma ausência de vagas', async () => {
  for (const [vagasRH, esperado] of [
    [() => vagasDoRH(banco([])), []],
    [() => vagasDoRH(banco([vaga], [], () => true)), null],
    [() => vagasDoRH(banco([{ ...vaga, quantidade: 'inválida' }])), null],
  ]) {
    const res = await consultar({ vagasRH });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('Cache-Control'), /no-store/);
    const body = await res.json();
    assert.equal(body.podeGerirRH, true);
    assert.equal(body.pessoas.length, 1);
    assert.deepEqual(body.vagasRH, esperado);
    assert.doesNotMatch(JSON.stringify(body), /detalhe privado/);
  }
});

test('vagas do RH ficam fora do mapa e não são consultadas durante a gravação ou a leitura de resultados', async () => {
  let salvo = null,
    consultas = 0;
  const deps = {
    conferirMapa,
    lerMapa: () => salvo,
    gravarMapa: (anterior, documento) => {
      salvo = { versao: anterior + 1, documento, salvoEm: '2025-04-01T14:00:00Z' };
      return salvo;
    },
    vagasRH: () => {
      consultas++;
      return vagasDoRH(banco([vaga]));
    },
    resultados: () => ({ mes: '2025-04', pessoas: [], setores: [] }),
  };
  const remoto = organogramaRemoto((opcoes) => enviar(opcoes, deps), 'teste', { getItem: () => null });
  const base = await remoto.consultar();
  assert.deepEqual(base.vagasRH, [publicada]);
  assert.deepEqual(base.estado.vagas, []);
  base.estado.vagas.push({
    id: 'vaga-interna',
    setorId: 'comercial',
    cargo: 'Assistente',
    quantidade: 2,
    urgencia: 'Alta',
    motivo: 'Ampliação',
    aberta: true,
  });
  await remoto.salvar(base.estado, base.versao);
  assert.deepEqual(salvo.documento.vagas, base.estado.vagas);
  assert.doesNotMatch(JSON.stringify(salvo.documento), /vagasRH|Operador/);
  const resultados = await remoto.resultados('2025-04', salvo.versao, new AbortController().signal);
  assert.equal(Object.hasOwn(resultados, 'vagasRH'), false);
  assert.equal(consultas, 1);
  const recarga = await remoto.consultar();
  assert.equal(consultas, 2);
  assert.deepEqual(recarga.estado.vagas, base.estado.vagas);
  assert.deepEqual(recarga.vagasRH, [publicada]);
});

test('atualizar após uma falha ou perda de permissão não reapresenta as vagas anteriores', async () => {
  const deps = { vagasRH: () => [publicada] };
  const remoto = organogramaRemoto((opcoes) => enviar(opcoes, deps), 'teste', { getItem: () => null });
  assert.deepEqual((await remoto.consultar()).vagasRH, [publicada]);
  deps.vagasRH = () => {
    throw Error('temporário');
  };
  assert.equal((await remoto.consultar()).vagasRH, null);
  deps.vagasRH = () => [];
  assert.deepEqual((await remoto.consultar()).vagasRH, []);
  deps.administrador = () => null;
  assert.equal(Object.hasOwn(await remoto.consultar(), 'vagasRH'), false);
});
