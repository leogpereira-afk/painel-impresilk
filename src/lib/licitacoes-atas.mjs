import { dataValida } from './calc/documentos.js';
import { cnpjValido } from './calc/pix.js';
import { documentoLicitacoes } from './calc/documentos-licitacoes.js';
import { normalizarBusca, prazoOportunidade, urlOficialSegura } from './licitacoes-pesquisa.mjs';

export const CONDICOES = { disputa: 'Disputa aberta', formada: 'Ata formada', incerta: 'Ingresso a confirmar' };
export const ETAPAS = {
  oportunidade: 'Oportunidade', interesse: 'Interesse', proposta: 'Proposta enviada',
  resultado: 'Resultado', reserva: 'Cadastro de reserva', fornecimento: 'Fornecimento registrado',
};
export const RESULTADOS = { ganha: 'Ganha', perdida: 'Perdida', fora: 'Não participou' };
export const ARQUIVO = { encerrada: 'Encerrada', cancelada: 'Cancelada', oculta: 'Descartada' };
export const lista = valor => Array.isArray(valor) ? valor : [];
export const texto = valor => String(valor ?? '').trim();
const codigo = valor => texto(valor).toUpperCase();
const cnpj = valor => codigo(valor).replace(/[.\/\s-]/g, '');
const dias = (inicio, fim) => Math.round((Date.parse(fim) - Date.parse(inicio)) / 86400000);
const padraoDia = /^\d{4}-\d{2}-\d{2}$/;

export function novoItemAta() {
  return { id: crypto.randomUUID(), codigo: '', produto: '', unidade: '', preco: '', quantidade: '', pedidos: '', entregas: '', conferencia: '' };
}

export function novaAta() {
  return {
    id: crypto.randomUUID(), etapa: 'oportunidade', condicao: 'incerta', itens: [], aditivos: [],
    historico: [], documentosIds: [], origem: 'Manual',
  };
}

export function documentosParaAta(documentos, titulares, titularId) {
  if (!Array.isArray(documentos) || !Array.isArray(titulares)) return null;
  if (!titulares.some(t => t.tipo === 'empresa' && t.id === titularId)) return [];
  return documentos.filter(d => documentoLicitacoes(d) && d.titularId === titularId && !d.pessoalHistorico
    && !d._documentosRetirado && d.origemTipo !== 'incendio' && d.estado !== 'cancelado');
}

export const documentosVinculados = (ata, disponiveis) => lista(disponiveis).filter(d => lista(ata.documentosIds).includes(d.id));

export async function conferirPdfAta(arquivo) {
  if (typeof File === 'undefined' || !(arquivo instanceof File) || arquivo.type !== 'application/pdf' ||
    !/\.pdf$/i.test(arquivo.name) || arquivo.size > 3 * 1024 * 1024 ||
    await arquivo.slice(0, 5).text() !== '%PDF-') throw new Error('Selecione um PDF de até 3 MB com conteúdo válido.');
  return arquivo;
}

const temFonte = a => !!urlOficialSegura(a.url) || (typeof File !== 'undefined' && a.pdf instanceof File
  && a.pdf.type === 'application/pdf' && a.pdf.size >= 5 && a.pdf.size <= 3 * 1024 * 1024);
export const papelRegistrado = ata => ['reserva', 'fornecimento'].includes(ata.etapa);

