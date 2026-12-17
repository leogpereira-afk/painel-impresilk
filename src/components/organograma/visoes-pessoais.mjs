import {camposLideranca, idsLideres} from './organograma-lideranca.mjs';

export const gruposCampos=[
 ['Pessoas e equipes',{pessoas:'Pessoas da equipe',lideres:'Lideranças',nomes:'Nomes',fotos:'Fotos',cargos:'Cargos',equipes:'Equipes e subdivisões'}],
 ['Quadro e resultados',{quantidades:'Quantidade de pessoas',lotacao:'Lotação prevista',vagas:'Vagas',cobertura:'Cobertura e substitutos',salarios:'Salários e custos do RH',vendas:'Vendas',entregas:'Entregas'}],
 ['Informações da tela',{indicadores:'Indicadores do topo',alertas:'Alertas',sugestoes:'Sugestões do RH',datas:'Datas',legenda:'Legenda',rotulos:'Rótulos das ligações'}],
 ['Conexões',{principal:'Chefia principal',funcional:'Chefia funcional',lateral:'Colaboração lateral'}]
];
const todos=Object.fromEntries(gruposCampos.flatMap(([,grupo])=>Object.keys(grupo).map(k=>[k,true])));
const semDados=Object.fromEntries(Object.keys(todos).map(k=>[k,false]));
const simples={...semDados,principal:true,funcional:true,lateral:true,legenda:true,rotulos:true};
const liderancas={...simples,lideres:true,nomes:true,cargos:true,fotos:true};
export const modelos={
  'Só setores':simples,
  'Setores e lideranças':liderancas,
  'Equipe completa':{...liderancas,pessoas:true,equipes:true,quantidades:true,lotacao:true},
  'Reunião sem valores':{...liderancas,pessoas:true,equipes:true,quantidades:true},
  'Completa':todos
};
export function padraoVisao(){
  return {campos:{...todos},modelo:'Completa',ocultos:[],pessoas:[],equipes:[],ligacoes:[],recolhidos:[],posicoes:{},
    nivel:0,zoom:1,enquadramento:{x:0,y:0},expandido:false,lista:false,modo:'auto',filtro:''};
}
export const chaveLigacao=v=>JSON.stringify([v.tipo,v.origemId,v.destinoId]);
export const chaveEquipe=(s,g)=>JSON.stringify([s.id,g.id]);
export function profundidade(s,indice){
  let n=1;
  while(indice.has(s.pai)&&n<=indice.size){s=indice.get(s.pai);n++;}
  return n;
}
export function recortarLinhas(setores,campos,ocultas=[]){
  const ids=new Set(setores.map(s=>s.id)), fora=new Set(ocultas);
  return setores.map(s=>{
    const mostra=(tipo,destinoId)=>campos[tipo]&&ids.has(destinoId)&&!fora.has(chaveLigacao({tipo,origemId:s.id,destinoId}));
    return {...s,pai:mostra('principal',s.pai)?s.pai:'',
      vinculos:(s.vinculos||[]).filter(v=>mostra(v.tipo,v.destinoId)).map(v=>({
        tipo:v.tipo,destinoId:v.destinoId,...(campos.rotulos&&v.descricao?{descricao:v.descricao}:{})
      }))};
  });
}
// Não enviar o cadastro bruto à apresentação. Os campos omitidos também
// ficam ausentes de textos acessíveis, da busca e das exportações.
export function projetarVisao(setores,visao,chaves=new Map(),ampliar=visao.expandido){
  const c=visao.campos;
  const indice=new Map(setores.map(s=>[s.id,s]));
  const recorte=setores.filter(s=>!visao.ocultos.includes(s.id)&&(!visao.nivel||profundidade(s,indice)<=visao.nivel));
  const vistos=new Set();
  const lista=recorte.map(s=>{
    const chefes=idsLideres(s);
    const equipes=(s.equipes||[]).filter(g=>!visao.equipes.includes(chaveEquipe(s,g)));
    const ignorar=new Set((s.equipes||[]).filter(g=>!equipes.includes(g)).flatMap(g=>g.membros));
    const pessoas=s.equipe.filter(p=>{
      if(vistos.has(p.id)||ignorar.has(p.id)||visao.pessoas.includes(chaves.get(p.id)))return false;
      if(visao.pessoas.length&&!chaves.has(p.id))return false;
      if(chefes.includes(p.id)?!c.lideres:!c.pessoas)return false;
      vistos.add(p.id);return true;
    });
    const efetivo=pessoas.length, parcialVisao=efetivo!==s.equipe.length;
    const resumido=!ampliar&&visao.recolhidos.includes(s.id);
    const equipe=resumido?[]:pessoas.map(p=>({
      id:p.id,rhId:p.rhId,nome:c.nomes?p.nome:'',cargo:c.cargos?p.cargo:'',foto:c.fotos?p.foto:'',
      skills:c.pessoas&&c.cargos?p.skills||[]:[],setorId:s.id,
      ...(c.sugestoes?{origemRH:p.origemRH,setorBase:p.setorBase}:{}),
      ...(c.alertas?{ausente:p.ausente,semEmpresa:p.semEmpresa}:{}),
      ...(c.cobertura?{descoberto:p.descoberto,substitutos:(p.backups||[]).map(b=>b.id)}:{})
    }));
    const ids=new Set(equipe.map(p=>p.id));
    const titulo=c.lotacao?s.alvo:0;
    return {
      id:s.id,nome:s.nome,pai:s.pai,area:s.area,ativo:true,skills:c.cargos?s.skills||[]:[],campos:c,
      vinculos:s.vinculos,posicao:visao.posicoes[s.id]||s.posicao,
      cor:c.alertas?s.cor:'cinza',cap:{sugerir:c.alertas&&s.cap?.sugerir},
      vagas:c.vagas?(s.vagas||[]).map(v=>({quantidade:v.quantidade})):[],
      alvo:titulo,efetivo,faltam:c.vagas&&c.lotacao?Math.max(0,titulo-s.equipe.length):0,equipe,parcialVisao,resumido,expandido:ampliar,
      ...camposLideranca(chefes.filter(id=>ids.has(id))),
      gerentes:(s.gerentes||[]).filter(id=>ids.has(id)),
      descobertos:c.cobertura?equipe.filter(p=>p.descoberto):[],
      equipes:c.equipes&&!resumido?equipes.map(g=>({id:g.id,nome:g.nome,membros:g.membros.filter(id=>ids.has(id))})):[],
    };
  });
  return recortarLinhas(lista,c,visao.ligacoes);
}

