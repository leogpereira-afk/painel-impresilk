import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { estrutura, combina } from '../src/components/organograma/estrutura.mjs';
import { avaliar } from '../src/components/organograma/organograma-motor.mjs';
import { listarVinculos } from '../src/components/organograma/multivinculos.mjs';
import { chavesLocais } from '../src/components/organograma/visibilidade.mjs';
import { useVisaoPessoal } from '../src/components/organograma/useVisaoPessoal.js';
import {
  chaveEquipe, chaveLigacao, gravarVisoes, lerVisoes, modelos,
  padraoVisao, projetarVisao, validarPreferencia,
} from '../src/components/organograma/visoes-pessoais.mjs';

function memoriaLocal() {
  const valores = new Map();
  return {
    getItem: (k) => valores.get(k) ?? null,
    setItem: (k, v) => valores.set(k, v),
  };
}

const setor = (lista, id = 'instalacao') => lista.find((s) => s.id === id);
const modelo = (nome) => ({ ...padraoVisao(), modelo: nome, campos: { ...modelos[nome] } });

function cenario() {
  const e = estrutura({
    diretoria: [['d1', 'Pessoa da direção', 'Diretora', true]],
    producao: [['p1', 'Pessoa da produção', 'Coordenadora', true]],
    comercial: [['c1', 'Pessoa comercial', 'Consultora']],
    instalacao: [
      ['i1', 'Líder de exemplo', 'Supervisor', true],
      ['i2', 'Nome confidencial', 'Cargo restrito'],
      ['i3', 'Profissional de campo', 'Auxiliar'],
    ],
  });
  const s = setor(e.setores);
  s.posicao = { x: 800, y: 550 };
  s.equipes = [{ id: 'g1', nome: 'Equipe azul', membros: ['i2', 'i3'] }];
  s.vinculos = [
    { destinoId: 'financeiro', tipo: 'funcional', descricao: 'Coordenação' },
    { destinoId: 'comercial', tipo: 'lateral', descricao: 'Conferência' },
    { destinoId: 'impressao', tipo: 'lateral', descricao: 'Programação' },
  ];
  const dados = { fontes: [], metricas: [], historico: [] };
  const lista = avaliar(e, dados, '2026-12-16T12:00:00Z').setores;
  const instalacao = setor(lista);
  instalacao.cor = 'vermelho';
  instalacao.salario = 987654;
  instalacao.vendas = 345678;
  const pessoa = instalacao.equipe.find((p) => p.id === 'i2');
  Object.assign(pessoa, {
    foto: 'data:image/png;base64,TESTE',
    rhId: 'ficha-de-teste',
    origemRH: 'Cargo',
    setorBase: 'instalacao',
    skills: ['Competência privada'],
  });
  return lista;
}

// As transições de filtro e expansão são síncronas. A renderização no servidor
// exercita o hook real sem disparar efeitos do navegador ou acessar o RH.
function simular(setores, ...passos) {
  let resultado;
  function Quadro() {
    resultado = useVisaoPessoal('demo', setores);
    passos.shift()?.(resultado);
    return null;
  }
  renderToStaticMarkup(createElement(Quadro));
  return resultado;
}

test('visões privadas separam as contas e persistem só preferências e identificadores', async () => {
  const memoria = memoriaLocal();
  const chaves = async (usuario) => {
    const ids = await chavesLocais(usuario, [{ id: 'preferencias-mapa-v1' }, { id: 'i2' }]);
    return [ids.get('preferencias-mapa-v1').replace(':fora:', ':visoes:'), ids.get('i2')];
  };
  const [a, pessoaA] = await chaves('conta-a');
  const [b, pessoaB] = await chaves('conta-b');
  assert.notEqual(a, b);
  assert.notEqual(pessoaA, pessoaB);
  assert.deepEqual(await chaves('conta-a'), [a, pessoaA]);
  const visao = validarPreferencia({
    ...modelo('Reunião sem valores'),
    pessoas: [pessoaA, pessoaA],
    zoom: 1.3,
    enquadramento: { x: 30, y: 120, salario: 987654 },
    posicoes: { instalacao: { x: 440, y: 335, nome: 'Nome confidencial' } },
    cadastro: cenario(),
    busca: 'Nome confidencial',
  });
  const banco = { padrao: 'v1', itens: [{ id: 'v1', nome: 'Reunião da equipe', visao }] };
  const bruto = structuredClone(banco);
  bruto.itens[0].cadastro = cenario();
  bruto.itens[0].visao.consulta = 'Nome confidencial';
  gravarVisoes(a, bruto, lerVisoes(a, memoria), memoria);
  assert.deepEqual(lerVisoes(a, memoria), banco);
  assert.deepEqual(lerVisoes(b, memoria), { padrao: '', itens: [] });
  assert.deepEqual(visao.pessoas, [pessoaA]);
  assert.deepEqual(visao.posicoes.instalacao, { x: 440, y: 335 });
  assert.deepEqual(visao.enquadramento, { x: 30, y: 120 });
  assert.doesNotMatch(memoria.getItem(a), /Nome confidencial|987654|ficha-de-teste|data:image|conta-a/);
});

