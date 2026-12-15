import test from 'node:test';
import assert from 'node:assert/strict';
import { atenderOrganograma } from '../supabase/functions/painel-organograma/consulta.mjs';
import { carregarEquipe } from '../supabase/functions/painel-organograma/equipe.mjs';

const sessao = { master: true, sub: 'direcao-teste', exp: Math.floor(Date.now() / 1000) + 900 };
const quadro = { pessoas: [{ id: 'rh-a', nome: 'Nome reservado' }], areas: [], data: 'teste' };
const salvoEm = '2026-01-01T12:30:00.000Z';
const documento = { schema: 1, pessoas: [{ id: 'rh-a', setorId: 'a' }] };
const salvar = { action: 'salvar', anterior: 0, documento };
const consultar = { action: 'consultar' };
const falhar = () => {
  throw Error('detalhe reservado');
};

async function pedir(corpo, deps = {}, headers = {}) {
  const req = new Request('https://teste.invalid/painel-organograma', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
  });
  const res = await atenderOrganograma(req, {
    autenticar: () => sessao,
    revogado: () => false,
    carregar: () => quadro,
    lerMapa: () => null,
    conferirMapa: (_, mapa) => mapa,
    gravarMapa: (anterior) => ({ versao: anterior + 1, salvoEm }),
    ...deps,
  });
  assert.match(res.headers.get('cache-control'), /no-store/);
  const dados = await res.json();
  if (res.status !== 200) {
    assert.ok(dados.erro);
    assert.doesNotMatch(JSON.stringify(dados), /reservado|direcao-teste|rh-a|salvoEm/);
  }
  return { status: res.status, dados };
}

test('a consulta distingue a primeira abertura e devolve apenas os campos públicos do mapa salvo', async () => {
  const primeira = await pedir(consultar);
  assert.deepEqual(primeira, {
    status: 200,
    dados: { ...quadro, organograma: { versao: 0, documento: null, salvoEm: null } },
  });
  const registro = { versao: 1, documento, salvoEm };
  const aberta = await pedir(consultar, { lerMapa: async () => ({ ...registro, autor: 'direcao-teste' }) });
  assert.deepEqual(aberta, { status: 200, dados: { ...quadro, organograma: registro } });
  assert.deepEqual(await pedir(consultar, { lerMapa: undefined }), { status: 200, dados: quadro });
});

test('salva a versão canônica validada com o RH e usa a autoria da sessão', async () => {
  const bruto = { ...documento, campoExtra: true };
  let conferido, gravado;
  const r = await pedir(
    { ...salvar, documento: bruto },
    {
      conferirMapa: async (...args) => {
        conferido = args;
        return documento;
      },
      gravarMapa: async (...args) => {
        gravado = args;
        return { versao: 1, salvoEm, autor: sessao.sub, documento };
      },
    }
  );
  assert.deepEqual(conferido, [quadro, bruto]);
  assert.deepEqual(gravado, [0, documento, sessao.sub]);
  assert.deepEqual(r, { status: 200, dados: { versao: 1, salvoEm } });
});

test('permissões, formato e limite de bytes vêm antes de qualquer leitura ou escrita', async () => {
  let chamadas = 0;
  const vigiar = () => {
    chamadas++;
  };
  const acesso = { carregar: vigiar, lerMapa: vigiar, conferirMapa: vigiar, gravarMapa: vigiar };
  for (const [opcoes, status] of [
    [{ autenticar: () => null }, 401],
    [{ autenticar: () => ({ ...sessao, master: 'true' }) }, 403],
    [{ autenticar: () => ({ ...sessao, master: false, perms: ['*'] }) }, 403],
    [{ revogado: () => true }, 401],
    [{ revogado: () => null }, 401],
    [{ revogado: falhar }, 503],
  ])
    assert.equal((await pedir(salvar, { ...acesso, ...opcoes })).status, status);
  for (const corpo of [
    '{',
    null,
    { ...consultar, documento },
    { ...salvar, sub: 'outra-conta' },
    { ...salvar, anterior: -1 },
    { ...salvar, anterior: '0' },
    { ...salvar, anterior: 0.5 },
    { ...salvar, anterior: 2 ** 53 },
    { ...salvar, documento: [] },
    { ...salvar, documento: null },
    { action: 'salvar', anterior: 0 },
    { action: 'salvar', documento },
  ])
    assert.equal((await pedir(corpo, acesso)).status, 400);
  const grande = { ...salvar, documento: { texto: 'ç'.repeat(262144) } };
  assert.equal((await pedir(grande, acesso, { 'content-length': '1' })).status, 413);
  assert.equal((await pedir(salvar, acesso, { 'content-length': '524289' })).status, 413);
  assert.equal(chamadas, 0);
});