// A conferência é humana. Um resultado favorável, sozinho, não registra o fornecedor.
export function participacaoAta(ata, hoje) {
  const itens = lista(ata.itens);
  const problema = !papelRegistrado(ata) ? 'Sem registro de participação'
    : !texto(ata.numero) || !texto(ata.processo) || !texto(ata.orgao) || !texto(ata.entidade) ? 'Completar a identificação da ata'
    : !temFonte(ata) || !ata.conferido || !dataValida(ata.dataProva) || ata.dataProva > hoje ? 'Conferir o instrumento ou a publicação'
    : !cnpjValido(ata.cnpj) || cnpj(ata.cnpj) !== cnpj(ata.cnpjProva) ? 'Conferir o CNPJ do fornecedor'
    : !dataValida(ata.inicio) || !dataValida(ata.fim) || ata.inicio > ata.fim ? 'Conferir a vigência'
    : !itens.length ? 'Informar os itens registrados' : '';
  const codigos = new Set(texto(ata.itensProva).split(/[,;\n]/).map(codigo).filter(Boolean));
  const confirmados = problema ? [] : itens.filter(i => codigos.has(codigo(i.codigo)));
  const motivo = problema || (confirmados.length < itens.length ? 'Conferir os itens do comprovante' : '');
  return { confirmada: !motivo, confirmados, motivo };
}

const positivo = v => texto(v) !== '' && Number.isFinite(Number(v)) && Number(v) > 0;
const movido = v => texto(v) !== '' && Number.isFinite(Number(v)) && Number(v) >= 0;
export function saldoAta(item, hoje, inicio) {
  if (!positivo(item.quantidade) || !movido(item.pedidos) || !movido(item.entregas) ||
      +item.pedidos > +item.quantidade || +item.entregas > +item.pedidos ||
      !dataValida(item.conferencia) || item.conferencia > hoje || (inicio && item.conferencia < inicio)) return null;
  return {
    disponivel: +(+item.quantidade - +item.pedidos).toFixed(6),
    aEntregar: +(+item.pedidos - +item.entregas).toFixed(6),
  };
}

function dataPrazo(prazo, hoje, agora) {
  if (padraoDia.test(prazo) && dataValida(prazo)) return { valido: true, encerrado: prazo < hoje, dia: prazo };
  const info = prazoOportunidade(prazo, agora);
  if (!info.valido) return { valido: false, encerrado: false, dia: '' };
  const dia = new Date(Date.parse(prazo) - 3 * 3600000).toISOString().slice(0, 10);
  return { ...info, dia };
}

export function situacaoAta(ata, hoje, agora = new Date().toISOString()) {
  const oportunidade = ata.etapa === 'oportunidade';
  const proposta = oportunidade || ata.etapa === 'interesse';
  const prazo = dataPrazo(ata.prazo, hoje, agora);
  const expirou = dataValida(ata.fim) && ata.fim < hoje;
  const arquivo = ata.arquivo || (expirou ? 'encerrada' : oportunidade && prazo.encerrado ? 'prazo' : '');
  const visao = arquivo ? 'historico' : oportunidade ? 'oportunidades' : 'minhas';
  const data = proposta && prazo.valido ? prazo.dia : dataValida(ata.fim) ? ata.fim : '';
  const restante = data ? dias(hoje, data) : null;
  const prova = participacaoAta(ata, hoje);
  const condicao = ata.condicao === 'disputa' && (!ata.conferido || !prazo.valido || prazo.encerrado || !temFonte(ata)) ? 'incerta' : ata.condicao;
  const status = ARQUIVO[arquivo] || (arquivo === 'prazo' ? 'Prazo passado' :
    oportunidade ? CONDICOES[condicao] || CONDICOES.incerta : ETAPAS[ata.etapa]);
  const alerta = !arquivo && (texto(ata.obrigacao) || (papelRegistrado(ata) && prova.motivo) ||
    (proposta && prazo.encerrado ? 'Conferir possível prorrogação' : ''));
  const venceLogo = restante !== null && restante >= 0 && restante <= 30;
  const proximo = alerta || texto(ata.proximaAcao) || (oportunidade ? 'Conferir o edital' : 'Revisar o registro');
  return { visao, status, prova, arquivo, data, restante, venceLogo, alerta, proximo,
    usaPrazo: proposta && prazo.valido, chaveFiltro: arquivo || (oportunidade ? condicao : ata.etapa) };
}

