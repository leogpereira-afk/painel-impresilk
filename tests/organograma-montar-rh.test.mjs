import test from 'node:test';
import assert from 'node:assert/strict';
import { montarRH } from '../src/components/organograma/montar-rh.mjs';
import { arquivoPrivado, lerArquivo } from '../src/components/organograma/arquivo.mjs';
import { sugerida } from '../src/components/organograma/cadastro.mjs';

const dados = (pessoas) => ({ data: 'Leitura de teste', areas: ['Área de teste'], pessoas });
const ficha = (id, campos = {}) => ({
  id,
  nome: 'Pessoa de teste',
  area: 'Área de teste',
  cargo: 'Função de teste',
  ...campos,
});
const foto = 'data:image/png;base64,AA==';

test('a referência do RH conserva os cartões vazios e prioriza setor, subárea, cargo e área', () => {
  const { estado } = montarRH(
    dados([
      ficha('a', { setor: '  MONTAGEM  ', subarea: 'Comercial', cargo_id: 'projetista' }),
      ficha('b', { setor: ' ', subarea: 'Instalação', cargo_id: 'atendente-comercial' }),
      ficha('c', { cargo_id: 'designer-grafico', area_id: 'producao' }),
      ficha('d', { area_id: 'producao' }),
      ficha('e', { cargo: 'Assistente Financeiro' }),
      ficha('f', { cargo_id: 'operador-cnc' }),
      ficha('g', { cargo_id: 'assistente-suprimentos' }),
      ficha('h', { cargo_id: 'lider-montagem-portas' }),
    ])
  );
  assert.equal(estado.setores.length, 17);
  assert.deepEqual(
    estado.pessoas.map((p) => [p.setorId, p.origemRH, sugerida(p)]),
    [
      ['montagem', 'Setor', false],
      ['instalacao', 'Subárea', false],
      ['arte', 'Cargo', true],
      ['interna', 'Área', true],
      ['financeiro', 'Cargo', true],
      ['router', 'Cargo', true],
      ['suprimentos', 'Cargo', true],
      ['portas', 'Cargo', true],
    ]
  );
  for (const setor of estado.setores) {
    assert.equal(setor.alvo, estado.pessoas.filter((p) => p.setorId === setor.id).length);
  }
  for (const id of ['portas', 'suprimentos', 'interna'])
    assert.equal(estado.setores.find((s) => s.id === id).pai, 'producao');
});

test('as chefias vêm do cargo e o vínculo do gestor vem do ID da ficha, inclusive entre homônimos', () => {
  const pessoas = [
    ficha('a', { cargo: 'Gerente de Operações', cargo_id: 'gerente-operacoes' }),
    ficha('b', { cargo: 'Gerente de Operações', cargo_id: 'gerente-operacoes', gestor: 'a' }),
    ficha('c', { cargo: 'Líder de turno', setor: 'Coordenação de Produção', gestor: 'b' }),
    ficha('d', { cargo: 'Analista de PCP', cargo_id: 'analista-pcp', gestor: 'fora', fotoDataUrl: foto }),
  ];
  for (const lista of [pessoas, [...pessoas].reverse()]) {
    const { estado, cadastro, retratos } = montarRH(dados(lista));
    const coord = estado.setores.find((s) => s.id === 'producao');
    assert.deepEqual(new Set([coord.dono, ...coord.coLideres]), new Set(['a', 'b', 'c']));
    assert.deepEqual(new Set(coord.gerentes), new Set(['a', 'b']));
    assert.equal(cadastro.pessoas[cadastro.pessoas.find((p) => p.id === 'c').gestor].id, 'b');
    assert.equal(cadastro.pessoas.find((p) => p.id === 'd').gestor, null);
    assert.deepEqual(Object.keys(retratos), ['d']);
  }
});

