import {useState} from 'react';
import CaixaEmail from '../components/comercial/CaixaEmail.jsx';
import {EmailComercialContext,useRascunhoEmail} from '../hooks/useEmailComercial.js';

export default function MeuEmail({sessao}){
  if(!sessao?.usuario)return <p role="alert">Entre novamente no Painel para consultar seu e-mail.</p>;
  // A mesma chave da Central evita manter leitura ou rascunho após troca de perfil.
  const chave=JSON.stringify([sessao.usuario,sessao.master,sessao.vendedorId,sessao.permissoes||[]]);
  return <CaixaIndividual key={chave} sessao={sessao}/>;
}

function CaixaIndividual({sessao}){
  const editor=useRascunhoEmail(sessao.usuario);
  const [enviando,setEnviando]=useState(false);
  const [avisoEmail,setAvisoEmail]=useState('');
  return <EmailComercialContext.Provider value={{...editor,enviando,setEnviando,avisoEmail,setAvisoEmail}}>
    <CaixaEmail usuario={sessao.usuario} nomeUsuario={sessao.nome}/>
  </EmailComercialContext.Provider>;
}
