import { after, afterEach, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const sql = ['20261222212048_pcp_comercial_consulta','20261222213350_pcp_comercial_contatos']
  .map(nome=>readFileSync(new URL('../supabase/migrations/'+nome+'.sql',import.meta.url),'utf8')).join('\n');
const ler = async (q, args = []) => (await db.query(q, args)).rows;
const fila = async (numero = null, desde = null) =>
  (await ler('select public.painel_pcp_comercial_fila($1,$2) as dados', [numero, desde]))[0].dados;
const gravar = async ({ numero, pcpId, carimbo }, registro, anterior = null) =>
  (await ler('select public.painel_pcp_comercial_gravar($1,$2,$3,$4,$5) as dados',
    [numero, pcpId, carimbo, registro, anterior]))[0].dados;
const numeros = async (...args) => (await fila(...args)).ordens.map(o => o.numero);
const conflito = async operacao => {
  await db.exec('savepoint tentativa');
  try {
    await assert.rejects(operacao, { code: '40001' });
  } finally {
    await db.exec('rollback to savepoint tentativa');
  }
};

// Banco em memória. O substituto da função existente reproduz o controle
// de versão do documento anterior sem modificar as tabelas operacionais.
before(async () => {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create table pcp_registros (
      colecao text, id text, registro jsonb, apagado boolean not null default false,
      atualizado_em timestamptz not null default now(), primary key (colecao,id)
    );
    create table painel_ordens (id text primary key, numero text, cliente text, vendedor text, comercial jsonb);
    create table painel_cache (chave text primary key, valor jsonb);
    create table pcp_meta (chave text primary key, valor jsonb);
    create table painel_registros (colecao text, id text, registro jsonb, primary key (colecao,id));
    grant select on pcp_meta, painel_cache, painel_ordens to service_role;
    grant select, update on pcp_registros to service_role;
    grant select, insert, update on painel_registros to service_role;
    create function painel_registro_gravar(text,text,jsonb,jsonb)
    returns jsonb language plpgsql as $$
    declare atual jsonb;
    begin
      select registro into atual from painel_registros where colecao=$1 and id=$2 for update;
      if atual is distinct from $4 then
        if atual=$3 then return atual; end if;
        raise exception using errcode='40001',message='Conflito no diário';
      end if;
      insert into painel_registros values ($1,$2,$3)
        on conflict (colecao,id) do update set registro=excluded.registro;
      return $3;
    end $$;
  `);
  await db.exec(sql);
});
beforeEach(async () => {
  await db.exec(`
    begin;
    insert into pcp_meta values ('sync_status',
      '{"ok":true,"carteiraCompleta":false,"ultimaCarteiraCompleta":"2026-12-20T01:02:03Z","ultimoSucesso":{"em":"2026-12-21T01:02:03Z"},"interno":"segredo"}');
    insert into pcp_registros (colecao,id,registro,apagado) values
      ('os','legado','{"numero":" 101 ","cliente":"Loja A","vendedor":"Pessoa A","whatsapp":"Contato A","dataEntrada":"2020-01-01","instalacao":{"data":"2026-12-21","obs":"interno"},"layoutFotoId":"foto-a","fotosRetornoIds":["foto-b"],"obsPCP":"reservado","valorTotal":100,"itens":[{"id":"item-a"}]}',false),
      ('os','baixada','{"numero":"102","finalizadaEm":"2026-09-25T14:00:00Z"}',false),
      ('os','recente','{"numero":"103","finalizadaEm":"2026-12-01T13:00:00Z"}',false),
      ('os','apagada','{"numero":"104"}',true),
      ('os','vazia','{"numero":"  "}',false),
      ('fotos','foto-a','{"numero":"105","arquivo":"somente PCP"}',false);
    insert into painel_registros values ('outra_colecao','101','{"protegido":true}');
    insert into painel_cache values ('crm_clientes',
      '{"completo":true,"clientes":{"c1":{"id":"c1","telefone":"Telefone CRM"},"c2":{"id":"outro","telefone":"Contato indevido"}}}');
    set local role service_role;
  `);
});
afterEach(async () => db.exec('rollback'));
after(async () => db.close());

test('as duas funções exigem o papel de serviço e preservam os privilégios do chamador', async () => {
  for (const assinatura of [
    'public.painel_pcp_comercial_fila(text,date)',
    'public.painel_pcp_comercial_gravar(text,text,timestamptz,jsonb,jsonb)',
  ]) {
    const [direitos] = await ler(`select prosecdef, has_function_privilege('anon',oid,'execute') anon,
      has_function_privilege('authenticated',oid,'execute') autenticado,
      has_function_privilege('service_role',oid,'execute') servico
      from pg_proc where oid=$1::regprocedure`, [assinatura]);
    assert.deepEqual(direitos, { prosecdef: false, anon: false, autenticado: false, servico: true });
  }
});

test('filtra só as finalizadas por data, preserva abertas antigas e informa a última carteira completa', async () => {
  assert.deepEqual(await numeros(), ['101','102','103']);
  const dados = await fila(null, '2026-12-01');
  assert.deepEqual(dados.ordens.map(o => o.numero), ['101','103']);
  assert.equal(dados.temBase, true);
  assert.deepEqual(dados.sincronizacao, { ok: true, completa: false, em: '2026-12-20T01:02:03Z' });
  assert.deepEqual(await numeros('102', '2026-12-01'), []);
  assert.deepEqual(await numeros('102'), ['102']);
  assert.deepEqual(await numeros('104'), []);
  await db.exec(`update pcp_registros set apagado=true where colecao='os'`);
  assert.equal((await fila()).temBase, false);
});

test('só uma O.S. aberta e conferida no ERP complementa a fila, sem ressuscitar as apagadas', async () => {
  await db.exec(`
    reset role;
    insert into painel_ordens
      select 'id-' || n, n::text, 'Loja ' || n, 'Pessoa B',
        jsonb_build_object('tipo',case when n=207 then 'Parcial' else 'Normal' end,
          'clienteId',case when n=210 then 'c2' else 'c1' end,'cancelada',n=203)
      from unnest(array[101,104,201,202,203,204,205,206,207,208,209,210,211]) as n;
    insert into painel_cache
      select 'cobranca',jsonb_build_object('entregasPorId',jsonb_object_agg(id,jsonb_build_object(
        'numero',case when numero='205' then '999' else numero end,
        'statusOS',case numero when '202' then 'Cancelada' when '208' then 'Pausada'
          when '209' then 'Concluída' when '210' then 'Ordem de serviço' when '211' then 'Entregue'
          else 'Em produção' end,
        'entregueEm',case when numero='204' then '2026-12-01' end,
        'conferidaEm',case when numero='206' then now()-interval '3 days' else now() end,
        'statusFinanceiro','Pago'
      ))) from painel_ordens;
    set local role service_role;
  `);
  const { ordens } = await fila(null,'2026-12-21');
  assert.deepEqual(ordens.map(o => o.numero), ['101','201','208','209','210']);
  assert.equal(ordens[0].whatsapp, 'Contato A');
  assert.equal(ordens[1].pcpId, undefined);
  assert.equal(ordens[1].whatsapp, 'Telefone CRM');
  assert.equal(ordens[1].vendedorERP, 'Pessoa B');
  assert.equal(ordens[4].whatsapp, undefined);
  assert.deepEqual(await numeros('201'), ['201']);
  assert.deepEqual(await numeros('104'), []);
});

test('identifica duplicatas antes do filtro, preserva a principal com parcial compatível e detecta a filha aberta', async () => {
  await db.exec(`
    reset role;
    insert into pcp_registros (colecao,id,registro) values
      ('os','duplicada','{"numero":"101","finalizadaEm":"2026-10-22T13:00:00Z"}'),
      ('os','filha','{"numero":"301","osOriginal":"101"}'),
      ('os','mista','{"numero":"302"}'),('os','dupla','{"numero":"303"}'),
      ('os','compativel','{"numero":"304"}');
    insert into painel_ordens values
      ('a','301','Loja A','A','{"tipo":"Retrabalho"}'),
      ('b','302','Loja A','A','{"tipo":"Normal","clienteId":"c1"}'),
      ('c','302','Loja A','B','{"tipo":"Parcial","clienteId":"c1"}'),
      ('d','303','Loja A','A','{"tipo":"Normal","clienteId":"c1"}'),
      ('e','303','Loja A','A','{"tipo":"Normal","clienteId":"c1"}'),
      ('f','304','Loja A','A','{"tipo":"Normal","clienteId":"c1"}'),
      ('g','304','Loja A','A','{"tipo":"Parcial","clienteId":"c1"}');
    set local role service_role;
  `);
  const { ordens } = await fila(null,'2026-12-21');
  assert.deepEqual(ordens.map(o => [o.numero,o.ambigua]), [
    ['101',true],['301',false],['302',true],['303',true],['304',false],
  ]);
  assert.equal(ordens[0].pcpId, 'legado');
  assert.equal((await fila('101')).ordens[0].filhaAberta, true);
  assert.equal(ordens[1].retrabalhoERP, true);
  // A duplicada do PCP tem contato próprio. A mista e a dupla do ERP
  // compartilham o cliente do CRM com uma ordem inequívoca na mesma página.
  for (const o of ordens.filter(o => o.ambigua)) {
    assert.equal(o.whatsapp, undefined);
    assert.equal((await fila(o.numero)).ordens[0].whatsapp, undefined);
  }
  assert.equal(ordens[4].whatsapp, 'Telefone CRM');
});

test('grava apenas no diário correto, sem expor o texto na fila ou tocar nas fotos e nos campos de origem', async () => {
  const antes = await ler('select * from pcp_registros order by colecao,id');
  const [os] = (await fila('101')).ordens;
  const diario = { origemId: os.pcpId, rev: 1, observacoes: [{ texto: 'Conferir retirada' }] };
  assert.deepEqual(await gravar(os,diario), diario);
  const [resumo] = (await fila()).ordens;
  assert.equal(resumo.totalObservacoes, 1);
  assert.equal(resumo.diario, undefined);
  assert.equal(resumo.origemId, os.pcpId);
  assert.doesNotMatch(JSON.stringify(resumo), /Conferir retirada|foto-a|foto-b|item-a|reservado|interno|valorTotal/);
  assert.deepEqual((await fila('101')).ordens[0].diario, diario);
  assert.deepEqual(await ler('select * from painel_registros order by colecao'), [
    { colecao: 'outra_colecao', id: '101', registro: { protegido: true } },
    { colecao: 'pcp_comercial', id: '101', registro: diario },
  ]);
  assert.deepEqual(await ler('select * from pcp_registros order by colecao,id'), antes);
});

test('rejeita O.S. trocada, removida ou alterada entre consulta e gravação', async () => {
  const [os] = (await fila('101')).ordens;
  const nota = { rev: 1, observacoes: [] };
  await conflito(() => gravar({ ...os, numero: '103' },nota));
  await conflito(() => gravar({ ...os, pcpId: 'recente' },nota));
  await db.exec("update pcp_registros set atualizado_em=atualizado_em+interval '1 microsecond' where id='legado'");
  await conflito(() => gravar(os,nota));
  const [nova] = (await fila('101')).ordens;
  await db.exec("update pcp_registros set apagado=true where id='legado'");
  await conflito(() => gravar(nova,nota));
  assert.deepEqual(await ler("select * from painel_registros where colecao='pcp_comercial'"), []);
});

test('um diário mais recente prevalece sobre a cópia concorrente mesmo com o mesmo carimbo do PCP', async () => {
  const [os] = (await fila('101')).ordens;
  const primeiro = { rev: 1, observacoes: [{ texto: 'A' }] };
  const segundo = { rev: 2, observacoes: [...primeiro.observacoes, { texto: 'B' }] };
  await gravar(os,primeiro);
  await gravar(os,segundo,primeiro);
  await conflito(() => gravar(os,{ rev: 2, observacoes: [] },primeiro));
  assert.deepEqual((await fila('101')).ordens[0].diario, segundo);
});
