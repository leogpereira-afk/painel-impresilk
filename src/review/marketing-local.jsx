// Entrada exclusiva do arquivo de demonstração gerado por scripts/previa-marketing.mjs.
import {createRoot} from 'react-dom/client';
import {HashRouter,Link,useLocation} from 'react-router-dom';
import {AppProvider} from '../config/store.jsx';
import Marketing from '../pages/Marketing.jsx';
import '../index.css';
import './preview.css';

function Demonstracao(){
 const rota=useLocation();
 const papel=new URLSearchParams(location.search).get('papel')||'';
 function trocar(e){
   const url=new URL(location.href);
   if(e.target.value) url.searchParams.set('papel',e.target.value);
   else url.searchParams.delete('papel');
   url.hash='/marketing';
   location.href=url.href;
 }
 return <main className="mx-auto max-w-[1330px] px-3 pb-8 sm:px-6">
   <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs text-slate-600">
    <span><b className="text-slate-900">Impresilk · Prévia de janeiro de 2027</b> &nbsp; Dados fictícios. Ao recarregar ou trocar o perfil, as alterações são descartadas.</span>
    <label className="flex items-center gap-2">Simular perfil
    <select className="rounded-lg border border-slate-300 bg-white p-2" value={papel} onChange={trocar}>
      <option value="">Direção</option><option value="gestao">Gestão de marketing</option><option value="marketing">Equipe de marketing</option><option value="visualizacao">Somente leitura</option>
    </select></label>
   </div>
   {rota.pathname==='/marketing'?<Marketing/>:<div className="card p-5">Esta prévia isolada reúne as telas de Marketing. Os demais módulos ficam no Painel da empresa. <Link className="underline" to="/marketing">Voltar ao Marketing</Link></div>}
 </main>;
}
if(import.meta.env.MODE==='review'){
 if(!location.hash)location.hash='/marketing';
 createRoot(document.getElementById('root')).render(<HashRouter><AppProvider><Demonstracao/></AppProvider></HashRouter>);
}
