import test from 'node:test';
import assert from 'node:assert/strict';
import {
  atrasada,
  avaliar,
  brasilia,
  capacidade,
  classificar,
  formatar,
  limitesBase,
  moverDia,
  serieMetrica,
  util,
} from '../src/components/organograma/organograma-motor.mjs';

const hoje = '2026-08-25'; // terça-feira
const instante = (hora, dia = hoje) => dia + 'T' + hora + ':00-03:00';
const pessoa = (id, extra = {}) => ({
  id,
  nome: 'Pessoa ' + id,
  setorId: 'teste',
  cargo: 'Operação',
  ativo: true,
  ausente: false,
  skills: [],
  ...extra,
});
const registro = (dia, cor, demais = {}) => ({ dia, setores: [{ id: 'teste', cor, ...demais }] });
const metrica = (valor, demais = {}) => ({
  setorId: 'teste',
  id: 'espera',
  nome: 'Tempo de espera',
  valor,
  unidade: 'h',
  fonte: 'espelho',
  itens: [{ id: '1', titulo: 'Ticket 1', detalhe: 'Aguardando retorno' }],
  ...demais,
});

function calcular({
  dia = hoje,
  hora = '10:00',
  pessoas = [pessoa('A')],
  dono = 'A',
  coLideres,
  equipes,
  metricas = [metrica(9)],
  fonte = {},
  historico = [],
  alertas = [],
  anterior = {},
  limites = {},
  feriados = [],
  vagas = [],
} = {}) {
  const agora = instante(hora, dia);
  const estado = {
    setores: [{ id: 'teste', nome: 'Teste', ativo: true, skills: [], dono, coLideres, equipes, alvo: 1 }],
    pessoas,
    vagas,
    cobertura: [],
    parametros: { limites, feriados },
  };
  const dados = {
    metricas,
    historico,
    anterior,
    fontes: [{ id: 'espelho', nome: 'Espelho', ok: true, em: agora, ...fonte }],
  };
  const resultado = avaliar(estado, dados, agora, alertas);
  return { ...resultado, setor: resultado.setores[0] };
}

test('fuso de Brasília, virada do ano, dia bissexto, feriados e fins de semana', () => {
  assert.deepEqual(brasilia('2027-01-01T02:59:00Z'), { dia: '2026-12-31', hora: '23:59' });
  assert.deepEqual(brasilia('2027-01-01T03:00:00Z'), { dia: '2027-01-01', hora: '00:00' });
  assert.equal(moverDia('2028-03-01', -1), '2028-02-29');
  assert.equal(util(hoje), true);
  assert.equal(util(hoje, [hoje]), false);
  assert.equal(util('2026-08-22'), false);
  assert.equal(util('2026-08-23'), false);
});

test('limites estritos, independentes, sem converter ausência em zero', () => {
  for (const [id, v, cor] of [
    ['espera', 2, 'verde'],
    ['espera', 2.01, 'amarelo'],
    ['espera', 8, 'amarelo'],
    ['espera', 8.01, 'vermelho'],
    ['atrasadas', 5, 'verde'],
    ['atrasadas', 6, 'amarelo'],
    ['receberValor', 50000, 'verde'],
    ['receberValor', 50000.01, 'amarelo'],
    ['riscoHoje', 0, 'verde'],
    ['riscoHoje', 1, 'vermelho'],
    ['diasParada', 3, 'amarelo'],
    ['diasParada', 3.01, 'vermelho'],
    ['retrabalho', 5, 'verde'],
    ['retrabalho', 5.01, 'vermelho'],
    ['espera', null, 'cinza'],
    ['espera', NaN, 'cinza'],
    ['outra', 1, 'cinza'],
  ])
    assert.equal(classificar(v, limitesBase[id]), cor, id + ' ' + v);
  assert.equal(classificar(0, { amarelo: null, vermelho: null }), 'cinza');
  const { setor } = calcular({ limites: { espera: { amarelo: 10, vermelho: 12 } } });
  assert.equal(setor.cor, 'verde');
  assert.equal(limitesBase.espera.vermelho, 8);
  assert.equal(formatar(null), 'Sem dado');
  assert.equal(formatar(50000.01, 'R$'), 'R$ 50.000,01');
  assert.equal(formatar(5.5, '%'), '5,5%');
});