test('setores novos ficam identificados, sem atribuir um superior ou uma chefia para pessoas sem lotação', () => {
  const { estado, cadastro } = montarRH(
    dados([
      ficha('a', { setor: 'Laboratório', area: 'Nova área', cargo_id: 'projetista' }),
      ficha('b', { subarea: 'laboratorio', area: 'Nova área' }),
      ficha('c', { cargo: 'Gerente de teste' }),
      ficha('d', { cargo: null, area: null }),
    ])
  );
  const [a, b, c, d] = estado.pessoas;
  assert.equal(a.setorId, b.setorId);
  const novo = estado.setores.find((s) => s.id === a.setorId);
  assert.equal(novo.nome, 'Laboratório');
  assert.equal(novo.pai, '');
  assert.equal(novo.alvo, 2);
  assert.equal(c.setorId, d.setorId);
  assert.equal(c.setorId, 'a-classificar');
  assert.equal(estado.setores.find((s) => s.id === c.setorId).dono, '');
  assert.equal(d.cargo, 'Cargo não informado');
  assert.ok(d.semEmpresa);
  assert.deepEqual(cadastro.areas, ['Área de teste', 'Nova área', 'Área não informada']);
});

test('a cópia exportada mantém só os campos previstos e imagens locais aceitas', () => {
  const entrada = dados([
    ficha('a', {
      fotoDataUrl: foto,
      tecnicas: 'Teste',
      empresa: 'Organização de teste',
      campoPrivado: 'extra',
    }),
    ficha('b', { fotoDataUrl: 'https://example.invalid/retrato.png' }),
    ficha('c', { fotoDataUrl: 'data:image/svg+xml;base64,AA==' }),
  ]);
  const anterior = structuredClone(entrada);
  const base = montarRH(entrada);
  assert.deepEqual(entrada, anterior);
  assert.doesNotMatch(JSON.stringify(base), /campoPrivado|example\.invalid|svg\+xml/);
  assert.deepEqual(base.retratos, { a: { nome: 'Pessoa de teste', fotoDataUrl: foto } });
  assert.equal(base.cadastro.pessoas[0].tecnicas, 'Teste');
  assert.equal(base.estado.pessoas[0].semEmpresa, false);
  assert.deepEqual(base.dados, { fontes: [], metricas: [], historico: [] });
  const arquivo = arquivoPrivado(base);
  assert.deepEqual(arquivoPrivado(lerArquivo(arquivo)), arquivo);
});

test('respostas vazias, fichas inválidas e IDs repetidos não simulam uma equipe carregada', () => {
  for (const entrada of [
    undefined,
    null,
    {},
    dados([]),
    dados([null]),
    dados([ficha('a'), ficha('a')]),
    dados([ficha('__proto__')]),
    dados([ficha('x', { nome: '  ' })]),
    dados([ficha('x', { cargo: {} })]),
    dados([ficha('x', { gestor: 'x' })]),
    dados([ficha('a', { setor: ['Inválido'] })]),
  ]) {
    assert.throws(() => montarRH(entrada));
  }
});

test('a nova leitura reflete mudanças de setor, desligamentos, novas fichas e fotos removidas', () => {
  const antes = montarRH(
    dados([
      ficha('a', { setor: 'Comercial', fotoDataUrl: foto, gestor: 'b' }),
      ficha('b', { setor: 'Comercial', cargo: 'Gerente de teste', fotoDataUrl: foto }),
    ])
  );
  const depois = montarRH(
    dados([
      ficha('a', { setor: 'Arte', gestor: 'b' }),
      ficha('c', { cargo: 'Assistente de Suprimentos', fotoDataUrl: foto }),
    ])
  );
  assert.deepEqual(Object.keys(antes.retratos), ['a', 'b']);
  assert.deepEqual(Object.keys(depois.retratos), ['c']);
  assert.deepEqual(
    depois.estado.pessoas.map((p) => [p.id, p.setorId]),
    [
      ['a', 'arte'],
      ['c', 'suprimentos'],
    ]
  );
  assert.equal(depois.cadastro.pessoas[0].gestor, null);
  assert.equal(depois.estado.setores.find((s) => s.id === 'comercial').dono, '');
});
