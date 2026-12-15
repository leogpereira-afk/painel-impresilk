import test from 'node:test';
import assert from 'node:assert/strict';
import { diretoRH } from '../src/components/organograma/rh-direto.mjs';

const ficha = (id) => ({ id, nome: 'Pessoa ' + id, area: 'Gestão', cargo: 'Cargo', setor: 'Comercial' });
function simular() {
  const equipe = { areas: ['Gestão'], pessoas: [ficha('a'), ficha('b')], data: 'hoje' };
  const servico = diretoRH(async (opcoes) => {
    assert.equal(opcoes.method, 'POST');
    assert.equal(opcoes.cache, 'no-store');
    assert.deepEqual(JSON.parse(opcoes.body), { action: 'consultar' });
    return Response.json(equipe);
  });
  return { equipe, servico };
}

test('RH abre sem arquivo e substitui a equipe e as fotos de acordo com as fichas vigentes', async () => {
  const { servico, equipe } = simular();
  const a = await servico.consultar();
  assert.equal(a.estado.pessoas.length, 2);
  const novo = structuredClone(a.estado);
  novo.setores[0].alvo = 9;
  await servico.salvar(novo, a.versao);
  equipe.pessoas[0].fotoDataUrl = 'data:image/png;base64,AA==';
  const b = await servico.consultar();
  assert.equal(b.estado.setores[0].alvo, 9);
  assert.equal(b.retratos.a.fotoDataUrl, equipe.pessoas[0].fotoDataUrl);
  equipe.pessoas.splice(0, 1, ficha('c'));
  const c = await servico.consultar();
  assert.deepEqual(
    c.estado.pessoas.map((p) => p.id),
    ['c', 'b']
  );
  assert.equal(c.simulacao, false);
  assert.ok(!c.retratos.a);
  await assert.rejects(servico.salvar(novo, b.versao));
});

test('a distribuição é editável sem permitir inclusões, desligamentos ou alterações de identidade', async () => {
  const { servico } = simular();
  const a = await servico.consultar();
  for (const mudar of [
    (ps) => ps.push({ ...ps[0], id: 'z', rhId: 'z' }),
    (ps) => ps.pop(),
    (ps) => (ps[0].nome = 'Outro'),
    (ps) => (ps[1].cargo = 'Outro cargo'),
    (ps) => (ps[1].rhId = 'outra'),
    (ps) => (ps[0].ativo = false),
  ]) {
    const novo = structuredClone(a.estado);
    mudar(novo.pessoas);
    await assert.rejects(servico.salvar(novo, a.versao));
  }
  const distribuicao = structuredClone(a.estado);
  distribuicao.pessoas[0].setorId = 'arte';
  await servico.salvar(distribuicao, a.versao);
  assert.equal((await servico.consultar()).estado.pessoas[0].setorId, 'arte');
  servico.descartar();
  assert.equal((await servico.consultar()).estado.pessoas[0].setorId, 'comercial');
});

test('acesso revogado encerra simulação e chamadas malformadas nunca criam pessoas de exemplo', async () => {
  const { equipe } = simular();
  let status = 200;
  const servico = diretoRH(async () => Response.json(equipe, { status }));
  const a = await servico.consultar();
  const b = await servico.salvar(a.estado, a.versao);
  for (status of [403, 401, 503]) {
    await assert.rejects(servico.consultar(), { status });
    await assert.rejects(servico.salvar(a.estado, b.versao));
  }
  status = 200;
  equipe.pessoas = [];
  await assert.rejects(servico.consultar(), { status: 502 });
});

test('a resposta de outra aba ou consulta anterior não substitui a mais recente', async () => {
  const { equipe } = simular();
  let terminar;
  const atrasada = new Promise((r) => {
    terminar = r;
  });
  let primeira = true;
  const servico = diretoRH(() => {
    if (primeira) {
      primeira = false;
      return atrasada;
    }
    return Promise.resolve(Response.json(equipe));
  });
  const antiga = servico.consultar();
  const atual = await servico.consultar();
  terminar(Response.json({ ...equipe, pessoas: [ficha('z')] }));
  await assert.rejects(antiga, { name: 'AbortError' });
  await servico.salvar(atual.estado, atual.versao);
});