test('sincronização com exatamente duas horas ainda vale, falha ou atraso bloqueia o farol', () => {
  assert.equal(atrasada({ ok: true, em: instante('08:00') }, instante('10:00')), false);
  for (const fonte of [
    { ok: false },
    { em: null },
    { em: 'inválida' },
    { em: instante('07:59') },
    { em: instante('11:00') },
  ]) {
    const { setor, alertas } = calcular({
      fonte,
      metricas: [metrica(9, { carga: true, porPessoa: { A: 9 } })],
    });
    assert.equal(setor.cor, 'cinza');
    assert.equal(setor.equipe[0].cor, 'cinza');
    assert.equal(setor.media, null);
    assert.deepEqual(alertas, []);
    assert.equal(serieMetrica(setor.historico, 'espera', hoje, 7).at(-1).valor, null);
  }
});

test('tendência de 7 e 30 dias preserva lacunas, zero válido e o corte de hoje', () => {
  const med = (dia, valor, desatualizado = false) =>
    registro(dia, 'verde', { metricas: [metrica(valor)], desatualizado });
  const { setor } = calcular({
    metricas: [metrica(1)],
    historico: [
      med('2026-07-26', 999),
      med('2026-07-27', 3),
      med('2026-08-19', 2),
      med('2026-08-22', 0),
      med('2026-08-23', 10, true),
      med('2026-08-24', 4),
      med(hoje, 888),
      med('2026-08-26', 999),
    ],
  });
  const semana = serieMetrica(setor.historico, 'espera', hoje, 7);
  assert.deepEqual(
    semana.map((x) => x.valor),
    [2, null, null, 0, null, 4, 1]
  );
  const mes = serieMetrica(setor.historico, 'espera', hoje, 30);
  assert.equal(mes.length, 30);
  assert.deepEqual(mes[0], { dia: '2026-07-27', valor: 3 });
  assert.deepEqual(mes.slice(-7), semana);
  assert.ok(serieMetrica(setor.historico, 'outra', hoje, 7).every((x) => x.valor === null));
});

function cargaHistorica() {
  const mapa = new Map();
  for (let i = 0; i < 110; i++) {
    const dia = moverDia(hoje, -i);
    const taxa = dia < '2026-05-20' ? 999 : dia < '2026-08-18' ? 10 : 14;
    const efetivo = (i % 2) + 1;
    mapa.set(dia, { efetivo, carga: efetivo * taxa });
  }
  for (const d of ['2026-08-22', '2026-08-23', '2026-08-24']) mapa.delete(d);
  return mapa;
}

test('capacidade usa cinco úteis e os 90 dias anteriores, com o efetivo de cada data', () => {
  const calcularCap = (h) => capacidade(h, hoje, ['2026-08-24']);
  const h = cargaHistorica();
  const c = calcularCap(h);
  assert.equal(c.media, 10);
  assert.deepEqual(c.cinco, ['2026-08-18', '2026-08-19', '2026-08-20', '2026-08-21', hoje]);
  assert.deepEqual(c.serie, [14, 14, 14, 14, 14]);
  assert.equal(c.sugerir, true);
  assert.match(c.motivo, /14.*10.*13/);
  for (const patch of [
    { carga: 13, efetivo: 1 },
    { carga: 99, efetivo: 0 },
    { carga: null },
    { desatualizado: true },
  ]) {
    const alterado = new Map(h);
    alterado.set('2026-08-20', { ...h.get('2026-08-20'), ...patch });
    assert.equal(calcularCap(alterado).sugerir, false);
  }
  for (const dia of ['2026-05-20', '2026-08-17', '2026-08-18', hoje]) {
    const lacuna = new Map(h);
    lacuna.delete(dia);
    assert.equal(calcularCap(lacuna).sugerir, false, dia);
  }
  for (const [dia, obs] of h) if (dia < '2026-08-18') obs.carga = 0;
  assert.equal(calcularCap(h).sugerir, false);
});

