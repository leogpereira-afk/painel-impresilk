import { Fiscal } from '../fiscal/calculo.mjs';
import { cent, contem } from './operacao.js';
import { dataValida } from '../calc/documentos.js';

const caixas = ['impresilk', 'universo'];
const valor = n => Number.isFinite(n) && n >= 0 && Number.isSafeInteger(Math.round(n * 100));
export const etapasNotas = ['Pronta para conferência', 'Falta documento', 'Validar com contabilidade', 'Emitida', 'Cancelada ou substituída'];

function conferirNota(nota, dados) {
  const { valor: total, documentado, itens = [], operacao } = nota;
  const saldo = valor(total) && valor(documentado) ? (cent(total) - cent(documentado)) / 100 : null;
  const encerrada = ['cancelada', 'substituida'].includes(nota.estado);
  const emitir = !encerrada && nota.obrigacao === true && saldo > 0;
  const iniciar = (index, motivo) => ({ ...nota, saldo, emitir, situacao: etapasNotas[index], motivo });
  if (encerrada) return iniciar(4, nota.motivo || 'Verificar a substituição e a situação do contrato.');
  if (saldo === 0 && nota.autorizada && total > 0) return iniciar(3, 'Operação documentada.');
  if (saldo === null || !nota.os || !nota.cliente || !nota.prazo || !itens.length) {
    return iniciar(1, nota.motivo || 'Conferir a O.S., o prazo, as notas já emitidas e os itens.');
  }
  if (nota.obrigacao !== true || saldo <= 0 || !['produto', 'servico'].includes(operacao)) {
    return iniciar(2, nota.motivo || 'Confirmar a obrigação fiscal, o objeto do contrato e o destino do pedido.');
  }
  const anexos = Array.isArray(nota.documentoIds) && nota.documentoIds.length &&
    nota.documentoIds.every(id => dados.documentos?.some(d => d.id === id && d.empresa === nota.empresa &&
      d.estado === 'ativo' && !d.restrito && !d.ausente && d.vinculo !== 'conflito' && d.arquivoId));
  if (!nota.contrato || !(nota.entrega || nota.medicao) || !anexos) {
    return iniciar(1, nota.motivo || 'Conferir contrato, entrega ou medição e anexos da operação.');
  }
  if (operacao === 'produto') {
    const incompleto = itens.find(i => !i.nome || !i.unidade || !valor(i.valor) || !valor(i.quantidade) || !i.quantidade);
    if (incompleto) return iniciar(1, 'Conferir descrição, unidade, quantidade e valor de cada item.');
    const erro = itens.find(i => !/^\d{8}$/.test(i.ncm) || !i.ncmValidado || !i.xml || !i.cfop ||
      !(i.cst || i.csosn) || (i.transformado && !i.parecer));
    if (erro) return iniciar(2, (erro.nome || 'Produto') + ' · Validar NCM do produto final, XML, CFOP e tributação.');
  } else if (!nota.servicoValidado || !nota.municipio || !nota.codigoServico) {
    return iniciar(2, 'Conferir o município, código, retenções e ISS com a contabilidade.');
  }
  if (nota.pendencia || !nota.regimeConferido) return iniciar(2, nota.pendencia || 'Confirmar o regime do emitente.');
  return iniciar(0, nota.motivo || 'Revisar itens, destinatário e documento aplicável.');
}

export function filaFiscal(dados, empresa = 'todas', periodo = {}, busca = '') {
  if (dados?.acesso?.fiscal !== true) return [];
  const porId = new Map();
  for (const nota of dados.notas || []) {
    if (!nota.id || !caixas.includes(nota.empresa) || (empresa !== 'todas' && nota.empresa !== empresa)) continue;
    const dia = nota.prazo || nota.data;
    if (dia && (dia < periodo.inicio || dia > periodo.fim)) continue;
    if (!contem(busca, nota.os, nota.cliente, nota.id, nota.numero, nota.operacao, nota.pedido, nota.contrato, nota.responsavel,
        ...(nota.itens || []).map(i => i.nome))) continue;
    porId.set(nota.empresa + '|' + nota.id, conferirNota(nota,dados));
  }
  return [...porId.values()].sort((a, b) => Number(b.emitir)-Number(a.emitir) || String(a.prazo).localeCompare(String(b.prazo)));
}

const mesOffset = (mes, k) => new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5) - 1 + k, 1)).toISOString().slice(0, 7);
const ultimaData = mes => new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5), 0)).toISOString().slice(0, 10);
const quantias = ['producao', 'revenda', 'servicos', 'outras'];
function receita(m) {
  if (!m?.dados || !quantias.every(k => Number.isSafeInteger(m.dados[k]) && m.dados[k] >= 0)) return null;
  return quantias.reduce((s, k) => s + m.dados[k], 0) / 100;
}
const somar = valores => valores.length && valores.every(valor)
  ? valores.reduce((s, n) => s + cent(n), 0) / 100 : null;

