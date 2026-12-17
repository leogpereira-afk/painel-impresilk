import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { CargaInvalida, montarMeses } from '../supabase/functions/painel-fiscal/meses.mjs';

// Exercita o index.ts, inclusive assinatura real com a cripto compartilhada.
// O único módulo remoto é substituído por um adaptador em memória.
const require = createRequire(import.meta.url);
const { build } = createRequire(require.resolve('vite'))('esbuild');
const bundle = await build({
  stdin: {
    resolveDir: fileURLToPath(new URL('../supabase/functions/painel-fiscal/', import.meta.url)),
    contents: "import './index.ts'; export { assinarJwt } from '../_shared/cripto.ts';",
  },
  bundle: true, write: false, platform: 'neutral', format: 'iife', globalName: 'fiscal',
  plugins: [{
    name: 'banco-sintetico',
    setup(b) {
      b.onResolve({ filter: /^https:\/\/esm\.sh\/@supabase\/supabase-js@/ },
        () => ({ path: 'supabase', namespace: 'teste' }));
      b.onLoad({ filter: /.*/, namespace: 'teste' },
        () => ({ contents: 'export const createClient = () => banco;' }));
    },
  }],
});
const modulo = 'export function iniciar(Deno, banco){\n' + bundle.outputFiles[0].text + '\nreturn fiscal; }';
const { iniciar } = await import('data:text/javascript;base64,' + Buffer.from(modulo).toString('base64'));

const emitentes = [
  { empresa: 'impresilk', cnpj: '00000000000001' },
  { empresa: 'universo', cnpj: '00000000000002' },
];
const zero = {
  nfe: 0, nfse: 0, revenda: 0, producao: 0, servicos: 0, outras: 0, retencoes: 0,
  canceladas: 0, canceladasNfe: 0, canceladasNfse: 0, excluidas: 0, revisar: 0, competencia: 0,
};
const dados = { ...zero, nfe: 1, nfse: 1, producao: 12345, servicos: 67890, retencoes: 789 };
const registro = { empresa: 'impresilk', mes: '2024-02', ate: '2024-02-29', dados,
  atualizado_em: '2024-03-01T01:02:03.123456+00:00' };
const linha = { cnpj: emitentes[0].cnpj, mes: '2024-02', dados };
const carga = { desde: '2024-01-01', ate: '2024-03-08', linhas: [linha] };
const hoje = '2024-03-08';

test('preenche as duas empresas sem inventar notas, respeita o corte e o ano bissexto', () => {
  const meses = montarMeses(carga, emitentes, [], hoje);
  assert.equal(meses.length, 6);
  assert.deepEqual(meses.map(m => m.ate), ['2024-01-31', '2024-01-31', '2024-02-29',
    '2024-02-29', '2024-03-08', '2024-03-08']);
  for (const [i, m] of meses.entries()) {
    assert.equal(m.empresa, emitentes[i % 2].empresa);
    assert.deepEqual(m.dados, i === 2 ? dados : zero);
    assert.deepEqual(Object.keys(m).sort(), ['ate', 'dados', 'empresa', 'mes']);
  }
  assert.notEqual(meses[0].dados, meses[1].dados);
  assert.deepEqual(montarMeses(carga, emitentes, meses, hoje), meses);
});

