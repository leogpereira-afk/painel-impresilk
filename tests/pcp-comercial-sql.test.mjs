import { after, afterEach, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const sql = ['20261222212048_pcp_comercial_consulta','20261222213350_pcp_comercial_contatos',
  '20261222220417_pcp_comercial_carteira']
  .map(nome=>readFileSync(new URL('../supabase/migrations/'+nome+'.sql',import.meta.url),'utf8')).join('\n');
const ler = async (q, args = []) => (await db.query(q, args)).rows;
const chaveDe = id => 'pcp:' + createHash('sha256').update(id,'utf8').digest('hex');
const fila = async (chave = null, desde = null) =>
  (await ler('select public.painel_pcp_comercial_fila($1,$2) as dados', [chave, desde]))[0].dados;
const detalhe = async id => {
  const {ordens} = await fila(chaveDe(id));
  assert.equal(ordens.length, 1);
  assert.equal(ordens[0].pcpId, id);
  assert.equal(ordens[0].chave, chaveDe(id));
  return ordens[0];
};
const gravar = async ({ chave, pcpId, carimbo }, registro, anterior = null) =>
  (await ler('select public.painel_pcp_comercial_gravar($1,$2,$3,$4,$5) as dados',
    [chave, pcpId, carimbo, registro, anterior]))[0].dados;
const numeros = async (...args) => (await fila(...args)).ordens.map(o => o.numero).sort();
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
  assert.deepEqual(await numeros(), ['','101','102','103']);
  const dados = await fila(null, '2026-12-01');
  assert.deepEqual(dados.ordens.map(o => o.numero).sort(), ['','101','103']);
  for(const o of dados.ordens)assert.equal(o.chave,chaveDe(o.pcpId));
  assert.equal(dados.temBase, true);
  assert.deepEqual(dados.sincronizacao, { ok: true, completa: false, em: '2026-12-20T01:02:03Z' });
  assert.deepEqual(await numeros(chaveDe('baixada'), '2026-12-01'), []);
  assert.deepEqual(await numeros(chaveDe('baixada')), ['102']);
  assert.deepEqual(await numeros(chaveDe('apagada')), []);
  assert.deepEqual(await numeros('101'), []);
  assert.deepEqual(await numeros('legado'), []);
  await db.exec(`update pcp_registros set apagado=true where colecao='os'`);
  assert.equal((await fila()).temBase, false);
});

test('cobrança não cria O.S. no PCP nem ressuscita as apagadas, mesmo com confirmação recente do ERP', async () => {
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
  assert.deepEqual(await numeros(null,'2026-12-21'), ['','101']);
  const os = await detalhe('legado');
  assert.equal(os.whatsapp, 'Contato A');
  assert.equal(os.vendedorERP, 'Pessoa B');
  assert.deepEqual(await numeros(chaveDe('id-201')), []);
  assert.deepEqual(await numeros(chaveDe('apagada')), []);
});

test('identifica duplicatas antes do filtro, preserva a principal com parcial compatível e detecta a filha aberta', async () => {
  await db.exec(`
    reset role;
    insert into pcp_registros (colecao,id,registro) values
      ('os','duplicada','{"numero":"101","finalizadaEm":"2026-10-22T13:00:00Z"}'),
      ('os','filha','{"numero":"301","osOriginal":" 306 "}'),
      ('os','mista','{"numero":"302"}'),('os','dupla','{"numero":"303"}'),
      ('os','compativel','{"numero":"304"}'),
      ('os','crm-divergente','{"numero":"305"}'),
      ('os','mae','{"numero":"306","retrabalho":true}');
    insert into painel_ordens values
      ('a','301','Loja A','A','{"tipo":"Retrabalho"}'),
      ('b','302','Loja A','A','{"tipo":"Normal","clienteId":"c1"}'),
      ('c','302','Loja A','B','{"tipo":"Parcial","clienteId":"c1"}'),
      ('d','303','Loja A','A','{"tipo":"Normal","clienteId":"c1"}'),
      ('e','303','Loja A','A','{"tipo":"Normal","clienteId":"c1"}'),
      ('f','304','Loja A','A','{"tipo":"Normal","clienteId":"c1"}'),
      ('g','304','Loja A','A','{"tipo":"Parcial","clienteId":"c1"}'),
      ('h','305','Loja B','B','{"tipo":"Normal","clienteId":"c2"}'),
      ('i','101','Outro','Outro','{"tipo":"Normal","clienteId":"c1"}');
    set local role service_role;
  `);
  const { ordens } = await fila(null,'2026-12-21');
  const porId = new Map(ordens.map(o=>[o.pcpId,o]));
  assert.equal(ordens.length,8);
  assert.equal(porId.has('duplicada'),false);
  const local = porId.get('legado');
  assert.equal(local.numeroRepetido,true);
  assert.equal(local.ambigua,false);
  assert.equal(local.vendedorERP,undefined);
  assert.equal(local.whatsapp,'Contato A');
  assert.equal((await detalhe('legado')).numeroRepetido,true);
  assert.equal((await detalhe('mae')).filhaAberta, true);
  assert.equal(porId.get('filha').retrabalhoERP, true);
  // A mista e a dupla do ERP compartilham o cliente do CRM com uma
  // O.S. inequívoca na mesma página. A divergente tem ID incorreto no CRM.
  for (const id of ['mista','dupla','crm-divergente']) {
    const o = porId.get(id);
    assert.equal(o.ambigua, id!=='crm-divergente');
    assert.equal(o.whatsapp, undefined);
    assert.equal((await detalhe(id)).whatsapp, undefined);
  }
  assert.equal(porId.get('compativel').ambigua,false);
  assert.equal(porId.get('compativel').whatsapp, 'Telefone CRM');
  await db.exec(`update pcp_registros set registro=registro||'{"finalizadaEm":"2026-12-21T12:00:00Z"}' where id='filha'`);
  assert.equal((await detalhe('mae')).filhaAberta,false);
});

