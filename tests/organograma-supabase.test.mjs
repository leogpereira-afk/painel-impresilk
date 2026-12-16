import test from 'node:test';
import assert from 'node:assert/strict';
import { organogramaRemoto } from '../src/components/organograma/supabase.mjs';
import { malha, mover, realocar } from '../src/components/organograma/mapa.mjs';
import { salvarMapa } from '../src/components/organograma/vinculos.mjs';
import { situacaoNoOrganograma } from '../src/components/organograma/cadastro.mjs';
import { avaliar } from '../src/components/organograma/organograma-motor.mjs';
import { chavesLocais } from '../src/components/organograma/visibilidade.mjs';
import { atenderOrganograma } from '../supabase/functions/painel-organograma/consulta.mjs';
import { conferirMapa } from '../supabase/functions/painel-organograma/modelo.mjs';
import { versoes } from '../supabase/functions/painel-organograma/versoes.mjs';

const usuario = 'direcao-teste';
const salvoEm = '2026-12-15T19:15:20.000Z';
const ficha = (id) => ({
  id,
  nome: 'Pessoa privada ' + id,
  area: 'Gestão',
  setor: 'Comercial',
  cargo: 'Cargo privado',
  fotoDataUrl: 'data:image/png;base64,AA==',
});
const ids = (lista) => lista.map((p) => p.id);
const setor = (estado, id = 'comercial') => estado.setores.find((s) => s.id === id);

function navegador() {
  const itens = new Map();
  return {
    getItem: (k) => itens.get(k) ?? null,
    setItem: (k, v) => itens.set(k, v),
    removeItem: (k) => itens.delete(k),
  };
}

// Apenas o armazenamento, a rede e a origem das fichas são simulados.
// O pedido percorre o cliente, a porta HTTP, o modelo e o adaptador de versões.
function ambiente() {
  const rh = { pessoas: [ficha('a'), ficha('b')], areas: ['Gestão'], data: 'hoje' };
  const registros = [];
  const falhas = {};
  const banco = versoes({
    from(tabela) {
      assert.equal(tabela, 'painel_organograma_versoes');
      let novo;
      return {
        insert(linha) {
          novo = structuredClone(linha);
          return this;
        },
        select() {
          return this;
        },
        order() {
          return this;
        },
        limit() {
          return this;
        },
        maybeSingle() {
          if (falhas.banco) return { error: Error('Leitura indisponível') };
          return { data: structuredClone(registros.at(-1) ?? null) };
        },
        single() {
          if (falhas.escrita) return { error: Error('Gravação indisponível') };
          if (registros.some((r) => r.versao === novo.versao)) return { error: { code: '23505' } };
          const data = { versao: novo.versao, salvoEm };
          registros.push({ ...novo, salvoEm });
          return { data };
        },
      };
    },
  });
  async function solicitar(opcoes) {
    if (falhas.rede) throw TypeError('Sem conexão');
    assert.equal(opcoes.method, 'POST');
    assert.equal(opcoes.cache, 'no-store');
    const req = new Request('https://teste.invalid/painel-organograma', opcoes);
    const resposta = await atenderOrganograma(req, {
      autenticar: () => ({ sub: usuario, master: true, exp: Date.now() / 1000 + 600 }),
      revogado: () => !!falhas.revogado,
      carregar: () => structuredClone(rh),
      conferirMapa,
      ...banco,
    });
    if (falhas.resposta) throw TypeError('Conexão encerrada após a gravação');
    return resposta;
  }
  const abrir = (memoria = navegador()) => organogramaRemoto(solicitar, usuario, memoria);
  return { rh, registros, falhas, abrir };
}

test('reabre em outro navegador com a lotação, as posições, a ordem e os vínculos salvos', async () => {
  const { abrir, registros, rh } = ambiente();
  const original = structuredClone(rh);
  const primeira = abrir();
  const base = await primeira.consultar();
  assert.equal(base.versao, 0);
  assert.equal(registros.length, 0);
  const movido = realocar(base.estado, 'a', 'arte', null, salvoEm);
  const posicoes = mover(malha(movido.setores), 'arte', 2300, 950);
  const novo = salvarMapa(movido, posicoes, { arte: 'comercial' }, salvoEm);
  Object.assign(setor(novo, 'arte'), { nome: 'Criação', dono: 'a', gerentes: ['a'], alvo: 3 });
  const recebido = await primeira.salvar(novo, base.versao);
  assert.equal(recebido.versao, 1);
  assert.equal(recebido.salvoEm, salvoEm);
  assert.equal(registros[0].autor, usuario);
  assert.doesNotMatch(
    JSON.stringify(registros),
    /Pessoa privada|Cargo privado|fotoDataUrl|data:image|historico/
  );
  const outro = await abrir().consultar();
  assert.equal(outro.versao, 1);
  assert.equal(outro.salvoEm, salvoEm);
  assert.deepEqual(outro.estado.pessoas, novo.pessoas);
  assert.deepEqual(outro.estado.setores, novo.setores);
  assert.deepEqual(malha(outro.estado.setores), posicoes);
  assert.deepEqual(rh, original);
  assert.equal(registros.length, 1);
});

