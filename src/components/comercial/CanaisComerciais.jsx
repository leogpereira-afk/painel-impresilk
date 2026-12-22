import {lazy,Suspense,useState} from 'react';
import {Link} from 'react-router-dom';
import {ArrowUpRight,Factory,Network,ReceiptText,Mail,MessageCircle} from 'lucide-react';
import {SECAO_COBRANCAS,SECAO_PCP} from '../../lib/calc/navegacao-comercial.js';
import Silk from '../Silk.jsx';

const MapasMentais=lazy(()=>import('./mapas/MapasMentais.jsx'));

export default function CanaisComerciais({podeCobrancas,cobrancasAtivas,pcpAtivo,emailAtivo,rascunho,usuario,retomar}) {
  const [abrir,setAbrir]=useState(false);
  const podeRetomar=rascunho&&(!emailAtivo||!!retomar);
  function abrirEmail(e){
    if(!emailAtivo||!podeRetomar||e.button!==0||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
    e.preventDefault();
    retomar();
  }
  return <section aria-label="Atendimento comercial" className="atend sem-impressao">
    <div className="atend-barra" data-cobrancas={podeCobrancas||undefined}>
      <div className="atend-marca"><Silk portrait decorative/><div><span>IMPRESILK</span><strong>Central Comercial</strong></div></div>
      <div className="atend-canais">
        {podeCobrancas&&<Link className="atend-canal atend-cobrancas" to={SECAO_COBRANCAS.caminho} aria-current={cobrancasAtivas?'page':undefined}>
          <ReceiptText size={19} aria-hidden="true"/><span>{SECAO_COBRANCAS.nome}</span>
        </Link>}
        <Link className="atend-canal atend-pcp" to={SECAO_PCP.caminho} aria-current={pcpAtivo?'page':undefined}>
          <Factory size={19} aria-hidden="true"/><span>{SECAO_PCP.nome}</span>
        </Link>
        <button type="button" className="atend-canal atend-mapas" aria-haspopup="dialog" onClick={()=>setAbrir(true)}><Network size={19} aria-hidden="true"/>Mapas Mentais</button>
        <a className="atend-canal atend-whatsapp" href="https://web.whatsapp.com/" target="_blank" rel="noopener noreferrer"
          title="Abrir WhatsApp Web em outra aba"><MessageCircle size={20} aria-hidden="true"/>WhatsApp Web<ArrowUpRight aria-hidden="true" size={14}/></a>
        <Link className="atend-canal atend-locaweb" to="/comercial/email" aria-label="Meu e-mail" aria-current={emailAtivo?'page':undefined}
          onClick={abrirEmail} title={podeRetomar?'Retomar rascunho':'Consultar sua caixa da Locaweb no Comercial'}><Mail size={19} aria-hidden="true"/>Meu e-mail{rascunho&&<span className="atend-rascunho" aria-hidden="true"/>}</Link>
      </div>
    </div>
    {abrir&&<Suspense fallback={<span role="status" className="sr-only">Abrindo mapas…</span>}>
      <MapasMentais usuario={usuario} fechar={()=>setAbrir(false)}/>
    </Suspense>}
  </section>;
}