test('sem número, a O.S. conserva a própria chave, o diário e o vínculo após receber número e baixa', async () => {
  await db.exec(`
    reset role;
    insert into pcp_registros(colecao,id,registro) values ('os','retirada sem número','{"cliente":"Retirada"}');
    insert into painel_ordens values ('v','','Indevido','Outro','{"tipo":"Normal","clienteId":"c1"}');
    set local role service_role;
  `);
  const vazia = await detalhe('vazia');
  const semNumero = await detalhe('retirada sem número');
  assert.deepEqual(await numeros(null,'2026-12-21'),['','','101']);
  assert.notEqual(vazia.chave,semNumero.chave);
  for (const os of [vazia,semNumero]) {
    assert.equal(os.numero,'');
    assert.equal(os.vendedorERP,undefined);
    assert.equal(os.whatsapp,undefined);
    assert.equal(os.ambigua,false);
  }
  const nota = {origemId:semNumero.pcpId,rev:1,observacoes:[{texto:'Aberta sem número'}]};
  await gravar(semNumero,nota);
  assert.equal((await detalhe(vazia.pcpId)).diario,null);
  await db.exec(`update pcp_registros set registro=registro||'{"numero":" 501 ","finalizadaEm":"2026-12-20T12:00:00Z"}',
    atualizado_em=atualizado_em+interval '1 second' where id='retirada sem número'`);
  const baixa = await detalhe(semNumero.pcpId);
  assert.equal(baixa.numero,'501');
  assert.equal(baixa.chave,semNumero.chave);
  assert.deepEqual(baixa.diario,nota);
  assert.deepEqual(await numeros(null,'2026-12-21'),['','101']);
  await db.exec(`update pcp_registros set registro=registro-'finalizadaEm' where id='retirada sem número'`);
  assert.deepEqual(await numeros(null,'2026-12-21'),['','101','501']);
  assert.deepEqual((await detalhe(semNumero.pcpId)).diario,nota);
});

