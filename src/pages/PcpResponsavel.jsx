import {useEffect,useId,useState} from 'react';
import {Check,UserRound,X} from 'lucide-react';
import {motivoValido} from '../../supabase/functions/painel-pcp-comercial/retrabalho.mjs';
import {momentoPcp} from '../lib/pcp-comercial.js';

const funcao=p=>[p.area,p.cargo].filter(Boolean).join(' · ');
const rotulo=p=>p?.id?p.nome+' · Ficha '+p.id:'Em apuração';

// O valor inicial indefinido exige uma decisão. Somente a escolha explícita
// de "Em apuração" envia null. A chave identifica a ficha, inclusive de homônimos.
export function CampoResponsavel({consultar,aoErroSessao,escolha,selecionar,salvando,anterior}){
  const [pessoas,guardar]=useState(null);
  const [erro,falhou]=useState(false);
  const [rodada,repetir]=useState(0);
  const id=useId();
  useEffect(()=>{
    const ctrl=new AbortController();
    falhou(false);
    consultar({action:'pessoas'},ctrl.signal).then(d=>{
      if(ctrl.signal.aborted)return;
      if(!Array.isArray(d?.pessoas))throw Error('Consulta incompleta.');
      guardar(d.pessoas);
    }).catch(e=>{
      if(ctrl.signal.aborted)return;
      if(e?.status===401||e?.status===403)aoErroSessao(e);
      else falhou(true);
    });
    return ()=>ctrl.abort();
  },[consultar,aoErroSessao,rodada]);
  const valor=escolha===undefined?'':escolha===null?'apuracao':'rh:'+escolha.id;
  return <div className="pcr-escolha">
    <label>Responsável pela falha
      <select required aria-label="Responsável pela falha" aria-describedby={id} disabled={salvando} value={valor} onChange={e=>{
        const v=e.target.value;
        selecionar(v==='apuracao'?null:pessoas?.find(p=>'rh:'+p.id===v));
      }}>
        <option value="">Selecione a ficha do RH ou Em apuração</option>
        <option value="apuracao" disabled={anterior===null}>Em apuração</option>
        {pessoas?.map(p=><option key={p.id} value={'rh:'+p.id} disabled={anterior===p.id}>
          {[p.nome,funcao(p),'Ficha '+p.id].filter(Boolean).join(' · ')}
        </option>)}
      </select>
    </label>
    <small id={id} role="status">{escolha?<><b>{escolha.nome}</b> · {[funcao(escolha),'Ficha RH '+escolha.id].filter(Boolean).join(' · ')}</>:
      escolha===null?'A ocorrência fica sem atribuição até a gestão identificar a pessoa.':
      !pessoas&&!erro?'Consultando fichas ativas…':pessoas?.length===0?'Nenhuma ficha ativa disponível.':
        anterior===null?'Escolha a pessoa identificada na apuração.':
          'Se a responsabilidade ainda não foi confirmada, escolha Em apuração.'}</small>
    {erro&&<div role="alert">Não foi possível consultar o RH. <button type="button" disabled={salvando}
      onClick={()=>repetir(n=>n+1)}>Tentar novamente</button></div>}
  </div>;
}

function EditarResponsavel({movimento,consultar,aoErroSessao,salvando,aoConfirmar,fechar}){
  const [escolha,selecionar]=useState();
  const [texto,escrever]=useState('');
  const [erro,falhou]=useState('');
  const [pendente,enviar]=useState(false);
  const anterior=movimento.responsavel?.id??null;
  const responsavelId=escolha?.id??null;
  const ocupado=salvando||pendente;
  const valido=escolha!==undefined&&anterior!==responsavelId&&motivoValido(texto);
  async function confirmar(e){
    e.preventDefault();
    if(ocupado||!valido)return;
    falhou('');
    enviar(true);
    try{
      await aoConfirmar({eventoId:movimento.eventoId,responsavelId,justificativa:texto.trim()});
      fechar();
    }catch(e){
      if(e?.status===401||e?.status===403)aoErroSessao(e);
      else falhou(e?.status===409?'A O.S. mudou. Confira o histórico atualizado antes de tentar novamente.':
        'Não foi possível confirmar a atribuição. Confira o histórico e a ficha escolhida.');
    }finally{enviar(false);}
  }
  return <form className="pcr-editar" onSubmit={confirmar} aria-busy={ocupado}>
    <CampoResponsavel consultar={consultar} aoErroSessao={aoErroSessao} escolha={escolha} selecionar={selecionar}
      salvando={ocupado} anterior={anterior}/>
    <label>Justificativa
      <textarea required rows={2} maxLength={500} disabled={ocupado} value={texto} onChange={e=>escrever(e.target.value)}
        placeholder="O que foi conferido para alterar a atribuição?"/>
    </label>
    {erro&&<p role="alert">{erro}</p>}
    <div className="pc-editor">
      <button type="button" disabled={ocupado} onClick={fechar}>Cancelar</button>
      <button type="submit" disabled={ocupado||!valido}>{ocupado?'Salvando…':'Salvar atribuição'}</button>
    </div>
  </form>;
}