test('recusa campos ausentes ou extras, datas inválidas, repetições, desconhecidos e contagens impossíveis', () => {
  const alterar = d => ({ ...carga, linhas: [{ ...linha, dados: d }] });
  for (const tentativa of [
    {}, { ...carga, total: 1 }, { ...carga, desde: '2024-01-02' }, { ...carga, ate: '2024-03-09' },
    { ...carga, ate: '2024-02-30' }, { ...carga, ate: '2023-01-01' }, { ...carga, linhas: [] },
    { ...carga, linhas: [linha, linha] }, { ...carga, linhas: [{ ...linha, cnpj: '00000000000003' }] },
    { ...carga, linhas: [{ ...linha, mes: '2024-04' }] }, { ...carga, linhas: [{ ...linha, extra: 1 }] },
    alterar(zero), alterar({ ...zero, canceladas: 4, canceladasNfe: 4 }), alterar({ ...dados, cnpj: 1 }),
    alterar({ ...dados, canceladas: 2, canceladasNfe: 1 }),
    alterar({ ...dados, canceladas: 1, canceladasNfe: 1, canceladasNfse: 1 }),
    alterar({ ...dados, nfe: 0 }), alterar({ ...dados, nfse: 0 }), alterar({ ...dados, revisar: 3 }),
    alterar({ ...dados, competencia: 3 }), alterar({ ...dados, revenda: Number.MAX_SAFE_INTEGER }),
  ]) assert.throws(() => montarMeses(tentativa, emitentes, [], hoje), CargaInvalida);
  for (const campo of Object.keys(zero)) {
    const faltando = { ...dados };
    delete faltando[campo];
    assert.throws(() => montarMeses(alterar(faltando), emitentes, [], hoje), CargaInvalida);
    for (const valor of ['1', 0.5, -1, null, Number.MAX_SAFE_INTEGER + 1])
      assert.throws(() => montarMeses(alterar({ ...dados, [campo]: valor }), emitentes, [], hoje), CargaInvalida);
  }
  for (const cadastro of [[], [emitentes[0]], [emitentes[0], emitentes[0]],
    [emitentes[0], { ...emitentes[1], empresa: 'impresilk' }]])
    assert.throws(() => montarMeses(carga, cadastro, [], hoje), /Cadastro/);
});

test('uma carga atrasada ou parcial não pode apagar histórico, nem mesmo de uma só fonte', () => {
  const anterior = [registro];
  for (const tentativa of [
    { ...carga, ate: '2024-02-28' },
    { ...carga, linhas: [{ ...linha, cnpj: emitentes[1].cnpj }] },
    { ...carga, linhas: [{ ...linha, dados: { ...zero, nfe: 1, producao: 12345 } }] },
    { ...carga, linhas: [{ ...linha, dados: { ...dados, servicos: 0 } }] },
  ]) assert.throws(() => montarMeses(tentativa, emitentes, anterior, hoje), CargaInvalida);
  const maisRecente = { ...registro, mes: '2024-03', ate: '2024-03-09' };
  assert.throws(() => montarMeses(carga, emitentes, [maisRecente], '2024-03-10'), CargaInvalida);
  const somenteFevereiro = { ...carga, desde: '2024-02-01', ate: '2024-02-29' };
  assert.deepEqual(montarMeses(somenteFevereiro, emitentes, [maisRecente], hoje).map(m => m.mes),
    ['2024-02', '2024-02']);
});

test('o cancelamento da última NFS-e zera serviços sem apagar vendas ou reutilizar cancelamentos', () => {
  const antes = [{ ...registro, dados: { ...dados, canceladas: 2, canceladasNfe: 1, canceladasNfse: 1 } }];
  const novo = { ...zero, nfe: 1, producao: 12345, canceladas: 3, canceladasNfe: 1, canceladasNfse: 2 };
  const montar = d => montarMeses({ ...carga, linhas: [{ ...linha, dados: d }] }, emitentes, antes, hoje);
  assert.deepEqual(montar(novo)[2].dados, novo);
  assert.throws(() => montar({ ...novo, canceladasNfe: 2, canceladasNfse: 1 }), CargaInvalida);
  assert.throws(() => montar({ ...novo, canceladasNfse: 1, canceladas: 2 }), CargaInvalida);
  assert.throws(() => montar({ ...novo, nfse: 1, canceladasNfse: 1, canceladas: 2 }), CargaInvalida);
});

test('zerar NF-e exige cancelamentos novos que cubram todas as NF-e anteriores', () => {
  const antes = [{ ...registro, dados: { ...dados, nfe: 2, canceladas: 1, canceladasNfe: 1 } }];
  const novo = { ...zero, nfse: 1, servicos: 67890, canceladas: 3, canceladasNfe: 3 };
  const montar = d => montarMeses({ ...carga, linhas: [{ ...linha, dados: d }] }, emitentes, antes, hoje);
  assert.deepEqual(montar(novo)[2].dados, novo);
  assert.throws(() => montar({ ...novo, canceladasNfe: 2, canceladasNfse: 1 }), CargaInvalida);
  assert.throws(() => montar({ ...novo, nfe: 1, canceladasNfe: 2, canceladas: 2 }), CargaInvalida);
});