test('gravação obsoleta preserva a outra aba e o navegador precisa confirmar o conteúdo', () => {
  const memoria = memoriaLocal();
  const original = lerVisoes('k', memoria);
  const banco = { padrao: 'v1', itens: [{ id: 'v1', nome: 'Equipe', visao: padraoVisao() }] };
  gravarVisoes('k', banco, original, memoria);
  assert.throws(() => gravarVisoes('k', original, original, memoria), /outra aba/i);
  assert.deepEqual(lerVisoes('k', memoria), banco);
  assert.throws(() => gravarVisoes('k', original, banco, { ...memoria, setItem() {} }), /confirm/i);
  assert.deepEqual(lerVisoes('k', memoria), banco);
  assert.deepEqual(gravarVisoes('k', original, banco, memoria), original);
});

test('preferências inválidas não ampliam os campos e posições inválidas são descartadas', () => {
  const bruto = { ...padraoVisao(), campos: { nomes: 'sim', cargos: true, salarios: 1 } };
  const v = validarPreferencia({
    ...bruto, modo: 'outro', filtro: 'inválido', zoom: Infinity, nivel: -1,
    posicoes: { invalida: { x: -Infinity, y: 0 } },
  });
  assert.equal(v.campos.nomes, false);
  assert.equal(v.campos.cargos, true);
  assert.equal(v.campos.salarios, false);
  assert.deepEqual([v.modo, v.filtro, v.zoom, v.nivel, v.posicoes], ['auto', '', 1, 0, {}]);
  assert.throws(() => validarPreferencia({ ...bruto, pessoas: [{ nome: 'Nome confidencial' }] }));
});

test('modelos filtram pessoas, líderes, fotos e resultados sem alterar a estrutura original', () => {
  const lista = cenario();
  const original = structuredClone(lista);
  const simples = projetarVisao(lista, modelo('Só setores'));
  assert.equal(simples.length, lista.length);
  assert.equal(listarVinculos(simples).length, listarVinculos(lista).length);
  assert.ok(simples.every((s) => !s.equipe.length && !s.equipes.length && !s.dono));
  assert.doesNotMatch(JSON.stringify(simples), /Nome confidencial|data:image|ficha-de-teste|987654|345678/);
  const liderancas = setor(projetarVisao(lista, modelo('Setores e lideranças')));
  assert.deepEqual(liderancas.equipe.map((p) => p.id), ['i1']);
  assert.equal(liderancas.parcialVisao, true);
  const reuniao = setor(projetarVisao(lista, modelo('Reunião sem valores')));
  assert.equal(reuniao.efetivo, 3);
  assert.equal(reuniao.equipes.length, 1);
  assert.equal(reuniao.equipe.find((p) => p.id === 'i2').nome, 'Nome confidencial');
  assert.doesNotMatch(JSON.stringify(reuniao), /987654|345678/);
  for (const campo of ['salarios', 'vendas', 'entregas', 'alertas', 'vagas']) assert.equal(reuniao.campos[campo], false);
  assert.deepEqual(lista, original);
});

test('excluir uma pessoa ou equipe da visão remove seus dados da busca, da equipe e dos totais', async () => {
  const lista = cenario();
  const chaves = await chavesLocais('conta-a', lista.flatMap((s) => s.equipe));
  const v = padraoVisao();
  v.pessoas = [chaves.get('i2')];
  const s = setor(projetarVisao(lista, v, chaves));
  assert.equal(s.efetivo, 2);
  assert.equal(s.faltam, 0, 'ocultar uma pessoa não cria uma vaga');
  assert.deepEqual(s.equipes[0].membros, ['i3']);
  assert.equal(s.parcialVisao, true);
  for (const termo of ['Nome confidencial', 'Competência privada', 'Cargo restrito']) assert.equal(combina(s, termo), false);
  assert.doesNotMatch(JSON.stringify(s), /ficha-de-teste|data:image/);
  // Enquanto os hashes individuais não chegaram, nenhuma ficha pode aparecer por engano.
  assert.equal(setor(projetarVisao(lista, v)).equipe.length, 0);
  v.equipes = [chaveEquipe(s, s.equipes[0])];
  const semEquipe = setor(projetarVisao(lista, v, chaves, true));
  assert.deepEqual(semEquipe.equipe.map((p) => p.id), ['i1']);
  assert.equal(combina(semEquipe, 'Equipe azul'), false);
  assert.equal(semEquipe.efetivo, 1);
});