test('pior situação individual sobe ao setor, itens e carga mantêm a atribuição da fonte', () => {
  const itens = ['A', 'B'].map((pessoaId) => ({ id: pessoaId, pessoaId, titulo: 'Ticket ' + pessoaId }));
  const { setor, alertas } = calcular({
    pessoas: [pessoa('A'), pessoa('B'), pessoa('C'), pessoa('D', { ativo: false })],
    metricas: [
      metrica(2, { porPessoa: { A: 1, B: 10 }, itens }),
      metrica(12, { id: 'fila', carga: true, porPessoa: { A: 3, B: 9 } }),
    ],
  });
  assert.deepEqual(
    setor.equipe.map((p) => [p.id, p.cor, p.carga]),
    [
      ['A', 'verde', 3],
      ['B', 'vermelho', 9],
      ['C', 'cinza', null],
    ]
  );
  assert.equal(setor.cor, 'vermelho');
  assert.equal(setor.media, 4);
  assert.equal(setor.responsavel, 'Pessoa A');
  assert.match(alertas[0].texto, /Pessoa B/);
  assert.match(alertas[0].texto, /Ticket B/);
  assert.doesNotMatch(alertas[0].texto, /Ticket A/);
});

test('lideranças explícitas têm o mesmo destaque no setor, no alerta e no resumo', () => {
  const dados = {
    pessoas: [pessoa('A'), pessoa('B'), pessoa('C', { ausente: true })],
    coLideres: ['C', 'B'],
    equipes: [{ id: 'e1', nome: 'Equipe um', membros: ['B'] }],
  };
  const { setor, alertas } = calcular(dados);
  assert.equal(setor.responsavel, 'Pessoa A, Pessoa C e Pessoa B');
  assert.deepEqual(setor.equipes, dados.equipes);
  assert.match(alertas[0].texto, /\*Responsáveis\* Pessoa A, Pessoa C e Pessoa B\n/);
  const troca = { ...dados, dono: 'C', coLideres: ['B'], alertas };
  assert.deepEqual(calcular({ ...troca, hora: '10:05' }).alertas, []);
  const resumo = calcular({ ...troca, dia: '2026-08-26', hora: '07:30' }).alertas[0];
  assert.equal(resumo.tipo, 'resumo');
  assert.match(resumo.texto, /Pessoa C e Pessoa B/);
  const reentrada = calcular({
    ...troca,
    hora: '10:15',
    anterior: { teste: { cor: 'verde', em: instante('10:10') } },
  }).alertas[0];
  assert.match(reentrada.texto, /\*Responsáveis\* Pessoa C e Pessoa B\n/);
});

test('sem liderança explícita, o único integrante não vira responsável automaticamente', () => {
  const { setor, alertas } = calcular({ dono: '' });
  assert.equal(setor.responsavel, 'A definir');
  assert.match(alertas[0].texto, /\*Responsável\* A definir/);
  assert.equal(calcular().setor.responsavel, 'Pessoa A');
});

test('ausência do único integrante gera alerta de cobertura sem culpar itens regulares', () => {
  const { setor, alertas } = calcular({ pessoas: [pessoa('A', { ausente: true })], metricas: [metrica(1)] });
  assert.equal(setor.cor, 'vermelho');
  assert.equal(setor.equipe[0].cor, 'vermelho');
  assert.match(alertas[0].texto, /ausente/i);
  assert.match(alertas[0].texto, /substitui/i);
  assert.doesNotMatch(alertas[0].texto, /Ticket 1/);
});

test('vermelho é imediato somente em dias úteis das 08h às 18h30, com texto de WhatsApp', () => {
  for (const [hora, qtd] of [
    ['07:59', 0],
    ['08:00', 1],
    ['18:30', 1],
    ['18:31', 0],
  ]) {
    const vermelhos = calcular({ hora }).alertas.filter((a) => a.tipo === 'vermelho');
    assert.equal(vermelhos.length, qtd, hora);
  }
  for (const opts of [{ dia: '2026-08-22' }, { dia: '2026-08-23' }, { feriados: [hoje] }]) {
    for (const hora of ['07:30', '10:00']) assert.deepEqual(calcular({ ...opts, hora }).alertas, []);
  }
  const { alertas } = calcular();
  const t = alertas[0].texto;
  for (const re of [
    /\*Teste.*Crítico\*/,
    /9 h/,
    /1\. Ticket 1.*Aguardando retorno/,
    /\*Responsável\* Pessoa A/,
    /\*Ação\* .+/,
  ])
    assert.match(t, re);
  assert.deepEqual(calcular({ hora: '10:05', alertas }).alertas, []);
  assert.deepEqual(calcular({ dia: '2026-08-26', alertas }).alertas, []);
});

