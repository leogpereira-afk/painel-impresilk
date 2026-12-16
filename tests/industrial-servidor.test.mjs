import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { previaIndustrial } from '../src/review/passaportes.mjs';
import { aplicarFicha } from '../src/lib/licitacoes-industrias.mjs';
import { atenderIndustrial } from '../supabase/functions/painel-industrias/consulta.mjs';
import { carteiraVazia, modeloValido } from '../supabase/functions/painel-industrias/modelo.mjs';
import { versoes } from '../supabase/functions/painel-industrias/versoes.mjs';

const hoje = '2026-12-16';
const exemplo = () => previaIndustrial(hoje).dados;
const sessao = { sub: 'direcao', master: true, exp: Date.now() / 1000 + 60 };
const erro = async () => {
  throw Error('segredo-do-servidor');
};
const pedido = async (api, corpo = { action: 'carregar' }, headers) => {
  const req = new Request('https://example.test/', {
    method: 'POST',
    body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
    headers,
  });
  const resposta = await atenderIndustrial(req, api);
  assert.equal(resposta.headers.get('cache-control'), 'private, no-store');
  return { status: resposta.status, body: await resposta.json() };
};
const salvar = (dados, versao = 0) => ({ action: 'salvar', dados, versao, motivo: 'Carteira atualizada' });
const banco = (extra = {}) => {
  const gravacoes = [];
  return {
    gravacoes,
    hoje: () => hoje,
    autenticar: async () => sessao,
    revogado: async () => false,
    administrador: async () => null,
    ler: async () => gravacoes[0] || null,
    carregar: async () => ({
      pessoas: previaIndustrial(hoje)
        .rh.filter((p) => p.ativo)
        .map((p) => ({
          ...p,
          cpf: 'nao-incluir',
          gestor: 'nao-incluir',
          prontuario: 'nao-incluir',
          tecnicas: 'Vinil;Placas',
        })),
    }),
    historico: async () =>
      gravacoes.map(({ versao, autor, motivo, salvoEm }) => ({ versao, autor, motivo, salvoEm })),
    async gravar(n, documento, autor, motivo) {
      const gravado = { versao: n + 1, autor, motivo, salvoEm: new Date().toISOString() };
      gravacoes.unshift({ ...gravado, documento });
      return gravado;
    },
    ...extra,
  };
};

test('sessão válida, revogação explícita e autenticação de gestão são obrigatórias', async () => {
  const falha = { ler: erro, carregar: erro, historico: erro };
  for (const [entrada, status] of [
    [null, 401],
    [{ ...sessao, exp: 0 }, 401],
    [{ ...sessao, sub: ' ' }, 401],
    [{ ...sessao, master: 'true' }, 403],
    [{ ...sessao, master: false, perms: '*' }, 403],
  ])
    assert.equal((await pedido(banco({ ...falha, autenticar: async () => entrada }))).status, status);
  for (const revogado of [true, null, undefined]) {
    assert.equal((await pedido(banco({ ...falha, revogado: async () => revogado }))).status, 401);
  }
  const r = await pedido(banco({ ...falha, revogado: erro }));
  assert.equal(r.status, 503);
  assert.doesNotMatch(JSON.stringify(r), /segredo/);
});

test('Licitações recebe apenas o resumo agregado e não altera informações que não vê', async () => {
  const dados = exemplo();
  for (const perms of [['licitacoes'], ['*'], ['licitacoes', 'seguranca', 'documentos']]) {
    const api = banco({
      autenticar: async () => ({ ...sessao, master: false, perms }),
      ler: async () => ({ versao: 1, documento: dados }),
      carregar: erro,
      historico: erro,
    });
    const { status, body } = await pedido(api);
    assert.equal(status, 200);
    assert.equal(body.acessoRestrito, true);
    assert.equal(body.podeEditar, false);
    assert.equal(body.dados.unidades[2].vinculosCadastrados, 6);
    assert.deepEqual(body.dados.pessoas, []);
    assert.deepEqual(body.rh, []);
    assert.deepEqual(body.historico, []);
    assert.doesNotMatch(
      JSON.stringify(body),
      /rh-|comprovante|protocolo|contatos|Ana Exemplo|ordemId|observacao|pessoaIds|crmIds|cpf/i,
    );
    assert.equal((await pedido(api, salvar(carteiraVazia(), 1))).status, 403);
    assert.equal(api.gravacoes.length, 0);
  }
});