test('voltar ao RH restaura imediatamente a versão utilizável mesmo se a rede falhar', async () => {
  const { equipe } = simular();
  let online = true;
  const servico = diretoRH(async () => Response.json(equipe, { status: online ? 200 : 503 }));
  const inicial = await servico.consultar();
  const ajuste = structuredClone(inicial.estado);
  ajuste.setores[0].alvo = 12;
  await servico.salvar(ajuste, inicial.versao);
  online = false;
  const restaurado = servico.descartar();
  await assert.rejects(servico.consultar(), { status: 503 });
  assert.deepEqual(restaurado.estado, inicial.estado);
  await servico.salvar(ajuste, restaurado.versao);
});

test('remover do organograma preserva a ficha, a lotação prevista e os vínculos ao recolocar', async () => {
  const { servico } = simular();
  const base = await servico.consultar();
  const ajuste = structuredClone(base.estado);
  const setor = ajuste.setores.find((s) => s.id === 'comercial');
  setor.dono = 'a';
  setor.gerentes = ['a'];
  setor.coLideres = ['b'];
  setor.equipes = [{ id: crypto.randomUUID(), nome: 'Equipe 1', membros: ['a', 'b'] }];
  ajuste.cobertura = [
    { titularId: 'a', substitutoId: 'b' },
    { titularId: 'b', substitutoId: 'a' },
  ];
  const salvo = await servico.salvar(ajuste, base.versao);
  assert.equal(typeof servico.exibirPessoa, 'function');
  const recorte = servico.exibirPessoa('a', false, salvo.versao);
  assert.deepEqual(
    recorte.estado.pessoas.map((p) => p.id),
    ['b']
  );
  const comercial = recorte.estado.setores.find((s) => s.id === 'comercial');
  assert.equal(comercial.alvo, 2);
  assert.equal(comercial.dono, 'b');
  assert.deepEqual(comercial.gerentes, []);
  assert.deepEqual(comercial.equipes[0].membros, ['b']);
  assert.deepEqual(recorte.estado.cobertura, []);
  const leitura = await servico.consultar();
  assert.equal(leitura.cadastro.pessoas.length, 2);
  assert.deepEqual(
    leitura.fora.map((p) => p.id),
    ['a']
  );
  assert.equal(leitura.estado.pessoas.length, 1);
  assert.throws(() => servico.exibirPessoa('a', true, salvo.versao));
  assert.throws(() => servico.exibirPessoa('inventada', true, leitura.versao));
  await assert.rejects(servico.salvar(ajuste, leitura.versao));
  const outro = structuredClone(leitura.estado);
  outro.setores[0].alvo = 7;
  const edicao = await servico.salvar(outro, leitura.versao);
  const reintegrado = servico.exibirPessoa('a', true, edicao.versao);
  assert.equal(reintegrado.estado.setores[0].alvo, 7);
  assert.deepEqual(
    reintegrado.estado.setores.find((s) => s.id === 'comercial'),
    setor
  );
  assert.deepEqual(reintegrado.estado.cobertura, ajuste.cobertura);
  assert.deepEqual(reintegrado.estado.pessoas, ajuste.pessoas);
  assert.deepEqual(reintegrado.fora, []);
});

