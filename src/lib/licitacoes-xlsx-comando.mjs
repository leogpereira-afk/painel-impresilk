// OOXML mínimo para os relatórios de Licitações. Caminhos e estilos são fixos.
// O ZIP geral do Painel sanitiza as barras, que aqui delimitam diretórios OOXML.
import { crc32 } from './zip.mjs';

const encoder = new TextEncoder();
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pacote = 'http://schemas.openxmlformats.org/package/2006/relationships';
const tipo = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
const relacoes = lista => xml + '<Relationships xmlns="' + pacote + '">' + lista.map(([id, destino], i) =>
  '<Relationship Id="rId' + (i+1) + '" Type="' + rel + '/' + id + '" Target="' + destino + '"/>').join('') + '</Relationships>';

// ZIP STORE, UTF-8. Nenhum nome de campo ou arquivo vem do cadastro.
function compactador() {
  const partes = [];
  let tamanho = 0;
  function parte(caminho, conteudo) {
    const nome = encoder.encode(caminho);
    const bytes = encoder.encode(conteudo);
    tamanho += bytes.length + 30 + nome.length;
    if (tamanho > 16 * 1024 * 1024) throw new RangeError('Planilha muito grande. Reduza o recorte com os filtros.');
    partes.push({nome, bytes, crc:crc32(bytes)});
  }
  function concluir() {
    const diretorio = partes.reduce((n,p)=>n+46+p.nome.length,0);
    const arquivo = new Uint8Array(tamanho + diretorio + 22);
    const view = new DataView(arquivo.buffer);
    const u16 = (i,n) => view.setUint16(i,n,true);
    const u32 = (i,n) => view.setUint32(i,n,true);
    let pos = 0, central = tamanho;
    for (const {nome,bytes,crc} of partes) {
      u32(pos,0x04034b50);
      u16(pos+4,20); u16(pos+6,0x800); u16(pos+12,33);
      u32(pos+14,crc); u32(pos+18,bytes.length); u32(pos+22,bytes.length);
      u16(pos+26,nome.length); arquivo.set(nome,pos+30); arquivo.set(bytes,pos+30+nome.length);
      u32(central,0x02014b50); u16(central+4,20);
      arquivo.set(arquivo.subarray(pos+4,pos+30),central+6);
      u32(central+42,pos); arquivo.set(nome,central+46);
      pos += 30+nome.length+bytes.length;
      central += 46+nome.length;
    }
    u32(central,0x06054b50);
    u16(central+8,partes.length); u16(central+10,partes.length);
    u32(central+12,diretorio); u32(central+16,tamanho);
    return arquivo;
  }
  return {parte, concluir};
}

const estilos = xml + '<styleSheet xmlns="' + ns + '">' +
  '<numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00"/><numFmt numFmtId="165" formatCode="&quot;R$&quot; #,##0.00##"/></numFmts>' +
  '<fonts count="2"><font><sz val="11"/><color rgb="FF142F47"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>' +
  '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF142F47"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF0F6F8"/></patternFill></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="10">' + [0,0,164,165,10,0,0,164,165,10].map((formato,i) =>
    '<xf numFmtId="' + formato + '" fontId="' + (i===1?1:0) + '" fillId="' + (i===1?2:i>=5?3:0) + '" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1" applyFont="1" applyFill="1"><alignment vertical="center" wrapText="1"/></xf>').join('') +
  '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

const escapar = valor => String(valor).replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,'')
  .replace(/_x[0-9a-f]{4}_/gi,t=>'_x005F_'+t.slice(1)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const letra = i => String.fromCharCode(65+i); // Abas com até 26 colunas.
function celula(valor, i, j, estilo) {
  const ref = letra(j) + (i+1);
  const num = Number.isFinite(valor);
  const s = i===0 ? 1 : ((num ? estilo : 0) || 0) + (i%2===0 ? 5 : 0);
  const inicio = '<c r="'+ref+'" s="'+s+'"';
  if (valor == null || valor==='') return inicio+'/>';
  if (num) return inicio+'><v>'+valor+'</v></c>';
  // Tipar como texto mesmo se o conteúdo começar com =,+,-,@ ou for um ID numérico.
  if (String(valor).length > 32767) throw new RangeError('Texto longo demais para o Excel. Revise os dados do recorte.');
  return inicio+' t="inlineStr"><is><t xml:space="preserve">'+escapar(valor)+'</t></is></c>';
}

function planilha({colunas, registros}) {
  if (!colunas.length || colunas.length>26) throw new RangeError('Revise o número de colunas da planilha.');
  const intervalo = 'A1:'+letra(colunas.length-1)+(registros.length+1);
  const larguras = colunas.map(([,largura],i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+largura+'" customWidth="1"/>').join('');
  const linhas = [colunas.map(c=>c[0]), ...registros].map((dados,i) => {
    const altura = i===0?30:Math.min(115,Math.max(24,...colunas.map(([,largura],j)=>
      Math.ceil(String(dados[j]??'').length / (largura*.88))*15+5)));
    return '<row r="'+(i+1)+'" ht="'+altura+'" customHeight="1">'+colunas.map(([, ,estilo],j)=>
      celula(dados[j],i,j,typeof estilo==='function'?estilo(dados):estilo)).join('')+'</row>';
  });
  return xml+'<worksheet xmlns="'+ns+'"><dimension ref="'+intervalo+'"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+larguras+'</cols><sheetData>'+linhas.join('')+'</sheetData><autoFilter ref="'+intervalo+'"/></worksheet>';
}

// Recebe somente a projeção do relatório já filtrada. Colunas [título, largura, estilo].
export function planilhasComando(abas) {
  const {parte,concluir} = compactador();
  const folhas = abas.map((_,i)=>'worksheets/sheet'+(i+1)+'.xml');
  const partes = [['workbook.xml','sheet.main'],['styles.xml','styles'],...folhas.map(f=>[f,'worksheet'])];
  parte('[Content_Types].xml',xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+
    partes.map(([nome,t])=>'<Override PartName="/xl/'+nome+'" ContentType="'+tipo+t+'+xml"/>').join('')+'</Types>');
  parte('_rels/.rels',relacoes([['officeDocument','xl/workbook.xml']]));
  parte('xl/workbook.xml',xml+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+abas.map(({nome},i)=>
    '<sheet name="'+escapar(nome)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>');
  parte('xl/_rels/workbook.xml.rels',relacoes([...folhas.map(f=>['worksheet',f]),['styles','styles.xml']]));
  parte('xl/styles.xml',estilos);
  abas.forEach((aba,i)=>parte('xl/'+folhas[i],planilha(aba)));
  return concluir();
}