test('preferência do navegador só vale antes da primeira versão, depois prevalece o mapa publicado', async () => {
  const { abrir, registros, rh } = ambiente();
  const memoria = navegador();
  const chaves = await chavesLocais(usuario, rh.pessoas);
  memoria.setItem(chaves.get('a'), '1');
  const primeira = abrir(memoria);
  const inicial = await primeira.consultar();
  assert.deepEqual(ids(inicial.fora), ['a']);
  assert.equal(registros.length, 0);
  const ajuste = structuredClone(inicial.estado);
  setor(ajuste).alvo = 8;
  await primeira.salvar(ajuste, inicial.versao);
  const segunda = abrir();
  const salva = await segunda.consultar();
  assert.deepEqual(ids(salva.fora), ['a']);
  assert.deepEqual(ids(salva.estado.pessoas), ['b']);
  assert.equal(salva.cadastro.pessoas.length, 2);
  await segunda.exibirPessoa('a', true, salva.versao);
  memoria.setItem(chaves.get('a'), '1');
  const volta = await abrir(memoria).consultar();
  assert.deepEqual(volta.fora, []);
  assert.deepEqual(ids(volta.estado.pessoas), ['a', 'b']);
  assert.equal(setor(volta.estado).alvo, 8);
  assert.equal(volta.versao, 2);
});

test('recolocar em outro dispositivo restaura as lideranças e a equipe de destino após uma união', async () => {
  const { abrir, rh } = ambiente();
  const original = structuredClone(rh);
  const aba = abrir();
  const base = await aba.consultar();
  const novo = structuredClone(base.estado);
  const grupo = (id) => ({ id: crypto.randomUUID(), nome: 'Equipe ' + id, membros: [id] });
  const esquerda = grupo('a'),
    direita = grupo('b');
  Object.assign(setor(novo), { dono: 'a', gerentes: ['a'], equipes: [esquerda, direita] });
  const feita = await aba.salvar(novo, base.versao);
  const recorte = await aba.exibirPessoa('a', false, feita.versao);
  assert.deepEqual(ids(recorte.estado.pessoas), ['b']);
  const unido = structuredClone(recorte.estado);
  setor(unido).equipes = [direita];
  await aba.salvar(unido, recorte.versao, {
    setorId: 'comercial',
    unioes: [{ id: esquerda.id, destino: direita.id }],
  });
  const outra = abrir();
  const vista = await outra.consultar();
  assert.deepEqual(ids(vista.fora), ['a']);
  await outra.exibirPessoa('a', true, vista.versao);
  const restaurado = setor((await abrir().consultar()).estado);
  assert.equal(restaurado.dono, 'a');
  assert.deepEqual(restaurado.gerentes, ['a']);
  assert.deepEqual(restaurado.equipes, [{ ...direita, membros: ['b', 'a'] }]);
  assert.deepEqual(rh, original);
});

test('concorrência entre abas recusa a versão antiga e permite continuar após atualizar', async () => {
  const { abrir, registros } = ambiente();
  const a = abrir(),
    b = abrir();
  const [inicialA, inicialB] = await Promise.all([a.consultar(), b.consultar()]);
  const mudanca = structuredClone(inicialA.estado);
  setor(mudanca).alvo = 7;
  await a.salvar(mudanca, inicialA.versao);
  await assert.rejects(b.exibirPessoa('b', false, inicialB.versao), { status: 409 });
  assert.equal(registros.length, 1);
  const atual = await b.consultar();
  assert.deepEqual(atual.fora, []);
  assert.equal(setor(atual.estado).alvo, 7);
  await b.exibirPessoa('b', false, atual.versao);
  await assert.rejects(a.salvar(mudanca, 1), { status: 409 });
  const resultado = await a.consultar();
  assert.equal(resultado.versao, 2);
  assert.deepEqual(ids(resultado.fora), ['b']);
  assert.equal(setor(resultado.estado).alvo, 7);
});

