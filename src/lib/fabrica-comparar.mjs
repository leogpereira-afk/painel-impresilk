// Só a foto já autorizada pelo visor do patrimônio. Nenhuma URL de acesso chega à cena.
import {referenciaPermitida, selecionarFoto} from './fabrica-referencias.mjs';

export async function miniaturaDoBem(blob, veiculo) {
  if (!/^image\/(jpeg|webp|png)$/i.test(blob.type) || blob.size > 4*1024*1024) throw Error('Formato indisponível');
  const imagem = await createImageBitmap(blob);
  try {
    const lateral = imagem.width > imagem.height;
    // Mesmo enquadramento da ficha de referência, excluindo a área da placa.
    const w = imagem.width*(veiculo && lateral ? .74 : 1);
    const h = imagem.height*(veiculo ? lateral ? .72 : .42 : 1);
    const canvas = document.createElement('canvas');
    const k = Math.min(1,1200/Math.max(w,h));
    canvas.width = Math.max(1,Math.floor(w*k));
    canvas.height = Math.max(1,Math.floor(h*k));
    canvas.getContext('2d').drawImage(imagem,0,0,w,h,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',.89);
  } finally { imagem.close(); }
}

export async function fotoParaConferencia(itens,msg,porta,{api,listar,signal,obter=fetch,preparar=miniaturaDoBem}) {
  try {
    const bem = referenciaPermitida(itens,msg);
    if(!bem?.foto || signal.aborted) return;
    const fotos = await listar(bem.id,'inventario');
    const url = selecionarFoto(bem,fotos,api);
    if(!url || signal.aborted) return;
    const resp = await obter(url,{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',signal});
    if(!resp.ok || signal.aborted) return;
    const imagem = await preparar(await resp.blob(),bem.tipo==='veiculo');
    if(!signal.aborted) porta.postMessage({cod:bem.cod,imagem});
  } catch { /* O comparador mantém a outra referência se a foto não abrir. */ }
  finally { porta.close(); }
}
