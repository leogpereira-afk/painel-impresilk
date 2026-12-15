import test from 'node:test';
import assert from 'node:assert/strict';
import { conferirMapa } from '../supabase/functions/painel-organograma/modelo.mjs';
import { compactar, recompor } from '../src/components/organograma/persistencia.mjs';
import { montarRH } from '../src/components/organograma/montar-rh.mjs';
import { malha, mover, realocar } from '../src/components/organograma/mapa.mjs';
import { caminhoSetor, salvarMapa } from '../src/components/organograma/vinculos.mjs';
import { recortar } from '../src/components/organograma/visibilidade.mjs';

const fichas = [
  { id: 'a', nome: 'Nome reservado A', cargo: 'Gerente reservado', setor: 'Comercial' },
  { id: 'b', nome: 'Nome reservado B', cargo: 'Cargo reservado', setor: 'Arte' },
  { id: 'c', nome: 'Nome reservado C', cargo: 'Cargo reservado', setor: 'Arte' },
];
const rh = (pessoas = fichas) => montarRH({ pessoas, areas: [], data: 'teste' }).estado;
const setor = (estado, id) => estado.setores.find((s) => s.id === id);
const json = (v) => JSON.parse(JSON.stringify(v));
function editar() {
  const e = rh();
  const [a, b, c] = e.pessoas;
  Object.assign(a, { setorId: 'arte', ausente: true, skills: ['Corel'], vinculo: 'v-01' });
  e.pessoas = [c, a, b];
  Object.assign(setor(e, 'comercial'), { dono: '', gerentes: [], posicao: null });
  Object.assign(setor(e, 'arte'), {
    nome: 'Criação e design',
    pai: 'producao',
    dono: 'a',
    coLideres: ['b'],
    gerentes: ['a', 'b'],
    equipes: [{ id: 'fea22112-8acf-45a2-a674-0ba01afc3133', nome: 'Equipe 1', membros: ['b', 'a'] }],
    alvo: 5,
    skills: ['Design'],
    posicao: { x: 0, y: 980 },
  });
  setor(e, 'laser').ativo = false;
  e.setores.unshift({
    id: 'acabamento-2',
    nome: 'Expedição',
    area: 'Gestão',
    pai: 'arte',
    ativo: true,
    alvo: 2,
    skills: [],
    dono: '',
  });
  e.cobertura = [
    { titularId: 'a', substitutoId: 'c' },
    { titularId: 'c', substitutoId: 'b' },
  ];
  e.vagas = [
    {
      id: 'v1',
      setorId: 'arte',
      cargo: 'Auxiliar',
      quantidade: 2,
      motivo: 'Demanda',
      urgencia: 'Alta',
      aberta: true,
    },
  ];
  e.parametros = { limites: { 'arte.fila': { amarelo: null, vermelho: 3 } }, feriados: ['2026-12-25'] };
  return e;
}

test('salva e reabre o quadro completo em JSON preservando ordem, posições, ligações e ocultos', () => {
  const original = editar();
  const ocultos = new Set(['a']);
  const documento = json(compactar(original, ocultos));
  assert.deepEqual(Object.keys(documento).sort(), [
    'cobertura',
    'fora',
    'parametros',
    'pessoas',
    'schema',
    'setores',
    'vagas',
  ]);
  assert.equal(documento.schema, 1);
  assert.deepEqual(documento.fora, ['a']);
  const oficial = rh();
  const antes = structuredClone(oficial);
  const { estado, fora } = recompor(oficial, documento);
  assert.deepEqual(estado, original);
  assert.deepEqual(fora, ocultos);
  assert.deepEqual(compactar(estado, fora), documento);
  const visivel = recortar(estado, fora);
  assert.deepEqual(
    visivel.pessoas.map((p) => p.id),
    ['c', 'b']
  );
  assert.equal(setor(visivel, 'arte').dono, 'b');
  assert.deepEqual(setor(visivel, 'arte').equipes[0].membros, ['b']);
  setor(estado, 'arte').posicao.y = 1;
  estado.pessoas[1].skills.push('Novo');
  assert.deepEqual(oficial, antes);
  assert.deepEqual(documento, compactar(original, ocultos));
});

