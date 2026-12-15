// Compartilhado com o Diário sem importar o motor de corte de chapas.
export async function loadPDFLogo(url){
  const image=new Image();
  image.src=url;
  await image.decode();
  const canvas=document.createElement('canvas');
  canvas.width=360;
  canvas.height=Math.round(360*image.naturalHeight/image.naturalWidth);
  const context=canvas.getContext('2d');
  context.fillStyle='#ffffff';
  context.fillRect(0,0,canvas.width,canvas.height);
  context.drawImage(image,0,0,canvas.width,canvas.height);
  const bytes=Uint8Array.from(atob(canvas.toDataURL('image/jpeg',.92).split(',')[1]),c=>c.charCodeAt(0));
  return {bytes,width:canvas.width,height:canvas.height};
}
