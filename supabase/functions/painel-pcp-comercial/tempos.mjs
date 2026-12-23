import {movimentosEfetivos} from './retrabalho.mjs';
import {dia} from '../_shared/agenda-pcp.ts';

const quando=valor=>typeof valor==='string'&&/^\d{4}-\d{2}-\d{2}T\d\d:\d\d.*(?:Z|[+-]\d\d:\d\d)$/.test(valor)
  ? Date.parse(valor):NaN;
const iso=t=>new Date(t).toISOString();

// A regularização se refere a uma visita específica, não à O.S. inteira.
export function saidaRegularizada(o){
  const r=o.regularizacaoSaida,ref=r?.saidaReferencia;
  return r?.situacao==='regularizada' && (ref ?
    ref.em===(o.saidaEm||'') && (ref.em||ref.dia===dia(o.instalacao?.data)) && ref.hora===(o.horaSaida||'') :
    !!r.saidaOriginal && r.saidaOriginal===o.saidaEm);
}

// Reproduz somente a cronologia verificável. O relógio não depende de a
// tela estar aberta. Um carimbo de atualização da ficha nunca é uma entrada.
export function medirPassagens(o,ordem,agora,etapaObservada){
  const fim=quando(agora);
  const movimentos=o.movimentos||[];
  const anulados=new Set(movimentos.map(m=>m.desfazerDe).filter(Boolean));
  const eventos=[],passagens=[],visitas=new Set(),reaberturas=new Set();
  const incluir=(t,evento)=>{
    if(Number.isFinite(t)&&t<=fim)eventos.push({...evento,t});
  };
  for(const m of movimentosEfetivos(movimentos)){
    incluir(quando(m.em),{tipo:'manual',etapa:m.para,de:m.de});
  }
  // A saída e o retorno da equipe podem ter ocorrido entre duas cargas.
  function operacao(estado,observado){
    const volta=quando(estado.reabertaEm);
    if(volta<=observado&&!reaberturas.has(volta)){
      reaberturas.add(volta);
      incluir(volta,{tipo:'reabertura'});
    }
    const saida=quando(estado.saidaEm),retorno=quando(estado.retornoEm);
    if(estado.tipo==='interno'||saidaRegularizada(estado)||
      !(saida<=observado)||saida<volta||estado.osOriginal||estado.retrabalhoERP||
      (estado.retrabalho&&(estado.filhaAberta??!estado.dataResolvido)))return;
    if(!visitas.has(saida)){
      visitas.add(saida);
      incluir(saida,{tipo:'saida',etapa:'instalacao'});
    }
    if(retorno>saida&&retorno<=observado)incluir(retorno,{tipo:'retorno'});
  }
  for(const {em,estado} of o.amostras||[]){
    const t=quando(em);
    if(!(t<=fim))continue;
    if(!estado||estado.ambigua){incluir(t,{tipo:'interrupcao'});continue;}
    operacao(estado,t);
    if(anulados.has(estado.movimentoId))continue;
    incluir(t,{tipo:'observacao',etapa:etapaObservada(estado,em)});
  }
  operacao(o,fim);
  const baixa=quando(ordem.concluidaEm);
  // A baixa local pode anteceder a saída da carteira comercial. Nesse caso,
  // só a interrupção registrada na sincronização encerra a última passagem.
  if(ordem.etapa==='finalizado'&&!eventos.some(e=>e.t>baixa&&e.tipo!=='interrupcao')){
    incluir(baixa,{tipo:'baixa'});
  }
  const peso={reabertura:0,saida:1,retorno:2,manual:3,observacao:4,interrupcao:5,baixa:6};
  eventos.sort((a,b)=>a.t-b.t||peso[a.tipo]-peso[b.tipo]);

  let atual=null;
  function fechar(t,estimada){
    if(atual&&t>atual.t)passagens.push({etapa:atual.etapa,inicio:iso(atual.t),fim:iso(t),
      parcial:atual.parcial,estimada:atual.estimada||estimada});
    atual=null;
  }
  for(const {t,tipo,etapa,de} of eventos){
    if(tipo==='baixa'){fechar(t,false);break;}
    if(tipo==='reabertura'){atual=null;continue;}
    if(tipo==='interrupcao'){fechar(t,true);continue;}
    if(tipo==='retorno'){
      if(atual?.etapa==='instalacao')fechar(t,false);
      continue;
    }
    const observada=tipo==='observacao';
    if(!observada&&de&&atual?.etapa!==de)atual=null;
    if(atual?.etapa===etapa)continue;
    const parcial=observada&&!atual;
    fechar(t,observada);
    if(etapa&&etapa!=='conferir')atual={t,etapa,parcial,estimada:observada};
  }
  if(atual&&atual.etapa===ordem.etapa&&ordem.etapa!=='finalizado'){
    passagens.push({etapa:atual.etapa,inicio:iso(atual.t),fim:null,parcial:atual.parcial,estimada:atual.estimada});
  }
  return passagens;
}
