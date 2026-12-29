import {useState,useEffect,useRef} from 'react';
import {X, ExternalLink} from 'lucide-react';
import {comCracha} from '../lib/sessao.js';
import {API} from '../lib/api.js';
import {fontesOficiais,rotaMaps,mapaPino,mapaSede,sede} from '../lib/fabrica-mapa.mjs';

function Externo({link,children,destaque}) {
  const tema=destaque?'bg-teal-800 text-white hover:bg-teal-900':'bg-slate-100 text-slate-900 hover:bg-teal-50';
  return <a target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" href={link}
    className={'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold '+tema}>
    {children}<ExternalLink size={15} aria-hidden="true"/></a>;
}
function Fontes({apoio}) {
  return <div className="space-y-3">
    {apoio.tipo==='escola'&&<div className="rounded-xl bg-teal-50 p-4">
      <p className="mb-3">Consulte o procedimento e a versão atual na Escola Impresilk. A abertura depende do seu acesso.</p>
      <Externo destaque link={fontesOficiais[2][1]+'#/pop/'+apoio.alvo}>Abrir {apoio.alvo.toUpperCase()}</Externo>
    </div>}
    <h3 className="font-bold">Empresa e canais oficiais</h3>
    <div className="flex flex-wrap gap-2">{fontesOficiais.slice(0,5).map(([t,u])=><Externo key={t} link={u}>{t}</Externo>)}</div>
    <h3 className="font-bold">Montes Claros e percursos</h3>
    <p className="text-sm">O endereço e o ponto da sede vêm da Impresilk. As imagens de drone são de novembro de 2022. A malha viária e os trajetos para carro são referências para treinamento. O Google Maps recalcula a rota ao abrir.</p>
    <div className="flex flex-wrap gap-2">{fontesOficiais.slice(5).map(([t,u])=><Externo key={t} link={u}>{t}</Externo>)}</div>
  </div>;
}
function Rota({apoio}) {
  const [destino,alterar]=useState(apoio.alvo);
  const [modo,direcao]=useState(apoio.tipo==='sede'?'chegar':'ida');
  const [parada,incluir]=useState('');
  const [meio,escolher]=useState('driving');
  const url=rotaMaps(modo,destino,parada,meio);
  const campo='mt-1 block w-full rounded-xl border border-slate-300 bg-white p-2.5 text-base font-normal';
  return <div className="space-y-3">
    <p className="text-sm"><b>Impresilk</b> · {sede}</p>
    <iframe title="Localização da sede da Impresilk" src={mapaSede} referrerPolicy="no-referrer" loading="lazy" className="h-48 w-full rounded-xl border-0"/>
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="text-sm font-semibold">Sentido<select value={modo} onChange={e=>direcao(e.target.value)} className={campo}>
        <option value="ida">Sair da Impresilk</option><option value="volta">Voltar à Impresilk</option><option value="chegar">Daqui até a sede</option></select></label>
      <label className="text-sm font-semibold">Deslocamento<select value={meio} onChange={e=>escolher(e.target.value)} className={campo}>
        <option value="driving">Carro</option><option value="walking">A pé</option><option value="bicycling">Bicicleta</option><option value="transit">Transporte público</option></select></label>
    </div>
    {modo!=='chegar'&&<label className="block text-sm font-semibold">{modo==='ida'?'Destino':'Origem'}
      <input autoComplete="off" maxLength={200} placeholder="Rua, número, bairro e cidade" value={destino} onChange={e=>alterar(e.target.value)} className={campo}/></label>}
    {modo!=='chegar'&&meio==='driving'&&<details>
      <summary className="cursor-pointer text-sm font-semibold">Parada opcional{parada.trim()?' · incluída':''}</summary>
      <input autoComplete="off" aria-label="Endereço da parada" maxLength={200} placeholder="Um segundo endereço" value={parada} onChange={e=>incluir(e.target.value)} className={campo}/>
    </details>}
    <p className="text-xs leading-relaxed text-slate-600">Os endereços digitados só seguem ao Google ao abrir a rota. Nada é gravado na O.S. Confirme o acesso e as restrições locais antes de programar o caminhão.</p>
    <div className="flex flex-wrap gap-2">{url?<Externo link={url} destaque>Abrir rota no Google Maps</Externo>:<p className="text-sm">Informe o endereço para abrir a rota.</p>}
      <Externo link={mapaPino}>Ver sede no mapa</Externo></div>
  </div>;
}
function situacao(d) {
  const registros=[[d.vencido,'vencido'],[d.proximo,'a vencer'],[d.valido,'válido'],[d.indefinido,'sem validade informada']];
  const partes=registros.filter(([n])=>n>0).map(([n,t])=>n+' '+(n>1&&['válido','vencido'].includes(t)?t+'s':t));
  if(!partes.length)return 'Sem registro nesta categoria. Conferir com o RH.';
  if(d.agendado)partes.push('agendamento registrado');
  return partes.join(' · ');
}
function Ficha({apoio}) {
  const [dados,receber]=useState(null);
  useEffect(()=>{
    const ctrl=new AbortController();
    const limite=setTimeout(()=>ctrl.abort(),17000);
    let atual=true;
    comCracha(API+'/painel-fabrica-3d',{cache:'no-store',signal:ctrl.signal,headers:{'x-ficha-rh':apoio.chave}})
      .then(r=>{if(r.ok&&r.headers.get('content-type')?.includes('application/json'))return r.json();throw Error();})
      .then(d=>{if(!Array.isArray(d?.exames))throw Error();if(atual)receber(d);})
      .catch(()=>{if(atual)receber(false);}).finally(()=>clearTimeout(limite));
    return ()=>{atual=false;clearTimeout(limite);ctrl.abort();};
  },[apoio.chave]);
  return <div className="space-y-3">
    <div className="rounded-xl bg-slate-50 p-4">
      <p className="text-lg font-bold">{apoio.nome}</p><p>{apoio.setor}</p>
    </div>
    {dados===null?<p role="status">Consultando o RH…</p>:!dados?<p role="status">Ficha indisponível. Confira a conexão e a permissão de administração no RH.</p>:<>
      <p className="text-lg font-semibold">{Number.isInteger(dados.idade)?dados.idade+' anos':'Idade não informada'}</p>
      {dados.direcao?<p>A Direção fica fora do acompanhamento de exames do RH.</p>:<>
        <p className="text-sm font-semibold">Documentos ocupacionais · {dados.hoje?.split('-').reverse().join('/')}</p>
        {dados.exames.map(d=><div className={'rounded-xl border p-3 '+(d.vencido||d.proximo||d.indefinido||!d.valido?'border-amber-300 bg-amber-50':'border-teal-200 bg-teal-50')} key={d.categoria}>
          <b>{d.categoria}</b><p>{situacao(d)}</p></div>)}
        <p className="text-xs leading-relaxed text-slate-600">Alerta em até 60 dias. Inclui registros antigos, mesmo quando há renovação. Ausência de documento não comprova falta de exame. O RH confirma cada pendência.</p>
      </>}
    </>}
    <div className="flex flex-wrap gap-2"><Externo link={fontesOficiais[4][1]}>Conferir no RH</Externo><Externo link={fontesOficiais[3][1]}>Organograma</Externo></div>
    <p className="text-xs text-slate-600">Uso restrito. A ficha fecha ao trocar de aba e após um minuto.</p>
  </div>;
}
export default function FabricaApoio({apoio,fechar}) {
  const caixa=useRef(null);
  const privado=apoio.tipo==='perfil';
  const ensino=apoio.tipo==='ensino';
  const fontes=apoio.tipo==='fontes'||apoio.tipo==='escola';
  useEffect(()=>{
    const el=caixa.current;
    el.showModal();
    const ocultar=()=>{if(document.hidden&&privado)fechar();};
    const timer=privado?setTimeout(fechar,60000):null;
    document.addEventListener('visibilitychange',ocultar);
    if(privado)window.addEventListener('pagehide',fechar);
    return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',ocultar);window.removeEventListener('pagehide',fechar);el.close();};
  },[privado,fechar]);
  return <dialog ref={caixa} aria-labelledby="fabrica-apoio" onCancel={e=>{e.preventDefault();fechar();}}
    onClick={e=>{if(e.target===e.currentTarget)fechar();}}
    className="fixed inset-0 m-auto max-h-[93dvh] w-[min(95vw,580px)] rounded-2xl border bg-white p-0 text-slate-800 shadow-xl backdrop:bg-slate-950/55">
    <section className="space-y-3 p-4 sm:p-6">
      <header className="flex items-center justify-between"><h2 className="text-lg font-bold" id="fabrica-apoio">{ensino?'Escola Impresilk':privado?'RH · Consulta individual':fontes?'Impresilk · Referências':'Planejar no Google Maps'}</h2>
        <button type="button" aria-label="Fechar e voltar à fábrica" onClick={fechar} className="rounded-xl bg-slate-100 p-3"><X aria-hidden="true" size={17}/></button>
      </header>
      {ensino?<div className="space-y-4">
        <p className="font-semibold">{apoio.nome}</p>
        <p className="text-sm leading-relaxed">{apoio.fabricante
          ? 'Referência externa do fabricante. Confira o modelo e a versão com o instrutor. Volte a esta aba para continuar o exercício.'
          : apoio.drive
          ? 'Abra o documento com sua conta autorizada do Drive. Para continuar o treino, volte a esta aba.'
          : 'Use seu crachá pessoal na Escola. Lá você confere as atividades liberadas e o histórico oficial. Para continuar o treino, volte a esta aba.'}</p>
        <div className="flex flex-wrap gap-2">
          <a href={apoio.link} rel="noopener noreferrer" target="_blank" referrerPolicy="no-referrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal-800 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-900"
            onClick={()=>setTimeout(fechar,0)}>
            Abrir em nova aba <ExternalLink size={16} aria-hidden="true"/>
          </a>
          <button type="button" onClick={fechar} className="min-h-11 rounded-xl bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-200">Voltar à Fábrica</button>
        </div>
      </div>:privado?<Ficha apoio={apoio}/>:fontes?<Fontes apoio={apoio}/>:<Rota apoio={apoio}/>}
    </section>
  </dialog>;
}
