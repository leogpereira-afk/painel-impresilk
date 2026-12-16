import { dataValida } from './calc/documentos.js';
import { textoBuscaDocumento, documentoLicitacoes } from './calc/documentos-licitacoes.js';
import { conferirRequisito } from './impacto-documentos-licitacoes.mjs';
import { painelDocumentos, CATEGORIAS_KIT, alertaPrazo } from './painel-documentos-licitacoes.mjs';

export const GRUPOS_PRONTIDAO = Object.keys(CATEGORIAS_KIT).filter(id => id !== 'todos');
const texto = valor => String(valor || '').trim();
const categoriaConhecida = id => GRUPOS_PRONTIDAO.includes(id);

function identificarGrupo(valor) {
  const nome = textoBuscaDocumento(valor);
  if (/\b(nr[ -]?\d+|aso|pgr|pcmso|ltcat|epis?|sst)\b|seguranca do trabalho|saude ocupacional/.test(nome)) return 'seguranca';
  if (/atestado|declarac|comprovante de fornecimento|capacidade tecnica/.test(nome)) return 'atestados';
  if (/\b(cndt?|crf|fgts|pgfn|tcu|cgu)\b|certidao|certidoes|regularidade fiscal/.test(nome)) return 'certidoes';
  if (/contrato social|procurac|cnpj|estatuto|balanco|alvara|inscricao|representante|empresa|dre\b|cadastro|certificado digital|garantia de proposta|licenca|avcb/.test(nome)) return 'empresa';
  return '';
}

function acao(status, motivo = '') {
  if (status === 'vencido') return 'Renovar o documento';
  if (status === 'semArquivo') return 'Vincular o arquivo individual';
  if (status === 'pendente') return motivo === 'Falta assinatura' ? 'Obter a assinatura' : motivo || 'Verificar pendência';
  return '';
}

function referenciaGeral(linhas) {
  // A lista de modelos é uma sugestão. A base confirmada é a relação de
  // registros da empresa marcados para Licitações ou vinculados ao kit.
  const ids = new Set();
  return linhas.filter(i => {
    if (!i.documento?.id || ids.has(i.documento.id)) return false;
    ids.add(i.documento.id);
    return true;
  }).map(i => {
    const d = i.documento;
    const motivo = i.statusKit === 'pendente' && /conferencia da assinatura/.test(textoBuscaDocumento(d.observacao))
      ? 'Conferir a assinatura' : acao(i.statusKit, i.rotulo);
    const grupo = i.extra ? identificarGrupo(d.categoria + ' ' + d.nome) : i.categoria;
    return {
      id: 'doc-' + d.id, nome: i.nome, grupo, documentoId: d.id, responsavel: i.nomeResponsavel,
      versao: d.atualizadoEm, motivo: d.classificacaoPendente ? 'Confirmar classificação' : motivo,
      detalhe: motivo ? texto(d.observacao) : '', estado: i.statusKit, prazo: i.alerta, validade: d.validade,
      conferir: !!d.classificacaoPendente, dispensado: false,
    };
  });
}