test('reentrada em vermelho no mesmo dia exige recuperação confirmada e cria evento distinto', () => {
  const { alertas } = calcular();
  const consultar = (cor, em = instante('10:30')) =>
    calcular({ hora: '11:00', alertas, anterior: { teste: { cor, em } } }).alertas;
  for (const cor of ['cinza', 'vermelho']) assert.deepEqual(consultar(cor), []);
  assert.deepEqual(consultar('verde', instante('09:00')), []);
  const novos = consultar('verde');
  assert.equal(novos.length, 1);
  assert.equal(novos[0].tipo, 'vermelho');
  assert.notEqual(novos[0].id, alertas[0].id);
  assert.deepEqual(
    calcular({
      hora: '12:00',
      alertas: [...alertas, ...novos],
      anterior: { teste: { cor: 'vermelho', em: instante('11:00') } },
    }).alertas,
    []
  );
});

test('amarelo exige o útil anterior, inclusive com feriado na segunda-feira', () => {
  const opts = { metricas: [metrica(4)], hora: '07:30', feriados: ['2026-08-24'] };
  for (const historico of [
    [],
    [registro('2026-08-21', 'verde')],
    [registro('2026-08-20', 'amarelo')],
    [registro('2026-08-21', 'cinza')],
  ]) {
    assert.ok(
      calcular({ ...opts, historico }).alertas.every((a) => a.tipo === 'resumo' && !a.texto.includes('Teste'))
    );
  }
  const historico = [registro('2026-08-21', 'amarelo')];
  assert.deepEqual(calcular({ ...opts, historico, hora: '07:29' }).alertas, []);
  const { alertas } = calcular({ ...opts, historico });
  assert.ok(alertas.some((a) => a.tipo === 'amarelo' && a.setorId === 'teste'));
  assert.match(alertas.find((a) => a.tipo === 'resumo').texto, /Teste/);
  assert.deepEqual(calcular({ ...opts, historico, hora: '07:35', alertas }).alertas, []);
});

test('resumo de 07h30 tem data local, avisa fonte atrasada e ocorre apenas uma vez', () => {
  const opts = { fonte: { ok: false } };
  assert.deepEqual(calcular({ ...opts, hora: '07:29' }).alertas, []);
  const { alertas } = calcular({ ...opts, hora: '07:30' });
  assert.deepEqual(
    alertas.map((a) => a.tipo),
    ['resumo']
  );
  assert.match(alertas[0].texto, /25\/08\/2026/);
  assert.match(alertas[0].texto, /Dados desatualizados.*Espelho/);
  assert.deepEqual(calcular({ ...opts, hora: '07:40', alertas }).alertas, []);
  assert.deepEqual(calcular({ ...opts, hora: '08:00' }).alertas, []);
});

test('entrega de hoje tem prioridade entre causas críticas e alerta detalha até cinco itens', () => {
  const itens = Array.from({ length: 7 }, (_, i) => ({
    id: String(i + 1),
    titulo: 'O.S. ' + (i + 1),
    detalhe: 'Prazo hoje',
  }));
  const { setor, alertas } = calcular({
    metricas: [
      metrica(5, { id: 'diasParada', nome: 'Maior pausa', unidade: 'dias' }),
      metrica(7, { id: 'riscoHoje', nome: 'Entregas em risco hoje', unidade: 'itens', itens }),
    ],
  });
  assert.equal(setor.principal.id, 'riscoHoje');
  assert.equal(setor.principal.itens.length, 7);
  assert.equal(alertas.length, 1);
  assert.match(alertas[0].texto, /7.*Entregas em risco hoje/);
  assert.match(alertas[0].texto, /5\. O\.S\. 5.*Prazo hoje/);
  assert.doesNotMatch(alertas[0].texto, /O\.S\. 6|Ticket 1/);
});

test('histórico diário diferencia recuperação comprovada de interrupção dos dados', () => {
  const { alertas } = calcular({ dia: '2026-08-21' });
  for (const cor of ['cinza', 'verde', 'amarelo', 'vermelho']) {
    const historico = [registro('2026-08-24', cor)];
    const novos = calcular({ alertas, historico }).alertas;
    assert.equal(novos.length, ['verde', 'amarelo'].includes(cor) ? 1 : 0, cor);
  }
});