test('leitura incompleta nunca substitui a última versão por um mapa vazio', async () => {
  let gravacoes = 0;
  for (const corpo of [consultar, salvar]) {
    for (const deps of [
      { lerMapa: falhar },
      { lerMapa: () => undefined },
      { lerMapa: () => ({ versao: 1, salvoEm }) },
      { lerMapa: () => ({ versao: 0, documento, salvoEm }) },
      { lerMapa: () => ({ versao: 1, documento, salvoEm: 'invalido' }) },
      { carregar: falhar },
      { carregar: () => ({ pessoas: [] }) },
    ]) {
      const r = await pedir(corpo, { ...deps, gravarMapa: () => gravacoes++ });
      assert.equal(r.status, 503);
    }
  }
  assert.equal(gravacoes, 0);
});

test('bloqueia gravação sem dependências ou validação e não confirma resposta inconsistente', async () => {
  let gravacoes = 0;
  for (const deps of [{ lerMapa: undefined }, { conferirMapa: undefined }, { conferirMapa: () => null }]) {
    const r = await pedir(salvar, { ...deps, gravarMapa: () => gravacoes++ });
    assert.equal(r.status, 503);
  }
  const invalido = await pedir(salvar, { conferirMapa: falhar, gravarMapa: () => gravacoes++ });
  assert.equal(invalido.status, 422);
  assert.equal(gravacoes, 0);
  for (const gravarMapa of [
    undefined,
    falhar,
    () => undefined,
    () => ({ versao: 2, salvoEm }),
    () => ({ versao: 1, salvoEm: '' }),
  ])
    assert.equal((await pedir(salvar, { gravarMapa })).status, 503);
});

test('recusa tanto a aba já desatualizada quanto uma corrida de duas gravações simultâneas', async () => {
  let atual = null;
  let tentativas = 0;
  // As duas abas leem a mesma versão antes de uma delas gravar.
  let liberar;
  const ambasLeram = new Promise((resolve) => {
    liberar = resolve;
  });
  let leituras = 0;
  const banco = {
    async lerMapa() {
      const lido = atual;
      if (++leituras === 2) liberar();
      await ambasLeram;
      return lido;
    },
    gravarMapa(anterior, documento) {
      tentativas++;
      if ((atual?.versao ?? 0) !== anterior) return null;
      return (atual = { versao: anterior + 1, documento, salvoEm });
    },
  };
  const respostas = await Promise.all([pedir(salvar, banco), pedir(salvar, banco)]);
  assert.deepEqual(respostas.map((r) => r.status).sort(), [200, 409]);
  assert.equal(tentativas, 2);
  assert.equal((await pedir(salvar, banco)).status, 409);
  assert.equal(tentativas, 2);
  assert.equal((await pedir({ ...salvar, anterior: 1 }, banco)).status, 200);
  assert.deepEqual((await pedir(consultar, banco)).dados.organograma, { versao: 2, documento, salvoEm });
});

test('as fotos são consultadas na abertura e dispensadas ao validar uma gravação', async () => {
  const imagens = [];
  const fontes = {
    colaboradores: quadro.pessoas,
    areas: [{ id: 'a', nome: 'Setor' }],
    cargos: [{ id: 'b', nome: 'Cargo' }],
  };
  const sb = {
    from(tabela) {
      assert.equal(tabela, 'registros');
      let colecao, colunas;
      return {
        select(campos) {
          colunas = campos;
          return this;
        },
        eq(chave, valor) {
          if (chave === 'colecao') colecao = valor;
          return this;
        },
        or() {
          return this;
        },
        order() {
          return this;
        },
        range() {
          if (colecao === 'colaboradores') imagens.push(colunas.includes('fotoDataUrl'));
          return { data: fontes[colecao] };
        },
      };
    },
  };
  const deps = { carregar: (opcoes) => carregarEquipe(sb, opcoes) };
  await carregarEquipe(sb);
  assert.equal((await pedir(consultar, deps)).status, 200);
  assert.equal((await pedir(salvar, deps)).status, 200);
  assert.deepEqual(imagens, [true, true, false]);
});
