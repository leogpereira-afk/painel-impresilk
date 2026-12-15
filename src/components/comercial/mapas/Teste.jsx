import {ArrowLeft,ArrowRight,CheckCircle2,Network,RotateCcw,XCircle} from 'lucide-react';
import {pontuar} from './modelo.js';
import Silk from '../../Silk.jsx';

export default function Teste({questoes,estado,alterar,revisar}){
  const {indice:i,respostas}=estado;
  const q=questoes[i], total=questoes.length;
  const proxima=indice=>alterar({...estado,indice});
  const nota=pontuar(questoes,respostas);
  if(!q)return <article className="mm-teste mm-placar">
    <Silk portrait decorative/>
    <small>Teste concluído</small>
    <h2 aria-live="polite">{nota} de {total} {nota===1?'acerto':'acertos'}</h2>
    <p>{nota===total?'Você acertou todas as questões.':'Abra os mapas para revisar as decisões que precisam de atenção.'}</p>
    {questoes.map((item,n)=>item.correta!==respostas[n]&&<button key={n} className="mm-revisar" onClick={()=>revisar(item.mapa)}>
      <Network size={17}/>{n+1}. {item.pergunta}<ArrowRight size={18}/>
    </button>)}
    <button className="mm-primario" onClick={()=>alterar({indice:0,respostas:[]})}><RotateCcw size={16}/>Refazer teste</button>
  </article>;
  const marcada=respostas[i];
  const respondeu=marcada!==undefined;
  const acertou=marcada===q.correta;
  function responder(n){
    if(respondeu)return;
    const novas=respostas.slice();
    novas[i]=n;
    alterar({indice:i,respostas:novas});
  }
  return <article className="mm-teste">
    <small>Teste prático / Questão {i+1} de {total}</small>
    <h2 aria-live="polite">{q.pergunta}</h2>
    <p>Escolha uma resposta. O resultado fica só nesta apresentação.</p>
    <div className="mm-respostas">
      {q.opcoes.map((texto,n)=><button key={n} onClick={()=>responder(n)} disabled={respondeu}
        aria-pressed={n===marcada} className={respondeu?(n===q.correta?'mm-certa':n===marcada?'mm-errada':''):''}>
        <span>{String.fromCharCode(65+n)}</span>{texto}
        {respondeu&&(n===q.correta?<CheckCircle2 size={20}/>:n===marcada?<XCircle size={20}/>:null)}
      </button>)}
    </div>
    {respondeu&&<div className="mm-retorno" role="status">
      <strong>{acertou?'Resposta correta.':'A resposta correta é '+String.fromCharCode(65+q.correta)+'.'}</strong> {q.explicacao}
      <button onClick={()=>revisar(q.mapa)}><Network size={16}/>Revisar no mapa {q.mapa}</button>
    </div>}
    <div className="mm-passo">
      <button onClick={()=>proxima(i-1)} disabled={!i}><ArrowLeft size={16}/>Anterior</button>
      <button className="mm-primario" disabled={!respondeu} onClick={()=>proxima(i+1)}>{i+1===total?'Ver resultado':'Próxima questão'}<ArrowRight size={16}/></button>
    </div>
  </article>;
}