const token = 'carga-de-teste';
const segredo = 'assinatura-sintetica';
const chefe = { sub: 'usuario-teste', master: true };
function servidor({ revogacao = { data: false }, meses = [registro], tokenEnv = token,
  conta = { data: { trocar_senha: false, auth_user_id: 'identidade-teste' } },
  local = { data: null }, falha = false, incompleto = false } = {}) {
  const chamadas = [];
  const banco = {
    rpc(nome, args) {
      chamadas.push([nome, args]);
      return revogacao;
    },
    from(tabela) {
      return {
        select(colunas, opcoes) {
          if (tabela === 'acesso_conta' || tabela === 'painel_contas') {
            return { eq(campo, valor) {
              chamadas.push([tabela, colunas, campo, valor]);
              return { maybeSingle: () => tabela === 'acesso_conta' ? conta : local };
            } };
          }
          chamadas.push([tabela, colunas, opcoes]);
          if (tabela === 'painel_fiscal_emitentes') return { data: emitentes };
          return { data: meses, count: meses.length + Number(incompleto), order() { return this; } };
        },
        upsert(linhas, opcoes) {
          chamadas.push(['upsert', tabela, linhas, opcoes]);
          return { select: () => falha ? { error: Error('detalhe privado') } : { data: linhas } };
        },
      };
    },
  };
  let atender;
  const { assinarJwt } = iniciar({
    env: { get: nome => ({ PAINEL_TOKEN: tokenEnv, PAINEL_JWT_SECRET: segredo })[nome] },
    serve: fn => { atender = fn; },
  }, banco);
  async function chamar(method, { sessao, chave = segredo, validade, xToken, corpo, tamanho } = {}) {
    const headers = { 'content-type': 'application/json' };
    if (sessao) headers.authorization = 'Bearer ' + await assinarJwt(sessao, chave, validade);
    if (xToken !== undefined) headers['x-token'] = xToken;
    if (tamanho) headers['content-length'] = String(tamanho);
    const body = method === 'POST' ? corpo ?? JSON.stringify(carga) : undefined;
    const resposta = await atender(new Request('https://teste.invalid', { method, headers, body }));
    assert.match(resposta.headers.get('cache-control'), /no-store/);
    const texto = await resposta.text();
    assert.doesNotMatch(texto, /0000000000000[12]|cnpj|detalhe privado|carga-de-teste|assinatura-sintetica/);
    return { status: resposta.status, json: texto ? JSON.parse(texto) : null };
  }
  return { chamar, chamadas };
}

test('GET com assinatura válida e acesso ativo devolve somente dados mensais da Direção', async () => {
  const { chamar, chamadas } = servidor({ meses: [{ ...registro, cnpj: emitentes[0].cnpj, interno: true }] });
  assert.deepEqual(await chamar('GET', { sessao: chefe }), { status: 200, json: { meses: [registro] } });
  assert.deepEqual(chamadas, [
    ['acesso_revogado', { p_sistema: 'painel', p_sub: chefe.sub, p_papel: '' }],
    ['acesso_conta', 'trocar_senha,auth_user_id', 'usuario', chefe.sub],
    ['painel_fiscal_meses', 'empresa,mes,dados,ate,atualizado_em', { count: 'exact' }],
  ]);
});

test('mesmo sem trocarSenha no JWT, senha inicial, provisória ou consulta com erro bloqueia a leitura', async () => {
  const naoMigrada = { data: { trocar_senha: false, auth_user_id: null } };
  const propria = { data: { usuario: chefe.sub } };
  const erro = { error: Error('detalhe privado') };
  for (const [conta, local, status] of [
    [{ data: { trocar_senha: true, auth_user_id: 'identidade-teste' } }, propria, 403],
    [{ data: { trocar_senha: true, auth_user_id: null } }, propria, 403],
    [naoMigrada, { data: null }, 403],
    [{ data: null }, { data: null }, 403],
    [{ data: null }, propria, 200],
    [naoMigrada, propria, 200],
    [{ data: { auth_user_id: 'identidade-teste' } }, propria, 503],
    [erro, propria, 503],
    [naoMigrada, erro, 503],
  ]) {
    const { chamar, chamadas } = servidor({ conta, local });
    const resultado = await chamar('GET', { sessao: chefe });
    assert.equal(resultado.status, status);
    assert.deepEqual(chamadas.slice(0, 2).map(([nome]) => nome), ['acesso_revogado', 'acesso_conta']);
    if (conta.data === null || conta === naoMigrada)
      assert.deepEqual(chamadas[2], ['painel_contas', 'usuario', 'usuario', chefe.sub]);
    if (status !== 200) assert.equal(chamadas.some(([nome]) => nome === 'painel_fiscal_meses'), false);
  }
});

