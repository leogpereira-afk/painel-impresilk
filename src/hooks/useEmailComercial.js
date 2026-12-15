import {createContext,useContext,useEffect,useRef,useState} from 'react';
import {solicitarEmail} from '../services/emailComercial.js';
import {corpoPedido} from '../lib/calc/organizarEmail.js';
import {mesmaEdicao} from '../lib/calc/revisaoRascunho.js';
import {useProtegerEdicao} from './useProtegerEdicao.js';

export const EmailComercialContext=createContext(null);
export function useEmailComercial(){return useContext(EmailComercialContext);}

const conferir='Confira Rascunhos antes de tentar salvar novamente.';

// Uma fila por rascunho. A próxima gravação usa o UID recebido da anterior.
// Se o IMAP pode ter gravado sem devolver o UID, parar inclusive o que já
// estiver na fila. O texto e os arquivos ficam somente na sessão desta tela.
export function useRascunhoEmail(usuario){
  const [rascunho,mostrar]=useState(null),[salvamento,status]=useState('');
  const [pendencia,setPendencia]=useState(null);
  const atual=useRef(null);
  useProtegerEdicao(!!rascunho&&(!!pendencia||salvamento.startsWith('Falha')||salvamento.startsWith('Salvando')),
    'O rascunho ainda não foi confirmado. Sair e perder as alterações desta tela?',true);
  useEffect(()=>()=>{
    clearTimeout(atual.current?.timer);
    atual.current=null;
  },[]);

  function sincronizar(reg=atual.current){
    if(!reg)return Promise.resolve();
    clearTimeout(reg.timer);
    if(reg.pendente)return Promise.reject(Error(conferir));
    if(!reg.alterado)return reg.fila;
    const versao=reg.conteudo,dados=corpoPedido(versao);
    reg.alterado=false;
    reg.fila=reg.fila.catch(()=>{}).then(async()=>{
      if(reg!==atual.current||reg.pendente)throw Error(conferir);
      try{
        const r=await solicitarEmail(usuario,{action:'rascunho',...dados,...(reg.id?{id:reg.id}:{})});
        if(!r.id)throw Error('O servidor não confirmou o rascunho.');
        reg.id=r.id;
        if(reg===atual.current&&versao===reg.conteudo)status(r.anteriorPreservado?'Salvo. A cópia anterior foi preservada.':'Rascunho salvo');
        return r.id;
      }catch(e){
        if(reg!==atual.current)throw e;
        if(e.pedidoInvalido){
          if(versao===reg.conteudo)status('Falha ao salvar. '+e.message);
        }else{
          clearTimeout(reg.timer);
          reg.pendente={dados,id:reg.id};
          setPendencia(reg.pendente);status('Falha ao salvar');
        }
        throw e;
      }
    });
    return reg.fila;
  }
  function abrirRascunho(dados){
    const novo={para:'',cc:'',cco:'',assunto:'',texto:'',anexos:[],...dados};
    const reg={conteudo:novo,id:dados.id,fila:Promise.resolve(dados.id)};
    atual.current=reg;
    setPendencia(null);mostrar(novo);status(dados.id?'Rascunho salvo':'');
    if(!dados.id&&(dados.para||dados.texto||dados.assunto||dados.anexos?.length))alterarRascunho(novo);
  }
  function alterarRascunho(novo){
    const reg=atual.current;
    if(!reg)return;
    reg.conteudo=novo;reg.alterado=true;mostrar(novo);
    if(reg.pendente)return;
    status('Salvando…');
    clearTimeout(reg.timer);
    reg.timer=setTimeout(()=>sincronizar(reg).catch(()=>{}),750);
  }
  function retomarRascunho(falha,idVerificado,tentarAnterior=false){
    const reg=atual.current;
    if(!falha||reg?.pendente!==falha)return;
    reg.id=idVerificado||(tentarAnterior?falha.id:undefined);
    reg.fila=Promise.resolve(reg.id);
    reg.pendente=null;setPendencia(null);
    if(idVerificado&&mesmaEdicao(falha.dados,corpoPedido(reg.conteudo))){
      reg.alterado=false;status('Rascunho salvo');
      return;
    }
    reg.alterado=true;status('Salvando…');
    sincronizar(reg).catch(()=>{});
  }
  function fecharRascunho(){
    clearTimeout(atual.current?.timer);
    atual.current=null;mostrar(null);status('');setPendencia(null);
  }
  async function descartar(){
    const reg=atual.current;
    if(!reg)return;
    clearTimeout(reg.timer);
    await reg.fila.catch(()=>{});
    if(reg!==atual.current)return;
    if(!reg.pendente&&reg.id)await solicitarEmail(usuario,{action:'mover',pasta:'rascunhos',destino:'lixeira',id:reg.id});
    fecharRascunho();
  }
  return {rascunho,salvamento,abrirRascunho,alterarRascunho,fecharRascunho,salvarRascunho:()=>sincronizar(),
    descartar,pendenciaRascunho:pendencia,retomarRascunho};
}
