import { alertaServico } from './painel-documentos-licitacoes.mjs';
import { dataValida } from './calc/documentos.js';
import { documentoLicitacoes, hojeBrasilia, linkExibivelDocumento, situacaoArquivoLicitacoes } from './calc/documentos-licitacoes.js';
import { lerDocumento, salvarDownload } from '../services/documentos.js';
import { listarCadastrosLicitacoes } from '../services/licitacoes-cadastros.js';
import { montarPacoteKit } from '../services/licitacoes-kits.js';

const dataBR = data => dataValida(data) ? data.split('-').reverse().join('/') : '';
const bancario = /dados[-_ ]+banc[aá]rios|conta[-_ ]+(banc[aá]ria|corrente)|comprovante[-_ ]+(de[-_ ]+)?(titularidade[-_ ]+)?banc[aá]ri[oa]/i;
const reservado = texto => bancario.test(texto) || /certificado[-_ ]digital|\be[-_ ]?cnpj\b|\bsenha\b|chave privada|\.(pfx|p12|pem|key)\b/i.test(texto);
const permitido = situacao => ['ok', 'urgente'].includes(situacao.grupo);

// Somente a última versão do acervo. Uma ficha legada sem versões admite a
// leitura do anexo atual pelo ID da ficha, como no download individual.
function anexosAtuais(doc) {
  const versao = doc.versoes?.at(-1);
  if (versao && !versao.id) return [];
  const anexos = versao ? versao.anexos : doc.anexos;
  if (anexos?.length) return anexos.every(a => a.id) ? anexos : [];
  if (versao) return versao.arquivo ? [versao.arquivo] : [];
  return [{ nome: doc.arquivoNome }];
}

function pendencia(item, situacao, anexos) {
  const doc = item.documento;
  if (!doc) return 'Sem vínculo no acervo';
  if (!doc.id || !doc.titularId || doc.classificacaoPendente) return 'Conferir o vínculo com a empresa';
  if (doc.estado && doc.estado !== 'ativo') return 'Documento fora de uso ou em renovação';
  if (!doc.temArquivo) {
    const url = linkExibivelDocumento(doc.linkOficial);
    if (url && ['drive.google.com', 'docs.google.com'].includes(new URL(url).hostname)) {
      const acao = permitido(situacao) ? 'Conferir o acesso e baixar separadamente' : situacao.rotulo;
      return `Somente no Drive. ${acao}`;
    }
    return 'Sem arquivo anexado ao acervo';
  }
  if (!permitido(situacao)) return situacao.rotulo;
  if (item.statusKit === 'vencido') return 'Documento vencido';
  if (item.statusKit === 'semArquivo') return 'Sem arquivo confirmado';
  if ((item.statusKit && !['regular', 'atencao', 'semPrazo'].includes(item.statusKit))
      || (item.situacao && !permitido(item.situacao))) return 'Conferir pendência no painel';
  if (!anexos.length || anexos.some(a => reservado(a.nome))) return 'Conferir os anexos da versão atual';
  return '';
}

function manifestoGeral(itens, hoje) {
  const arquivos = [], pendencias = [], requisitos = [];
  const incluidos = new Set();
  let empresa;
  for (const item of itens) {
    if (alertaServico(item)) continue;
    const doc = item.documento;
    if (item.fixo === 'conta' || item.id === 'dados-bancarios' || doc?.kitItemId === 'dados-bancarios') continue;
    if ([item.id, item.nome, doc?.kitItemId, doc?.categoria, doc?.nome, doc?.arquivoNome].some(reservado)) continue;
    if (doc && (!documentoLicitacoes(doc) || doc.pessoalHistorico || doc._documentosRetirado || doc.origemTipo === 'incendio'
        || String(doc.categoria).trim().toUpperCase() === 'AVCB')) continue;
    if (doc?.titularId) {
      if (empresa && empresa.titularId !== doc.titularId) throw new Error('Selecione uma única empresa para baixar o kit.');
      empresa = doc;
    }
    const nome = String(item.nome || doc?.nome || 'Documento').slice(0, 140);
    const situacao = doc && situacaoArquivoLicitacoes(doc, hoje);
    const anexos = doc ? anexosAtuais(doc) : [];
    const motivo = pendencia(item, situacao, anexos);
    const versaoId = doc?.versoes?.at(-1)?.id;
    requisitos.push({
      categoria: nome, descricao: motivo ? 'Não incluído' : situacao.rotulo, versaoId,
      snapshot: doc && { nome: doc.nome, emissao: dataBR(doc.emissao), validade: dataBR(doc.validade), semVencimento: doc.semVencimento },
      pendencias: motivo ? [motivo] : [],
    });
    if (motivo) {
      pendencias.push(`${nome} — ${motivo}`);
      continue;
    }
    for (const anexo of anexos) {
      const chave = JSON.stringify([doc.id, versaoId, anexo.id]);
      if (incluidos.has(chave)) continue;
      incluidos.add(chave);
      arquivos.push({ nome, documentoId: doc.id, versaoId, arquivoId: anexo.id });
    }
  }
  if (!requisitos.length) throw new Error('Nenhum item disponível para o kit.');
  const titulo = arquivos.length ? 'Kit geral de habilitação' : 'Índice de pendências · nenhum arquivo incluído';
  return {
    kit: {
      nome: `${titulo} · Arquivos: ${arquivos.length} · Pendências: ${pendencias.length}`,
      titularNome: empresa?.titularNome || 'Não identificado', atualizadoEm: dataBR(hoje),
      licitacaoNome: 'Sem edital específico', requisitos,
    },
    arquivos, pendencias,
  };
}

