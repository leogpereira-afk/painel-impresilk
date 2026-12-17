import { useCallback, useEffect, useMemo, useState } from 'react';
import { chavesLocais } from './visibilidade.mjs';
import { combina } from './estrutura.mjs';
import { sugerida } from './cadastro.mjs';
import { gravarVisoes, lerVisoes, padraoVisao, projetarVisao, recortarLinhas, validarPreferencia } from './visoes-pessoais.mjs';

function atende(s, filtro) {
  return !filtro || s.cor === filtro ||
    (filtro === 'postos' && s.descobertos.length > 0) ||
    (filtro === 'vazio' && !s.efetivo) ||
    (filtro === 'proposta' && s.equipe.some(sugerida));
}

export function useVisaoPessoal(usuario, setores) {
  const [v, definir] = useState(padraoVisao);
  const [ativa, marcar] = useState('');
  const [banco, guardar] = useState({padrao:'',itens:[]});
  const [chave, identificar] = useState('');
  const [chaves, trocar] = useState(new Map());
  const [q, buscar] = useState('');
  const [erro, avisar] = useState('');
  const [pronto, concluir] = useState(false);
  const [reabertura, atualizar] = useState(0);
  const alterar = useCallback(patch => definir(antes => ({...antes,...patch})), []);
  const abrir = useCallback(item => {
    definir(item?.visao || padraoVisao());
    marcar(item?.id || '');
    buscar('');
    atualizar(n=>n+1);
  },[]);
  useEffect(()=>{
    let vigente=true;
    chavesLocais(usuario,[{id:'preferencias-mapa-v1'}]).then(m=>{
      if(!vigente)return;
      const hash=m.get('preferencias-mapa-v1');
      if(!hash)throw Error();
      const k=hash.replace(':fora:',':visoes:');
      const dados=lerVisoes(k,window.localStorage);
      identificar(k);
      guardar(dados);
      abrir(dados.itens.find(i=>i.id===dados.padrao));
    }).catch(()=>{if(vigente)avisar('Visões privadas indisponíveis neste navegador.');})
      .finally(()=>{if(vigente)concluir(true);});
    return ()=>{vigente=false;};
  },[usuario,abrir]);
  useEffect(()=>{
    let vigente=true;
    chavesLocais(usuario,setores.flatMap(s=>s.equipe)).then(m=>{if(vigente)trocar(m);})
      .catch(()=>{if(vigente)avisar('Não foi possível identificar as pessoas nesta visão.');});
    return ()=>{vigente=false;};
  },[usuario,setores]);
  const todos = useMemo(()=>projetarVisao(setores,v,chaves,true),[setores,v,chaves]);
  const expandidos = useMemo(()=>recortarLinhas(todos.filter(s=>atende(s,v.filtro)&&combina(s,q)),v.campos),[todos,v,q]);
  const visiveis = useMemo(()=>{
    if(v.expandido)return expandidos;
    const ids=new Set(expandidos.map(s=>s.id));
    return recortarLinhas(projetarVisao(setores,v,chaves).filter(s=>ids.has(s.id)),v.campos);
  },[expandidos,v,setores,chaves]);
  const restrita=!!(q||v.filtro||v.nivel||v.ocultos.length||v.pessoas.length||v.equipes.length||
    v.ligacoes.length||v.recolhidos.length||Object.values(v.campos).includes(false));
  function gravar(itens,padrao=banco.padrao){
    try {
      if(!chave)throw Error('Armazenamento privado indisponível.');
      guardar(gravarVisoes(chave,{padrao,itens},banco,window.localStorage));
      avisar('');
      return true;
    }catch(e){avisar(e.message);return false;}
  }
  function salvar(nome,atualizarId,enquadramento){
    nome=nome.trim();
    if(!nome||banco.itens.some(i=>i.id!==atualizarId&&i.nome.toLowerCase()===nome.toLowerCase())){
      avisar('Escolha um nome diferente para a visão.');return false;
    }
    // A busca pode conter nome de colaborador. Guarde só o recorte de setores.
    const ocultos=q?[...v.ocultos,...todos.filter(s=>!combina(s,q)).map(s=>s.id)]:v.ocultos;
    const visao=validarPreferencia({...v,ocultos,enquadramento});
    const item={id:atualizarId||crypto.randomUUID(),nome,visao};
    const itens=atualizarId?banco.itens.map(i=>i.id===atualizarId?item:i):[...banco.itens,item];
    if(!gravar(itens))return false;
    marcar(item.id);
    return true;
  }
  function expandir(enquadramento){
    if(!v.expandido){
      const retorno={zoom:v.zoom,lista:v.lista,modo:v.modo,enquadramento};
      alterar({expandido:true,retorno,lista:false,modo:'arvore',zoom:1,enquadramento:{x:0,y:0}});
    }else{
      alterar({expandido:false,...v.retorno,retorno:undefined});
    }
    atualizar(n=>n+1);
  }
  return {v,ativa,banco,chaves,pronto,erro,avisar,q,buscar,alterar,abrir,gravar,salvar,expandir,
    visiveis,expandidos,restrita,reabertura};
}
