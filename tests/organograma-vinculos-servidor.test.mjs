import test from 'node:test';
import assert from 'node:assert/strict';
import { atenderOrganograma } from '../supabase/functions/painel-organograma/consulta.mjs';
import { conferirMapa } from '../supabase/functions/painel-organograma/modelo.mjs';
import { compactar, recompor } from '../src/components/organograma/persistencia.mjs';
import { estrutura } from '../src/components/organograma/estrutura.mjs';

const setor = (e, id) => e.setores.find((s) => s.id === id);
const funcional = (destinoId) => ({ tipo: 'funcional', destinoId });
const lateral = (destinoId) => ({ tipo: 'lateral', destinoId });
function equipe() {
  const e = estrutura({ arte: [['p1', 'Pessoa de teste', 'Cargo de teste']] });
  e.pessoas[0].rhId = 'p1';
  return e;
}

test('documento antigo permanece legível e novas relações sobrevivem à atualização do RH', () => {
  const antes = equipe();
  const legado = compactar(antes);
  assert.deepEqual(recompor(antes, legado).estado, antes);
  const e = equipe();
  const extras = [
    { ...funcional('financeiro'), descricao: 'Aprovação de despesas' },
    funcional('arte'),
    lateral('comercial'),
    lateral('impressao'),
  ];
  setor(e, 'instalacao').vinculos = extras;
  const doc = conferirMapa(antes, JSON.parse(JSON.stringify(compactar(e))));
  assert.equal(doc.schema, 1);
  assert.equal(setor(doc, 'instalacao').pai, 'producao');
  const atual = equipe();
  atual.pessoas[0].nome = 'Nome atualizado';
  const { estado } = recompor(atual, doc);
  assert.deepEqual(setor(estado, 'instalacao').vinculos, extras);
  assert.equal(estado.pessoas.length, 1);
  assert.equal(estado.pessoas[0].nome, 'Nome atualizado');
  assert.deepEqual(compactar(estado), doc);
});

test('a função valida tipos, destinos, descrições, duplicidades e os dois sentidos de colaboração', () => {
  const e = equipe();
  for (const extras of [
    null, {}, [null], [funcional('inexistente')], [lateral('inexistente')], [funcional('instalacao')],
    [lateral('instalacao')], [funcional('producao')], [funcional('arte'), funcional('arte')],
    [lateral('arte'), lateral('arte')], [{ ...funcional('arte'), tipo: 'principal' }],
    [{ ...lateral('arte'), descricao: 'x'.repeat(121) }], [{ ...lateral('arte'), descricao: 123 }],
    [{ ...funcional('arte'), nome: 'Informação indevida' }],
  ]) {
    const doc = compactar(e);
    setor(doc, 'instalacao').vinculos = extras;
    assert.throws(() => conferirMapa(e, doc), JSON.stringify(extras));
  }
  const doc = compactar(e);
  setor(doc, 'arte').vinculos = [lateral('instalacao')];
  setor(doc, 'instalacao').vinculos = [lateral('arte')];
  assert.throws(() => conferirMapa(e, doc), /colaboração/);
  setor(doc, 'arte').vinculos = [];
  setor(doc, 'arte').ativo = false;
  assert.throws(() => conferirMapa(e, doc), /ativo/);
});

test('dois caminhos à mesma raiz são aceitos, ciclo misto é recusado e colaboração circular é válida', () => {
  const e = equipe();
  const doc = compactar(e);
  setor(doc, 'arte').vinculos = [funcional('instalacao')];
  setor(doc, 'instalacao').vinculos = [funcional('financeiro')];
  assert.doesNotThrow(() => conferirMapa(e, doc));
  setor(doc, 'producao').pai = 'arte';
  assert.throws(() => conferirMapa(e, doc), /ciclo/);
  setor(doc, 'producao').pai = 'diretoria';
  setor(doc, 'financeiro').vinculos = [funcional('arte')];
  assert.throws(() => conferirMapa(e, doc), /ciclo/);
  setor(doc, 'arte').vinculos = [lateral('instalacao')];
  setor(doc, 'instalacao').vinculos = [lateral('financeiro')];
  setor(doc, 'financeiro').vinculos = [lateral('arte')];
  assert.doesNotThrow(() => conferirMapa(e, doc));
});

test('cliente que omite os vínculos não apaga relações, remoção explícita é versionada', async () => {
  const e = equipe();
  const salvoEm = '2026-12-16T00:00:00Z';
  const anterior = compactar(e);
  setor(anterior, 'arte').vinculos = [lateral('comercial')];
  const gravados = [];
  async function salvar(documento) {
    const req = new Request('https://teste.invalid', {
      method: 'POST',
      body: JSON.stringify({ action: 'salvar', anterior: 4, documento }),
    });
    const res = await atenderOrganograma(req, {
      autenticar: () => ({ sub:'teste', master:true, exp:Date.now()/1000+900 }),
      revogado: () => false,
      lerMapa: () => ({ documento:anterior, versao:4, salvoEm }),
      carregar: () => e,
      conferirMapa,
      gravarMapa: (n, doc) => {
        gravados.push(doc);
        return { versao:n+1, salvoEm };
      },
    });
    return res.status;
  }
  const doc = compactar(e);
  assert.equal(await salvar(doc), 409);
  setor(doc, 'arte').vinculos = [lateral('arte')];
  assert.equal(await salvar(doc), 422);
  assert.equal(gravados.length, 0);
  setor(doc, 'arte').vinculos = [];
  assert.equal(await salvar(doc), 200);
  assert.deepEqual(gravados, [doc]);
});