test('o limite específico do setor prevalece sem alterar o padrão de outras áreas', () => {
  const limites = { espera: { amarelo: 2, vermelho: 8 }, 'teste.espera': { amarelo: 11, vermelho: 20 } };
  const { setor } = calcular({ limites, metricas: [metrica(9, { porPessoa: { A: 9 } })] });
  assert.equal(setor.cor, 'verde');
  assert.equal(setor.equipe[0].cor, 'verde');
  assert.equal(limites.espera.amarelo, 2);
});
test('um registro de recuperação em feriado não comprova uma segunda entrada em vermelho', () => {
  const alertas = calcular({ dia: '2026-08-21' }).alertas;
  assert.equal(alertas.length, 1);
  const historico = [registro('2026-08-24', 'verde')];
  assert.deepEqual(calcular({ alertas, historico, feriados: ['2026-08-24'] }).alertas, []);
});

test('o resumo e os itens do alerta ignoram o farol individual de quem está ausente', () => {
  const pessoas = [pessoa('A', { ausente: true }), pessoa('B')];
  const porPessoa = { A: 10, B: 1 };
  const normal = calcular({ pessoas, metricas: [metrica(1, { porPessoa })] });
  assert.equal(normal.setor.cor, 'verde');
  assert.equal(normal.setor.equipe[0].cor, 'cinza');
  assert.equal(normal.setor.principal.cor, 'verde');
  assert.doesNotMatch(normal.setor.resumo, /Pessoa A|10 h/);
  assert.deepEqual(normal.alertas, []);

  const itens = ['A', 'B'].map((pessoaId) => ({ titulo: 'Ticket ' + pessoaId, pessoaId }));
  const critica = calcular({
    pessoas,
    metricas: [metrica(1, { porPessoa: { A: 10, B: 9 }, itens })],
  });
  assert.equal(critica.setor.cor, 'vermelho');
  assert.match(critica.setor.resumo, /Pessoa B/);
  assert.match(critica.alertas[0].texto, /Ticket B/);
  assert.doesNotMatch(critica.alertas[0].texto, /Ticket A/);
});

test('reentrada após um alerta de outra cor usa uma chave própria a cada transição comprovada', () => {
  const historico = [registro('2026-08-24', 'amarelo')];
  const alertas = [];
  const rodar = (hora, valor) => {
    const ultimo = alertas.at(-1);
    const anterior = ultimo ? { teste: { cor: ultimo.tipo, em: ultimo.em } } : {};
    return calcular({ hora, metricas: [metrica(valor)], historico, alertas, anterior }).alertas;
  };
  for (const [hora, valor, cor] of [
    ['10:00', 10, 'vermelho'],
    ['10:01', 5, 'amarelo'],
    ['10:02', 10, 'vermelho'],
    ['10:03', 5, 'amarelo'],
    ['10:04', 10, 'vermelho'],
  ]) {
    const novos = rodar(hora, valor);
    assert.deepEqual(
      novos.map((a) => a.tipo),
      [cor],
      hora
    );
    alertas.push(...novos);
    assert.deepEqual(rodar(hora, valor), []);
  }
  assert.equal(new Set(alertas.map((a) => a.id)).size, 5);
  assert.deepEqual(rodar('10:05', 10), []);
});

test('lacuna e leitura em feriado não rearmam o vermelho, nem há disparo fora do expediente', () => {
  const alertas = calcular({ dia: '2026-08-21' }).alertas;
  const feriados = ['2026-08-24'];
  for (const [cor, dia] of [
    ['cinza', hoje],
    ['verde', '2026-08-23'],
    ['verde', '2026-08-24'],
  ]) {
    const anterior = { teste: { cor, em: instante('09:00', dia) } };
    assert.deepEqual(calcular({ alertas, feriados, anterior }).alertas, []);
  }
  const anterior = { teste: { cor: 'verde', em: instante('07:30') } };
  const criticos = (hora) =>
    calcular({ hora, alertas, anterior }).alertas.filter((a) => a.tipo === 'vermelho');
  assert.equal(criticos('07:59').length, 0);
  assert.equal(criticos('08:00').length, 1);
  assert.equal(criticos('18:31').length, 0);
});