function requisitosEdital({ linhas, edital, kits, titularId, hoje, dataExigida, confirmacoes }) {
  const docs = new Map(linhas.filter(i => documentoLicitacoes(i.documento)).map(i => [i.documento.id, i]));
  const acervo = new Map([...docs].map(([id, i]) => [id, i.documento]));
  const minimo = !edital.origemPesquisa?.pendente && dataValida(edital.validade) ? edital.validade : '';
  const prazo = dataValida(dataExigida) && dataExigida > minimo ? dataExigida : minimo;
  const conhecidos = new Set();
  const itens = [];
  for (const k of kits) {
    if (k.estado === 'lixeira' || k.titularId !== titularId || k.licitacaoId !== edital.id) continue;
    for (const [indice, r] of (k.requisitos || []).entries()) {
      const id = JSON.stringify([k.id, r.id || indice]);
      if (conhecidos.has(id)) continue;
      conhecidos.add(id);
      const origem = docs.get(r.documentoId);
      const ficha = r.snapshot;
      const nome = r.categoria || r.descricao || 'Requisito sem classificação';
      const grupo = identificarGrupo(nome) || identificarGrupo(r.descricao) || identificarGrupo(ficha?.categoria) ||
        (origem && !origem.extra ? origem.categoria : '');
      const liberado = !r.restrito && r.dispensado && texto(r.justificativa);
      const chave = JSON.stringify([titularId, edital.id, id, k.atualizadoEm, r.documentoId, r.versaoId, r.arquivoId, r.descricao]);
      const exigeRevisao = /assinad[oa]|assinatura|conferencia obrigatoria|autenticad[oa]/.test(textoBuscaDocumento(nome + ' ' + r.descricao));
      let conferir = false;
      let motivo = '';
      if (!liberado) {
        if (!texto(r.categoria) || !texto(r.descricao)) { motivo = 'Completar requisito'; conferir = true; }
        else if (r.dispensado) { motivo = 'Justificar dispensa'; conferir = true; }
        else {
          const problema = conferirRequisito(r, k, acervo, hoje, prazo);
          motivo = problema?.motivo || '';
          if (motivo.includes('Vence antes da data do edital')) motivo = 'Renovar antes da data exigida';
          if (!motivo && exigeRevisao && !confirmacoes.has(chave)) motivo = 'Conferir assinatura ou autenticação';
          if (r.restrito || !dataValida(prazo) || !dataValida(hoje)) {
            conferir = true;
            if (!motivo) motivo = 'Confirmar a data exigida';
          }
        }
      }
      const dias = dataValida(ficha?.validade) ? Math.round((Date.parse(ficha.validade) - Date.parse(hoje)) / 86400000) : null;
      const estado = liberado ? 'dispensa' : motivo ? dias !== null && dias < 0 ? 'vencido' : 'pendente'
        : ficha?.semVencimento ? 'semPrazo' : dias !== null && dias <= 30 ? 'atencao' : 'regular';
      itens.push({
        id, nome, grupo, motivo, detalhe: liberado ? texto(r.justificativa) : r.descricao,
        documentoId: r.documentoId, versao: r.versaoId, estado, conferir, dispensado: !!liberado,
        responsavel: origem?.nomeResponsavel || edital.responsavel || 'A definir',
        prazo: alertaPrazo(dias), validade: ficha?.validade,
        revisao: exigeRevisao && !liberado && !conferir && (!motivo || motivo === 'Conferir assinatura ou autenticação') ? chave : '',
      });
    }
  }
  return itens;
}

export function totalizarProntidao(itens) {
  const aplicaveis = itens.filter(i => !i.dispensado);
  const total = aplicaveis.length;
  const atendidos = aplicaveis.filter(i => !i.motivo && i.grupo && !i.conferir).length;
  const incertos = aplicaveis.filter(i => !i.grupo || i.conferir).length;
  const percentual = !total || incertos ? null : atendidos === total ? 100 : Math.min(99, Math.round(100 * atendidos / total));
  const rotulo = percentual !== null ? percentual + '%' : !total && itens.length ? 'Não se aplica' : 'A conferir';
  return { itens, total, atendidos, incertos, pendentes: total - atendidos, percentual, rotulo };
}

export function calcularProntidao({ documentos, titularId, pessoas = [], hoje, edital, kits, dataExigida,
  classificacoes = {}, confirmacoes = new Set(), referencias = [] }) {
  const elegiveis = titularId ? (documentos || []).filter(d => d.titularId === titularId) : [];
  // O edital sempre considera os seus requisitos, mesmo os que são apenas
  // alertas por serviço na visão geral. Referências antigas não os reativam.
  const linhas = painelDocumentos(elegiveis, hoje, pessoas).filter(i => edital || !i.servico);
  const requisitos = edital ? requisitosEdital({ linhas, edital, kits: kits || [], titularId, hoje, dataExigida, confirmacoes })
    : referenciaGeral(linhas);
  // Um modelo ausente entra no denominador somente se a empresa o selecionou.
  // Assim que o vínculo existe, o próprio registro substitui o modelo.
  const modelos = edital || !titularId ? [] : linhas.filter(i => !i.documento);
  for (const i of modelos) {
    if (referencias.includes(i.id)) requisitos.push({
      id: 'modelo-' + i.id, grupo: i.categoria, nome: i.nome, responsavel: i.nomeResponsavel,
      estado: 'semArquivo', motivo: 'Vincular o documento', modelo: true,
    });
  }
  const itens = requisitos.map(i => {
    const escolha = classificacoes?.[i.id];
    const grupo = categoriaConhecida(escolha) ? escolha : i.grupo;
    return { ...i, grupo, classificar: !i.grupo && !i.dispensado };
  });
  return {
    modelos, todos: totalizarProntidao(itens),
    ...Object.fromEntries(GRUPOS_PRONTIDAO.map(id => [id, totalizarProntidao(itens.filter(i => i.grupo === id))])),
  };
}
