// Elementos do PDF A4 usados pelos relatórios e pelos diários do painel.
const WIDTH = 595, HEIGHT = 842;
const CP = { '€': 128, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149 };
const textValue = value => String(value ?? '').replace(/[–—‑]/g, '-').replace(/[^\x20-\x7e\x80-\xff\n]/g, c => CP[c] ? String.fromCharCode(CP[c]) : ' ');
export const escapePDF = value => textValue(value).replace(/([\\()])/g, '\\$1').replace(/\n/g, ' ');
// Helvetica regular and bold widths (AFM units). Accented Latin letters use
// their base-letter width; extra safety margin keeps unusual glyphs in bounds.
const REGULAR = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
export function measure(value, size, bold = false) {
  const widths = bold ? BOLD : REGULAR;
  return [...textValue(value)].reduce((sum, char) => {
    const code = char.normalize('NFD')[0].charCodeAt(0);
    return sum + (widths[code - 32] ?? 900) * size / 1000;
  }, 0);
}
export function wrap(value, width, size, bold = false) {
  const lines = [];
  for (const paragraph of textValue(value).split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      if (line && measure(`${line} ${word}`, size, bold) > width - 4) { lines.push(line); line = ''; }
      for (const char of word) {
        if (line && measure(line + char, size, bold) > width - 4) { lines.push(line); line = ''; }
        line += char;
      }
      line += ' ';
    }
    if (line.trim()) lines.push(line.trim());
  }
  return lines;
}
export function encodePDF(pages, title, subject, logo) {
  const objects = ['', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
  const push = body => (objects.push(body), objects.length);
  let imageResource = '';
  if (logo) {
    let jpeg = '';
    for (const byte of logo.bytes) jpeg += String.fromCharCode(byte);
    const id = push(`<< /Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n${jpeg}\nendstream`);
    imageResource = ` /XObject << /Logo ${id} 0 R >>`;
  }
  const pageIDs = pages.map(({ commands, links }) => {
    const stream = commands.join('\n');
    const contentID = push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const annotations = links.map(({ x, top, width, size, url }) => push(`<< /Type /Annot /Subtype /Link /Rect [${x} ${HEIGHT-top-3} ${x+width} ${HEIGHT-top+size}] /Border [0 0 0] /A << /S /URI /URI (${escapePDF(url)}) >> >>`));
    return push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${WIDTH} ${HEIGHT}] /Resources << /Font << /FN 3 0 R /FB 4 0 R >>${imageResource} >> /Contents ${contentID} 0 R ${annotations.length ? `/Annots [${annotations.map(id => `${id} 0 R`).join(' ')}]` : ''} >>`);
  });
  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Kids [${pageIDs.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIDs.length} >>`;
  const infoID = push(`<< /Title (${escapePDF(title)}) /Author (Impresilk) /Subject (${escapePDF(subject)}) >>`);
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => { offsets.push(pdf.length); pdf += `${i+1} 0 obj\n${body}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length+1}\n0000000000 65535 f \n${offsets.map(offset => `${String(offset).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length+1} /Root 1 0 R /Info ${infoID} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Uint8Array.from(pdf, char => char.charCodeAt(0) & 255);
}