test('ADMIN_RH requer escopo global e é conferido outra vez antes de gravar', async () => {
  let ativo = true;
  const api = banco({
    autenticar: async () => ({ ...sessao, master: false, perms: ['*'] }),
    administrador: async () => (ativo ? 'rh-1' : null),
  });
  assert.equal((await pedido(api)).body.podeEditar, true);
  api.historico = async () => {
    ativo = false;
    return [];
  };
  assert.equal((await pedido(api, salvar(exemplo()))).status, 401);
  assert.equal(api.gravacoes.length, 0);
});

test('leitura e gravação da demonstração usam a versão indicada e não copiam RH', async () => {
  const api = banco();
  const { body: inicial } = await pedido(api);
  assert.equal(inicial.versao, 0);
  assert.deepEqual(inicial.dados, carteiraVazia());
  assert.equal(inicial.rh.length, 11);
  assert.deepEqual(inicial.rh[0].competencias, ['Vinil', 'Placas']);
  assert.doesNotMatch(JSON.stringify(inicial), /nao-incluir/);
  const dados = exemplo();
  const { status, body } = await pedido(api, salvar(dados));
  assert.equal(status, 200);
  assert.equal(body.versao, 1);
  assert.equal(body.historico[0].autor, sessao.sub);
  assert.deepEqual(body.dados, dados);
  assert.deepEqual((await pedido(api)).body, body);
  assert.doesNotMatch(JSON.stringify(api.gravacoes), /Ana Lima|nao-incluir|fotoDataUrl/);
  assert.equal((await pedido(api, salvar(dados))).status, 409);
  assert.equal(api.gravacoes.length, 1);
  api.gravar = async () => null;
  assert.equal((await pedido(api, salvar(dados, 1))).status, 409);
});

test('ausência de RH impede editar e não classifica indisponibilidade como desligamento', async () => {
  const api = banco({ carregar: erro, ler: async () => ({ versao: 1, documento: exemplo() }) });
  const { body } = await pedido(api);
  assert.equal(body.podeEditar, false);
  assert.equal(body.rhIndisponivel, true);
  assert.deepEqual(body.rh, []);
  assert.equal((await pedido(api, salvar(exemplo(), 1))).status, 503);
  assert.equal(api.gravacoes.length, 0);
});

test('histórico permanece, inativos não podem ser incluídos, alterados ou alocados em outra equipe', async () => {
  const api = banco();
  const dados = exemplo();
  assert.equal((await pedido(api, salvar(dados))).status, 200);
  const ativos = (await api.carregar()).pessoas.slice(1);
  api.carregar = async () => ({ pessoas: ativos });
  assert.equal((await pedido(api)).body.rh.find((r) => r.id === 'rh-0').ativo, false);
  dados.pessoas[0].competencias.push('Vendas');
  assert.equal((await pedido(api, salvar(dados, 1))).status, 422);
  dados.pessoas[0].competencias.pop();
  dados.equipes[0].pessoaIds[0] = 'rh-0';
  assert.equal((await pedido(api, salvar(dados, 1))).status, 422);
  dados.equipes[0].pessoaIds[0] = 'rh-3';
  dados.pessoas[1].competencias.push('Montagem');
  assert.equal((await pedido(api, salvar(dados, 1))).status, 200);
  dados.pessoas.push({ ...dados.pessoas[0], id: 'fora' });
  assert.equal((await pedido(api, salvar(dados, 2))).status, 422);
});

test('pedidos incompletos ou grandes e versão ilegível falham sem criar nova carteira', async () => {
  const api = banco();
  for (const corpo of ['{', null, {}, { action: 'apagar' }, { ...salvar(exemplo()), autor: 'outro' }]) {
    assert.equal((await pedido(api, corpo)).status, 400);
  }
  assert.equal((await pedido(api, {}, { 'Content-Length': '9999999' })).status, 413);
  assert.equal((await pedido(api, 'a'.repeat(4 * 1024 * 1024 + 1))).status, 413);
  api.ler = async () => ({ versao: 1, documento: { pessoas: [] } });
  assert.equal((await pedido(api, salvar(exemplo(), 1))).status, 503);
  assert.equal(api.gravacoes.length, 0);
});