test('permite apenas campos editáveis e não duplica informações privadas das fichas', () => {
  const e = editar();
  const esperado = compactar(e);
  const arte = setor(e, 'arte');
  for (const alvo of [
    e,
    arte,
    arte.posicao,
    arte.equipes[0],
    e.pessoas[0],
    e.cobertura[0],
    e.vagas[0],
    e.parametros,
    e.parametros.limites['arte.fila'],
  ])
    alvo.fotoDataUrl = 'conteúdo privado';
  e.historico.push({ acao: 'Pessoa: Nome reservado A' });
  const doc = compactar(e);
  assert.deepEqual(doc, esperado);
  assert.doesNotMatch(
    JSON.stringify(doc),
    /reservado|privado|rhId|fotoDataUrl|historico|origemRH|setorBase|semEmpresa/i
  );
  assert.deepEqual(Object.keys(doc.pessoas[0]).sort(), ['ausente', 'id', 'setorId', 'skills', 'vinculo']);
  assert.throws(() => compactar(e, new Set(['zzz'])), /fora/);
  e.pessoas[0].rhId = 'outra';
  assert.throws(() => compactar(e), /RH/);
});

test('renova dados oficiais e preserva organização quando mudam nome, cargo e setor do RH', () => {
  const doc = compactar(editar());
  const oficial = rh([
    { ...fichas[0], nome: 'Atual', cargo: 'Atualizado', setor: 'Outro setor' },
    fichas[2],
    fichas[1],
  ]);
  const { estado } = recompor(oficial, doc);
  assert.deepEqual(estado.pessoas[1], { ...oficial.pessoas[0], ...doc.pessoas[1] });
  assert.equal(estado.pessoas[1].setorId, 'arte');
  assert.equal(estado.pessoas[1].setorBase, 'rh-outro-setor');
  assert.deepEqual(compactar(estado), doc);
});

test('remove desligados dos vínculos, mantém os demais e acomoda admissões sem reabrir setor encerrado', () => {
  const doc = compactar(editar(), new Set(['a', 'b']));
  const oficial = rh([
    fichas[1],
    fichas[2],
    { id: 'd', nome: 'Admissão D', setor: 'Laser e UV' },
    { id: 'e', nome: 'Admissão E', setor: 'Arte' },
    { id: 'f', nome: 'Admissão F', setor: 'Frota', cargo: 'Gerente' },
  ]);
  const { estado, fora } = recompor(oficial, doc);
  assert.deepEqual(
    estado.pessoas.map((p) => [p.id, p.setorId]),
    [
      ['c', 'arte'],
      ['b', 'arte'],
      ['d', 'a-classificar'],
      ['e', 'arte'],
      ['f', 'rh-frota'],
    ]
  );
  assert.deepEqual(fora, new Set(['b']));
  assert.equal(setor(estado, 'laser').ativo, false);
  assert.equal(setor(estado, 'rh-frota').dono, 'f');
  const arte = setor(estado, 'arte');
  assert.equal(arte.dono, 'b');
  assert.deepEqual(arte.coLideres, []);
  assert.deepEqual(arte.gerentes, ['b']);
  assert.deepEqual(arte.equipes[0].membros, ['b']);
  assert.equal(arte.alvo, 5);
  assert.deepEqual(estado.cobertura, [{ titularId: 'c', substitutoId: 'b' }]);
  assert.deepEqual(recompor(oficial, json(compactar(estado, fora))), { estado, fora });
});

