import test from 'node:test';
import assert from 'node:assert/strict';
import { filaAutomatica } from '../src/components/organograma/automatico.mjs';

const quadro = (x, pai = 'diretoria') => ({
  setores: [{ id: 'arte', pai, posicao: { x, y: 24 } }],
});
const falha = (status) => Object.assign(Error('Falha ao salvar'), { status });

function ambiente(t, responder = () => {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const envios = [];
  const salvos = [];
  const avisos = [];
  const negados = [];
  const fila = filaAutomatica({
    atraso: 400,
    async salvar(estado, versao) {
      envios.push({ estado, versao });
      await responder(envios.length);
      return { estado, versao: versao + 1 };
    },
    confirmar: (r) => salvos.push(r),
    mostrar: (a) => avisos.push(a),
    negar: (e) => negados.push(e.status),
  });
  async function passar(ms) {
    t.mock.timers.tick(ms);
    await new Promise((resolve) => setImmediate(resolve));
  }
  return { fila, passar, envios, salvos, avisos, negados };
}

test('movimentos e ligações em sequência geram uma gravação após a última edição', async (t) => {
  const { fila, passar, envios, salvos, avisos } = ambiente(t);
  fila.agendar(quadro(8), 7);
  await passar(300);
  fila.agendar(quadro(16), 7);
  await passar(300);
  const final = quadro(16, 'comercial');
  fila.agendar(final, 7);
  await passar(399);
  assert.deepEqual(envios, []);
  assert.equal(fila.pendente(), true);
  assert.deepEqual(avisos.at(-1).estado, final);
  await passar(1);
  assert.deepEqual(envios, [{ estado: final, versao: 7 }]);
  assert.deepEqual(salvos, [{ estado: final, versao: 8 }]);
  assert.equal(fila.pendente(), false);
  assert.equal(avisos.at(-1), null);
});

test('concluir antes de trocar de seção força o envio sem duplicar quando vence o prazo', async (t) => {
  const { fila, passar, envios } = ambiente(t);
  const estado = quadro(32);
  fila.agendar(estado, 0);
  assert.equal(await fila.concluir(0), 1);
  await passar(2000);
  assert.deepEqual(envios, [{ estado, versao: 0 }]);
  assert.equal(fila.pendente(), false);
});

for (const [mudanca, final] of [
  ['continua a edição', quadro(56, 'comercial')],
  ['desfaz e volta ao estado original', quadro(24)],
]) {
  test('gravação lenta respeita a última intenção quando se ' + mudanca, async (t) => {
    let liberar;
    const barreira = new Promise((resolve) => {
      liberar = resolve;
    });
    const { fila, passar, envios, salvos, avisos } = ambiente(t, (n) => n === 1 && barreira);
    const primeiro = quadro(40, 'producao');
    fila.agendar(primeiro, 12);
    await passar(400);
    fila.agendar(quadro(48, 'producao'), 12);
    fila.agendar(final, 12);
    await passar(1000);
    assert.deepEqual(envios, [{ estado: primeiro, versao: 12 }]);
    assert.deepEqual(salvos, []);
    assert.equal(fila.pendente(), true);
    assert.deepEqual(avisos.at(-1).estado, final);
    const saida = fila.concluir(12);
    liberar();
    await passar(1000);
    assert.equal(await saida, 14);
    assert.deepEqual(envios, [
      { estado: primeiro, versao: 12 },
      { estado: final, versao: 13 },
    ]);
    assert.deepEqual(salvos, [
      { estado: primeiro, versao: 13 },
      { estado: final, versao: 14 },
    ]);
    assert.equal(fila.pendente(), false);
    assert.equal(avisos.at(-1), null);
  });
}

test('conflito mantém o rascunho sem repetir nem sobrescrever a versão da outra aba', async (t) => {
  const { fila, passar, avisos, envios, salvos } = ambiente(t, () => {
    throw falha(409);
  });
  const estado = quadro(56);
  fila.agendar(estado, 3);
  await passar(400);
  assert.equal(fila.pendente(), true);
  assert.deepEqual(avisos.at(-1).estado, estado);
  assert.equal(avisos.at(-1).erro.status, 409);
  await assert.rejects(fila.concluir(3), { status: 409 });
  fila.repetir();
  await passar(60000);
  assert.equal(envios.length, 1);
  assert.deepEqual(salvos, []);
  fila.descartar();
  assert.equal(fila.pendente(), false);
  assert.equal(avisos.at(-1), null);
});

test('falha de conexão permite retomar o rascunho com a mesma versão confirmada', async (t) => {
  const { fila, passar, avisos, envios, salvos } = ambiente(t, (n) => {
    if (n === 1) throw falha(503);
  });
  const estado = quadro(80);
  fila.agendar(estado, 6);
  await passar(400);
  assert.equal(avisos.at(-1).erro.status, 503);
  assert.deepEqual(salvos, []);
  assert.equal(fila.pendente(), true);
  fila.repetir();
  await passar(1000);
  assert.deepEqual(envios, [
    { estado, versao: 6 },
    { estado, versao: 6 },
  ]);
  assert.deepEqual(salvos, [{ estado, versao: 7 }]);
  assert.equal(fila.pendente(), false);
});

for (const status of [401, 403]) {
  test('acesso negado com ' + status + ' limpa a fila e interrompe gravações', async (t) => {
    const { fila, passar, envios, negados, salvos } = ambiente(t, () => {
      throw falha(status);
    });
    fila.agendar(quadro(24), 1);
    await passar(400);
    await passar(60000);
    assert.deepEqual(negados, [status]);
    assert.equal(fila.pendente(), false);
    assert.equal(envios.length, 1);
    assert.deepEqual(salvos, []);
  });
}

test('antecipar envia a mudança imediatamente e parar cancela apenas o próximo agendamento', async (t) => {
  const { fila, passar, envios, salvos } = ambiente(t);
  const estado = quadro(64);
  fila.agendar(estado, 4);
  fila.antecipar();
  await passar(0);
  assert.deepEqual(salvos, [{ estado, versao: 5 }]);
  fila.agendar(quadro(80), 5);
  fila.parar();
  await passar(1000);
  assert.deepEqual(envios, [{ estado, versao: 4 }]);
  assert.equal(fila.pendente(), false);
});

test('resposta com versão inesperada não confirma o mapa', async () => {
  const salvos = [];
  const fila = filaAutomatica({
    salvar: async (estado, versao) => ({ estado, versao }),
    confirmar: (r) => salvos.push(r),
    mostrar: () => {},
    negar: () => {},
  });
  fila.agendar(quadro(8), 4);
  await assert.rejects(fila.concluir(4), /versão/i);
  assert.deepEqual(salvos, []);
  assert.equal(fila.pendente(), true);
  fila.descartar();
});
