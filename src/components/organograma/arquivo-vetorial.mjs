// A mesma lista explícita de formas alimenta a prévia, o PNG e o PDF.
// Nunca copiar HTML, atributos, metadados de fotografias ou o objeto do RH.
import { escapePDF, measure } from '../../lib/pdf-texto-a4.mjs';

const n = (x) => Number(x.toFixed(3));
const rgb = (cor) => [1, 3, 5].map((i) => n(parseInt(cor.slice(i, i + 2), 16) / 255)).join(' ');
const arredondar = (w, h, r) => Math.min(w / 2, h / 2, r);
const fonte = (f) => f.forte ? 'FB' : 'FN';

function retangulo(x, y, w, h, raio) {
  const r = arredondar(w, h, raio);
  const d = r * 0.447715;
  const a = x + w, b = y + h;
  if (!r) return [x, y, w, h, 're'].join(' ');
  return [
    x+r, y, 'm', a-r, y, 'l', a-d, y, a, y+d, a, y+r, 'c',
    a, b-r, 'l', a, b-d, a-d, b, a-r, b, 'c',
    x+r, b, 'l', x+d, b, x, b-d, x, b-r, 'c',
    x, y+r, 'l', x, y+d, x+d, y, x+r, y, 'c h',
  ].map((v) => typeof v === 'number' ? n(v) : v).join(' ');
}

// Coordenadas em pontos, origem no canto superior esquerdo. A fonte WinAnsi
// corresponde às métricas e ao escape usados pelos demais PDFs do Painel.
function formaPDF(f, imagens) {
  const {x, y, w, h, r} = f;
  switch (f.tipo) {
    case 'texto': {
      const ajuste = Math.min(1, f.limite / Math.max(0.1, measure(f.texto, f.tam, f.forte)));
      return [rgb(f.cor),'rg BT /'+fonte(f), n(f.tam),'Tf',n(ajuste),0,0,-1,n(x),n(y),'Tm ('+escapePDF(f.texto)+') Tj ET'].join(' ');
    }
    case 'linha':
      return 'q ' + rgb(f.cor) + ' RG 1 j 1 J ' + n(f.espessura) + ' w [' + f.traco.map(n).join(' ') + '] 0 d ' +
        f.pontos.map(([a,b],i) => n(a)+' '+n(b)+(i?' l':' m')).join(' ') + ' S Q';
    case 'foto':
      return ['q', retangulo(x,y,w,h,r), 'W n', n(w),0,0,n(-h),n(x),n(y+h),'cm /I'+imagens.get(f.foto),'Do Q'].join(' ');
    default:
      return rgb(f.cor)+' rg '+retangulo(x,y,w,h,r)+' f';
  }
}

export function pdfOrganograma(paginas) {
  const objetos = [
    '', '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];
  const imagens = new Map();
  const inserir = (valor) => objetos.push(valor);
  const paginasPDF = paginas.map(({w,h,formas}) => {
    const usadas = new Set();
    for (const f of formas) {
      if (f.tipo !== 'foto') continue;
      if (!imagens.has(f.foto)) {
        const jpeg = atob(f.foto.jpeg.split(',')[1]);
        const id = inserir('<< /Type /XObject /Subtype /Image /Width 128 /Height 128 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>\nstream\n'+jpeg+'\nendstream');
        imagens.set(f.foto,id);
      }
      usadas.add(imagens.get(f.foto));
    }
    const recursos = [...usadas].map((id) => '/I'+id+' '+id+' 0 R').join(' ');
    const stream = ['q 1 0 0 -1 0 '+h+' cm', ...formas.map((f)=>formaPDF(f,imagens)), 'Q'].join('\n');
    const conteudo = inserir('<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');
    return inserir('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /Font << /FN 3 0 R /FB 4 0 R >> /XObject << '+recursos+' >> >> /Contents '+conteudo+' 0 R >>');
  });
  objetos[0]='<< /Type /Catalog /Pages 2 0 R >>';
  objetos[1]='<< /Type /Pages /Kids ['+paginasPDF.map((id)=>id+' 0 R').join(' ')+'] /Count '+paginasPDF.length+' >>';
  let pdf='%PDF-1.4\n%âãÏÓ\n';
  const offsets=[];
  objetos.forEach((obj,i)=>{
    offsets.push(pdf.length);
    pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';
  });
  const xref=pdf.length;
  pdf+='xref\n0 '+(objetos.length+1)+'\n0000000000 65535 f \n'+
    offsets.map((i)=>String(i).padStart(10,'0')+' 00000 n \n').join('')+
    'trailer\n<< /Size '+(objetos.length+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
  return new Blob([Uint8Array.from(pdf, (c)=>c.charCodeAt(0) & 255)],{type:'application/pdf'});
}

export function pintar(canvas, pagina, escala) {
  canvas.width = Math.ceil(pagina.w*escala);
  canvas.height = Math.ceil(pagina.h*escala);
  const c = canvas.getContext('2d');
  c.scale(escala, escala);
  c.fillStyle='#fff';
  c.fillRect(0,0,pagina.w,pagina.h);
  c.lineCap='round';
  c.lineJoin='round';
  for (const f of pagina.formas) {
    const {x,y,w,h,r}=f;
    if (f.tipo==='texto') {
      c.font=(f.forte?'bold ':'')+f.tam+'px Arial, sans-serif';
      c.fillStyle=f.cor;
      c.fillText(f.texto,x,y,f.limite);
      continue;
    }
    c.beginPath();
    if (f.tipo==='linha') {
      c.strokeStyle=f.cor;
      c.lineWidth=f.espessura;
      c.setLineDash(f.traco);
      f.pontos.forEach(([a,b],i)=>i?c.lineTo(a,b):c.moveTo(a,b));
      c.stroke();
      continue;
    }
    c.roundRect(x,y,w,h,arredondar(w,h,r));
    if (f.tipo==='foto') {
      c.save();
      c.clip();
      c.drawImage(f.foto.imagem,x,y,w,h);
      c.restore();
    } else {
      c.fillStyle=f.cor;
      c.fill();
    }
  }
}

// Somente retratos já presentes e autorizados. O recorte em tela intermediária
// remove metadados, endereço e margens da foto original antes de exportar.
export async function retrato(src) {
  if (!src || src.length > 300000 || !/^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/]+=*$/.test(src))return null;
  const img = new Image();
  img.src=src;
  try {
    await img.decode();
    const lado=Math.min(img.naturalHeight,img.naturalWidth);
    const imagem=document.createElement('canvas');
    imagem.width=imagem.height=128;
    const ctx=imagem.getContext('2d');
    ctx.fillStyle='#fff';
    ctx.fillRect(0,0,128,128);
    ctx.drawImage(img,(img.naturalWidth-lado)/2,(img.naturalHeight-lado)/2,lado,lado,0,0,128,128);
    return {imagem,jpeg:imagem.toDataURL('image/jpeg',.9)};
  } catch { return null; }
}

export async function pngOrganograma(pagina) {
  const canvas=document.createElement('canvas');
  // 300 dpi, respeitando o limite de memória dos navegadores móveis.
  const escala=Math.min(300/72,Math.sqrt(16e6/(pagina.w*pagina.h)));
  pintar(canvas,pagina,escala);
  const blob=await new Promise((resolve)=>canvas.toBlob(resolve,'image/png'));
  canvas.width=canvas.height=1;
  if (!blob) throw Error('A imagem não pôde ser gerada. Experimente o PDF.');
  return blob;
}
