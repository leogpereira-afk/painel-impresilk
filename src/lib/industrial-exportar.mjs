import { strToU8, zipSync } from 'fflate';
import { salvarDownload } from '../services/documentos.js';

// As telas escolhem explicitamente as colunas. Não serializar objetos do RH ou da carteira.
function normalizar(linhas) {
  const n = linhas?.[0]?.length;
  if (!Array.isArray(linhas) || !n || n > 16384 || linhas.length > 1048576) {
    throw new Error('Selecione uma tabela para exportar.');
  }
  return linhas.map(linha => {
    if (!Array.isArray(linha) || linha.length !== n) throw new Error('Confira as colunas do relatório.');
    return Array.from(linha, valor => {
      if (valor == null) return '';
      if (Number.isFinite(valor)) return String(valor);
      if (typeof valor !== 'string') throw new Error('Exporte somente campos de texto ou números.');
      if (valor.length > 32767) throw new Error('Há uma célula com mais de 32.767 caracteres. Reduza o texto para exportar.');
      return valor;
    });
  });
}

function coluna(indice) {
  let nome = '';
  for (let n = indice + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    nome = String.fromCharCode(65 + (n - 1) % 26) + nome;
  }
  return nome;
}

// Células sempre de texto. Até um valor iniciado por "=" continua literal.
// Preserva sequências _xHHHH_ que o Excel interpretaria como escapes.
const xml = valor => valor.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
  .replace(/_x[\da-f]{4}_/gi, trecho => '_x005F_' + trecho.slice(1))
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&apos;').replaceAll('\r', '&#13;');

const planilha = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pacote = 'http://schemas.openxmlformats.org/package/2006';
const tipo = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
const estilos = '<styleSheet xmlns="' + planilha + '">' +
  '<fonts count="2"><font><sz val="11"/><color rgb="FF203349"/><name val="Calibri"/></font>' +
  '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>' +
  '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
  ['FF163866','FFF0F6FC'].map(cor => '<fill><patternFill patternType="solid"><fgColor rgb="' + cor +
    '"/><bgColor indexed="64"/></patternFill></fill>').join('') + '</fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="3">' + [0,2,3].map(fill => '<xf numFmtId="0" fontId="' + (fill === 2 ? 1 : 0) +
    '" fillId="' + fill + '" borderId="0" xfId="0" applyFill="1" applyFont="1" applyAlignment="1">' +
    '<alignment horizontal="left" vertical="center" wrapText="1"/></xf>').join('') +
  '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

function tabela(linhas) {
  const larguras = linhas[0].map(t => Math.max(14, Math.min(t.length + 5, 52)));
  for (const linha of linhas) linha.forEach((v, i) => {
    larguras[i] = Math.max(larguras[i], Math.min(v.length + 3, 52));
  });
  const area = 'A1:' + coluna(larguras.length - 1) + linhas.length;
  const cols = larguras.map((largura,i) => '<col min="' + (i+1) + '" max="' + (i+1) +
    '" width="' + largura + '" customWidth="1"/>').join('');
  const dados = linhas.map((linha,i) => {
    const estilo = i === 0 ? 1 : i % 2 ? 0 : 2;
    return '<row r="' + (i+1) + '">' + linha.map((valor,j) =>
      '<c r="' + coluna(j) + (i+1) + '" s="' + estilo + '" t="inlineStr"><is><t xml:space="preserve">' +
      xml(valor) + '</t></is></c>').join('') + '</row>';
  }).join('');
  return '<worksheet xmlns="' + planilha + '"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="' + area +
    '"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
    '</sheetView></sheetViews><cols>' + cols + '</cols><sheetData>' + dados + '</sheetData><autoFilter ref="' + area +
    '"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
}