export function filtrarAtas(linhas, filtros) {
  const termos = normalizarBusca(filtros.busca).split(' ').filter(Boolean);
  return linhas.filter(({ ata: a, situacao: s }) => {
    if (filtros.cidade && filtros.cidade !== a.municipio) return false;
    if (filtros.status && filtros.status !== s.chaveFiltro) return false;
    if (filtros.atencao && !s.alerta && !s.venceLogo) return false;
    const busca = normalizarBusca([a.numero, a.orgao, a.objeto, a.processo, a.municipio, a.portal, a.entidade,
      a.responsavel, a.compatibilidade, a.proximaAcao, a.obrigacao, ...lista(a.itens).flatMap(i => [i.codigo, i.produto])].join(' '));
    return termos.every(t => busca.includes(t));
  });
}

// O radar não informa direito de ingresso. Selecionamos indícios de SRP apenas
// nas oportunidades publicadas, preservando cada item e o link para o relatório.
export function atasDoRadar(pesquisa, licitacoes = []) {
  if (pesquisa?.estado !== 'disponivel') return [];
  return lista(pesquisa.oportunidades).flatMap(item => {
    const indicio = normalizarBusca([item.processo, item.objeto, item.produto, item.modalidade, item.item,
      item.lote, item.justificativa, ...lista(item.exigencias)].join(' '));
    if (!item.id || !/\b(srp|arp|registro de precos?|registro dos precos?)\b/.test(indicio)) return [];
    const vinculada = lista(licitacoes).find(l => [l.origemPesquisa, l.preparacaoBot].some(o =>
      o && o.relatorioId === pesquisa.id && o.itemId === item.id));
    const url = urlOficialSegura(item.oficialUrl);
    const formada = /\bata (de registro de precos? )?(vigente|assinada|formada|publicada)\b/.test(indicio);
    return [{
      id: 'radar:' + JSON.stringify([pesquisa.id, item.id]), relatorioId: pesquisa.id, itemId: item.id,
      origem: 'Radar', etapa: 'oportunidade', condicao: formada ? 'formada' : 'incerta',
      processo: texto(item.processo), objeto: texto(item.objeto || item.produto || item.processo),
      itemRadar: texto(item.item), loteRadar: texto(item.lote),
      municipio: lista(item.municipiosAbrangidos).join(', '), orgao: texto(item.orgao),
      portal: url ? new URL(url).hostname : '', url, prazo: item.prazo,
      proximaAcao: texto(item.proximaAcao) || 'Conferir condição de ingresso',
      compatibilidade: [item.item, item.lote, item.produto].filter(Boolean).join(' · '),
      licitacaoId: vinculada?.id || '', evidencia: texto(item.justificativa), itens: [], documentosIds: [],
    }];
  });
}

export function reunirAtas(itens, pesquisa, licitacoes) {
  const saida = [...itens], ids = new Set(itens.map(a => a.id));
  // Uma nova edição do relatório pode alterar os IDs de pesquisa. Uma decisão
  // local só se aplica ao mesmo órgão, processo e identificação de item/lote.
  const chave = a => a.orgao && a.processo && (a.itemRadar || a.loteRadar)
    ? JSON.stringify([a.orgao, a.processo, a.itemRadar, a.loteRadar].map(codigo)) : '';
  const vinculadas = new Set(itens.map(chave).filter(Boolean));
  for (const ata of atasDoRadar(pesquisa, licitacoes)) {
    if (!ids.has(ata.id) && !vinculadas.has(chave(ata))) { saida.push(ata); ids.add(ata.id); }
  }
  return saida;
}