test('contrato rejeita dados pessoais, códigos e datas inválidas, vínculos órfãos e URLs inadequadas', () => {
  const mudancas = [
    (d) => {
      d.pessoas[0].foto = 'x';
    },
    (d) => {
      d.pessoas[0].treinamentos[0].laudo = 'x';
    },
    (d) => {
      d.pessoas[0].treinamentos[0].nome = 'ASO';
    },
    (d) => {
      d.pessoas[0].treinamentos[0].validade = '2026-02-29';
    },
    (d) => {
      d.pessoas[0].treinamentos[0].semVencimento = true;
    },
    (d) => {
      d.pessoas[0].habilitacoes[0].observacao = 'Diagnóstico sigiloso';
    },
    (d) => {
      d.pessoas[0].habilitacoes[0].comprovante = 'javascript:alert(1)';
    },
    (d) => {
      d.pessoas[0].habilitacoes[0].status = 'sim';
    },
    (d) => {
      d.pessoas[0].habilitacoes.push(d.pessoas[0].habilitacoes[0]);
    },
    (d) => {
      d.pessoas[0].habilitacoes[0].servicos = ['inventado'];
    },
    (d) => {
      d.unidades[0].cnpj = '00000000000000';
    },
    (d) => {
      d.unidades[0].logo = 'https://login:123@example.test';
    },
    (d) => {
      d.unidades[0].comprovante = 'https://example.test?token=segredo';
    },
    (d) => {
      d.unidades[0].comprovante = 'data:text/html;base64,AAAA';
    },
    (d) => {
      d.unidades[0].requisitos = ['NR-00'];
    },
    (d) => {
      d.custos['NR-12'] = -1;
    },
    (d) => {
      d.equipamentos[0].unidades = ['inexistente'];
    },
    (d) => {
      d.equipes[0].pessoaIds = ['nao-vinculado'];
    },
    (d) => {
      d.equipes[0].equipamentoIds = ['inexistente'];
    },
    (d) => {
      d.equipes[0].quantidade = 0;
    },
    (d) => {
      d.equipes[0].fim = '2023-01-01';
    },
  ];
  for (const mudar of mudancas) {
    const dados = exemplo();
    mudar(dados);
    assert.equal(modeloValido(dados), false, mudar.toString());
  }
});

test('edições das fichas existentes, remessas CRM, confirmação de ASO e atividades adicionais são compatíveis', () => {
  const dados = exemplo();
  const unidade = dados.unidades[0];
  dados.unidades = aplicarFicha(
    dados.unidades,
    { tipo: 'oportunidade', unidade },
    { nome: 'Placa', setor: 'Compras', responsavel: 'Equipe', proximaAcao: 'Ligar' },
    hoje,
    () => 'acao-1',
  ).novos;
  dados.unidades[0].crmIds = ['c1'];
  dados.unidades[0].produtos[0].ordemId = 'os-1';
  dados.unidades[0].requisitos = ['PEMT', 'Altura', 'Quente', 'NR-35', 'ASO'];
  dados.pessoas[0].treinamentos.push({
    id: 'aso',
    nome: 'ASO',
    comprovante: 'Conferido',
    emissao: hoje,
    validade: '2027-01-01',
    semVencimento: false,
  });
  assert.equal(modeloValido(dados), true);
});

test('adaptador acrescenta uma versão sem atualizar outra tabela e converte PK duplicada em conflito', async () => {
  let gravado;
  const consulta = {
    from(t) {
      assert.equal(t, 'painel_industrias_versoes');
      return this;
    },
    insert(r) {
      gravado = r;
      return this;
    },
    select(colunas) {
      assert.equal(colunas, 'versao,salvoEm:salvo_em,autor,motivo');
      return this;
    },
    async single() {
      return { error: { code: '23505' } };
    },
  };
  const dados = exemplo();
  assert.equal(await versoes(consulta).gravar(1, dados, 'teste', 'Versão'), null);
  assert.deepEqual(gravado, { versao: 2, documento: dados, autor: 'teste', motivo: 'Versão' });
});

