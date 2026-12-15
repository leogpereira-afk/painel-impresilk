import { dataValida, ESTADOS_CONTROLE } from './calc/documentos.js';
import { documentoLicitacoes, situacaoArquivoLicitacoes, textoBuscaDocumento } from './calc/documentos-licitacoes.js';

const lista = valor => Array.isArray(valor) ? valor : [];
const texto = valor => typeof valor === 'string' ? valor.trim() : '';
const normalizar = valor => texto(valor).normalize('NFKC').replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');

// Mesma identidade de origem usada em Licitacoes.jsx. Nunca casar pelo título.
function corresponde(origem, { item, relatorioId }) {
  if (!origem || !item) return false;
  if (relatorioId && item.id && origem.relatorioId === relatorioId && origem.itemId === item.id) return true;
  return !!(texto(item.orgao) && texto(item.processo) && (texto(item.item) || texto(item.lote)))
    && ['orgao', 'processo', 'item', 'lote'].every(k => normalizar(origem[k]) === normalizar(item[k]));
}

export function conferirRequisito(r, kit, acervo, hoje, data) {
  const nomeRequisito = texto(r.categoria) || texto(r.descricao) || 'Requisito';
  const pendencia = (motivo, nome = nomeRequisito, documentoId = '') => ({
    kitId: kit.id, documentoId, nome, motivo, versaoId: documentoId ? r.versaoId || '' : '',
  });
  if (r.restrito) return pendencia('Acesso restrito');
  if (r.dispensado) return texto(r.justificativa) ? null : pendencia('Justificar dispensa');
  if (!r.documentoId) return pendencia('Documento não vinculado');
  const doc = acervo.get(r.documentoId);
  if (!doc || !kit.titularId || doc.titularId !== kit.titularId ||
      (r.snapshot?.titularId && r.snapshot.titularId !== kit.titularId)) {
    return pendencia('Documento indisponível para esta empresa');
  }

  // O próprio salvamento do kit pode materializar uma versão que ainda não
  // constava da consulta ao acervo. A API já validou os anexos da referência.
  const versao = lista(doc.versoes).find(v => v.id === r.versaoId);
  const anexos = lista(versao?.anexos).length ? versao.anexos : [versao?.arquivo].filter(Boolean);
  const temAnexo = r.arquivoId ? anexos.some(a => a.id === r.arquivoId) : anexos.length > 0;
  const motivos = new Set(lista(r.pendencias).filter(p => p && p !== 'Emissão em data futura'));
  if (!texto(r.categoria) || !texto(r.descricao)) motivos.add('Completar requisito');
  if (!r.versaoId || (!Array.isArray(r.pendencias) && !temAnexo)) motivos.add('Anexo da versão selecionada indisponível');

  // A data é a da versão guardada no kit. Renovar o acervo não renova o kit.
  const ficha = r.snapshot;
  if (!ficha) motivos.add('Conferir versão do kit');
  else {
    // Só a nota da versão fixada pode impedir a conferência de uma versão antiga.
    const notaAtual = ficha.atualizadoEm && ficha.atualizadoEm === doc.atualizadoEm ? doc.observacao : '';
    const nota = textoBuscaDocumento([ficha.observacao, versao?.observacao, notaAtual].filter(Boolean).join(' '));
    if (/aguardando (?:a )?assinatura|para assinatura|sem assinatura|falta assinatura|assinatura pendente|pendente de assinatura/.test(nota)) {
      motivos.add('Obter a assinatura da versão vinculada');
    } else if (/^(pendente|irregular|parcial)\b/.test(nota)) motivos.add('Resolver pendência da versão vinculada');
    const situacao = situacaoArquivoLicitacoes({ ...ficha, tipo: 'documento', temArquivo: true }, hoje);
    if (situacao.grupo === 'vencido') motivos.add('Documento vencido');
    else if (situacao.grupo === 'conferir') {
      if (!motivos.size) motivos.add(situacao.rotulo);
    } else if (data && dataValida(ficha.validade) && ficha.validade < data && ficha.validade >= hoje) {
      motivos.add('Vence antes da data do edital');
    }
    if (ficha.estado && ficha.estado !== 'ativo') {
      motivos.delete(`Situação documental: ${ficha.estado}`);
      motivos.add(ESTADOS_CONTROLE[ficha.estado] || 'Conferir situação documental');
    }
  }
  if (!motivos.size) return null;
  return pendencia([...motivos].join(' · '), texto(ficha?.nome) || texto(doc.nome) || nomeRequisito, doc.id);
}

/** Alerta de preparação com base nos requisitos explícitos dos kits por edital. */
export function impactoDocumentosLicitacoes({ licitacoes, kits, documentos, hoje, gruposInteresse } = {}) {
  const disponivel = [licitacoes, kits, documentos].every(Array.isArray) && dataValida(hoje);
  const resultado = {
    disponivel, total: 0, comKit: 0, semKit: [], afetadas: [], porDocumento: new Map(), semAcompanhamento: [],
  };
  if (!disponivel) return resultado;

  const selecionadas = new Map(licitacoes.filter(l => l?.id && ['participar', 'enviada'].includes(l.status)).map(l => [l.id, l]));
  for (const grupo of lista(gruposInteresse)) {
    for (const selecao of lista(grupo.itens)) {
      const { item } = selecao;
      const ficha = licitacoes.find(l => corresponde(l?.origemPesquisa, selecao));
      if (ficha?.status === 'avaliar') selecionadas.set(ficha.id, ficha);
      else if (!ficha && item) resultado.semAcompanhamento.push({
        id: selecao.chave, nome: [item.orgao, item.processo, item.produto].filter(Boolean).join(' · ') || item.id,
      });
    }
  }
  resultado.total = selecionadas.size;
  const acervo = new Map(documentos.filter(documentoLicitacoes).map(d => [d.id, d]));
  const porEdital = new Map();
  for (const kit of kits) {
    if (kit?.estado === 'lixeira' || !lista(kit?.requisitos).length || !selecionadas.has(kit.licitacaoId)) continue;
    if (!porEdital.has(kit.licitacaoId)) porEdital.set(kit.licitacaoId, []);
    porEdital.get(kit.licitacaoId).push(kit);
  }
  resultado.comKit = porEdital.size;
  for (const l of selecionadas.values()) {
    const data = !l.origemPesquisa?.pendente && dataValida(l.validade) ? l.validade : '';
    const edital = { id: l.id, nome: l.nome || l.titulo || l.numeroEdital || l.orgao || l.identificacao || 'Edital', data };
    const ativos = porEdital.get(l.id);
    if (!ativos) {
      resultado.semKit.push(edital);
      continue;
    }
    const motivos = [];
    for (const kit of ativos) {
      for (const r of kit.requisitos) {
        const aviso = conferirRequisito(r, kit, acervo, hoje, data);
        if (!aviso) continue;
        motivos.push(aviso);
        const { documentoId, motivo, kitId, versaoId } = aviso;
        if (!documentoId) continue;
        if (!resultado.porDocumento.has(documentoId)) resultado.porDocumento.set(documentoId, []);
        const alvos = resultado.porDocumento.get(documentoId);
        if (!alvos.some(a => a.id === edital.id)) alvos.push({ ...edital, motivo, kitId, versaoId });
      }
    }
    if (motivos.length) resultado.afetadas.push({ ...edital, motivos });
  }
  return resultado;
}
