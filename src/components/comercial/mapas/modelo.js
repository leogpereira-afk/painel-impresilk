const hosts=new Set(['docs.google.com','drive.google.com','www.tse.jus.br']);
function endereco(valor){
  try{
    const u=new URL(valor);
    return u.protocol==='https:' && !u.username && !u.password && hosts.has(u.host);
  }catch{return false;}
}
const texto=v=>typeof v==='string'&&!!v.trim();
const imagem=v=>Number.isInteger(v)&&v>=0&&v<=9;
const erro='Esta edição está incompleta. Tente novamente ou avise a coordenação.';
export function carregarEdicao(dados){
  const {mapas,links,questoes}=dados||{};
  if(dados?.versao!==1||!texto(dados.edicao)||!Array.isArray(mapas)||!mapas.length||
    !Array.isArray(questoes)||!questoes.length||!links||!Object.values(links).every(endereco)) throw Error(erro);
  if(dados.procedimentos!=null&&!mapas.every(m=>{
    const p=dados.procedimentos[m?.etapa];
    return [p?.titulo,p?.como,p?.caso,p?.resposta,p?.pratica].every(texto)&&typeof p.intro==='string'&&
      [p.passos,p.conferir].every(lista=>Array.isArray(lista)&&lista.length&&lista.every(texto));
  }))throw Error(erro);
  const interno=n=>Number.isInteger(n)&&n>=1&&n<=mapas.length;
  const link=k=>texto(k)&&Object.hasOwn(links,k);
  const acao=a=>texto(a?.nome)&&(interno(a.destino)||link(a.destino));
  if(!['guia','home','pop'].every(link)||!mapas.every(m=>
    [m?.titulo,m?.rotulo,m?.etapa,m?.resumo,m?.dica,m?.tema].every(texto)&&imagem(m.figura)&&
    link('pop'+m.etapa)&&link(m.pasta||'et'+m.etapa)&&
    Array.isArray(m.atalhos)&&m.atalhos.every(acao)&&
    Array.isArray(m.ramos)&&[6,8].includes(m.ramos.length)&&m.ramos.every(r=>
      acao(r)&&imagem(r.figura)&&Array.isArray(r.itens)&&r.itens.length&&r.itens.every(texto)))||
    !questoes.every(q=>texto(q?.pergunta)&&texto(q.explicacao)&&interno(q.mapa)&&Array.isArray(q.opcoes)&&
      q.opcoes.length>=2&&q.opcoes.every(texto)&&Number.isInteger(q.correta)&&q.correta>=0&&q.correta<q.opcoes.length)) throw Error(erro);
  return dados;
}
function normalizar(s){return s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();}
export function buscar(m,termo){
  const indice=normalizar([m.titulo,m.etapa,m.rotulo,m.tema,m.resumo,m.dica,
    ...m.ramos.flatMap(r=>[r.nome,...r.itens]),...m.atalhos.map(a=>a.nome)].join(' '));
  return normalizar(termo).split(/\s+/).every(t=>indice.includes(t));
}
export const pontuar=(questoes,respostas)=>questoes.filter((q,i)=>respostas[i]===q.correta).length;
// A posição é local. Nunca salvar material interno ou gabaritos no armazenamento do navegador.
const chave=(d,u)=>'comercial.mapas.'+JSON.stringify([d.edicao,u]);
export function lerPosicao(d,u,armazenamento){
  try{
    const n=Number((armazenamento===undefined?localStorage:armazenamento).getItem(chave(d,u)));
    if(Number.isInteger(n)&&n>0&&n<=d.mapas.length)return n;
  }catch{/* Sem armazenamento, abrir pelo início. */}
  return 1;
}
export function guardarPosicao(d,u,n,armazenamento){
  try{(armazenamento===undefined?localStorage:armazenamento).setItem(chave(d,u),String(n));}
  catch{/* A navegação permanece disponível nesta sessão. */}
}
