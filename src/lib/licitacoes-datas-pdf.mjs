import { dataValida } from './calc/documentos.js';

const meses = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const data = String.raw`\b(?:\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{4}-\d{2}-\d{2})\b`;
const emissao = new RegExp(String.raw`\b(?:emissao|expedicao|emitid[ao]|expedid[ao])\b[ :\-]*(?:as \d{1,2}:\d{2}(?::\d{2})? )?(?:(?:em|de|do dia|no dia)[: ]+)?(${data})`, 'g');
const validade = new RegExp(String.raw`\b(?:validade|vencimento|vence|valid[oa] ate)\b[ :\-]*(?:(?:em|de|ate)[: ]+)?(${data})(?: (?:a|ate|-) (${data}))?`, 'g');

function iso(valor) {
  if (dataValida(valor)) return valor;
  const [d, m, a] = valor.split(/[./-]/);
  const resultado = [a, m.padStart(2, '0'), d.padStart(2, '0')].join('-');
  return dataValida(resultado) ? resultado : null;
}

// Um período de vigência não revela a data de emissão. Não inferir uma data
// a partir do upload, do prazo em dias ou de referências sem rótulo no PDF.
export function identificarDatasPdf(texto) {
  const normal = texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/\s+/g, ' ').replace(/(\d) *([./]) *(?=\d)/g, '$1$2')
    .replace(/\b(\d{1,2}) de ([a-z]+) de (\d{4})\b/g, (todo, d, mes, ano) =>
      meses.includes(mes) ? [d, meses.indexOf(mes) + 1, ano].join('/') : todo);
  const emissoes = new Set(), validades = new Set();
  for (const [, valor] of normal.matchAll(emissao)) emissoes.add(iso(valor));
  for (const [, inicio, fim] of normal.matchAll(validade)) validades.add(iso(fim || inicio));
  const datas = {};
  if (emissoes.size === 1 && !emissoes.has(null)) datas.emissao = [...emissoes][0];
  if (validades.size === 1 && !validades.has(null)) datas.validade = [...validades][0];
  if (datas.validade && datas.emissao && datas.validade < datas.emissao) return {};
  return datas;
}

export async function lerDatasPdf(arquivo, signal) {
  if (arquivo.size > 3 * 1024 * 1024) throw new RangeError('Arquivo maior que 3 MB.');
  const [pdf, worker, bytes] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    arquivo.arrayBuffer(),
  ]);
  signal.throwIfAborted();
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const leitura = pdf.getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
    useWorkerFetch: false,
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  });
  const cancelar = () => { leitura.destroy().catch(() => {}); };
  signal.addEventListener('abort', cancelar, { once: true });
  try {
    const arquivoPdf = await leitura.promise;
    let texto = '';
    // Nunca sugerir datas a partir de uma leitura interrompida ou parcial.
    if (arquivoPdf.numPages > 30) return {};
    for (let pagina = 1; pagina <= arquivoPdf.numPages; pagina++) {
      signal.throwIfAborted();
      const folha = await arquivoPdf.getPage(pagina);
      const conteudo = await folha.getTextContent();
      texto += conteudo.items.map(item => item.str).join(' ') + '\n';
      folha.cleanup();
      if (texto.length > 200_000) return {};
    }
    return identificarDatasPdf(texto);
  } finally {
    signal.removeEventListener('abort', cancelar);
    if (!signal.aborted) await leitura.destroy();
  }
}
