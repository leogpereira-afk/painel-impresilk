import {useState} from 'react';
import {Plus, Trash2} from 'lucide-react';

const dias=['Segunda','Terça','Quarta','Quinta','Sexta'];
const vazio=()=>({role:'', agenda:'Marque os compromissos com horário e responsável.', system:'Registre o andamento no sistema da área.', pic:0, rows:[['07h30–08h00',Array(5).fill('Conferir a agenda e definir a prioridade do dia.')]]});
const parseTempo=faixa=>faixa.split('–').map(h=>h.replace('h',':'));
const serializa=horas=>horas.map(h=>h.replace(':','h')).join('–');
export default function EditorDiario({pessoa,cadastros,perfis,busy,salvar,cancelar}) {
  const [nome,setNome]=useState(pessoa?.nome||''), [rhId,setRh]=useState(pessoa?.rhId||'');
  const [setor,setSetor]=useState(pessoa?.setorManual||'');
  const [rotina,setRotina]=useState(()=>structuredClone(pessoa?.rotina||vazio()));
  const [dia,setDia]=useState(0),[erro,setErro]=useState('');
  const mudar=(chave,valor)=>setRotina(r=>({...r,[chave]:valor}));
  function linha(idx,fn){setRotina(r=>({...r,rows:r.rows.map((row,i)=>idx===i?fn(row):row)}));}
  function novoHorario(){
    const fim=parseTempo(rotina.rows.at(-1)?.[0]||'07h00–07h30')[1];
    const [h,m]=fim.split(':').map(Number),total=Math.min(1439,h*60+m+30);
    const proximo=[Math.floor(total/60),total%60].map(x=>String(x).padStart(2,'0')).join(':');
    mudar('rows',[...rotina.rows,[serializa([fim,proximo]),Array(5).fill('')]]);
  }
  function escolher(v){
    setRh(v);const ficha=cadastros.find(c=>c.id===v);
    if(ficha && !pessoa){setNome(ficha.nome);if(ficha.funcao)mudar('role',ficha.funcao);}
  }
  async function enviar(e){
    e.preventDefault();setErro('');
    const rows=[...rotina.rows].sort((a,b)=>a[0].localeCompare(b[0]));
    let fim='00:00';
    for(const [faixa] of rows){const [a,b]=parseTempo(faixa);if(!a||!b||a<fim||a>=b){setErro('Revise os horários. As faixas precisam ter início, fim e não podem se sobrepor.');return;}fim=b;}
    try{await salvar({id:pessoa?.id||null,rhId:rhId||null,nome:nome.trim(),setor:setor.trim(),rotina:{...rotina,rows}});}catch(e){setErro(e.message);}
  }
  return <form className="db-editor" onSubmit={enviar}><fieldset disabled={busy}>
    <div className="db-section-head"><h2>{pessoa?'Editar rotina':'Adicionar pessoa'}</h2></div>
    <div className="db-fields"><label>Vínculo de acesso no RH<select value={rhId} disabled={!!pessoa?.rhId} onChange={e=>escolher(e.target.value)}>
      <option value="">Rascunho da direção</option>
      {pessoa?.rhId && !cadastros.some(x=>x.id===pessoa.rhId) && <option value={pessoa.rhId}>{pessoa.nome}</option>}
      {cadastros.filter(c=>!perfis.some(p=>p.rhId===c.id&&p.id!==pessoa?.id)).map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
    <label>Nome no painel<input required maxLength={130} value={nome} onChange={e=>setNome(e.target.value)}/></label>
    <label>Setor no diário<input list="db-setores-disponiveis" maxLength={100} placeholder={pessoa?.setor||'Usar setor do RH ou da função'} value={setor} onChange={e=>setSetor(e.target.value)}/>
      <datalist id="db-setores-disponiveis">{[...new Set(perfis.map(p=>p.setor).filter(s=>s&&s!=='Setor a definir'))].map(s=><option key={s} value={s}/>)}</datalist></label>
    <label>Área ou função<input required maxLength={180} value={rotina.role} onChange={e=>mudar('role',e.target.value)}/></label>
    <label>Cena do Silk<select value={rotina.pic} onChange={e=>mudar('pic',Number(e.target.value))}>{['Planejamento','Produção','Almoxarifado'].map((x,i)=><option key={x} value={i}>{x}</option>)}</select></label>
    <label>O que entra na agenda<textarea required maxLength={600} value={rotina.agenda} onChange={e=>mudar('agenda',e.target.value)}/></label>
    <label>O que entra no sistema<textarea required maxLength={600} value={rotina.system} onChange={e=>mudar('system',e.target.value)}/></label></div>
    <h3>Horários da semana</h3><p>As faixas de horário valem para os cinco dias. Escolha o dia para editar suas atividades.</p>
    <div className="db-tabs">{dias.map((d,i)=><button type="button" key={d} aria-pressed={dia===i} onClick={()=>setDia(i)}>{d}</button>)}</div>
    {rotina.rows.map(([faixa,ativ],i)=><div className="db-row" key={i}>
      {parseTempo(faixa).map((h,k)=><label key={k}>{k?'Fim':'Início'}<input required type="time" aria-label={(k?'Fim':'Início')+' da faixa '+(i+1)} value={h} onChange={e=>linha(i,([f,a])=>[serializa(parseTempo(f).map((t,j)=>j===k?e.target.value:t)),a])}/></label>)}
      <label>{dias[dia]}<textarea maxLength={400} value={ativ[dia]} onChange={e=>linha(i,([f,a])=>[f,a.map((t,j)=>j===dia?e.target.value:t)])}/></label>
      <button type="button" className="db-remove" aria-label={'Remover faixa '+(i+1)} disabled={rotina.rows.length===1} onClick={()=>mudar('rows',rotina.rows.filter((_,j)=>j!==i))}><Trash2 size={17}/></button></div>)}
    <button type="button" disabled={rotina.rows.length>=24} onClick={novoHorario}><Plus size={15}/> Horário</button>
    {erro&&<p role="alert">{erro}</p>}
    <div className="db-actions"><button className="db-primary" type="submit">Salvar rotina</button><button type="button" onClick={cancelar}>Cancelar</button></div>
  </fieldset></form>;
}
