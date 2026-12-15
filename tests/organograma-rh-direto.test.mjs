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