test('PGlite aplica migração, exige contrato mínimo, RLS e histórico imutável para a API', async () => {
  const db = new PGlite();
  try {
    const sql = await readFile(
      new URL('../supabase/migrations/20261216222725_painel_industrias_versoes.sql', import.meta.url),
      'utf8',
    );
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
    await db.exec(sql);
    const tabela = 'public.painel_industrias_versoes';
    const consulta = 'select * from ' + tabela;
    const incluir =
      'insert into ' + tabela + " (versao,autor,motivo,documento) values (1,'teste','primeira',$1)";
    assert.equal(
      (await db.query('select relrowsecurity from pg_class where oid=$1::regclass', [tabela])).rows[0]
        .relrowsecurity,
      true,
    );
    for (const papel of ['anon', 'authenticated']) {
      await db.exec('set role ' + papel);
      await assert.rejects(db.query(consulta), { code: '42501' });
      await assert.rejects(db.query(incluir, [exemplo()]), { code: '42501' });
      await db.exec('reset role');
    }
    await db.exec('set role service_role');
    await assert.rejects(db.query(incluir, [{ unidades: [] }]), { code: '23514' });
    await assert.rejects(db.query(incluir, [{ ...exemplo(), rh: [] }]), { code: '23514' });
    await db.query(incluir, [exemplo()]);
    await assert.rejects(db.query(incluir, [exemplo()]), { code: '23505' });
    assert.deepEqual((await db.query(consulta)).rows[0].documento, exemplo());
    await assert.rejects(db.exec('update ' + tabela + " set motivo='depois'"), { code: '42501' });
    await assert.rejects(db.exec('delete from ' + tabela), { code: '42501' });
  } finally {
    await db.close();
  }
});

test('servidor e simulador concordam em vínculos, capacitação, equipamento e conflito de agenda', async () => {
  const { integrarRH, simular, SERVICOS, NORMAS } = await import('../src/lib/passaporte-industrial.mjs');
  const { reservasValidas } = await import('../supabase/functions/painel-industrias/modelo.mjs');
  const cenarios = [
    [true, () => {}],
    [
      false,
      (d) => {
        d.equipes[0].quantidade = 3;
      },
    ],
    [
      false,
      (d) => {
        d.equipes[0].pessoaIds[0] = 'rh-5';
      },
    ],
    [
      false,
      (d) => {
        d.pessoas[3].habilitacoes[1].status = 'pendente';
      },
    ],
    [
      false,
      (d) => {
        d.unidades[1].validade = hoje;
      },
    ],
    [
      false,
      (d) => {
        d.equipes[0].extras = ['PEMT'];
      },
    ],
    [
      true,
      (d) => {
        d.equipes[0].extras = ['PEMT'];
        d.equipes[0].equipamentoIds = ['eq-0'];
      },
    ],
    [
      false,
      (d) => {
        d.equipes[0].equipamentoIds = ['eq-2'];
      },
    ],
    [
      false,
      (d) => {
        d.equipes[0].extras = ['NR-35'];
        d.pessoas[3].treinamentos = d.pessoas[3].treinamentos.filter((t) => t.nome !== 'Altura');
      },
    ],
    [
      false,
      (d) => {
        d.equipes.push({ ...d.equipes[0], id: 'e2' });
      },
    ],
    [
      false,
      (d) => {
        d.equipes[0].equipamentoIds = ['eq-0'];
        d.equipes.push({ ...d.equipes[0], id: 'e2', pessoaIds: ['rh-0', 'rh-1'] });
      },
    ],
  ];
  for (const s of Object.keys(SERVICOS)) {
    cenarios.push([
      !SERVICOS[s].length,
      (d) => {
        d.equipes[0].servico = s;
        d.pessoas[3].treinamentos = d.pessoas[3].treinamentos.filter((t) => !SERVICOS[s].includes(t.nome));
        d.unidades[1].requisitos = [];
      },
    ]);
  }
  for (const [esperado, mudar] of cenarios) {
    const { dados, rh } = previaIndustrial(hoje);
    mudar(dados);
    assert.equal(modeloValido(dados), true, mudar.toString());
    const r = simular({ ...dados, hoje, pessoas: integrarRH(dados.pessoas, rh) }, dados.equipes[0]);
    assert.equal(r.completo, esperado, mudar.toString());
    assert.equal(reservasValidas(dados, carteiraVazia(), hoje), esperado, mudar.toString());
  }
  const dados = exemplo();
  dados.unidades[0].requisitos = Object.keys(NORMAS);
  assert.equal(modeloValido(dados), true);
});

