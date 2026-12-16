import assert from 'node:assert/strict';
import test from 'node:test';
import { estrutura } from '../src/components/organograma/estrutura.mjs';
import {
  assinatura,
  moverNaLinha,
  pendenciasDaTroca,
  posicaoVertical,
  trocarLinhas,
} from '../src/components/organograma/linhas.mjs';
import { compactar, recompor } from '../src/components/organograma/persistencia.mjs';

const em = '2099-03-10T11:00:00Z';
const setor = (estado, id) => estado.setores.find((s) => s.id === id);
const pessoa = (estado, id) => estado.pessoas.find((p) => p.id === id);
const ordem = (estado, id) => estado.pessoas.filter((p) => p.ativo && p.setorId === id).map((p) => p.id);

function quadro() {
  const estado = estrutura({
    comercial: [
      ['a', 'Pessoa A', 'Vendas'],
      ['b', 'Pessoa B'],
      ['c', 'Pessoa C'],
    ],
    arte: [
      ['d', 'Pessoa D'],
      ['e', 'Pessoa E'],
    ],
  });
  for (const p of estado.pessoas) p.rhId = p.id;
  setor(estado, 'comercial').posicao = { x: 24, y: 224 };
  setor(estado, 'arte').posicao = { x: 552, y: 224 };
  return estado;
}

test('a inserção respeita o destino em cartões ocupados e vazios', () => {
  const inicial = quadro();
  const movido = moverNaLinha(inicial, 'a', 'arte', 'e', em);
  assert.deepEqual(ordem(movido, 'comercial'), ['b', 'c']);
  assert.deepEqual(ordem(movido, 'arte'), ['d', 'a', 'e']);
  assert.deepEqual(movido.setores, inicial.setores);
  assert.deepEqual(pessoa(movido, 'a'), { ...pessoa(inicial, 'a'), setorId: 'arte' });
  const fim = moverNaLinha(movido, 'b', 'arte', '', em);
  assert.deepEqual(ordem(fim, 'arte'), ['d', 'a', 'e', 'b']);
  const vazio = moverNaLinha(fim, 'c', 'laser', '', em);
  assert.deepEqual(ordem(vazio, 'laser'), ['c']);
  assert.deepEqual(ordem(vazio, 'comercial'), []);
  assert.equal(vazio.pessoas.length, inicial.pessoas.length);
  assert.deepEqual(inicial, quadro());
});

test('a mesma posição na linha não cria versão, mesmo com pessoas de outros setores intercaladas', () => {
  const estado = quadro();
  const [a, b, c, d, e] = estado.pessoas;
  estado.pessoas = [a, d, b, c, e];
  assert.equal(moverNaLinha(estado, 'a', 'comercial', 'a', em), estado);
  assert.equal(moverNaLinha(estado, 'a', 'comercial', 'b', em), estado);
  assert.equal(moverNaLinha(estado, 'c', 'comercial', '', em), estado);
  assert.deepEqual(estado.historico, []);
  const antes = moverNaLinha(estado, 'c', 'comercial', 'a', em);
  assert.deepEqual(ordem(antes, 'comercial'), ['c', 'a', 'b']);
  assert.deepEqual(ordem(antes, 'arte'), ['d', 'e']);
  assert.deepEqual(ordem(moverNaLinha(antes, 'c', 'comercial', '', em), 'comercial'), ['a', 'b', 'c']);
});

test('a prévia informa vínculos afetados e só remove os da pessoa que mudou de setor', () => {
  const estado = quadro();
  const origem = setor(estado, 'comercial');
  origem.dono = 'a';
  origem.coLideres = ['b'];
  origem.gerentes = ['a'];
  origem.equipes = [{ id: '00000000-0000-4000-8000-000000000001', nome: 'Equipe A', membros: ['a', 'c'] }];
  pessoa(estado, 'a').vinculo = 'venda-a';
  pessoa(estado, 'a').skills = ['Atendimento'];
  estado.cobertura = [
    { titularId: 'a', substitutoId: 'b' },
    { titularId: 'd', substitutoId: 'a' },
    { titularId: 'b', substitutoId: 'c' },
  ];
  const copia = structuredClone(estado);
  assert.deepEqual(pendenciasDaTroca(estado, 'a', 'comercial'), []);
  assert.deepEqual(pendenciasDaTroca(estado, 'e', 'comercial'), []);
  const reordenado = moverNaLinha(estado, 'a', 'comercial', '', em);
  assert.deepEqual(reordenado.setores, copia.setores);
  assert.deepEqual(reordenado.cobertura, copia.cobertura);
  assert.deepEqual(pessoa(reordenado, 'a'), pessoa(copia, 'a'));
  const aviso = pendenciasDaTroca(estado, 'a', 'arte').join(' ');
  assert.match(aviso, /ger[eê]n/i);
  assert.match(aviso, /equipe/i);
  assert.match(aviso, /cobertura|substitu/i);
  assert.match(aviso, /comercial|vend/i);
  assert.match(pendenciasDaTroca(estado, 'b', 'arte').join(' '), /lideran|líder/i);
  const movido = moverNaLinha(estado, 'a', 'arte', '', em);
  const anterior = setor(movido, 'comercial');
  assert.equal(anterior.dono, 'b');
  assert.deepEqual(anterior.gerentes, []);
  assert.deepEqual(anterior.equipes[0].membros, ['c']);
  assert.deepEqual(movido.cobertura, [copia.cobertura[2]]);
  assert.deepEqual(pessoa(movido, 'a'), { ...pessoa(copia, 'a'), setorId: 'arte', vinculo: '' });
  assert.deepEqual(estado, copia);
});