test('duas O.S. abertas de mesmo número conservam os dados próprios e somente a original reutiliza o diário antigo', async () => {
  await db.exec(`
    reset role;
    insert into pcp_registros(colecao,id,registro)
      values ('os','irma','{"numero":"101","cliente":"Loja B","vendedor":"Pessoa B","retrabalho":true}');
    insert into painel_ordens values ('a','101','Loja ERP','Pessoa ERP','{"tipo":"Normal","clienteId":"c1"}');
    set local role service_role;
  `);
  const antes = await detalhe('legado');
  const antigo = {origemId:'legado',rev:1,observacoes:[{texto:'Anotação anterior'}]};
  await ler("insert into painel_registros values ('pcp_comercial','101',$1)",[antigo]);
  const os = await detalhe('legado');
  const irma = await detalhe('irma');
  assert.deepEqual(await numeros(null,'2026-12-21'),['','101','101']);
  assert.notEqual(os.chave,irma.chave);
  for (const o of [os,irma]) {
    assert.equal(o.numeroRepetido,true);
    assert.equal(o.ambigua,false);
    assert.equal(o.vendedorERP,undefined);
  }
  assert.deepEqual([os.cliente,os.vendedor,os.whatsapp],['Loja A','Pessoa A','Contato A']);
  assert.deepEqual([irma.cliente,irma.vendedor,irma.whatsapp],['Loja B','Pessoa B',undefined]);
  assert.deepEqual(os.diario,antigo);
  assert.equal(irma.diario,null);
  assert.equal(irma.totalObservacoes,0);
  const nova = {origemId:irma.pcpId,rev:1,observacoes:[{texto:'Correção'}]};
  const atualizado = {...antigo,rev:2,observacoes:[...antigo.observacoes,{texto:'Segunda anotação'}]};
  await conflito(()=>gravar(antes,atualizado,null));
  await gravar(irma,nova);
  await gravar(os,atualizado,antigo);
  await conflito(()=>gravar(os,{...antigo,rev:3},antigo));
  assert.deepEqual(await ler("select id,registro from painel_registros where colecao='pcp_comercial' order by id"),[
    {id:'101',registro:atualizado},{id:irma.chave,registro:nova},
  ]);
  assert.deepEqual((await detalhe('legado')).diario,atualizado);
  assert.deepEqual((await detalhe('irma')).diario,nova);
  await db.exec("update pcp_registros set apagado=true where id='legado'");
  assert.deepEqual(await numeros(os.chave),[]);
  assert.equal((await detalhe('irma')).numeroRepetido,false);
  assert.deepEqual((await detalhe('irma')).diario,nova);
});

test('grava apenas no diário correto, sem expor o texto na fila ou tocar nas fotos e nos campos de origem', async () => {
  const antes = await ler('select * from pcp_registros order by colecao,id');
  const os = await detalhe('legado');
  const diario = { origemId: os.pcpId, rev: 1, observacoes: [{ texto: 'Conferir retirada' }] };
  assert.deepEqual(await gravar(os,diario), diario);
  const resumo = (await fila()).ordens.find(o=>o.chave===os.chave);
  assert.equal(resumo.totalObservacoes, 1);
  assert.equal(resumo.diario, undefined);
  assert.equal(resumo.origemId, os.pcpId);
  assert.doesNotMatch(JSON.stringify(resumo), /Conferir retirada|foto-a|foto-b|item-a|reservado|interno|valorTotal/);
  assert.deepEqual((await detalhe('legado')).diario, diario);
  assert.deepEqual(await ler('select * from painel_registros order by colecao'), [
    { colecao: 'outra_colecao', id: '101', registro: { protegido: true } },
    { colecao: 'pcp_comercial', id: os.chave, registro: diario },
  ]);
  assert.deepEqual(await ler('select * from pcp_registros order by colecao,id'), antes);
});

test('rejeita O.S. trocada, removida ou alterada entre consulta e gravação', async () => {
  const os = await detalhe('legado');
  const nota = { origemId:os.pcpId, rev: 1, observacoes: [] };
  await conflito(() => gravar({ ...os, chave: os.numero },nota));
  await conflito(() => gravar({ ...os, chave: chaveDe('recente') },nota));
  await conflito(() => gravar({ ...os, pcpId: 'recente' },{...nota,origemId:'recente'}));
  await conflito(() => gravar(os,{ ...nota, origemId:'recente' }));
  await db.exec("update pcp_registros set atualizado_em=atualizado_em+interval '1 microsecond' where id='legado'");
  await conflito(() => gravar(os,nota));
  const nova = await detalhe('legado');
  await db.exec("update pcp_registros set apagado=true where id='legado'");
  await conflito(() => gravar(nova,nota));
  assert.deepEqual(await numeros(nova.chave),[]);
  assert.deepEqual(await ler("select * from painel_registros where colecao='pcp_comercial'"), []);
});

test('um diário mais recente prevalece sobre a cópia concorrente mesmo com o mesmo carimbo do PCP', async () => {
  const os = await detalhe('legado');
  const primeiro = { origemId:os.pcpId, rev: 1, observacoes: [{ texto: 'A' }] };
  const segundo = { ...primeiro, rev: 2, observacoes: [...primeiro.observacoes, { texto: 'B' }] };
  await gravar(os,primeiro);
  await gravar(os,segundo,primeiro);
  await conflito(() => gravar(os,{ ...primeiro, rev: 2, observacoes: [] },primeiro));
  assert.deepEqual((await detalhe('legado')).diario, segundo);
});
