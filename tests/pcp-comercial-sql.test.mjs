import { after, afterEach, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const sql = ['20261222212048_pcp_comercial_consulta','20261222213350_pcp_comercial_contatos',
  '20261222220417_pcp_comercial_carteira',
  '20261222222200_pcp_comercial_sincronizar','20261222222201_pcp_comercial_mubisys',
  '20261223103500_pcp_comercial_tempos','20261223104000_pcp_comercial_visao']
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
const sincronizar = async (ordens, em='2026-01-02T12:00:00Z', completa=true) =>
  (await ler('select public.painel_pcp_comercial_sincronizar($1) n',[{em,ordens,completa}]))[0].n;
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
    create role service_role bypassrls;
    create table acesso_conta(id uuid primary key);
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
      ('os','legado','{"numero":" 101 ","origemMubisys":true,"cliente":"Loja A","vendedor":"Pessoa A","whatsapp":"Contato A","dataEntrada":"2020-01-01","instalacao":{"data":"2026-12-21","obs":"interno"},"layoutFotoId":"foto-a","fotosRetornoIds":["foto-b"],"obsPCP":"reservado","valorTotal":100,"itens":[{"id":"item-a"}]}',false),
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
  await sincronizar({101:'PRODUCAO'},'2026-01-01T12:00:00Z');
});
afterEach(async () => db.exec('rollback'));
after(async () => db.close());

