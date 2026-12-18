import { controlesDoBem, dataValida } from './documentos.js';
import { hojeBrasilia } from './documentos-licitacoes.js';

export const conferirCRLV = motivo => ({ nivel: 'conferir', motivo });

function placa(valor) {
  const texto = String(valor || '').toUpperCase().replace(/[-\s]/g, '');
  return /^[A-Z]{3}\d[A-Z\d]\d{2}$/.test(texto) ? texto : '';
}

export const ehControleCRLV = item => item.tipo === 'documento' && item.categoria === 'CRLV / licenciamento';
const arquivoDrive = link => /^https:\/\/drive\.google\.com\/file\/d\/[\w-]+\/(?:view|preview)(?:\?[^\s]*)?$/i.test(link);

export const arquivoCRLVNoDrive = item => ehControleCRLV(item) && arquivoDrive(item.linkOficial);

// Só o arquivo identificado como multas desta placa. Não transformar os
// outros endereços da nota em atalhos (ex. planilha geral da frota).
export function arquivoMultasNoDrive(item) {
  if (!ehControleCRLV(item)) return '';
  const link = /^Multas por placa no Drive[ \t]+[—–-][ \t]+(\S+)[ \t]*$/im.exec(item.observacao)?.[1];
  return arquivoDrive(link) ? link : '';
}

// O vínculo vem exclusivamente da ficha e de ativoIds. O número do controle
// deve confirmar a placa. Não usar nome, ano do modelo ou vencimento como chave.
export function situacaoCRLV(ficha, itens, hoje = hojeBrasilia()) {
  if (!ficha?.id || ficha.tipo !== 'veiculo' || ficha.somenteBem) return conferirCRLV('Sem ficha de veículo.');
  if (ficha.disponivel === false || ficha.bem?.situacao === 'baixado') return conferirCRLV('Veículo retirado.');
  if (ficha.vinculo === 'conflito') return conferirCRLV('Vínculo em conflito.');
  const numero = placa(ficha.especificacao?.placa);
  if (!numero) return conferirCRLV('Confira a placa da ficha.');
  const controles = controlesDoBem(itens, ficha.id).filter(i => ehControleCRLV(i)
    && !['cancelado', 'encerrado'].includes(i.estado));
  if (!controles.length) return conferirCRLV('Nenhum CRLV visível para esta ficha.');
  const [item] = controles;
  if (controles.length !== 1 || !item.id || item.ativoIds.length !== 1) return conferirCRLV('Confira os vínculos do CRLV.');
  if (placa(item.identificacao) !== numero) return conferirCRLV('Confira a placa do CRLV.');

  const documentoId = item.id;
  const conferir = motivo => ({ ...conferirCRLV(motivo), documentoId });
  if (!['ativo', 'renovacao'].includes(item.estado)) return conferir('Confira o estado do controle.');

  // O cadastro registra o exercício junto a "CRLV" e a consulta na primeira
  // linha da observação. IPVA, pagamento, datas isoladas e emojis não atestam emissão.
  if (!dataValida(hoje)) return conferir('Confira a data de referência.');
  const atual = hoje.slice(0, 4);
  const anos = [...String(item.nome).matchAll(/\bCRLV(?:-e)?\s+(20\d{2})\b/gi)];
  const ano = anos[0]?.[1];
  if (anos.length !== 1 || ano > atual) return conferir('Confira o exercício do CRLV.');
  const observacao = String(item.observacao || '').trim();
  // A ressalva física não invalida o documento e não leva as notas da ficha à lista.
  const alerta = /^Conferir placa e chassi antes da viagem\./im.test(observacao)
    ? { conferirIdentificacao: true } : {};
  const nota = observacao.split(/\r?\n/, 1)[0].replace(/\s+/g, ' ');
  const consulta = /^Consulta (?:de|em) (\d{2})\/(\d{2})\/(\d{4})[.:] (.+)$/i.exec(nota);
  if (!consulta) return conferir('Sem consulta confirmada.');
  const [, dia, mes, anoConsulta, resultado] = consulta;
  const data = `${anoConsulta}-${mes}-${dia}`;
  if (!dataValida(data) || data > hoje || anoConsulta !== atual) return conferir(`Sem consulta válida para ${atual}.`);

  const pendente = /^Licenciamento (20\d{2}) pendente(?:\.|$)/i.exec(resultado);
  if (pendente?.[1] === atual) {
    const multas = /\bmultas? pendentes?\b/i.test(item.nome) || /\b[1-9]\d* multas? exig[ií]ve(?:l|is)\b/i.test(resultado);
    const motivo = multas ? `Licenciamento ${atual} · Multas pendentes` : `Licenciamento ${atual} pendente`;
    return { nivel: 'pendente', ano, documentoId, motivo, ...alerta };
  }
  const senatran = /^CRLV(?:-e)? (20\d{2}) (?:conferido|verificado) na Senatran\.?$/i.exec(resultado);
  const dataConsulta = `${dia}/${mes}/${anoConsulta}`;
  const portalMG = nota === `Consulta de ${dataConsulta}. CRLV ${atual} conferido no Portal MG.`;
  const origem = portalMG ? 'Portal MG' : senatran?.[1] === atual ? 'Senatran' : '';
  if (item.estado !== 'ativo' || ano !== atual || !origem
    || /\bpendentes?\b/i.test(item.nome) || /\b(?:licenciamento|crlv(?:-e)?)\s+20\d{2}\s+pendente\b/i.test(observacao)) return conferir(`CRLV ${atual} sem confirmação.`);
  if (item.temArquivo !== true && !(Array.isArray(item.anexos) && item.anexos.length) && !arquivoCRLVNoDrive(item)) return conferir('Sem arquivo do CRLV.');
  if ((item.validade && (!dataValida(item.validade) || item.validade < hoje)) ||
    (item.emissao && (!dataValida(item.emissao) || item.emissao > hoje))) return conferir('Confira as datas do CRLV.');
  return { nivel: 'conferido', ano, documentoId, ...alerta, motivo: `${origem} · ${dataConsulta}` };
}

// Patrimônio só guarda o resultado por ficha, sem documentos, observações,
// titulares, links privados ou valores. Rejeitar divergências entre leituras.
export function indicadoresCRLV(fichas, { itens, bens }, hoje = hojeBrasilia()) {
  if (!Array.isArray(itens) || !Array.isArray(bens)) throw new Error('Lista de documentos incompleta.');
  const porId = new Map();
  for (const ficha of fichas) {
    if (ficha.tipo !== 'veiculo') continue;
    const origem = bens.filter(b => b.id === ficha.id && b.tipo === 'veiculo');
    porId.set(ficha.id, origem.length === 1 && placa(origem[0].especificacao?.placa) === placa(ficha.especificacao?.placa)
      ? situacaoCRLV(origem[0], itens, hoje) : conferirCRLV('Confira a ficha e a placa.'));
  }
  return porId;
}
