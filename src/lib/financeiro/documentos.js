import { controlesDoBem, dataValida, situacaoDocumento } from '../calc/documentos.js';
import { ehControleCRLV, situacaoCRLV } from '../calc/crlv.js';
import { placa } from '../../../supabase/functions/_shared/financeiro-crlv.mjs';
import { hojeBrasilia } from '../calc/documentos-licitacoes.js';

const ordem = ['atrasado', 'ausente', 'hoje', 'proximo', 'conferir', 'ok'];
const situacoes = {
  atrasado: ['Vencido', 'bad'], ausente: ['Ausente', 'bad'], hoje: ['Vence hoje', 'warn'],
  proximo: ['A vencer', 'warn'], conferir: ['A conferir', ''], ok: ['OK', 'ok'],
};

function conferirVeiculo(item, veiculos, todos, hoje) {
  const ficha = veiculos.find(v => v.id === item.ativoIds?.[0]);
  const identificacao = placa(item.identificacao);
  if (item.ativoIds?.length !== 1 || !ficha || ficha.titularId !== item.titularId ||
      ficha.empresa !== item.empresa || ficha.vinculo === 'conflito' ||
      ficha.disponivel === false || ficha.bem?.situacao === 'baixado' ||
      !identificacao ||
      placa(ficha.especificacao?.placa) !== identificacao ||
      controlesDoBem(todos, ficha.id).filter(ehControleCRLV).length !== 1) {
    return { nivel: 'conferir', motivo: 'Confira o vínculo, a placa e o titular.' };
  }
  const crlv = item.crlv ?? situacaoCRLV(ficha, todos, hoje);
  if (crlv.nivel !== 'conferido') return crlv;
  if (crlv.documentoId !== item.id || crlv.conferirIdentificacao ||
      String(crlv.ano) !== hoje.slice(0, 4) ||
      (item.exercicio && String(item.exercicio) !== String(crlv.ano))) {
    return { nivel: 'conferir', motivo: 'Confira o exercício e a identificação do veículo.' };
  }
  return crlv;
}

function verificar(item, veiculos, todos, hoje) {
  const prazo = situacaoDocumento(item, hoje);
  const crlv = ehControleCRLV(item) ? conferirVeiculo(item, veiculos, todos, hoje) : null;
  const duvida = !item.titularId || item.vinculo === 'conflito' || item.classificacaoPendente ||
    (crlv && crlv.nivel !== 'conferido');
  const arquivoId = duvida || item.ausente || item.somenteHistorico || (!item.drive && item.arquivoAcessivel === false)
    ? null : item.arquivoId || null;
  const concluir = (nivel, motivo, acao) => ({
    ...item, arquivoId, crlv, dias: prazo.dias, nivel, motivo, acao,
    texto: situacoes[nivel][0], tom: situacoes[nivel][1],
  });
  if (item.ausente === true) return concluir('ausente', 'Documento obrigatório ausente', 'Anexar na origem');
  if (duvida) return concluir('conferir', crlv?.motivo || 'Vínculo a conferir', 'Conferir pendência');
  if (prazo.nivel === 'vencido') return concluir('atrasado', prazo.rotulo.replace(/\b1 dias$/, '1 dia'), 'Renovar e anexar a nova versão');
  if (prazo.nivel === 'urgente') return concluir(prazo.dias === 0 ? 'hoje' : 'proximo',
    prazo.rotulo.replace(/\b1 dias$/, '1 dia'), 'Conferir a renovação');
  if (!['ok', 'semVencimento'].includes(prazo.nivel) || (item.semVencimento && item.validade) ||
      (item.emissao && (!dataValida(item.emissao) || item.emissao > hoje))) {
    return concluir('conferir', 'Vigência a confirmar', 'Conferir as datas na origem');
  }
  if (item.drive && item.arquivoAcessivel !== true) {
    return concluir('conferir', 'Acesso à cópia no Drive a confirmar', 'Conferir o arquivo original');
  }
  if (item.somenteHistorico || ((!arquivoId || item.arquivoAcessivel !== true) && (crlv || item.exigeCopia !== false))) {
    return concluir('conferir', 'Cópia vigente sem confirmação', 'Verificar o arquivo original');
  }
  if ((!crlv && item.conferido !== true) || item.conferido === false || item.estado !== 'ativo' ||
      item.pendencia || item.consultaFalhou || !dataValida(hoje)) {
    return concluir('conferir', 'Conferência pendente', 'Conferir pendência');
  }
  return concluir('ok', prazo.rotulo, 'Nenhuma ação necessária');
}

export function documentosFinanceiros(dados, hoje = hojeBrasilia(), empresa = 'todas') {
  if (dados?.acesso?.documentos !== true) return { documentos: [], veiculos: [] };
  const autorizado = i => i.id && !i.restrito && i.titularTipo !== 'pessoa' &&
    ['impresilk', 'universo'].includes(i.empresa) && (empresa === 'todas' || i.empresa === empresa);
  const controles = (dados.documentos || []).filter(i => autorizado(i) && !['cancelado','encerrado'].includes(i.estado));
  const fichas = (dados.veiculos || []).filter(autorizado);
  const documentos = controles.map(i => verificar(i, fichas, controles, hoje))
    .sort((a, b) => ordem.indexOf(a.nivel) - ordem.indexOf(b.nivel) || (a.dias ?? Infinity) - (b.dias ?? Infinity));
  const veiculos = fichas.map(v => {
    const itens = controlesDoBem(documentos, v.id).filter(i => i.empresa === v.empresa && i.titularId === v.titularId);
    const definidos = Array.isArray(v.obrigatorios) && v.obrigatorios.length &&
      v.obrigatorios.every(id => itens.filter(i => i.id === id).length === 1);
    const pendente = itens.find(i => i.nivel !== 'ok');
    const pronto = definidos && !pendente && v.disponivel !== false && v.vinculo !== 'conflito' &&
      !v.pendencias?.length && itens.some(i => ehControleCRLV(i) && i.nivel === 'ok');
    const nivel = pronto ? 'ok' : pendente?.nivel || 'conferir';
    return { ...v, itens, nivel, texto: situacoes[nivel][0], tom: situacoes[nivel][1],
      motivo: pronto ? 'Documentos obrigatórios conferidos' : pendente?.nome ||
        (definidos ? 'Conferir veículo e licenciamento' : 'Confirmar a lista de documentos obrigatórios') };
  });
  return { documentos, veiculos };
}

// Recalcular a fila sobre a versão vigente elimina avisos antigos. Nenhum envio paralelo.
export function avisosDocumentos(dados, hoje = hojeBrasilia(), empresa = 'todas') {
  const { documentos } = documentosFinanceiros(dados, hoje, empresa);
  const avisos = new Map();
  for (const d of documentos.filter(i => i.nivel !== 'ok')) {
    const chave = JSON.stringify([dados.acesso.usuario, d.empresa, d.id, [...(d.ativoIds || [])].sort(), d.validade, d.nivel]);
    avisos.set(chave, { ...d, chave, aviso: d.chaveAvisoConfirmado === chave ? 'Aviso confirmado' : 'Aviso pendente' });
  }
  return [...avisos.values()];
}