export function validarPreferencia(obj){
  const v=padraoVisao();
  if(!obj||typeof obj!=='object'||!obj.campos)throw Error('Visão inválida.');
  for(const k of Object.keys(v.campos))v.campos[k]=obj.campos[k]===true;
  for(const k of ['ocultos','pessoas','equipes','ligacoes','recolhidos']){
    if(!Array.isArray(obj[k])||!obj[k].every(x=>typeof x==='string'))throw Error('Filtro inválido.');
    v[k]=[...new Set(obj[k])];
  }
  v.modelo=Object.hasOwn(modelos,obj.modelo)?obj.modelo:'Personalizado';
  v.modo=['arvore','livre'].includes(obj.modo)?obj.modo:'auto';
  v.filtro=['vermelho','verde','amarelo','cinza','postos','vazio','proposta'].includes(obj.filtro)?obj.filtro:'';
  v.zoom=Number.isFinite(obj.zoom)?Math.max(.1,Math.min(2.5,obj.zoom)):1;
  v.nivel=Number.isSafeInteger(obj.nivel)&&obj.nivel>0?obj.nivel:0;
  v.expandido=!!obj.expandido;
  v.lista=!!obj.lista;
  const ponto=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y);
  if(v.expandido && ponto(obj.retorno?.enquadramento)){
    const {x,y}=obj.retorno.enquadramento;
    v.retorno={zoom:Number.isFinite(obj.retorno.zoom)?Math.max(.1,Math.min(2.5,obj.retorno.zoom)):1,
      lista:!!obj.retorno.lista,modo:['livre','arvore'].includes(obj.retorno.modo)?obj.retorno.modo:'auto',enquadramento:{x,y}};
  }
  if(ponto(obj.enquadramento))v.enquadramento={x:obj.enquadramento.x,y:obj.enquadramento.y};
  v.posicoes=Object.fromEntries(Object.entries(obj.posicoes||{}).filter(([,p])=>ponto(p)).map(([k,p])=>[k,{x:p.x,y:p.y}]));
  return v;
}

export function lerVisoes(chave,memoria){
  const bruto=memoria.getItem(chave);
  if(!bruto)return {padrao:'',itens:[]};
  const dados=JSON.parse(bruto);
  return {padrao:dados.padrao||'',itens:dados.itens.map(i=>({id:i.id,nome:i.nome,visao:validarPreferencia(i.visao)}))};
}
export function gravarVisoes(chave,banco,anterior,memoria){
  if(JSON.stringify(lerVisoes(chave,memoria))!==JSON.stringify(anterior))throw Error('Outra aba alterou suas visões. Recarregue a página para conferir antes de salvar.');
  const seguro={padrao:banco.padrao,itens:banco.itens.map(({id,nome,visao})=>({id,nome,visao:validarPreferencia(visao)}))};
  memoria.setItem(chave,JSON.stringify(seguro));
  const salvo=lerVisoes(chave,memoria);
  if(JSON.stringify(salvo)!==JSON.stringify(seguro))throw Error('O navegador não confirmou a gravação desta visão.');
  return salvo;
}
