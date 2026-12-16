import { before, after, beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

// Banco em memória, fichas fictícias. A implementação do sync pertence ao RH.
// O substituto local reproduz a gravação por revisão e a resposta de conflito.
const db = new PGlite();
const migracao = (nome) => readFileSync(new URL('../supabase/migrations/' + nome, import.meta.url), 'utf8');
const assinatura = 'public.painel_organograma_gestor(text,text,text,integer,bigint,text)';
const ler = async (sql, args = []) => (await db.query(sql, args)).rows;
const alterar = async (opcoes = {}) => {
  const { pessoa = 'alvo', gestor = 'novo', anterior = 'antigo', mapa = 1, rh = 4, autor = 'direcao' } = opcoes;
  const [r] = await ler('select public.painel_organograma_gestor($1,$2,$3,$4,$5,$6) as resposta', [
    pessoa, gestor, anterior, mapa, rh, autor,
  ]);
  return r.resposta;
};
const ficha = async () => (await ler("select registro, rh_versao from registros where colecao='colaboradores' and id='alvo'"))[0];
const historico = async () => ler("select registro from registros where colecao='alteracoes'");

before(async () => {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create table perfis (colaborador_id text, perfil text, ativo boolean);
    create table registros (
      colecao text, id text, registro jsonb, apagado boolean not null default false,
      rh_versao bigint not null default 4, primary key (colecao, id)
    );
    grant select, update on perfis, registros to service_role;
    create function rh_gravar_seguro(text,text,jsonb,bigint,text,boolean) returns jsonb
    security definer language plpgsql set search_path = public, pg_temp as $$
    declare nova bigint;
    begin
      if $6 or $3->>'id' is distinct from $2 then raise exception 'Registro inválido'; end if;
      if $1 = 'colaboradores' then
        update registros set registro = $3, rh_versao = rh_versao + 1
        where colecao = $1 and id = $2 and rh_versao = $4 and not apagado returning rh_versao into nova;
      elsif $1 = 'alteracoes' and $4 = 0 and current_setting('teste.falhar', true) is distinct from 'sim' then
        insert into registros (colecao, id, registro, rh_versao) values ($1, $2, $3, 1) returning rh_versao into nova;
      end if;
      if nova is null then return '{"conflito":true,"servidor":{"interno":true}}'; end if;
      return jsonb_build_object('ok', true, 'versao', nova);
    end $$;
    insert into perfis values ('direcao','ADMIN_RH',true), ('inativo','ADMIN_RH',false), ('novo','GESTOR',true);
    insert into registros (colecao, id, registro)
    select 'colaboradores', chave, jsonb_build_object('id',chave,'nome','Exemplo ' || chave,
      'gestorId',gestor,'empresa','Impresilk','outros',jsonb_build_object('interno',true)) || extra::jsonb
    from (values
      ('direcao',null,'{}'), ('antigo','direcao','{}'), ('alvo','antigo','{}'),
      ('novo','direcao','{"empresa":null}'), ('oculto','alvo','{}'), ('abaixo','oculto','{}'),
      ('inativo',null,'{}'), ('fora',null,'{"empresa":"Outra"}'),
      ('desligado',null,'{"dataDesligamento":"2026-01-01"}'), ('saiu',null,'{"statusId":"inativo"}'),
      ('apagado',null,'{}'), ('ciclo-a','ciclo-b','{}'), ('ciclo-b','ciclo-a','{}'),
      ('orfao','desligado','{}')
    ) f(chave,gestor,extra);
    update registros set apagado=true, rh_versao=0 where id='apagado';
  `);
  await db.exec(migracao('20261215211943_painel_organograma_versoes.sql'));
  await db.exec(migracao('20261216125422_organograma_gestor_rh.sql'));
});
beforeEach(async () => {
  await db.exec('begin; set local role service_role');
});
afterEach(async () => db.exec('rollback'));
after(async () => db.close());

async function criarMapa() {
  await db.exec(`insert into painel_organograma_versoes (versao,autor,documento)
    values (1,'teste','{"schema":1,"setores":[{"id":"equipe"}],"fora":["oculto"],"vagas":[],"cobertura":[],"parametros":{},"pessoas":[{"id":"alvo"}]}')`);
}

test('somente service_role pode chamar a função, sem elevação de privilégios', async () => {
  const [resultado] = await ler(`
    select prosecdef, has_function_privilege('anon', oid, 'execute') as anon,
      has_function_privilege('authenticated', oid, 'execute') as autenticado,
      has_function_privilege('service_role', oid, 'execute') as servico
    from pg_proc where oid = $1::regprocedure`, [assinatura]);
  assert.deepEqual(resultado, { prosecdef: false, anon: false, autenticado: false, servico: true });
});

test('a primeira abertura aceita versão zero e corrige um vínculo com ficha desligada', async () => {
  assert.deepEqual(await alterar({ pessoa: 'orfao', anterior: null, mapa: 0 }), {
    status: 200, pessoaId: 'orfao', gestorId: 'novo', versaoRH: 5,
  });
});

test('recusa conflito, ciclo, inativos e autor inválido sem gravar ou revelar fichas', async () => {
  await criarMapa();
  const antes = await ler('select * from registros order by colecao,id');
  for (const dados of [{ mapa: 0 }, { mapa: 2 }, { rh: 3 }, { anterior: null }, { anterior: 'novo' }]) {
    assert.deepEqual(await alterar(dados), { status: 409 }, JSON.stringify(dados));
  }
  for (const dados of [
    { gestor: 'alvo' }, { gestor: 'abaixo' }, { gestor: 'ciclo-a' }, { gestor: 'antigo' },
    { gestor: '' }, { gestor: 'desconhecido' }, { autor: 'inativo' }, { autor: 'novo' },
    { autor: null }, { mapa: null }, { rh: null }, { pessoa: 'apagado', rh: 0 },
    ...['oculto','desligado','saiu','apagado','fora'].flatMap((id) => [
      { gestor: id }, { pessoa: id, anterior: id === 'oculto' ? 'alvo' : null },
    ]),
  ]) {
    assert.deepEqual(await alterar(dados), { status: 422 }, JSON.stringify(dados));
  }
  assert.deepEqual(await ler('select * from registros order by colecao,id'), antes);
});

test('falha no histórico desfaz a alteração inteira', async () => {
  await criarMapa();
  const antes = await ficha();
  await db.exec("savepoint alterar; set local teste.falhar='sim'");
  try {
    await assert.rejects(alterar(), /histórico/);
  } finally {
    await db.exec('rollback to savepoint alterar');
  }
  assert.deepEqual(await ficha(), antes);
});

test('muda e remove o gestor preservando os demais campos, autoria e a versão do mapa', async () => {
  await criarMapa();
  const antes = await ficha();
  assert.deepEqual(await alterar(), { status: 200, pessoaId: 'alvo', gestorId: 'novo', versaoRH: 5 });
  const depois = await ficha();
  const { atualizadoEm, ...campos } = depois.registro;
  assert.match(atualizadoEm, /^\d{4}-\d\d-\d\dT.*Z$/);
  assert.deepEqual(campos, { ...antes.registro, gestorId: 'novo' });
  assert.equal(depois.rh_versao, 5);
  assert.deepEqual(await alterar(), { status: 409 });
  const eventos = (await historico()).filter((e) => e.registro.registroId === 'alvo');
  assert.equal(eventos.length, 1);
  const { registro } = eventos[0];
  assert.equal(registro.acao, 'ALTEROU');
  assert.equal(registro.colecao, 'colaboradores');
  assert.equal(registro.colaboradorId, 'alvo');
  assert.equal(registro.usuarioColaboradorId, 'direcao');
  assert.equal(registro.criadoEm, atualizadoEm);
  assert.deepEqual(registro.mudancas, [{ campo: 'Gestor', de: 'antigo', para: 'novo' }]);
  assert.doesNotMatch(JSON.stringify(registro), /interno/);
  assert.deepEqual(await alterar({ anterior: 'novo', gestor: null, rh: 5 }), {
    status: 200, pessoaId: 'alvo', gestorId: null, versaoRH: 6,
  });
  assert.equal((await ficha()).registro.gestorId, null);
  assert.equal((await ler('select versao from painel_organograma_versoes')).length, 1);
});