test('cobertura avisa tanto o titular quanto o substituto e permanece ao reordenar o setor', () => {
  const estado = quadro();
  estado.cobertura = [{ titularId: 'a', substitutoId: 'c' }];
  for (const id of ['a', 'c'])
    assert.match(pendenciasDaTroca(estado, id, 'arte').join(' '), /cobertura|substitu/i);
  const reordenado = moverNaLinha(estado, 'c', 'comercial', 'a', em);
  assert.deepEqual(reordenado.cobertura, estado.cobertura);
});

test('trocar cartões conserva as equipes, posições e ligações, mesmo após reabrir', () => {
  const inicial = quadro();
  const estado = moverNaLinha(inicial, 'c', 'arte', 'e', em);
  const troca = trocarLinhas(estado, 'comercial', 'arte', em);
  const esperados = estado.setores.map((s) => {
    if (s.id === 'comercial') return setor(estado, 'arte');
    if (s.id === 'arte') return setor(estado, 'comercial');
    return s;
  });
  assert.deepEqual(troca.setores, esperados);
  assert.deepEqual(troca.pessoas, estado.pessoas);
  assert.equal(troca.historico[0].em, em);
  assert.deepEqual(troca.historico.slice(1), estado.historico);
  assert.deepEqual(estado.setores, inicial.setores);
  assert.equal(trocarLinhas(troca, 'arte', 'arte', em), troca);
  const documento = compactar(troca);
  assert.doesNotMatch(JSON.stringify(documento), /Pessoa [A-E]|rhId|fotoDataUrl/);
  const reaberto = recompor(inicial, documento).estado;
  assert.deepEqual(reaberto.setores, esperados);
  assert.deepEqual(ordem(reaberto, 'arte'), ['d', 'c', 'e']);
});

test('um alvo inválido, inativo ou fora do setor cancela a operação sem deslocar o cartão', () => {
  const estado = quadro();
  pessoa(estado, 'd').ativo = false;
  setor(estado, 'laser').ativo = false;
  const copia = structuredClone(estado);
  for (const [id, destino, antes] of [
    ['x', 'arte', ''],
    ['d', 'comercial', ''],
    ['a', 'x', ''],
    ['a', 'laser', ''],
    ['a', 'arte', 'x'],
    ['a', 'arte', 'd'],
    ['a', 'arte', 'b'],
  ])
    assert.throws(() => moverNaLinha(estado, id, destino, antes, em));
  for (const id of ['x', 'laser']) {
    assert.throws(() => trocarLinhas(estado, 'arte', id, em));
    assert.throws(() => trocarLinhas(estado, id, 'arte', em));
  }
  assert.deepEqual(estado, copia);
});

test('o desfazer só expira se o conteúdo ou a ordem visível mudar', () => {
  const base = quadro();
  const antes = assinatura(base);
  const lido = structuredClone(base);
  lido.setores = lido.setores.map((s) => Object.fromEntries(Object.entries(s).reverse()));
  lido.historico.push({ em, acao: 'Confirmação do salvamento' });
  assert.ok(assinatura(lido) === antes, 'a ordem das propriedades é irrelevante');
  assert.notEqual(assinatura(trocarLinhas(lido, 'comercial', 'arte', em)), antes);
  assert.notEqual(assinatura(moverNaLinha(lido, 'a', 'comercial', '', em)), antes);
  assert.notEqual(assinatura(moverNaLinha(lido, 'a', 'arte', '', em)), antes);
  lido.pessoas[0].cargo = 'Outro cargo';
  assert.notEqual(assinatura(lido), antes);
});

test('o arraste usa o eixo vertical das fotos e mantém o destino entre duas fichas de alturas diferentes', () => {
  const fichas = [
    { id: 'a', top: 100, height: 46 },
    { id: 'b', top: 150, height: 68 },
  ];
  assert.deepEqual(posicaoVertical([], 100), { antes: '' });
  assert.deepEqual(posicaoVertical(fichas, 120), { antes: 'a', marca: 'a', depois: false });
  for (const y of [128, 148, 175]) {
    assert.deepEqual(posicaoVertical(fichas, y), { antes: 'b', marca: 'b', depois: false });
  }
  assert.deepEqual(posicaoVertical(fichas, 215), { antes: '', marca: 'b', depois: true });
});