test('preferência de visibilidade é individual, sobrevive à reabertura e nunca adiciona fichas', async () => {
  const itens = new Map();
  const memoria = {
    getItem: (k) => itens.get(k) ?? null,
    setItem: (k, v) => itens.set(k, v),
    removeItem: (k) => itens.delete(k),
  };
  const equipe = { areas: ['Gestão'], pessoas: [ficha('privado'), ficha('outra')], data: 'hoje' };
  const abrir = (usuario) => diretoRH(async () => Response.json(equipe), usuario, memoria);
  const servico = abrir('gestao-local');
  const a = await servico.consultar();
  assert.equal(typeof servico.exibirPessoa, 'function');
  servico.exibirPessoa('privado', false, a.versao);
  assert.doesNotMatch(JSON.stringify([...itens]), /privado|Pessoa|gestao-local|outra|Cargo|data:image/);
  assert.equal((await abrir('gestao-2').consultar()).estado.pessoas.length, 2);
  const aba = abrir('gestao-local');
  const b = await aba.consultar();
  assert.deepEqual(
    b.estado.pessoas.map((p) => p.id),
    ['outra']
  );
  assert.equal(b.simulacao, false);
  equipe.pessoas.push(ficha('nova'));
  const c = await aba.consultar();
  assert.deepEqual(
    c.estado.pessoas.map((p) => p.id),
    ['outra', 'nova']
  );
  aba.exibirPessoa('privado', true, c.versao);
  assert.equal((await abrir('gestao-local').consultar()).estado.pessoas.length, 3);
  const d = await aba.consultar();
  aba.exibirPessoa('privado', false, d.versao);
  equipe.pessoas.shift();
  const final = await aba.consultar();
  assert.deepEqual(final.fora, []);
  assert.throws(() => aba.exibirPessoa('privado', true, final.versao));
});

test('armazenamento bloqueado mantém a remoção na aba e informa a limitação', async () => {
  const servico = diretoRH(
    async () => Response.json({ areas: ['Gestão'], pessoas: [ficha('a')], data: 'hoje' }),
    'local',
    {
      getItem() {
        throw Error('bloqueado');
      },
    }
  );
  const inicial = await servico.consultar();
  assert.equal(typeof servico.exibirPessoa, 'function');
  const recorte = servico.exibirPessoa('a', false, inicial.versao);
  assert.equal(recorte.estado.pessoas.length, 0);
  assert.equal(recorte.soNestaAba, true);
  assert.equal((await servico.consultar()).fora.length, 1);
});

test('uma segunda aba recebe a escolha ao consultar sem perder ajustes de layout', async () => {
  const itens = new Map();
  const memoria = {
    getItem: (k) => itens.get(k),
    setItem: (k, v) => itens.set(k, v),
    removeItem: (k) => itens.delete(k),
  };
  const { equipe } = simular();
  const criar = () => diretoRH(async () => Response.json(equipe), 'exemplo', memoria);
  const a = criar(),
    b = criar();
  const atual = await a.consultar();
  const segunda = await b.consultar();
  const ajustar = structuredClone(segunda.estado);
  ajustar.setores[0].alvo = 10;
  const salvo = await b.salvar(ajustar, segunda.versao);
  const remocao = a.exibirPessoa('a', false, atual.versao);
  const soB = await b.consultar();
  assert.deepEqual(
    soB.estado.pessoas.map((p) => p.id),
    ['b']
  );
  assert.equal(soB.estado.setores[0].alvo, 10);
  assert.notEqual(soB.versao, salvo.versao);
  a.exibirPessoa('a', true, remocao.versao);
  assert.equal((await b.consultar()).estado.pessoas.length, 2);
});

test('ao recolocar após unir duas equipes, recupera o vínculo na equipe de destino', async () => {
  const { servico } = simular();
  const atual = await servico.consultar();
  const novo = structuredClone(atual.estado);
  const grupo = (nome, id) => ({ id: crypto.randomUUID(), nome, membros: [id] });
  const esquerda = grupo('Equipe A', 'a'),
    direita = grupo('Equipe B', 'b');
  novo.setores.find((s) => s.id === 'comercial').equipes = [esquerda, direita];
  const inicial = await servico.salvar(novo, atual.versao);
  const recorte = servico.exibirPessoa('a', false, inicial.versao);
  const unido = structuredClone(recorte.estado);
  unido.setores.find((s) => s.id === 'comercial').equipes = [direita];
  const salvo = await servico.salvar(unido, recorte.versao, {
    setorId: 'comercial',
    unioes: [{ id: esquerda.id, destino: direita.id }],
  });
  const volta = servico.exibirPessoa('a', true, salvo.versao);
  const equipes = volta.estado.setores.find((s) => s.id === 'comercial').equipes;
  assert.deepEqual(equipes, [{ ...direita, membros: ['b', 'a'] }]);
});
