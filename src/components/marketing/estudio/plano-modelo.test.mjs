import test from 'node:test';
import assert from 'node:assert/strict';
import { diaEmSaoPaulo } from '../../../lib/calc/marketing-canais.js';
import { validarAlteracao } from '../../../../supabase/functions/_shared/mkt-estudio.mjs';
import { pecasPiloto } from './editorial-piloto.js';
import {
  agendaDoMes, cargaCompleta, datasDoMes, eventosDoPlano, janelaEdicao, lembretesComerciais, propostaMensal,
  recalcularTrilha, replanejar, resumirAno, resumoCarga,
} from './plano-modelo.js';

const vazio = { painel: {}, agenda: [], planos: {}, pecas: [], folgas: [], mes: '2027-01' };

test('Doze meses editáveis, isolados por ano e compatíveis com o servidor', () => {
  const planos = {};
  for (let i = 1; i <= 12; i++) {
    const mes = '2027-' + String(i).padStart(2, '0');
    const p = propostaMensal(mes);
    assert.equal(p.mes, mes);
    assert.ok(p.objetivo && p.publico && p.problema && p.oferta && p.provas && p.destino && p.indicador && p.revisao && p.fontes);
    assert.equal(p.verba, null);
    assert.equal(p.meta, null);
    assert.equal(p.pcp, false);
    assert.equal(cargaCompleta(p), false);
    planos[mes] = p;
  }
  assert.equal(planos['2027-03'].trilhas.length, 2);
  assert.equal(planos['2027-09'].trilhas.length, 2);
  assert.equal(planos['2027-03'].trilhas[1].marcos[0].deslocamento, -120);
  assert.notEqual(propostaMensal('2028-03').trilhas[1].id, planos['2027-03'].trilhas[1].id);
  assert.throws(() => propostaMensal('2027-13'));
  assert.deepEqual(validarAlteracao({ planos }, { planos: {} }, { editar: true, gestao: true }), { planos });
  assert.throws(() => validarAlteracao({ planos }, { planos: {} }, { editar: false }));
  planos['2027-01'].verba = 0;
  assert.throws(() => validarAlteracao({ planos }, { planos: {} }, { editar: true, gestao: false }));
});

test('Avisos distinguem capacidade desconhecida, zero real, excedente e folga', () => {
  assert.equal(resumoCarga({}), 'A confirmar');
  assert.equal(resumoCarga({ demanda: 1, disponivel: 0 }), 'Sem vagas');
  assert.equal(resumoCarga({ demanda: 7, disponivel: 7 }), 'Lotada');
  assert.equal(resumoCarga({ demanda: 7, disponivel: 5 }), 'Excedeu 2 h');
  assert.equal(resumoCarga({ demanda: 0, disponivel: 2 }), '2 h livres');
});

test('Sem data o mês e o roteiro não criam dias fictícios. Preparo cadastrado prevalece.', () => {
  const p = propostaMensal('2027-03');
  const t = recalcularTrilha(p.trilhas[0]);
  assert.ok(t.marcos.every(m => m.data === ''));
  const c = recalcularTrilha({ ...t, data: '2027-03-15', preparacao: '2027-02-22' });
  assert.equal(c.marcos[0].data, '2027-02-22');
  assert.equal(c.marcos[4].data, '2027-03-12');
  assert.equal(c.marcos[5].data, '2027-03-15');
  const f = recalcularTrilha(c, ['2027-03-12', '2027-03-22']);
  assert.equal(f.marcos[4].data, '2027-03-11');
  assert.equal(f.marcos[6].data, '2027-03-23');
  assert.deepEqual(recalcularTrilha(f, ['2027-03-12', '2027-03-22']), f);
});

test('Mudança de data mantém concluídas, fixas e outras frentes e requer nova validação', () => {
  const p = propostaMensal('2027-03');
  p.trilhas[0] = recalcularTrilha({ ...p.trilhas[0], data: '2027-03-15' });
  p.trilhas[0].marcos[0].concluido = true;
  p.trilhas[0].marcos[1].manual = true;
  p.trilhas[0].marcos[3].aprovado = true;
  p.pcp = true;
  const rascunho = structuredClone(p);
  rascunho.trilhas[0].data = '2027-03-22';
  const { plano, mudancas } = replanejar(p, rascunho);
  assert.equal(plano.pcp, false);
  assert.deepEqual(plano.trilhas[0].marcos.slice(0, 2), p.trilhas[0].marcos.slice(0, 2));
  assert.deepEqual(plano.trilhas[1], p.trilhas[1]);
  assert.equal(plano.trilhas[0].marcos[3].aprovado, false);
  assert.equal(mudancas.length, 6);
  assert.equal(replanejar(plano, plano).mudancas.length, 0);
  assert.equal(p.trilhas[0].marcos[3].aprovado, true);
});