// Os mesmos formatos aceitos em arquivoDocumento. Não usamos nomes de
// arquivos enviados por terceiros para gerar caminhos ou extensões no ZIP.
function extensao({ bytes, mime, nome }) {
  if (reservado(nome) || !(bytes instanceof Uint8Array) || bytes.length > 3 * 1024 * 1024) return '';
  const inicio = String.fromCharCode(...bytes.subarray(0, 12));
  if (mime === 'application/pdf' && inicio.startsWith('%PDF')) return 'pdf';
  if (mime === 'image/png' && inicio.startsWith('\x89PNG')) return 'png';
  if (mime === 'image/jpeg' && inicio.startsWith('\xff\xd8\xff')) return 'jpg';
  if (mime === 'image/webp' && inicio.startsWith('RIFF') && inicio.slice(8) === 'WEBP') return 'webp';
  return '';
}

export async function baixarKitGeral(itens, {
  hoje = hojeBrasilia(), vigente, signal, progresso, ler = lerDocumento, salvar = salvarDownload,
  consultar = listarCadastrosLicitacoes,
} = {}) {
  const conferirSessao = () => {
    if (signal?.aborted || !vigente?.()) throw new Error('A sessão mudou. Nenhum pacote foi baixado.');
  };
  conferirSessao();
  if (!dataValida(hoje)) throw new Error('Data de referência inválida.');
  // A projeção geral de Documentos pode omitir o histórico pessoal do titular.
  // Cadastros verifica esse histórico no servidor, inclusive para a direção.
  let liberados = itens;
  if (itens.some(i => i.documento)) {
    const resposta = await consultar(signal);
    conferirSessao();
    if (!Array.isArray(resposta?.documentos) || resposta.podeVincularDocumentos === false) {
      throw new Error('Não foi possível conferir os vínculos empresariais. Atualize a lista e tente novamente.');
    }
    const empresas = new Map(resposta.documentos.filter(d => d?.id && d.titularId).map(d => [d.id, d.titularId]));
    liberados = itens.filter(({ documento: d }) => !d || (d.titularId && empresas.get(d.id) === d.titularId));
  }
  const manifesto = manifestoGeral(liberados, hoje);
  const { arquivos, pendencias, kit } = manifesto;
  const nomes = new Map(arquivos.map(ref => [ref.documentoId, ref.nome]));
  const bytes = await montarPacoteKit(manifesto, {
    signal, vigente, progresso,
    async ler(doc, ...args) {
      conferirSessao();
      let arquivo;
      try { arquivo = await ler(doc, ...args); }
      catch { throw new Error('Confira o acesso ao anexo e tente novamente.'); }
      conferirSessao();
      const tipo = extensao(arquivo);
      if (!tipo) throw new Error('Confira o conteúdo, o formato e o limite de 3 MB do arquivo.');
      return { bytes: arquivo.bytes, nome: `${nomes.get(doc.id)}.${tipo}` };
    },
  });
  conferirSessao();
  salvar(bytes, 'application/zip', `${arquivos.length ? 'kit-habilitacao' : 'indice-kit'}-${hoje}.zip`);
  return { incluidos: arquivos.length, pendencias: pendencias.length, total: kit.requisitos.length };
}