export function excelIndustrial(titulo, linhas, salvar = salvarDownload) {
  const dados = normalizar(linhas);
  const nome = titulo.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').slice(0, 100).replace(/^-|-$/g, '') || 'relatorio';
  const arquivo = zipSync({
    '[Content_Types].xml': strToU8('<Types xmlns="' + pacote + '/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="' + tipo + '.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="' + tipo + '.styles+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="' + tipo + '.worksheet+xml"/></Types>'),
    '_rels/.rels': strToU8('<Relationships xmlns="' + pacote + '/relationships">' +
      '<Relationship Id="rId1" Type="' + rel + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    'xl/workbook.xml': strToU8('<workbook xmlns="' + planilha + '" xmlns:r="' + rel +
      '"><sheets><sheet name="Indústrias" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8('<Relationships xmlns="' + pacote + '/relationships">' +
      '<Relationship Id="rId1" Type="' + rel + '/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="' + rel + '/styles" Target="styles.xml"/></Relationships>'),
    'xl/styles.xml': strToU8(estilos),
    'xl/worksheets/sheet1.xml': strToU8(tabela(dados)),
  });
  salvar(arquivo, tipo + '.sheet', 'impresilk-' + nome + '.xlsx');
}

const css = '@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}' +
  'body{font:10pt/1.4 system-ui,sans-serif;color:#203349;margin:0;print-color-adjust:exact;-webkit-print-color-adjust:exact}' +
  'section+section{break-before:page}header{break-after:avoid;border-left:4px solid #2676b5;padding-left:12px;margin-bottom:16px}' +
  'small{color:#245f92;font-weight:700;letter-spacing:.1em}h1{font-size:18pt;line-height:1.2;margin:4px 0 0;overflow-wrap:anywhere}' +
  'table{border-collapse:collapse;width:100%;font-size:9pt}thead{display:table-header-group}' +
  'tr{break-inside:avoid}th,td{padding:7px;text-align:left;vertical-align:top;overflow-wrap:anywhere;white-space:pre-wrap;border-bottom:1px solid #c4d4e7}' +
  'th{color:#133c66;background:#dbeafa}tbody tr:nth-child(even){background:#f0f6fc}';

export function imprimirIndustrial(titulo, linhas, pagina = document) {
  const dados = normalizar(linhas);
  const frame = pagina.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
  frame.setAttribute('aria-hidden', 'true');
  frame.title = 'Impressão do relatório industrial';
  frame.style.cssText = 'position:fixed;top:0;left:-150vw;width:1123px;height:794px;border:0;pointer-events:none';
  pagina.body.append(frame);
  let limite;
  const fechar = () => { clearTimeout(limite); frame.remove(); };
  try {
    const doc = frame.contentDocument;
    const janela = frame.contentWindow;
    if (!doc?.body || !janela?.print) throw new Error();
    doc.documentElement.lang = 'pt-BR';
    doc.title = titulo;
    function criar(pai, tag, texto = '') {
      const no = doc.createElement(tag);
      no.textContent = texto;
      pai.append(no);
      return no;
    }
    criar(doc.head, 'style', css);
    // Em matrizes largas repetir identificação e função em cada bloco.
    const blocos = Math.max(1, Math.ceil((dados[0].length - 2) / 6));
    for (let b = 0; b < blocos; b++) {
      const secao = criar(doc.body, 'section');
      const cabecalho = criar(secao, 'header');
      const parte = blocos > 1 ? ' · PARTE ' + (b + 1) + ' DE ' + blocos : '';
      criar(cabecalho, 'small', 'IMPRESILK · INDÚSTRIAS' + parte);
      criar(cabecalho, 'h1', titulo);
      const quadro = criar(secao, 'table');
      const topo = criar(quadro, 'thead');
      const corpo = criar(quadro, 'tbody');
      dados.forEach((linha, i) => {
        const tr = criar(i ? corpo : topo, 'tr');
        const fatia = linha.slice(0, 2).concat(linha.slice(2 + b * 6, 8 + b * 6));
        for (const texto of fatia) criar(tr, i ? 'td' : 'th', texto);
      });
    }
    // Só o relatório vai à impressão. Nenhum nó da tela ao fundo é copiado.
    limite = setTimeout(fechar, 120000);
    janela.addEventListener('afterprint', fechar, { once: true });
    janela.print();
  } catch {
    fechar();
    throw new Error('Não foi possível abrir a impressão. Confira a permissão de impressão do navegador.');
  }
}