// Usa o cálculo vigente do Fiscal. Totais do ERP por si sós não provam o regime.
export function apurarEmpresa(empresa, mes) {
  const meses = empresa?.meses || [];
  const mapa = new Map(meses.map(m => [m.mes, m]));
  const atual = mapa.get(mes);
  const chaves = Fiscal.windowKeys(mes);
  const historico = chaves.map(k => ({ mes:k, receita: mapa.get(k)?.ate === ultimaData(k) ? receita(mapa.get(k)) : null }));
  const rbt = somar(historico.map(m => m.receita));
  const base = { empresa, mes, atual, historico, rbt, receita: receita(atual), ok:false };
  const falhar = motivo => ({...base, motivo});
  if (!caixas.includes(empresa?.empresa) || mapa.size !== meses.length || !dataValida(mes + '-01') ||
      !dataValida(atual?.ate) || !atual.ate.startsWith(mes) || base.receita === null) return falhar('Confira a carga mensal do Mubisys.');
  if (empresa.regime !== 'Simples Nacional' || !empresa.cnpj || !empresa.fonte || !dataValida(empresa.validade) ||
      empresa.validade < atual.ate || !dataValida(empresa.inicio) || empresa.inicio > mes + '-01') {
    return falhar('Qual documento comprova o regime e sua vigência para este CNPJ?');
  }
  if (!chaves.length || rbt === null || !empresa.regrasValidadas?.includes(mes)) {
    return falhar('Conferir a janela de 12 meses, o início de atividade, os vínculos e as regras da competência.');
  }
  const janeiro = mes.slice(0,4) + '-01';
  const acumular = (inicio, n) => somar(Array.from({length:n}, (_, i) => {
    const k = mesOffset(inicio, i), p = mapa.get(k);
    return k === mes || p?.ate === ultimaData(k) ? receita(p) : null;
  }));
  const ano = acumular(janeiro, Number(mes.slice(5))), anterior = acumular(mesOffset(janeiro, -12), 12);
  if (ano === null || anterior === null || Math.max(ano, anterior) > 3600000) {
    return falhar('Validar receitas anuais, limites e sublimites com a contabilidade.');
  }
  const {producao, revenda, servicos, outras, revisar, retencoes} = atual.dados;
  const amounts = atual.anexos || { I:revenda / 100, II:producao / 100, III:0, IV:0, V:0 };
  if (revisar !== 0 || retencoes !== 0 || (!atual.anexos && (servicos || outras || (mes >= '2027-01' && producao))) ||
      (atual.fatorAplicavel && !valor(atual.fatorR))) return falhar('Validar a segregação por atividade, o fator R e o tratamento especial das notas.');
  const resultado = Fiscal.calc({period:mes, rbt, amounts});
  if (!resultado.ok || resultado.total !== base.receita) return falhar(resultado.reason || 'Receitas por anexo não fecham com as notas.');
  const teto = Fiscal.rates.I.find(([limite]) => rbt <= limite)?.[0];
  const seguinte = mesOffset(mes, 1);
  const novosMeses = Fiscal.windowKeys(seguinte);
  const janelaSeguinte = somar(novosMeses.map(k => receita(mapa.get(k))));
  const oficial = atual.apuracao && atual.apuracao.fonte && valor(atual.apuracao.valor) &&
    atual.apuracao.ate === atual.ate && atual.ate === ultimaData(mes) ? atual.apuracao.valor : null;
  return {...base, ...resultado, amounts, oficial, ano, teto, seguinte, janelaSeguinte,
    entraNoProximo: novosMeses.includes(mes), distancia:(cent(teto) - cent(rbt))/100,
    diferenca:oficial === null ? null : (cent(oficial) - cent(resultado.tax))/100};
}

export function simularVenda(apuracao, anexo, cenario) {
  if (!apuracao?.ok || !apuracao.rows.some(r => r.annex === anexo)) return {motivo:'Qual é o anexo comprovado da atividade deste emitente?'};
  const { preco, custo, desconto, prazo, taxa } = cenario;
  if (![preco,custo,desconto,prazo,taxa].every(valor) || !Number.isInteger(prazo) || taxa > 100 ||
      cent(preco) <= cent(desconto)) return {motivo:'Confira os valores, o prazo em dias inteiros e o desconto menor que o preço.'};
  const liquido = cent(preco) - cent(desconto);
  if (cent(apuracao.ano) + liquido > 360000000) return {motivo:'Validar o sublimite com a contabilidade antes de calcular.'};
  const amounts = {...apuracao.amounts, [anexo]:(cent(apuracao.amounts[anexo])+liquido)/100};
  const novo = Fiscal.calc({period: apuracao.mes, rbt: apuracao.rbt, amounts});
  if (!novo.ok) return {motivo:novo.reason};
  const reserva = cent(novo.tax) - cent(apuracao.tax);
  const caixa = liquido - Math.round(liquido * taxa / 100) - reserva;
  const resultado = caixa - cent(custo);
  const projecao = apuracao.janelaSeguinte == null ? null :
    (cent(apuracao.janelaSeguinte) + (apuracao.entraNoProximo ? liquido : 0))/100;
  return {reserva:reserva/100, caixa:caixa/100, resultado:resultado/100, margem:resultado*100/liquido, projecao, prazo};
}