test('ocultar setor intermediário não inventa chefia e mantém somente ligações habilitadas entre setores visíveis', () => {
  const lista = cenario();
  const v = padraoVisao();
  v.ocultos = ['producao', 'impressao'];
  v.ligacoes = [chaveLigacao({ origemId: 'instalacao', destinoId: 'comercial', tipo: 'lateral' })];
  v.campos.rotulos = false;
  const itens = projetarVisao(lista, v, new Map(), true);
  assert.equal(setor(itens).pai, '');
  assert.deepEqual(setor(itens).vinculos, [{ tipo: 'funcional', destinoId: 'financeiro' }]);
  assert.ok(listarVinculos(itens).every((r) => !v.ocultos.includes(r.origemId) && !v.ocultos.includes(r.destinoId)));
  v.campos.funcional = false;
  assert.deepEqual(setor(projetarVisao(lista, v)).vinculos, []);
  v.nivel = 2;
  assert.equal(setor(projetarVisao(lista, v)), undefined);
});

test('a busca usa somente campos autorizados, considera acentos e respeita filtros no mapa e na expansão', () => {
  const lista = cenario();
  const porNome = simular(lista, (p) => p.buscar('NOME CONFIDENCIAL'));
  assert.deepEqual(porNome.visiveis.map((s) => s.id), ['instalacao']);
  assert.equal(listarVinculos(porNome.visiveis).length, 0);
  const semNome = simular(lista, (p) => {
    p.alterar({ campos: { ...p.v.campos, nomes: false } });
    p.buscar('Nome confidencial');
  });
  assert.equal(semNome.visiveis.length, 0);
  assert.equal(semNome.expandidos.length, 0);
  for (const filtro of ['vermelho', 'proposta']) {
    const p = simular(lista, (p) => { p.alterar({ filtro }); p.buscar('INSTALACAO'); });
    assert.deepEqual(p.visiveis.map((s) => s.id), ['instalacao']);
    assert.equal(p.restrita, true);
  }
});

test('expandir e voltar preserva recorte, cartão recolhido, modo, zoom, posição e enquadramento', () => {
  const lista = cenario();
  const aplicar = (p) => p.alterar({
    ocultos: ['comercial'], recolhidos: ['instalacao'], modo: 'livre', zoom: 1.4,
    posicoes: { instalacao: { x: 50, y: 80 } },
  });
  const ampliar = (p) => p.expandir({ x: 300, y: 160 });
  const aberto = simular(lista, aplicar, ampliar);
  assert.equal(aberto.v.expandido, true);
  assert.equal(setor(aberto.visiveis).equipe.length, 3);
  assert.equal(setor(aberto.visiveis, 'comercial'), undefined);
  const final = simular(lista, aplicar, ampliar, (p) => p.expandir({ x: 0, y: 0 }));
  assert.equal(final.v.expandido, false);
  assert.equal(final.v.modo, 'livre');
  assert.equal(final.v.zoom, 1.4);
  assert.deepEqual(final.v.enquadramento, { x: 300, y: 160 });
  assert.deepEqual(setor(final.visiveis).posicao, { x: 50, y: 80 });
  assert.equal(setor(final.visiveis).equipe.length, 0);
  assert.equal(setor(final.expandidos).equipe.length, 3);
  assert.equal(setor(final.expandidos, 'comercial'), undefined);
  assert.deepEqual(setor(lista).posicao, { x: 800, y: 550 });
});

test('trocar o modelo limpa filtros incompatíveis e oculta controles de resultados sem permissão', async () => {
  const require = createRequire(import.meta.url);
  const { build } = createRequire(require.resolve('vite'))('esbuild');
  const pacote = await build({
    entryPoints: [fileURLToPath(new URL('../src/components/organograma/PersonalizarVisao.jsx', import.meta.url))],
    bundle: true, write: false, format: 'esm', platform: 'browser', jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  const { Personalizar } = await import(
    'data:text/javascript;base64,' + Buffer.from(pacote.outputFiles[0].text).toString('base64')
  );
  function controles(no) {
    if (Array.isArray(no)) return no.flatMap(controles);
    if (!no?.props) return [];
    return [no, ...controles(no.props.children)];
  }
  const setores = cenario();
  const p = simular(setores, (p) => p.alterar({ filtro: 'proposta' }), (p) => {
    const elementos = controles(Personalizar({ p, setores, resultados: false }));
    const labels = elementos.filter((el) => el.type === 'label').flatMap((el) => el.props.children);
    assert.ok(labels.includes('Nomes'));
    assert.equal(labels.includes('Salários e custos do RH'), false);
    assert.equal(labels.includes('Vendas'), false);
    assert.equal(labels.includes('Entregas'), false);
    const botao = elementos.find((el) => el.type === 'button' && el.props.children === 'Só setores');
    botao.props.onClick();
  });
  assert.equal(p.v.filtro, '');
  assert.equal(p.v.modelo, 'Só setores');
  assert.equal(p.visiveis.length, setores.length);
});
