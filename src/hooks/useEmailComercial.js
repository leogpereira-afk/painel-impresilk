import {createContext,useContext,useEffect,useRef,useState} from 'react';
import {solicitarEmail} from '../services/emailComercial.js';
import {corpoPedido} from '../lib/calc/organizarEmail.js';

export const EmailComercialContext=createContext(null);
export function useEmailComercial(){return useContext(EmailComercialContext);}

// Uma fila por rascunho. A próxima gravação usa o UID recebido da anterior.
export function useRascunhoEmail(usuario){
  const [rascunho,mostrar]=useState(null),[salvamento,status]=useState('');
  const atual=useRef(null);
  function sincronizar(reg=atual.current){
    if(!reg)return Promise.resolve();
    clearTimeout(reg.timer);
    if(!reg.alterado)return reg.fila;
    const dados=corpoPedido(reg.conteudo);
    reg.alterado=false;
    reg.fila=reg.fila.catch(()=>{}).then(async()=>{
      const r=await solicitarEmail(usuario,{action:'rascunho',...dados,...(reg.id?{id:reg.id}:{})});
      if(!r.id)throw Error('O servidor não confirmou o rascunho.');
      reg.id=r.id;
      if(reg===atual.current&&!reg.alterado)status(r.anteriorPreservado?'Salvo. A cópia anterior foi preservada.':'Rascunho salvo');
      return r.id;
    });
    reg.fila.catch(()=>{if(reg===atual.current)status('Falha ao salvar. Confira a conexão e edite para tentar de novo.');});
    return reg.fila;
  }
  function abrirRascunho(dados){
    const novo={para:'',cc:'',cco:'',assunto:'',texto:'',anexos:[],...dados};
    const reg={conteudo:novo,id:dados.id,fila:Promise.resolve(dados.id)};
    atual.current=reg;
    mostrar(novo);status(dados.id?'Rascunho salvo':'');
    if(!dados.id&&(dados.para||dados.texto||dados.assunto||dados.anexos?.length))alterarRascunho(novo);
  }
  function alterarRascunho(novo){
    const reg=atual.current;
    if(!reg)return;
    reg.conteudo=novo;reg.alterado=true;mostrar(novo);status('Salvando…');
    clearTimeout(reg.timer);
    reg.timer=setTimeout(()=>sincronizar(reg),750);
  }
  function fecharRascunho(){
    clearTimeout(atual.current?.timer);
    atual.current=null;mostrar(null);status('');
  }
  async function descartar(){
    const reg=atual.current;
    if(!reg)return;
    clearTimeout(reg.timer);
    await reg.fila.catch(()=>{});
    if(reg.id)await solicitarEmail(usuario,{action:'mover',pasta:'rascunhos',destino:'lixeira',id:reg.id});
    fecharRascunho();
  }
  useEffect(()=>{
    const avisar=e=>{
      if(atual.current&&(atual.current.alterado||salvamento.startsWith('Falha')||salvamento.startsWith('Salvando'))){e.preventDefault();e.returnValue=true;}
    };
    window.addEventListener('beforeunload',avisar);
    return ()=>window.removeEventListener('beforeunload',avisar);
  },[salvamento]);
  return {rascunho,salvamento,abrirRascunho,alterarRascunho,fecharRascunho,salvarRascunho:()=>sincronizar(),descartar};
}