test('sem conexão ou banco não grava, não substitui por uma simulação e permite retentar a mesma versão', async () => {
  const { abrir, registros, falhas } = ambiente();
  const aba = abrir();
  assert.equal(aba.nuvem, true);
  assert.equal(aba.somenteRH, true);
  const base = await aba.consultar();
  const mudanca = structuredClone(base.estado);
  setor(mudanca).alvo = 8;
  falhas.rede = true;
  await assert.rejects(aba.salvar(mudanca, base.versao), { status: 503 });
  await assert.rejects(aba.exibirPessoa('a', false, base.versao), { status: 503 });
  await assert.rejects(abrir().consultar(), { status: 503 });
  falhas.rede = false;
  falhas.escrita = true;
  await assert.rejects(aba.salvar(mudanca, base.versao), { status: 503 });
  assert.equal(registros.length, 0);
  falhas.escrita = false;
  const recorte = await aba.exibirPessoa('b', false, base.versao);
  assert.equal(setor(recorte.estado).alvo, setor(base.estado).alvo);
  assert.deepEqual(ids(recorte.fora), ['b']);
  falhas.banco = true;
  await assert.rejects(abrir().consultar(), { status: 503 });
  await assert.rejects(aba.exibirPessoa('b', true, recorte.versao), { status: 503 });
  assert.equal(registros.length, 1);
  falhas.banco = false;
  const volta = await abrir().consultar();
  assert.deepEqual(ids(volta.fora), ['b']);
  assert.equal(volta.versao, 1);
});

test('confere a identidade do RH e rejeita um conjunto de fichas que mudou durante a edição', async () => {
  const { abrir, registros, rh } = ambiente();
  const aba = abrir();
  const inicial = await aba.consultar();
  for (const dados of [{ id: 'z', rhId: 'z' }, { rhId: 'z' }, { nome: 'Outro nome' }, { ativo: false }]) {
    const falso = structuredClone(inicial.estado);
    Object.assign(falso.pessoas[0], dados);
    await assert.rejects(aba.salvar(falso, inicial.versao));
  }
  await assert.rejects(aba.exibirPessoa('outra', false, inicial.versao));
  assert.equal(registros.length, 0);
  const salvo = await aba.exibirPessoa('a', false, inicial.versao);
  rh.pessoas[0] = ficha('c');
  Object.assign(rh.pessoas[1], { nome: 'Nome atualizado no RH', fotoDataUrl: 'data:image/png;base64,Aw==' });
  await assert.rejects(aba.salvar(salvo.estado, salvo.versao), { status: 422 });
  const atualizado = await aba.consultar();
  assert.equal(registros.length, 1);
  assert.deepEqual(atualizado.fora, []);
  assert.deepEqual(ids(atualizado.estado.pessoas).sort(), ['b', 'c']);
  assert.equal(atualizado.estado.pessoas.find((p) => p.id === 'b').nome, rh.pessoas[1].nome);
  assert.equal(atualizado.retratos.b.fotoDataUrl, rh.pessoas[1].fotoDataUrl);
  await aba.salvar(atualizado.estado, atualizado.versao);
  assert.deepEqual(ids(registros.at(-1).documento.pessoas).sort(), ['b', 'c']);
});

test('indisponibilidade ou versão de documento desconhecida nunca abre estrutura padrão no lugar da salva', async () => {
  const { abrir, registros, falhas } = ambiente();
  const aba = abrir();
  const base = await aba.consultar();
  const feito = await aba.salvar(base.estado, base.versao);
  falhas.revogado = true;
  await assert.rejects(aba.exibirPessoa('a', false, feito.versao), { status: 401 });
  falhas.revogado = false;
  await assert.rejects(aba.salvar(feito.estado, feito.versao));
  registros[0].documento.schema = 999;
  await assert.rejects(abrir().consultar(), { status: 502 });
  assert.equal(registros.length, 1);
});

test('um rascunho alterado depois de salvar não contamina a próxima operação de visibilidade', async () => {
  const { abrir } = ambiente();
  const aba = abrir();
  const base = await aba.consultar();
  const rascunho = structuredClone(base.estado);
  setor(rascunho).alvo = 6;
  const salvo = await aba.salvar(rascunho, base.versao);
  setor(rascunho).alvo = 15;
  setor(salvo.estado).alvo = 18;
  await aba.exibirPessoa('a', false, salvo.versao);
  assert.equal(setor((await abrir().consultar()).estado).alvo, 6);
});

