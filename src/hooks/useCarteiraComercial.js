import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {useFiltroCentral} from './useFiltroCentral.js';
import {useFontesCobranca} from './useFontesCobranca.js';
import {aoMudarSessao,getToken} from '../lib/sessao.js';
import {lerCobrancas} from '../services/cobrancas.js';
import {conciliarCobranca} from '../lib/calc/dinheiroParado.js';
import {filtrarCobranca,PESOS_SILK} from '../lib/calc/cobrancaSilk.js';
import {diaBrasilia,FILTROS_INICIAIS,montarVisao,opcoesVendedor} from '../lib/calc/resumoCarteira.js';
import {analisarCarteira} from '../lib/calc/analiseCarteira.js';
import {frescor} from '../lib/frescor.js';

export function useDiario(dados){
  const [leitura,setLeitura]=useState(null);
  const [falhou,falhar]=useState(false);
  const sequencia=useRef(0);
  const acesso=useRef(null);
  const sessao=getToken();
  const cancelar=useCallback(()=>{sequencia.current++;},[]);
  const revogar=useCallback((erro=false)=>{
    cancelar();
    acesso.current=null;
    setLeitura(null);
    falhar(erro);
  },[cancelar]);
  useEffect(()=>{
    const remover=aoMudarSessao(()=>revogar());
    return ()=>{remover();acesso.current=null;cancelar();};
  },[revogar,cancelar]);

  // Só uma leitura autorizada abre o diário. Uma gravação em trânsito
  // pertence à autorização com que começou, mesmo depois de novo login.
  const gravar=useCallback(async operacao=>{
    const inicio=acesso.current;
    if(!inicio||inicio.sessao!==getToken())return false;
    const vigente=()=>inicio===acesso.current&&inicio.sessao===getToken();
    try{
      const valor=await operacao();
      if(!vigente())return false;
      inicio.versao++;
      setLeitura({valor,sessao:inicio.sessao});
      falhar(false);
      return true;
    }catch(e){
      if(!vigente())return false;
      if(e.status===403||e.status===401)revogar(true);
      throw e;
    }
  },[revogar]);
  const ler=useCallback(()=>{
    if(!dados||sessao!==getToken())return;
    const id=++sequencia.current;
    const versao=acesso.current?.versao;
    const atual=()=>sequencia.current===id&&sessao===getToken();
    const controle=new AbortController();
    const prazo=setTimeout(()=>controle.abort(),20_000);
    lerCobrancas(controle.signal).then(valor=>{
      if(!atual()||versao!==acesso.current?.versao)return;
      if(!acesso.current||acesso.current.sessao!==sessao)acesso.current={sessao,versao:0};
      setLeitura({valor,sessao});
      falhar(false);
    }).catch(e=>{
      if(!atual())return;
      // Mesmo após salvar, uma negativa desta leitura prevalece.
      if(e.status===403||e.status===401)revogar(true);
      else if(versao===acesso.current?.versao)falhar(true);
    }).finally(()=>clearTimeout(prazo));
    return ()=>{clearTimeout(prazo);controle.abort();};
  },[dados,sessao,revogar]);
  useEffect(()=>{
    if(!dados){revogar();return;}
    const abortar=ler();
    return ()=>{cancelar();abortar?.();};
  },[ler,dados,revogar,cancelar]);
  const diario=dados&&leitura&&leitura.sessao===sessao?leitura.valor:null;
  return {diario,gravar,ler,falhou};
}

export function useCarteiraComercial(app){
  const {dados,frescorDe,carregando,recarregar,overridesRecebiveis,config,pronto,modoDemo,
    fontesNegadas=[],fontesQueFalharam=[],fontesDesatualizadas=[]}=app;
  const [filtros,filtrar]=useFiltroCentral('carteira:filtros',FILTROS_INICIAIS);
  const [pesos,ajustar]=useFiltroCentral('carteira:pesos',PESOS_SILK);
  const [periodo,trocarPeriodo]=useFiltroCentral('carteira:periodo','mes');
  const [agora,tick]=useState(Date.now);
  useEffect(()=>{
    const t=setInterval(()=>tick(Date.now()),60_000);
    return ()=>clearInterval(t);
  },[]);
  const hoje=diaBrasilia(new Date(agora));
  const corte=config.parametros?.dataCorteAtrasados||'';
  const atualizadoEm=frescorDe('contas-atrasadas');
  const ordensEm=frescorDe('produtos');
  const semVendedor=fontesNegadas.includes('ordens');
  const falhou=id=>fontesQueFalharam.includes(id)&&!fontesDesatualizadas.includes(id);
  const falhaOrdens=falhou('ordens');
  const falhaTitulos=falhou('recebiveis');
  const ok=!!(pronto&&dados&&!fontesNegadas.includes('recebiveis')&&!falhaTitulos);
  const habilitado=ok&&!semVendedor&&!falhaOrdens;
  const fontes=useFontesCobranca({habilitado,dados,recarregar,carregando,atualizadoEm,ordensEm});
  const historico=useDiario(ok?dados:null);
  const {resposta}=fontes;
  const pagosEm=resposta?.pagosEm;
  const antigo=!modoDemo&&[atualizadoEm,ordensEm,pagosEm].some(s=>frescor(s,agora)?.parado);
  const cobrancas=historico.diario;
  const base=useMemo(()=>ok?conciliarCobranca({
    recebiveis:dados.recebiveis,ordens:habilitado?dados.ordens:null,resposta,hoje,corte,
    atualizadoEm,ordensEm:habilitado?ordensEm:null,config,overrides:overridesRecebiveis,dsoHist:dados.dsoHist,
  }):null,[ok,dados,habilitado,resposta,hoje,corte,atualizadoEm,ordensEm,config,overridesRecebiveis]);
  const desatualizada=!!(antigo||fontes.desatualizada||fontesDesatualizadas.length||historico.falhou||base?.cobertura.divergencia);
  const vendedores=useMemo(()=>base?opcoesVendedor(base):[],[base]);
  const visao=useMemo(()=>base?montarVisao({
    filtrado:filtrarCobranca({base,cobrancas,hoje,corte,filtros,pesos,config}),
    filtros,cobertura:base.cobertura,hoje,corte,atualizadoEm,ordensEm:habilitado?ordensEm:null,pagosEm,
    diario:cobrancas!==null,desatualizada,simulacao:!!modoDemo,pesos,
  }):null,[base,cobrancas,hoje,corte,filtros,pesos,config,atualizadoEm,habilitado,ordensEm,pagosEm,desatualizada,modoDemo]);
  const analise=useMemo(()=>visao&&!visao.erro?analisarCarteira({visao,hoje,periodo}):null,[visao,hoje,periodo]);
  return {base,visao,analise,hoje,corte,atualizadoEm,semVendedor,falhaOrdens,falhaTitulos,periodo,trocarPeriodo,
    vendedores,filtrar,ajustar,fontes,historico};
}