test('Feira e encontro interno homônimos têm projeções distintas e sem dados de RH', () => {
  const base = { ano: 2027, mes: 1, titulo: 'Feira fictícia', responsaveis: ['oculto'], anexos: ['oculto'], previstoCentavos: 123 };
  const anuais = resumirAno([
    { ...base, id: 'e1', periodo: 'a_definir', categoria: 'colaboradores' },
    { ...base, id: 'e2', periodo: 'mes', categoria: 'saude' },
    { ...base, id: 'e3', periodo: 'data', categoria: 'comercial', dataInicio: '2027-01-22', preparacaoInicio: '2027-01-12' },
    { ...base, id: 'e4', situacao: 'cancelada' }, { ...base, id: 'e5', ano: 2028 },
  ], 2027);
  assert.equal(anuais.length, 3);
  assert.doesNotMatch(JSON.stringify(anuais), /oculto|previstoCentavos/);
  const evento = { origem: 'campanhas', id: 'campanha:e1:x', titulo: base.titulo, data: '2027-01-25', descricao: 'oculto' };
  const agenda = agendaDoMes(anuais, [evento, evento], '2027-01');
  assert.deepEqual(agenda.map(e => e.id).sort(), [
    'campanha:e1:x', 'planejamento:e1:evento', 'planejamento:e2:evento', 'planejamento:e3:evento', 'planejamento:e3:preparacao',
  ]);
  assert.equal(agenda.filter(e => !e.data).length, 2);
  assert.doesNotMatch(JSON.stringify(agenda), /oculto/);
  assert.match(agenda.find(e => e.id === 'planejamento:e1:evento').detalhe, /Interno/);
  assert.match(agenda.find(e => e.id === 'planejamento:e2:evento').detalhe, /Institucional/);
});

test('Prospecção anterior e venda elegível obedecem à janela da edição', () => {
  const e = { desde: '2027-08-01', ate: '2027-09-20' };
  assert.match(janelaEdicao('2027-07-05', e), /Prospecção/);
  assert.match(janelaEdicao('2027-08-01', e), /Dentro/);
  assert.match(janelaEdicao('2027-09-20', e), /Dentro/);
  assert.match(janelaEdicao('2027-09-21', e), /Depois/);
  assert.match(janelaEdicao('2027-09-19', {}), /confirmar/);
});

test('Pautas por ID sem duplicar destinos. Ao mudar de ano a projeção não grava nada.', () => {
  const pecas = pecasPiloto('2027-01');
  const dados = { ...vazio, pecas: [...pecas, ...pecas] };
  const janeiro = eventosDoPlano(dados);
  assert.equal(janeiro.length, 16);
  assert.equal(janeiro[0].pecaId, pecas[0].id);
  assert.equal(janeiro.filter(e => e.detalhe.startsWith('Reel')).length, 8);
  assert.equal(janeiro.filter(e => e.detalhe.startsWith('Carrossel')).length, 4);
  assert.equal(janeiro.filter(e => e.detalhe.startsWith('Foto')).length, 4);
  assert.equal(eventosDoPlano({ ...dados, mes: '2028-01' }).length, 0);
  assert.deepEqual(eventosDoPlano(dados), janeiro);
});

test('Etapas entre meses e rotinas existentes agrupadas uma vez por semana e por dia útil', () => {
  const p = propostaMensal('2027-02');
  p.trilhas[0] = recalcularTrilha({ ...p.trilhas[0], data: '2027-02-01' });
  const painel = {
    canais: [{ id: 'c' }],
    playbook: ['semanal', 'semanal', 'diaria'].map((recorrencia, id) => ({ id, recorrencia, canalId: 'c', tipo: 'rotina' })),
  };
  const eventos = eventosDoPlano({ ...vazio, painel, planos: { [p.mes]: p }, folgas: ['2027-01-04'] });
  assert.ok(eventos.some(e => e.mesPlano === p.mes));
  const semanais = eventos.filter(e => e.id.startsWith('rotina:semanal'));
  assert.equal(semanais.length, 4);
  assert.equal(semanais[0].itens.length, 2);
  assert.equal(semanais[0].data, '2027-01-05');
  assert.equal(eventos.filter(e => e.id.startsWith('rotina:diaria')).length, 20);
  assert.equal(new Set(eventos.map(e => e.id)).size, eventos.length);
});

test('Virada civil e ano bissexto', () => {
  assert.equal(diaEmSaoPaulo(new Date('2028-01-01T02:59:00Z')), '2027-12-31');
  assert.equal(diaEmSaoPaulo(new Date('2028-01-01T03:00:00Z')), '2028-01-01');
  assert.equal(datasDoMes('2028-02').length, 29);
  assert.equal(datasDoMes('2027-02').length, 28);
});

test('Sugestões de varejo não substituem a data da agenda nem se repetem em outro ano', () => {
  assert.ok(lembretesComerciais('2027-02', [])[0].detalhe.includes('22/02/2027'));
  assert.ok(lembretesComerciais('2027-08', [])[0].detalhe.includes('23/08/2027'));
  assert.ok(lembretesComerciais('2027-10', [])[0].detalhe.includes('25/10/2027'));
  const a = { ano: 2027, mes: 3, titulo: 'Dia do Consumidor', grupo: 'Comercial', periodo: 'a_definir', preparacaoInicio: '2027-02-18' };
  const detalhe = lembretesComerciais('2027-02', [a])[0].detalhe;
  assert.ok(detalhe.includes('18/02/2027') && detalhe.includes('Data a confirmar'));
  assert.deepEqual(lembretesComerciais('2028-02', [a]), []);
});