test('sem receber a confirmação, a mesma tentativa não duplica uma versão já gravada', async () => {
  const { abrir, falhas, registros } = ambiente();
  const aba = abrir();
  const base = await aba.consultar();
  falhas.resposta = true;
  await assert.rejects(aba.exibirPessoa('b', false, base.versao), { status: 503 });
  assert.equal(registros.length, 1);
  falhas.resposta = false;
  await assert.rejects(aba.exibirPessoa('b', false, base.versao), { status: 409 });
  const atual = await aba.consultar();
  assert.deepEqual(ids(atual.fora), ['b']);
  assert.equal(atual.versao, 1);
  assert.equal(registros.length, 1);
});

test('um ajuste feito durante outro salvamento mantém as duas confirmações na aba Histórico', async () => {
  const { abrir } = ambiente();
  const navegador = abrir();
  const { estado } = await navegador.consultar();
  const anterior = realocar(estado, 'a', 'arte', '', salvoEm);
  const seguinte = realocar(anterior, 'b', 'arte', '', salvoEm);
  await navegador.salvar(anterior, 0);
  const final = await navegador.salvar(seguinte, 1);
  const acoes = final.estado.historico.map((h) => h.acao);
  assert.deepEqual(
    acoes.filter((a) => a.startsWith('Organograma salvo')),
    ['Organograma salvo · versão 2', 'Organograma salvo · versão 1']
  );
  assert.equal(acoes.filter((a) => a.startsWith('Mudança de setor')).length, 2);
  assert.equal(acoes[1], seguinte.historico[0].acao);
  assert.equal(acoes[3], anterior.historico[0].acao);
});

test('informa se mover um cartão afetaria cobertura de uma pessoa oculta sem expor a ficha', async () => {
  const { abrir } = ambiente();
  const aba = abrir();
  const base = await aba.consultar();
  base.estado.cobertura.push({ titularId: 'a', substitutoId: 'b' });
  const salva = await aba.salvar(base.estado, base.versao);
  assert.equal(aba.temCoberturaOculta('a'), false);
  const recorte = await aba.exibirPessoa('b', false, salva.versao);
  assert.deepEqual(recorte.estado.cobertura, []);
  assert.equal(aba.temCoberturaOculta('a'), true);
  await aba.exibirPessoa('b', true, recorte.versao);
  assert.equal(aba.temCoberturaOculta('a'), false);
});

test('Cadastro RH distingue homônimos e conserva a inativação pelo ID ao mudar a ordem do RH', async () => {
  const { abrir, rh } = ambiente();
  rh.pessoas[1].nome = rh.pessoas[0].nome;
  const aba = abrir();
  const inicial = await aba.consultar();
  await aba.exibirPessoa('b', false, inicial.versao);
  rh.pessoas.reverse();
  const outro = abrir();
  const { cadastro, fora, versao } = await outro.consultar();
  const filtrar = (filtro) => situacaoNoOrganograma(cadastro.pessoas, fora, filtro);
  assert.deepEqual(ids(filtrar('ativas').lista), ['a']);
  assert.deepEqual(ids(filtrar('inativas').lista), ['b']);
  assert.deepEqual(ids(filtrar('todas').lista), ['b', 'a']);
  const busca = situacaoNoOrganograma(cadastro.pessoas.slice(1), fora, 'inativas');
  assert.deepEqual(busca.contagens, { ativas: 1, inativas: 0, todas: 1 });
  assert.deepEqual(busca.lista, []);
  assert.equal(busca.inativas.has('b'), true);
  const volta = await outro.exibirPessoa('b', true, versao);
  assert.deepEqual(ids(volta.estado.pessoas).sort(), ['a', 'b']);
  assert.deepEqual(volta.fora, []);
});

test('inativar a última pessoa mantém o posto previsto, o cadastro e o caminho de reativação', async () => {
  const { abrir, rh, registros } = ambiente();
  rh.pessoas.pop();
  const original = structuredClone(rh);
  const aba = abrir();
  const base = await aba.consultar();
  const totais = (quadro) => {
    const s = setor(avaliar(quadro.estado, base.dados, salvoEm));
    return [s.alvo, s.efetivo, s.faltam, ids(s.equipe)];
  };
  const antes = totais(base);
  const retirada = await aba.exibirPessoa('a', false, base.versao);
  assert.deepEqual(totais(retirada), [antes[0], 0, antes[0], []]);
  const atual = await aba.consultar();
  assert.deepEqual(totais(atual), totais(retirada));
  const inativas = situacaoNoOrganograma(atual.cadastro.pessoas, atual.fora, 'inativas');
  assert.deepEqual(inativas.contagens, { ativas: 0, inativas: 1, todas: 1 });
  const volta = await aba.exibirPessoa(inativas.lista[0].id, true, atual.versao);
  assert.deepEqual(totais(volta), antes);
  assert.deepEqual(rh, original);
  assert.equal(registros.length, 2);
});