test('rejeita documentos malformados, chaves extras, ciclos e referências inválidas sem apagar o mapa', () => {
  const oficial = rh();
  const doc = compactar(editar());
  for (const adulterar of [
    (d) => (d.schema = 2),
    (d) => (d.historico = []),
    (d) => (d.setores = []),
    (d) => (d.pessoas = []),
    (d) => d.pessoas.push(d.pessoas[0]),
    (d) => (d.pessoas[0].nome = 'Não permitido'),
    (d) => (d.pessoas[0].skills = [{}]),
    (d) => (d.pessoas[0].ausente = 1),
    (d) => (d.fora = ['b', 'b']),
    (d) => (d.fora = ['externo']),
    (d) => (setor(d, 'arte').pai = 'acabamento-2'),
    (d) => (setor(d, 'arte').posicao.y = -1),
    (d) => (setor(d, 'arte').posicao.extra = 42),
    (d) => setor(d, 'arte').equipes[0].membros.push('externo'),
    (d) => (setor(d, 'arte').equipes[0].foto = 'Não permitido'),
    (d) => (d.cobertura[0].titularId = 'externo'),
    (d) => (d.vagas[0].quantidade = 0),
    (d) => (d.parametros.limites['arte.fila'].extra = true),
    (d) => (d.parametros.limites.constructor = { amarelo: 2, vermelho: 3 }),
  ]) {
    const invalido = json(doc);
    adulterar(invalido);
    assert.throws(() => recompor(oficial, invalido), String(adulterar));
    assert.throws(() => conferirMapa(oficial, invalido), String(adulterar));
  }
  assert.deepEqual(compactar(recompor(oficial, doc).estado), doc);
});

test('uma segunda sessão recupera o desenho e a hierarquia gerados pelos controles de edição', () => {
  const original = rh();
  const em = '2026-12-15T17:00:00Z';
  const transferido = realocar(original, 'a', 'arte', 'c', em);
  const mapa = mover(malha(transferido.setores), 'comercial', 2048, 1128);
  const editado = salvarMapa(transferido, mapa, { comercial: 'arte', producao: '' }, em);
  const { estado } = recompor(rh(), json(compactar(editado)));
  assert.deepEqual(malha(estado.setores), mapa);
  assert.deepEqual(
    caminhoSetor(estado.setores, 'recepcao').map((s) => s.id),
    ['diretoria', 'arte', 'comercial', 'recepcao']
  );
  assert.equal(setor(estado, 'producao').pai, '');
  assert.equal(setor(estado, 'comercial').dono, '');
  assert.deepEqual(
    estado.pessoas.filter((p) => p.setorId === 'arte').map((p) => p.id),
    ['b', 'a', 'c']
  );
  assert.equal(estado.historico.length, 0);
  assert.deepEqual(original, rh());
});

test('a função exige exatamente as fichas atuais incluindo ocultos e não depende de nomes ou fotos', () => {
  const quadro = { pessoas: fichas.map(({ id }) => ({ id })) };
  const doc = json(compactar(editar(), new Set(['a'])));
  const copia = conferirMapa(quadro, doc);
  assert.deepEqual(copia, doc);
  assert.notEqual(copia.pessoas[0], doc.pessoas[0]);
  assert.deepEqual(conferirMapa(rh(), doc), doc);
  for (const pessoas of [
    [],
    [{ id: 'b' }, { id: 'c' }],
    [...quadro.pessoas, { id: 'd' }],
    [{ id: 'a' }, { id: 'a' }, { id: 'c' }],
    [{ id: 'externo' }, { id: 'b' }, { id: 'c' }],
  ])
    assert.throws(() => conferirMapa({ pessoas }, doc), /RH/);

  const alterado = compactar(rh());
  alterado.pessoas[1].id = 'externo';
  assert.throws(() => conferirMapa(quadro, alterado), /RH/);
  const ocultoOmitido = compactar(rh(), new Set(['b']));
  ocultoOmitido.pessoas.splice(1, 1);
  ocultoOmitido.fora = [];
  assert.throws(() => conferirMapa(quadro, ocultoOmitido), /RH/);
});
