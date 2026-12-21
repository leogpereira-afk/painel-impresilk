import {useEffect,useState} from 'react';
import {API} from '../lib/api.js';
import {comCracha,getToken} from '../lib/sessao.js';
import {leituraComPrazo} from '../services/leituraComPrazo.js';

const idValido=id=>/^\d{1,24}$/.test(id)||(import.meta.env.MODE==='review'&&/^rec-/.test(id));
async function solicitar(campos,signal){
  const r=await comCracha(API+'/painel-config',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action:'observacoesCobranca',...campos}),signal});
  const dados=await r.json();
  if(!r.ok||!dados.ok||!Array.isArray(dados.itens)){
    const mensagem=r.status===403?'Sem acesso a este título. Confira sua carteira.':
      r.status===409?'O título ou a anotação mudou. Atualize a carteira.':'';
    throw Object.assign(new Error('Falha ao acessar as observações.'),{mensagem});
  }
  return dados;
}

async function consultar(atual,signal){
  const ids=atual.vencidos.grupos.flatMap(g=>g.linhas.map(l=>l.id)).filter(idValido);
  const mapa=new Map();
  for(let i=0;i<ids.length;i+=250){
    const titulos=ids.slice(i,i+250);
    const {itens,disponiveis}=await solicitar({titulos},signal);
    for(const id of disponiveis)if(titulos.includes(id))mapa.set(id,[]);
    for(const nota of itens)mapa.get(nota.titulo)?.push(nota);
  }
  for(const lista of mapa.values())lista.sort((a,b)=>Date.parse(b.em)-Date.parse(a.em));
  return mapa;
}

// Fora do relatório e de seus PDFs. Só a carteira corrente pode exibir o histórico.
export function useObservacoesCobranca(atual){
  const sessao=getToken();
  const [estado,guardar]=useState(null);
  const [rodada,tentar]=useState(0);
  const [aberto,abrir]=useState(null);
  useEffect(()=>{
    if(!atual)return;
    const controle=new AbortController();
    const concluir=resultado=>{
      if(!controle.signal.aborted&&sessao===getToken())guardar({atual,sessao,rodada,...resultado});
    };
    leituraComPrazo(signal=>consultar(atual,signal),{signal:controle.signal})
      .then(mapa=>concluir({mapa})).catch(()=>concluir({erro:true}));
    return ()=>controle.abort();
  },[atual,sessao,rodada]);
  const fonte=atual&&estado?.atual===atual&&estado.sessao===sessao&&estado.rodada===rodada?estado:null;
  const notas=fonte?.mapa;
  const linha=aberto&&aberto.sessao===sessao?aberto.linha:null;
  const l=linha&&atual?.vencidos.grupos.flatMap(g=>g.linhas).find(x=>x.id===linha.id);
  const valida=l&&l.cliente===linha.cliente&&l.centavos===linha.centavos&&l.data===linha.data&&notas?.has(l.id);
  async function salvar(id,texto){
    if(!valida||getToken()!==sessao)throw new Error('Carteira indisponível.');
    const nova={titulo:l.id,id,texto,cliente:l.cliente,vencimento:l.data,centavos:l.centavos};
    const {itens:[nota]}=await solicitar({nova});
    if(getToken()!==sessao||nota?.titulo!==l.id||nota.id!==id||nota.texto!==texto||!nota.autor||!Date.parse(nota.em))
      throw new Error('Envio sem confirmação.');
    guardar(anterior=>{
      if(anterior!==fonte)return anterior;
      const mapa=new Map(notas);
      mapa.set(l.id,[nota,...mapa.get(l.id).filter(n=>n.id!==id)]);
      return {...anterior,mapa};
    });
    abrir(anterior=>anterior===aberto?null:anterior);
  }
  return {notas,erro:fonte?.erro,repetir:()=>tentar(n=>n+1),
    anotar:linha=>abrir({linha,sessao}),fechar:()=>abrir(null),linha,valida,salvar};
}