function validarItens(ata, hoje) {
  const codigos = new Set();
  for (const i of lista(ata.itens)) {
    if (!texto(i.codigo) || !texto(i.produto) || !texto(i.unidade)) throw new Error('Preencha código, produto e unidade de cada item.');
    if (codigos.has(codigo(i.codigo))) throw new Error('Item ou lote repetido na mesma ata.');
    codigos.add(codigo(i.codigo));
    if ([i.preco, i.quantidade].some(n => texto(n) && !positivo(n))) throw new Error('Preço e quantidade devem ser positivos.');
    if ([i.pedidos, i.entregas].some(n => texto(n) && !movido(n)) ||
      (texto(i.quantidade) && +i.pedidos > +i.quantidade) || (texto(i.pedidos) && +i.entregas > +i.pedidos))
      throw new Error('Revise as quantidades registradas, pedidas e entregues.');
    if (i.conferencia && (!dataValida(i.conferencia) || i.conferencia > hoje || (ata.inicio && i.conferencia < ata.inicio)))
      throw new Error('A última conferência deve estar entre o início da vigência e hoje.');
  }
}

export function validarAta(ata, existentes, hoje) {
  if (!texto(ata.objeto) || !texto(ata.orgao) || !texto(ata.processo)) throw new Error('Informe objeto, órgão e processo.');
  if (ata.url && !urlOficialSegura(ata.url)) throw new Error('Use um link HTTPS válido, sem credenciais.');
  if (!temFonte(ata)) throw new Error('Anexe o instrumento em PDF ou informe o link HTTPS da fonte.');
  if (ata.cnpj && !cnpjValido(ata.cnpj)) throw new Error('Confira o CNPJ completo da entidade fornecedora.');
  if (ata.cnpjProva && !cnpjValido(ata.cnpjProva)) throw new Error('Confira o CNPJ informado na publicação.');
  if (ata.dataProva && (!dataValida(ata.dataProva) || ata.dataProva > hoje)) throw new Error('Confira a data da publicação.');
  if ((ata.inicio && !dataValida(ata.inicio)) || (ata.fim && !dataValida(ata.fim)) || (ata.fim && ata.inicio && ata.fim < ata.inicio))
    throw new Error('O fim da vigência deve ser igual ou posterior ao início.');
  if (ata.condicao === 'disputa' && ata.etapa === 'oportunidade'
    && (!dataPrazo(ata.prazo, hoje, new Date().toISOString()).valido || !ata.conferido))
    throw new Error('Para marcar a disputa como aberta, confira a fonte e informe o prazo.');
  validarItens(ata, hoje);
  const igual = a => normalizarBusca(a.orgao) === normalizarBusca(ata.orgao) && codigo(a.processo) === codigo(ata.processo);
  if (existentes.some(a => a.id !== ata.id && igual(a) && (ata.numero && a.numero
    ? codigo(a.numero) === codigo(ata.numero) && cnpj(a.cnpj) === cnpj(ata.cnpj)
    : codigo(a.compatibilidade) === codigo(ata.compatibilidade)))) throw new Error('Registro já cadastrado. Abra a ficha do processo e confira o item.');
  return ata;
}

export function registrarAta(ata, evento, hoje) {
  return { ...ata, historico: [...lista(ata.historico), { data: hoje, evento }] };
}

export function adicionarAditivo(ata, aditivo, hoje) {
  if (!texto(aditivo.numero) || !dataValida(aditivo.data) || aditivo.data > hoje ||
      (aditivo.url && !urlOficialSegura(aditivo.url)) || !temFonte(aditivo))
    throw new Error('Informe número, data válida e comprovante do aditivo.');
  if (lista(ata.aditivos).some(a => codigo(a.numero) === codigo(aditivo.numero))) throw new Error('Este aditivo já foi registrado.');
  if (aditivo.fim && (!dataValida(aditivo.fim) || !ata.fim || aditivo.fim <= ata.fim))
    throw new Error('A prorrogação exige uma nova data posterior ao fim da vigência.');
  const versao = { ...aditivo, fimAnterior: ata.fim };
  return registrarAta({ ...ata, fim: aditivo.fim || ata.fim, aditivos: [...lista(ata.aditivos), versao] },
    (aditivo.fim ? 'Prorrogação ' : 'Aditivo ') + aditivo.numero, hoje);
}