test('gravação barra nova reserva sem cobertura e mantém a anterior em revisão após vencimento', async () => {
  const api = banco();
  const dados = exemplo();
  dados.equipes[0].extras = ['PEMT'];
  assert.equal((await pedido(api, salvar(dados))).status, 422);
  assert.equal(api.gravacoes.length, 0);
  dados.equipes[0].equipamentoIds = ['eq-0'];
  assert.equal((await pedido(api, salvar(dados))).status, 200);
  dados.equipamentos[0].validade = hoje;
  assert.equal((await pedido(api, salvar(dados, 1))).status, 200);
  dados.equipes[0].fim = '2026-12-22';
  assert.equal((await pedido(api, salvar(dados, 2))).status, 422);
  assert.equal(api.gravacoes.length, 2);
});

test('RH só consulta campos autorizados e exige situação ativa da Impresilk', async () => {
  const { carregarEquipe } = await import('../supabase/functions/painel-industrias/rh.mjs');
  const base = {
    status: [
      { id: 'ativo', conta: 'true' },
      { id: 'afastado', conta: false },
      { id: 'arquivado', conta: true, apagado: true },
    ],
    areas: [{ id: 'a', nome: 'Produção' }],
    cargos: [{ id: 'c', nome: 'Impressor', tecnicas: 'Impressão' }],
    colaboradores: [
      { id: 'r1', fotoDataUrl: 'data:image/png;base64,YQ==' },
      { id: 'r2', statusId: 'afastado' },
      { id: 'r3', saida: '2026-12-01' },
      { id: 'r4', empresa: 'Outra' },
      { id: 'r5', empresa: '' },
      { id: 'r6', apagado: true },
      { id: 'r7', statusId: 'direcao', fotoDataUrl: 'data:image/svg+xml;base64,YQ==' },
      { id: 'r8', statusId: 'arquivado' },
    ].map((p) => ({
      empresa: 'Impresilk',
      statusId: 'ativo',
      nome: p.id,
      areaId: 'a',
      cargoId: 'c',
      cpf: 'nao-incluir',
      ...p,
    })),
  };
  const sb = {
    from(tabela) {
      assert.equal(tabela, 'registros');
      return {
        select(s) {
          assert.doesNotMatch(s, /\*|\bregistro\b(?!->>)|cpf|contato|salario|medic|aso\b/i);
          return this;
        },
        eq(k, v) {
          if (k === 'colecao') this.colecao = v;
          return this;
        },
        or() {
          return this;
        },
        order() {
          return this;
        },
        async range(inicio, fim) {
          return { data: base[this.colecao].slice(inicio, fim + 1) };
        },
      };
    },
  };
  const { pessoas } = await carregarEquipe(sb);
  assert.deepEqual(
    pessoas.map((p) => p.id),
    ['r1', 'r7'],
  );
  assert.equal(pessoas[0].cargo, 'Impressor');
  assert.equal(pessoas[0].fotoDataUrl, 'data:image/png;base64,YQ==');
  assert.equal(pessoas[1].fotoDataUrl, null);
  assert.doesNotMatch(JSON.stringify(pessoas), /nao-incluir/);
  base.status = [];
  await assert.rejects(carregarEquipe(sb), /Situações/);
});

test('perfil administrativo sem vínculo ativo vê somente resumo e não edita', async () => {
  const api = banco({
    autenticar: async () => ({ ...sessao, master: false, perms: ['*'] }),
    administrador: async () => 'rh-11',
  });
  assert.equal((await pedido(api)).body.acessoRestrito, true);
  assert.equal((await pedido(api, salvar(exemplo()))).status, 403);
  assert.equal(api.gravacoes.length, 0);
});

test('aprovação sem comprovante, integração ou validade não pode reservar equipe', async () => {
  const { reservasValidas } = await import('../supabase/functions/painel-industrias/modelo.mjs');
  for (const campo of ['integracao', 'comprovante', 'validade']) {
    const dados = exemplo(),
      api = banco();
    const h = dados.pessoas[3].habilitacoes[1];
    assert.equal(h.status, 'aprovado');
    h[campo] = '';
    assert.equal(modeloValido(dados), false, campo);
    assert.equal(reservasValidas(dados, carteiraVazia(), hoje), false, campo);
    assert.equal((await pedido(api, salvar(dados))).status, 422);
    assert.equal(api.gravacoes.length, 0);
  }
});
