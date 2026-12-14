import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Mail, MailPlus } from 'lucide-react';
import { podeAbrir } from '../lib/sessao.js';
import { acompanharAvisoEmail } from '../lib/calc/avisoEmail.js';
import { solicitarEmail } from '../services/emailComercial.js';
import './aviso-email.css';

export default function AvisoEmail({ sessao }) {
  const usuario = sessao?.usuario;
  const [aviso, exibir] = useState(null);
  useEffect(() => {
    if (!usuario) return;
    return acompanharAvisoEmail(
      signal => solicitarEmail(usuario, { action: 'aviso' }, signal),
      exibir,
    );
  }, [usuario]);

  const Icone = aviso?.nova ? MailPlus : Mail;
  const destino = podeAbrir('orcamentos', sessao) ? '/comercial/email' : '/meu-email';
  return (
    <div aria-live="polite" aria-atomic="true" className="sem-impressao">
      {aviso?.naoLidas === 0 && (
        <Link to={destino} className="aviso-email aviso-email--vazio">
          <Mail size={16} aria-hidden="true" /> Meu e-mail <ArrowRight size={14} aria-hidden="true" />
        </Link>
      )}
      {aviso?.naoLidas > 0 && (
        <Link to={destino} className="aviso-email" data-novo={aviso.nova}>
          <span className="aviso-email__icone"><Icone size={20} aria-hidden="true" /></span>
          <span className="aviso-email__texto">
            {aviso.nova && <strong>Chegou e-mail novo!</strong>}
            {aviso.naoLidas === 1 ? '1 e-mail não lido' : aviso.naoLidas.toLocaleString('pt-BR') + ' e-mails não lidos'}
          </span>
          <span className="aviso-email__acao">Abrir caixa <ArrowRight size={16} aria-hidden="true" /></span>
        </Link>
      )}
    </div>
  );
}
