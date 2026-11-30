import modelo from './rotina-silk.html?raw';
import etapas from './etapas-diario.json';
import {chamarVirada} from '../services/virada.js';
import {criarZip} from '../lib/zip.mjs';
import planejamento from './rotina-art/planejamento.webp?url';
import producao from './rotina-art/producao.webp?url';
import estoque from './rotina-art/estoque.webp?url';

const cenas = import.meta.glob('./rotina-art/etapa*.webp', {eager:true, query:'?url', import:'default'});
const imagens = Object.keys(cenas).sort().map(chave => cenas[chave]);
const arteDoPainel = {imgs:[planejamento,producao,estoque], story:imagens};
let arteOffline;
function obterArteOffline() {
  if (!arteOffline) {
    const converter = async endereco => {
      const r=await fetch(endereco);
      if(!r.ok) throw new Error('Não foi possível incluir as ilustrações. Tente baixar novamente.');
      const blob=await r.blob();
      return new Promise((resolve,reject)=>{
        const leitor=new FileReader();
        leitor.onload=()=>resolve(leitor.result);
        leitor.onerror=()=>reject(new Error('Falha ao ler a ilustração.'));
        leitor.readAsDataURL(blob);
      });
    };
    arteOffline=Promise.all([Promise.all(arteDoPainel.imgs.map(converter)),Promise.all(imagens.map(converter))])
      .then(([imgs,story])=>({imgs,story})).catch(erro=>{arteOffline=null;throw erro;});
  }
  return arteOffline;
}
export function montarPainel(perfis, arte=arteDoPainel) {
  const people = perfis.map(p => ({...p.rotina, name:p.nome}));
  const dados = {people, ...arte, stages:etapas};
  return modelo.replace('__DATA__', () => JSON.stringify(dados).split('<').join(String.fromCharCode(92)+'u003c'));
}
export function baixar(blob, nome) {
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href=url; link.download=nome; document.body.append(link); link.click(); link.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 60000);
}
export const nomePainel = p => 'Diario_'+p.nome.replace(/[^\p{L}\p{N}_-]+/gu,'_')+'.html';
export async function baixarPainel(perfis) {
  const arte=await obterArteOffline();
  baixar(new Blob([montarPainel(perfis,arte)],{type:'text/html;charset=utf-8'}), perfis.length===1?nomePainel(perfis[0]):'Diario_da_Equipe.html');
}
async function lerMaterial(item) {
  const bytes = new Uint8Array(item.tamanho);
  let pos=0;
  for(let inicio=0;inicio<item.partes;inicio+=12){
    const r=await chamarVirada('diarioBaixar',{codigo:item.codigo,inicio});
    const qtd=Math.min(12,item.partes-inicio);
    if(r.partes?.length!==qtd) throw new Error('Download interrompido. Tente novamente.');
    for(const [i,parte] of r.partes.entries()){
      if(parte.indice!==inicio+i) throw new Error('Sequência de partes incompleta.');
      const b=Uint8Array.from(atob(parte.dados),x=>x.charCodeAt(0));
      bytes.set(b,pos); pos+=b.length;
    }
  }
  const digest = await crypto.subtle.digest('SHA-256',bytes);
  const sha = Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
  if(pos!==item.tamanho || sha!==item.sha256) throw new Error('O arquivo recebido ficou incompleto. Tente novamente.');
  return bytes;
}
export async function baixarMaterial(item) {
  const bytes=await lerMaterial(item);
  baixar(new Blob([bytes],{type:item.mime}),item.arquivo);
}
export async function baixarKit(materiais,perfis) {
  const entradas=[];
  for(const item of materiais) entradas.push({nome:item.arquivo,bytes:await lerMaterial(item)});
  if(perfis.length) entradas.push({nome:'Diario_de_Bordo.html',bytes:new TextEncoder().encode(montarPainel(perfis,await obterArteOffline()))});
  baixar(new Blob([criarZip(entradas)],{type:'application/zip'}),'Kit_Diario_de_Bordo.zip');
}