test('assinatura, validade, perfil e revogação são obrigatórios antes de ler o histórico', async () => {
  for (const [opcoes, config, status] of [
    [{}, {}, 401], [{ xToken: token }, {}, 401], [{ sessao: chefe, chave: 'outra' }, {}, 401],
    [{ sessao: chefe, validade: -1 }, {}, 401], [{ sessao: { ...chefe, sub: ' ' } }, {}, 401],
    [{ sessao: { ...chefe, master: 'true' } }, {}, 403],
    [{ sessao: { ...chefe, master: false, perms: ['*', 'fiscal'] } }, {}, 403],
    [{ sessao: { ...chefe, trocarSenha: true } }, {}, 403],
    [{ sessao: chefe }, { revogacao: { data: true } }, 401],
    [{ sessao: chefe }, { revogacao: { data: null } }, 503],
    [{ sessao: chefe }, { revogacao: { data: false, error: Error('detalhe privado') } }, 503],
  ]) {
    const { chamar, chamadas } = servidor(config);
    assert.equal((await chamar('GET', opcoes)).status, status);
    assert.ok(chamadas.every(([nome]) => nome === 'acesso_revogado'));
  }
});

test('sem acesso por outro método ou por sessão de pessoa na carga', async () => {
  for (const [metodo, opcoes, esperado] of [
    ['OPTIONS', {}, 204], ['DELETE', { xToken: token }, 405],
    ['POST', { sessao: chefe }, 401], ['POST', { xToken: 'carga-de-testx' }, 401],
    ['POST', { xToken: token, corpo: '{"linhas":' }, 400],
    ['POST', { xToken: token, tamanho: 1500 }, 400],
    ['POST', { xToken: token, corpo: ' '.repeat(524289) }, 413],
  ]) {
    const { chamar, chamadas } = servidor();
    assert.equal((await chamar(metodo, opcoes)).status, esperado);
    assert.deepEqual(chamadas, []);
  }
  const { chamar } = servidor({ tokenEnv: '' });
  assert.equal((await chamar('POST', { xToken: '' })).status, 401);
});

test('POST confirmado grava um único lote sem identificadores privados', async () => {
  const { chamar, chamadas } = servidor();
  assert.deepEqual(await chamar('POST', { xToken: token }), { status: 200, json: { ok: true } });
  assert.deepEqual(chamadas.map(([nome]) => nome), ['painel_fiscal_emitentes', 'painel_fiscal_meses', 'upsert']);
  const [, tabela, linhas, opcoes] = chamadas[2];
  assert.equal(tabela, 'painel_fiscal_meses');
  assert.deepEqual(opcoes, { onConflict: 'empresa,mes' });
  assert.ok(Number.isFinite(Date.parse(linhas[0].atualizado_em)));
  assert.deepEqual(linhas, montarMeses(carga, emitentes, [registro], hoje)
    .map(m => ({ ...m, atualizado_em: linhas[0].atualizado_em })));
});

test('não confirma escrita recusada, leitura truncada ou valores de origem incompletos', async () => {
  const dadosExtras = { ...registro, dados: { ...dados, cnpj: emitentes[0].cnpj } };
  for (const [config, metodo, status] of [
    [{ falha: true }, 'POST', 503], [{ incompleto: true }, 'POST', 503],
    [{ incompleto: true }, 'GET', 503], [{ meses: [dadosExtras] }, 'GET', 503],
  ]) {
    const { chamar, chamadas } = servidor(config);
    const opcoes = metodo === 'GET' ? { sessao: chefe } : { xToken: token };
    assert.equal((await chamar(metodo, opcoes)).status, status);
    if (!config.falha) assert.ok(!chamadas.some(([nome]) => nome === 'upsert'));
  }
  const { chamar, chamadas } = servidor();
  const corpo = JSON.stringify({ ...carga, linhas: [] });
  assert.equal((await chamar('POST', { xToken: token, corpo })).status, 422);
  assert.ok(!chamadas.some(([nome]) => nome === 'upsert'));
});
