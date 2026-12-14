import {Link} from 'react-router-dom';
import {ArrowUpRight,Mail,MessageCircle} from 'lucide-react';
import Silk from '../Silk.jsx';

export default function CanaisComerciais({emailAtivo,rascunho}) {
  return <section aria-label="Atendimento comercial" className="atend sem-impressao">
    <div className="atend-barra">
      <div className="atend-marca"><Silk portrait decorative/><div><span>IMPRESILK</span><strong>Central Comercial</strong></div></div>
      <div className="atend-canais">
        <a className="atend-canal atend-whatsapp" href="https://web.whatsapp.com/" target="_blank" rel="noopener noreferrer"
          title="Abrir WhatsApp Web em outra aba"><MessageCircle size={20} aria-hidden="true"/>WhatsApp Web<ArrowUpRight aria-hidden="true" size={14}/></a>
        <Link className="atend-canal atend-locaweb" to="/comercial/email" aria-label="Meu e-mail" aria-current={emailAtivo?'page':undefined}
          title={rascunho?'Retomar rascunho':'Consultar sua caixa da Locaweb no Comercial'}><Mail size={19} aria-hidden="true"/>Meu e-mail{rascunho&&<span className="atend-rascunho" aria-hidden="true"/>}</Link>
      </div>
    </div>
  </section>;
}
