import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  agruparGastos, apenasServicos, calcManutencoes, filtrarEquipamentos, selecionarPrazos,
} from './manutencoes.js';
import { manutencoesDoAtivo } from './informatica-patrimonio.js';

const hoje = '2026-12-16';
const maquina = {id:'m', tipo:'maquina', nome:'Máquina de corte'};
const plano = {natureza:'agendamento', ativoId:'m', ativoNome:maquina.nome, proxima:hoje, descricao:'Vistoria'};
const ids = lista => lista.map(item => item.id);

test('a primeira previsão entra na agenda sem criar serviço, custo, pendência ou órfão', () => {
  const mapa = {previsto:plano, retirado:{...plano, ativoId:'antigo'}};
  const vm = calcManutencoes([maquina], mapa, hoje);
  const item = vm.lista[0];
  assert.deepEqual(ids(vm.agenda), ['m']);
  assert.deepEqual(ids(item.agendamentos), ['previsto']);
  assert.equal(item.ultima, null);
  assert.equal(item.quantos, 0);
  assert.equal(item.temCustoDoze, false);
  assert.deepEqual(vm.lancamentos, []);
  assert.deepEqual(vm.orfaos, []);
  assert.deepEqual(vm.ranking, []);
  const {gastoMes, gastoAno, gastoDoze, lancamentosAno} = vm.kpis;
  assert.deepEqual([gastoMes, gastoAno, gastoDoze, lancamentosAno], [0, 0, 0, 0]);
  const hist = agruparGastos(Object.values(mapa), [maquina]);
  assert.deepEqual(hist.anos, []);
  assert.equal(hist.semData.quantos, 0);
});

test('leituras de serviços preservam os antigos sem data, sem valor ou gratuitos', () => {
  const legados = {gratis:{ativoId:'m', data:hoje, valor:0}, incompleto:{ativoId:'m'}};
  const mapa = {...legados, previsto:plano, errado:{...plano, data:hoje, valor:999}};
  const servicos = apenasServicos(mapa);
  assert.deepEqual(servicos, legados);
  const resumo = manutencoesDoAtivo(servicos, 'm', hoje);
  assert.deepEqual([resumo.total, resumo.pendentesData, resumo.pendentesValor], [2, 1, 1]);
  const vm = calcManutencoes([maquina], mapa, hoje);
  assert.deepEqual(vm.lancamentos.map(l => [l.id, l.valorInformado]), [['gratis', true], ['incompleto', false]]);
  assert.equal(vm.lista[0].temCustoDoze, true);
  assert.equal(vm.kpis.gastoMes, 0);
  assert.equal(vm.kpis.lancamentosAno, 1);
});

test('somente o serviço vinculado à mesma ficha conclui a previsão e sua exclusão a reabre', () => {
  const feito = {ativoId:'m', data:hoje, agendamentoId:'previsto', valor:210.55};
  const calcular = registros => calcManutencoes([maquina], {previsto:plano, ...registros}, hoje).lista[0];
  assert.equal(calcular({feito}).sit.nivel, 'sem');
  const renovado = calcular({feito:{...feito, proxima:'2027-01-10'}});
  assert.equal(renovado.proxima, '2027-01-10');
  assert.deepEqual(renovado.agendamentos, []);
  assert.equal(renovado.doze, 210.55);
  assert.deepEqual(ids(renovado.historico), ['feito']);
  assert.equal(calcular({feito:{...feito, ativoId:'outro'}}).proxima, hoje);
  assert.equal(calcular({feito:{...feito, agendamentoId:'outro'}}).proxima, hoje);
  assert.equal(calcular({}).proxima, hoje);
});

test('mantém a maior previsão válida dos serviços antigos e ignora datas inválidas', () => {
  const vm = calcManutencoes([maquina], {
    antigo:{ativoId:'m', data:'2026-12-05', proxima:'2027-02-28'},
    recente:{ativoId:'m', data:'2026-12-15', proxima:'2027-01-05'},
    invalido:{...plano, proxima:'2027-02-29'},
  }, hoje);
  assert.equal(vm.lista[0].proxima, '2027-02-28');
  assert.equal(vm.lista[0].ultima.id, 'recente');
  assert.deepEqual(vm.lista[0].agendamentos, []);
});

test('hoje é separado de atraso e a janela de 30 dias inclui o último dia', () => {
  const dias = ['2027-01-16', '2027-01-15', '2026-12-17', hoje, '2026-12-15', ''];
  const itens = dias.map((_, i) => ({...maquina, id:String(i)}));
  const mapa = Object.fromEntries(itens.map(({id}) => [id, {...plano, ativoId:id, proxima:dias[id]}]));
  const {lista, kpis} = calcManutencoes(itens, mapa, hoje);
  assert.deepEqual(lista.map(i => i.sit.nivel), ['ok', 'perto', 'perto', 'hoje', 'vencida', 'sem']);
  assert.deepEqual([kpis.atrasadas, kpis.hoje, kpis.proximas, kpis.semPrevisao], [1, 1, 2, 1]);
  assert.deepEqual(ids(selecionarPrazos(lista, 'perto')), ['2', '1']);
  assert.deepEqual(ids(selecionarPrazos(lista)), ['4', '3', '2', '1', '0', '5']);
});

test('filtrar por prazo e voltar a todos os prazos preserva família e termos da busca', () => {
  const base = {...maquina, especificacao:{setor:'Impressão'}};
  const {lista} = calcManutencoes([
    {...base, nome:'Corte 10'}, {...base, id:'n', nome:'Corte 2'},
    {...base, id:'p', nome:'Prensa'}, {tipo:'veiculo', id:'v', nome:'Corte Impressão'},
  ], {previsto:plano, feito:{ativoId:'m', data:hoje, valor:25}}, hoje);
  const filtrados = filtrarEquipamentos(lista, 'maquina', '  IMPRESSAO  corte ');
  assert.deepEqual(ids(selecionarPrazos(filtrados, 'sem')), ['n']);
  assert.deepEqual(ids(selecionarPrazos(filtrados, null, 'nome')), ['n', 'm']);
  assert.deepEqual(ids(selecionarPrazos(filtrados, null, 'custo')), ['m', 'n']);
  assert.deepEqual(ids(filtrados), ['m', 'n']);
});

test('ranking de doze meses respeita o dia de referência e o total inclui serviços de itens retirados', () => {
  const {inicioJanela, ranking, kpis} = calcManutencoes([maquina, {...maquina, id:'n'}], {
    fora:{ativoId:'m', data:'2023-02-27', valor:100},
    inicio:{ativoId:'m', data:'2023-02-28', valor:50},
    fim:{ativoId:'n', data:'2024-02-29', valor:40},
    futuro:{ativoId:'n', data:'2024-03-01', valor:100},
    retirado:{ativoId:'antigo', data:'2023-09-10', valor:20},
  }, '2024-02-29');
  assert.equal(inicioJanela, '2023-02-28');
  assert.deepEqual(ranking.map(i => [i.id, i.doze]), [['m', 50], ['n', 40]]);
  assert.equal(kpis.gastoDoze, 110);
});