test('as funções exigem o papel de serviço e preservam os privilégios do chamador', async () => {
  for (const assinatura of [
    'public.painel_pcp_comercial_sincronizar(jsonb)',
    'public.painel_pcp_comercial_amostrar()',
    'public.painel_pcp_comercial_referencias(jsonb)',
    'public.painel_pcp_comercial_movimentos(jsonb,boolean)',
    'public.painel_pcp_comercial_metricas(text,date)',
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
  assert.deepEqual(dados.ordens.map(o => o.numero).sort(), ['101','103']);
  for(const o of dados.ordens)assert.equal(o.chave,chaveDe(o.pcpId));
  assert.equal(dados.temBase, true);
  assert.deepEqual({...dados.sincronizacao,em:new Date(dados.sincronizacao.em).toISOString()}, { ok:true,completa:true,em:'2026-01-01T12:00:00.000Z' });
  assert.deepEqual(await numeros(chaveDe('baixada'), '2026-12-01'), []);
  assert.deepEqual(await numeros(chaveDe('baixada')), ['102']);
  assert.deepEqual(await numeros(chaveDe('apagada')), []);
  assert.deepEqual(await numeros('101'), []);
  assert.deepEqual(await numeros('legado'), []);
  await db.exec(`update pcp_registros set apagado=true where colecao='os'`);
  assert.equal((await fila()).ordens[0].chave,'mubi:101');
  await db.exec('reset role; truncate painel_pcp_comercial_carteira; set local role service_role;');
  assert.equal((await fila()).temBase,false);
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
  assert.deepEqual(await numeros(null,'2026-12-21'), ['101']);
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
  await sincronizar(Object.fromEntries([101,301,302,303,304,305,306].map(n=>[n,'PRODUCAO'])));
  const { ordens } = await fila(null,'2026-12-21');
  const porId = new Map(ordens.map(o=>[o.pcpId,o]));
  assert.equal(ordens.length,7);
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


test('a carteira contém uma linha por número, inclui a baixa local, exclui os extras e não altera o PCP',async()=>{
  await db.exec(`
    reset role;
    insert into pcp_registros (colecao,id,registro) values
      ('os','outra','{"numero":"101","cliente":"Cliente B","whatsapp":"Telefone B"}'),
      ('os','fora','{"numero":"401","origemMubisys":true,"erpSaiuDaCarteiraEm":"2026-01-01"}');
    insert into painel_registros values ('pcp_comercial','101','{"origemId":"legado","rev":1}');
    set local role service_role;
  `);
  const antes=await ler('select * from pcp_registros order by id');
  assert.equal(await sincronizar({101:'PRODUCAO',102:'PENDENTE',103:'PAUSADO',999:'CONCLUIDO'}),4);
  assert.deepEqual(await numeros(null,'2026-12-21'),['101','102','103','999']);
  const original=await detalhe('legado');
  assert.equal(original.diario.origemId,'legado');
  assert.equal(original.whatsapp,'Contato A');
  assert.deepEqual(await numeros(chaveDe('outra')),[]);
  for(const id of ['fora','vazia'])assert.deepEqual(await numeros(chaveDe(id)),[]);
  const os=await detalhe('baixada');
  assert.equal(os.baixaLocalEm,'2026-09-25T14:00:00Z');
  assert.equal(os.abertaMubisys,true);
  assert.equal(os.finalizadaEm,undefined);
  assert.equal(os.statusERP,'PENDENTE');
  const nova=(await fila('mubi:999')).ordens[0];
  assert.equal(nova.pcpId,undefined);
  assert.equal(nova.statusERP,'CONCLUIDO');
  assert.equal(nova.diario,null);
  await sincronizar({101:'PRODUCAO',999:'PRODUCAO'},'2026-01-03T12:00:00Z');
  assert.deepEqual(await numeros(null,'2026-12-01'),['101','103','999']);
  assert.equal((await detalhe('recente')).finalizadaEm,'2026-12-01T13:00:00Z');
  assert.deepEqual(await ler('select * from pcp_registros order by id'),antes);
});

test('número ambíguo não mistura observações, e a gravação continua vinculada à origem',async()=>{
  await db.exec(`
    reset role;
    insert into pcp_registros (colecao,id,registro)
      values ('os','irma','{"numero":"101","origemMubisys":true,"whatsapp":"Outro contato"}');
    insert into painel_registros values ('pcp_comercial','101','{"origemId":"legado","rev":1}');
    set local role service_role;
  `);
  assert.deepEqual(await numeros(null,'2026-12-21'),['101']);
  const os=(await fila('mubi:101')).ordens[0];
  assert.equal(os.pcpId,undefined);
  assert.equal(os.whatsapp,undefined);
  assert.equal(os.diario,null);
  assert.deepEqual(await numeros(chaveDe('legado')),[]);
  await conflito(()=>gravar({...os,pcpId:'legado'},{origemId:'legado'}));
  await db.exec("update pcp_registros set apagado=true where id='irma'");
  assert.equal((await detalhe('legado')).diario.origemId,'legado');
});

test('carga parcial, antiga, vazia ou inválida preserva a carteira privada anterior',async()=>{
  const orig={101:'PRODUCAO',102:'PENDENTE',103:'PAUSADO',105:'CONCLUIDO'};
  await sincronizar(orig);
  for(const args of [[orig],[orig,'2026-01-05',false],[{},'2026-01-05'],[{'bad':'PRODUCAO'},'2026-01-05'],[{101:'ENTREGUE'},'2026-01-05'],[{101:'PRODUCAO'},'2026-01-05']]){
    await db.exec('savepoint tentativa');
    await assert.rejects(sincronizar(...args));
    await db.exec('rollback to savepoint tentativa');
  }
  assert.deepEqual((await ler('select ordens from painel_pcp_comercial_carteira'))[0].ordens,orig);
  for(const role of ['anon','authenticated']) {
    const [p]=await ler("select has_table_privilege($1,'public.painel_pcp_comercial_carteira','select,update,insert,delete') ler",[role]);
    assert.equal(p.ler,false);
  }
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

const metricas = async (id=null,desde=null) =>
  (await ler('select public.painel_pcp_comercial_metricas($1,$2) as dados',[id,desde]))[0].dados;
const amostras = async (id='legado') => ler(
  'select em,estado from painel_pcp_comercial_amostras where chave=$1 order by id',[chaveDe(id)]);

test('o servidor só lê exceções, com vínculo de conta e sem acesso público',async()=>{
  const [r]=await ler(`select relrowsecurity,has_table_privilege('service_role',oid,'select') leitura,
    has_table_privilege('service_role',oid,'update,insert,delete') escrita,
    has_table_privilege('authenticated',oid,'select,insert,update,delete') autenticado,
    has_table_privilege('anon',oid,'select,insert,update,delete') anon
    from pg_class where oid='public.painel_pcp_comercial_visao'::regclass`);
  assert.deepEqual(r,{relrowsecurity:true,leitura:true,escrita:false,autenticado:false,anon:false});
});

test('amostra no servidor só em mudanças e registra uma interrupção por ausência',async()=>{
  const [primeira]=await amostras();
  assert.equal(primeira.estado.statusERP,'PRODUCAO');
  assert.ok(Number.isFinite(Date.parse(primeira.em)));
  assert.notEqual(new Date(primeira.em).toISOString(),'2026-01-01T12:00:00.000Z');
  await sincronizar({101:'PRODUCAO',999:'PAUSADO'});
  assert.equal((await amostras()).length,1);
  await sincronizar({101:'PENDENTE',999:'PAUSADO'},'2026-01-03');
  await sincronizar({999:'PAUSADO'},'2026-01-04');
  await sincronizar({999:'PAUSADO'},'2026-01-05');
  await sincronizar({101:'PENDENTE',999:'PAUSADO'},'2026-01-06');
  const {ordens}=await metricas(null,'2026-12-21');
  assert.deepEqual(ordens.map(o=>o.numero),['101','999']);
  assert.deepEqual(ordens[0].amostras.map(m=>m.estado?.statusERP??null),['PRODUCAO','PENDENTE',null,'PENDENTE']);
  assert.ok(ordens[0].amostras.every((m,i,l)=>!i||Date.parse(m.em)>=Date.parse(l[i-1].em)));
  assert.deepEqual(ordens[0].movimentos,[]);
  assert.equal(ordens[1].amostras.length,1);
  assert.deepEqual((await metricas('inexistente')).ordens,[]);
  const [permissoes]=await ler(`select relrowsecurity,
    has_table_privilege('anon',oid,'select,insert,update,delete') anon,
    has_table_privilege('authenticated',oid,'select,insert,update,delete') autenticado,
    has_table_privilege('service_role',oid,'update,delete') altera
    from pg_class where oid='public.painel_pcp_comercial_amostras'::regclass`);
  assert.deepEqual(permissoes,{relrowsecurity:true,anon:false,autenticado:false,altera:false});
});

test('o histórico de tempo seleciona só os marcos do diário válido e protege os dados internos',async()=>{
  const o=await detalhe('legado');
  const mov={em:'2026-01-01T13:00:00Z',de:'producao',para:'retrabalho',chave:'a'};
  const voltar={em:'2026-01-01T13:01:00Z',de:'retrabalho',para:'producao',chave:'b',desfazerDe:'a'};
  const ajuste={etapa:'producao',marco:'[]'};
  const diario={origemId:o.pcpId,rev:2,ajuste:{...ajuste,motivo:'restrito',setor:'restrito'},
    observacoes:[{texto:'restrito'}],movimentacoes:[voltar,{...mov,motivo:'restrito',autor:'restrito',usuario:'restrito'}]};
  await ler("insert into painel_registros values ('pcp_comercial','101',$1)",[diario]);
  await db.exec(`update pcp_registros set registro=registro||'{
    "osOriginal":"2345","regularizacaoSaida":{"situacao":"regularizada","por":"restrito",
       "saidaReferencia":{"dia":"2026-01-02","hora":"10:00","nome":"restrito"}}
  }' where id='legado'`);
  await sincronizar({101:'PRODUCAO'});
  const antes=await amostras();
  assert.equal(antes.length,2);
  assert.doesNotMatch(JSON.stringify(antes),/Contato|Loja|Pessoa|restrito|interno|foto|2345|reservado|item-a/);
  assert.equal(antes[1].estado.osOriginal,true);
  assert.equal(antes[1].estado.movimentoId,'b');
  assert.deepEqual(antes[1].estado.ajuste,ajuste);
  assert.deepEqual(antes[1].estado.regularizacaoSaida.saidaReferencia,{dia:'2026-01-02',hora:'10:00'});
  for(const chave of [null,o.chave]){
    const item=(await metricas(chave)).ordens.find(x=>x.chave===o.chave);
    assert.deepEqual(item.movimentos,[voltar,mov]);
    assert.equal(item.diario,undefined);
    assert.deepEqual(item.ajuste,ajuste);
    assert.doesNotMatch(JSON.stringify(item),/restrito|observacoes|motivo|fotos/);
  }
  await gravar(o,{...diario,rev:3,observacoes:[{texto:'outra'}]},diario);
  await sincronizar({101:'PRODUCAO'},'2026-01-03');
  assert.equal((await amostras()).length,2);
  await ler("insert into painel_registros values ('pcp_comercial',$1,$2)",[o.chave,{...diario,origemId:'outra'}]);
  const registro=(await metricas(o.chave)).ordens[0];
  assert.deepEqual(registro.movimentos,[]);
  assert.equal(registro.ajuste,undefined);
  await sincronizar({101:'PRODUCAO'},'2026-01-04');
  assert.equal((await amostras()).at(-1).estado.movimentoId,undefined);
});

test('saída aberta gera novo marco quando muda o dia de São Paulo, encerrada não repete',async()=>{
  await db.exec(`update pcp_registros set registro=registro||'{"horaSaida":"09:00"}' where id='legado'`);
  await sincronizar({101:'PRODUCAO'});
  const outroDia=()=>db.exec(`reset role;
    update painel_pcp_comercial_amostras set em=em-interval '1 day';
    set local role service_role;`);
  await outroDia();
  await sincronizar({101:'PRODUCAO'},'2026-01-03');
  await sincronizar({101:'PRODUCAO'},'2026-01-04');
  assert.equal((await amostras()).length,3);
  await db.exec(`update pcp_registros set registro=registro||'{"horaRetorno":"17:00"}' where id='legado'`);
  await sincronizar({101:'PRODUCAO'},'2026-01-05');
  await outroDia();
  await sincronizar({101:'PRODUCAO'},'2026-01-06');
  assert.equal((await amostras()).length,4);
});

test('falha ao registrar uma amostra não impede a sincronização nem altera o histórico anterior',async()=>{
  const antes=await amostras();
  await db.exec('reset role; revoke insert on painel_pcp_comercial_amostras from service_role; set local role service_role');
  assert.equal(await sincronizar({101:'PAUSADO'}),1);
  assert.equal((await detalhe('legado')).statusERP,'PAUSADO');
  assert.deepEqual(await amostras(),antes);
});