export function AtribuirResponsavel(props){
  const {movimento:m,salvando}=props;
  const [aberto,abrir]=useState(false);
  if(!m.eventoId||m.desfeita||m.desfaz)return null;
  return <div className="pcr-atribuicao">
    {m.atribuicoes?.length>0&&<details>
      <summary>Histórico de atribuições ({m.atribuicoes.length})</summary>
      {m.atribuicoes.map((item,i)=><div key={item.em+'-'+i}>
        <b>{rotulo(item.anterior)} → {rotulo(item.responsavel)}</b>
        <p>{item.justificativa}</p><small>{item.autor} · {momentoPcp(item.em)}</small>
      </div>)}
    </details>}
    {aberto?<EditarResponsavel key={m.eventoId+'-'+(m.responsavel?.id||'')} {...props} fechar={()=>abrir(false)}/>:
      <button type="button" disabled={salvando} onClick={()=>abrir(true)}>
        <UserRound size={14} aria-hidden="true"/>{m.responsavel?'Corrigir responsável':'Identificar responsável'}
      </button>}
  </div>;
}

export function PessoasRetrabalho({resumo:r,selecionado,selecionar}){
  const ficha=r.pessoas.find(p=>p.id===selecionado);
  const ativo=selecionado!=='';
  return <section className="pc-sheet pcr-pessoas" aria-label="Retrabalhos por pessoa">
    <header>
      <h2>Retrabalhos por pessoa</h2>
      {ativo?<button type="button" onClick={()=>selecionar('')}>Ver todos<X size={14} aria-hidden="true"/></button>:
        <small>Selecione uma ficha para ver as ocorrências.</small>}
    </header>
    <div className="pcr-fichas">
      {r.pessoas.map(p=><button key={p.id} type="button" aria-pressed={p.id===selecionado}
        onClick={()=>selecionar(p.id===selecionado?'':p.id)}>
        <span>{p.nome}<small>{[funcao(p),'Ficha '+p.id].filter(Boolean).join(' · ')}</small></span><b>{p.total}</b>
      </button>)}
      {r.apuracao>0&&<button className="pcr-apuracao" type="button" aria-pressed={selecionado===null}
        onClick={()=>selecionar(selecionado===null?'':null)}>
        <span>Em apuração<small>Sem responsável confirmado</small></span><b>{r.apuracao}</b>
      </button>}
    </div>
    {!ativo&&!r.pessoas.length&&!r.apuracao&&<p>Nenhuma ocorrência neste recorte.</p>}
    {ativo&&<div className="pcr-ficha" role="status">
      {ficha?<><div>
        <strong><Check size={15} aria-hidden="true"/>Ficha de {ficha.nome}</strong>
        <small>{[funcao(ficha),'Ficha RH '+ficha.id].filter(Boolean).join(' · ')}</small>
      </div>
        <span><b>{r.reentradas}</b> {r.reentradas===1?'reentrada':'reentradas'} na mesma O.S.</span>
      </>:selecionado===null?<span>Em apuração · abra a O.S. na lista de motivos para consultar o histórico.</span>:
        <span>Esta ficha não tem ocorrências nos filtros atuais.</span>}
    </div>}
  </section>;
}
