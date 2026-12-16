import { SITUACOES } from './cobrancas.js';
import { dataLonga, moedaCheia } from '../format.js';

export const FILTROS_INICIAIS = Object.freeze({
  busca:'', vendedores:[], de:'', ate:'', min:'', max:'', diasMin:'', diasMax:'',
  prioridade:'', faixa:'', situacao:'', contato:'', marcacao:'', ordem:'silk',
});
export const ORDENS = {
  silk:'Prioridade Silk', novas:'Mais novas', antigas:'Mais antigas',
  maior:'Maior valor', menor:'Menor valor', atraso:'Mais dias em aberto',
  manual:'Prioridade da equipe', cliente:'Cliente de A a Z',
};
export const FAIXAS = {critico:'Crítica',alta:'Alta',atencao:'Atenção',acompanhamento:'Acompanhamento',indisponivel:'Sem pontuação'};
export const PRIORIDADES = {alta:'Alta', normal:'Normal', baixa:'Baixa'};
export const NEGOCIACOES = {vencida:'Promessa vencida',...Object.fromEntries(SITUACOES.map(s=>[s.id,s.rotulo]))};
export const CONTATOS = {sem:'Sem contato', com:'Com contato'};
export const nomeVendedor = nome => nome==='__sem__' ? 'Sem vendedor' : nome==='__compartilhado__' ? 'Compartilhados' : nome;

const diaBR = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'});
export const diaBrasilia = (data=new Date()) => diaBR.format(data);
const isoDia = d => d.toISOString().slice(0,10);
export function intervaloMes(mes) {
  const [ano,m] = mes.split('-').map(Number);
  return {de:mes+'-01',ate:isoDia(new Date(Date.UTC(ano,m,0)))};
}

// Sugestão para organizar o trabalho da equipe. Não modifica a agenda nem indica vencimento contratual.
export function sugerirPrazo(entrega,hoje) {
  const d = new Date([entrega,hoje].sort()[1]+'T12:00:00Z');
  while([0,6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate()+1);
  return isoDia(d);
}
export function erroRecorte(f) {
  if(f.de && f.ate && f.de>f.ate) return 'A data inicial deve ser anterior ou igual à final.';
  for(const [a,b,nome,escala] of [['min','max','valor',100], ['diasMin','diasMax','número de dias',1]]){
    for(const campo of [a,b]){
      if(f[campo]==null || f[campo]==='')continue;
      const n=Number(f[campo]);
      if(n<0 || !Number.isSafeInteger(Math.round(n*escala)) || Math.abs(n*escala-Math.round(n*escala))>0.000001)
        return escala===1?'Informe dias inteiros a partir de zero.':'Use valores positivos ou zero com até duas casas decimais.';
    }
    if(f[a]!=null && f[a]!=='' && f[b]!=null && f[b]!=='' && Number(f[a])>Number(f[b])) return 'O '+nome+' mínimo deve ser menor ou igual ao máximo.';
  }
  return '';
}
export function filtrosAtivos(f) {
  const itens=[];
  if(f.busca?.trim()) itens.push(['busca','Busca aplicada']);
  for(const v of f.vendedores||[]) itens.push(['vendedores',nomeVendedor(v),v]);
  if(f.de) itens.push(['de','De '+dataLonga(f.de)]);
  if(f.ate) itens.push(['ate','Até '+dataLonga(f.ate)]);
  if(f.min!=='') itens.push(['min','A partir de '+moedaCheia(f.min)]);
  if(f.max!=='') itens.push(['max','Até '+moedaCheia(f.max)]);
  if(f.diasMin!=='') itens.push(['diasMin','Mín. '+f.diasMin+' dias']);
  if(f.diasMax!=='') itens.push(['diasMax','Máx. '+f.diasMax+' dias']);
  if(f.contato) itens.push(['contato',CONTATOS[f.contato]]);
  if(f.prioridade) itens.push(['prioridade','Equipe · '+PRIORIDADES[f.prioridade]]);
  if(f.marcacao) itens.push(['marcacao',f.marcacao==='pendentes'?'Pendentes de cobrança':'Reincidentes']);
  if(f.situacao) itens.push(['situacao',NEGOCIACOES[f.situacao]]);
  if(f.faixa) itens.push(['faixa','Silk · '+FAIXAS[f.faixa]]);
  return itens;
}
export function rotuloRecorte(f){
  const itens=filtrosAtivos(f).map(([,texto])=>texto);
  if(!itens.length)itens.push('Toda a carteira ativa');
  return [...itens,ORDENS[f.ordem]].join(' · ');
}
const dependeDeDiario = f => !!(f.contato||f.situacao||f.prioridade);
export const exclusivoCobranca = f => dependeDeDiario(f)||!!f.marcacao;
export const semRecuperacao = f => exclusivoCobranca(f)||!!f.faixa||f.diasMin!==''||f.diasMax!=='';
export function opcoesVendedor(base) {
  const unicos=new Set();
  for(const lista of [base.titulos,base.faturar,base.vendas,base.revisao,base.recuperacoes,base.vm?.aVencer?.lista]){
    for(const l of lista||[])for(const v of l.vendedores||[])if(v)unicos.add(v);
  }
  return [...unicos].sort((a,b)=>a.localeCompare(b,'pt-BR')).concat(['__sem__','__compartilhado__']);
}
export function vendedorNoFiltro(vendedores,escolha){
  return !escolha.length || escolha.some(v=>v==='__sem__'?!vendedores.length:v==='__compartilhado__'?vendedores.length>1:vendedores.includes(v));
}

// Os valores já vêm líquidos da conciliação. A soma não percorre vendedores nem
// clientes e não reabre sinal ou parcelas. Uma única soma em centavos por linha.
export function somar(lista,campo='valor') {
  let soma=0;
  for(const linha of lista){
    const n=linha[campo];
    if(!Number.isFinite(n) || n<0)return null;
    soma+=Math.round(n*100);
    if(!Number.isSafeInteger(soma))return null;
  }
  return soma/100;
}

export function montarVisao({filtrado,cobertura:fontes,filtros,diario,hoje,corte='',atualizadoEm,ordensEm,pagosEm,desatualizada=false,simulacao=false,pesos}){
  const {titulos,carteira,faturar,recuperacoes,revisao}=filtrado;
  const cobertura={...fontes,avisos:[...fontes.avisos]};
  const aviso = t=>{if(!cobertura.avisos.includes(t))cobertura.avisos.push(t);};
  const exclusivo=exclusivoCobranca(filtros);
  const erro = erroRecorte(filtros)
    || (filtros.vendedores.length && !fontes.vendedores ? 'A origem dos vendedores está indisponível. Remova o filtro ou atualize as O.S.' : '')
    || (dependeDeDiario(filtros)&&!diario?'O histórico está indisponível para este filtro. Limpe os filtros de contato ou tente novamente.':'');
  if(exclusivo){
    aviso('O filtro selecionado vale só para cobranças. Remova-o para incluir entregas e recebimentos.');
    cobertura.faturamento=false;
  }
  if(semRecuperacao(filtros)){
    if(!exclusivo)aviso('O tempo em aberto e a faixa de prioridade não se aplicam a pagamentos recebidos.');
    cobertura.recuperacao=false;
  }
  if(!diario)aviso('Histórico de contatos indisponível. Promessas e clientes sem contato não foram apurados.');
  if(desatualizada)aviso('Uma fonte não atualizou. Os valores são da última consulta disponível.');
  if(revisao.length)aviso('Há O.S. com dados insuficientes ou conflitantes. Elas ficam fora do saldo a faturar.');
  const vencido=erro||fontes.titulos===false||(!titulos.length&&(fontes.titulosParciais||desatualizada))?null:somar(titulos);
  const aFaturar=erro||!cobertura.faturamento||(!faturar.length&&(fontes.parcial||revisao.length||desatualizada))?null:somar(faturar,'saldo');
  const dinheiroParado=vencido===null||aFaturar===null?null:somar([{valor:vencido},{valor:aFaturar}]);
  const diarios=carteira.filter(c=>c.diarioDisponivel);
  const exclusivos=carteira.length-diarios.length;
  if(diario&&exclusivos)aviso('A contagem de contatos considera apenas clientes com histórico identificável.');
  const contar=campo=>vencido===null||!diario||(!diarios.length&&exclusivos)?null:diarios.filter(c=>c[campo]).length;
  const inicio=hoje.slice(0,7)+'-01';
  const desde=[inicio,filtros.de||''].sort()[1],ate=[hoje,filtros.ate||hoje].sort()[0];
  const fora=desde>ate || (fontes.recuperacoesDesde&&fontes.recuperacoesDesde>ate) || (fontes.recuperacoesAte&&fontes.recuperacoesAte<desde);
  const doMes=recuperacoes.filter(r=>r.em>=desde&&r.em<=ate);
  const semDados=(!doMes.length&&(fontes.recuperacaoParcial||desatualizada||fontes.recuperacoesDesde>desde||fontes.recuperacoesAte<ate));
  const recuperado=erro||!cobertura.recuperacao||fora||semDados?null:somar(doMes);
  const recuperadoParcial=!!(fontes.recuperacaoParcial||desatualizada||desde>inicio||ate<hoje||fontes.recuperacoesDesde>desde||fontes.recuperacoesAte<ate);
  const parcial=!!(fontes.parcial || revisao.length || desatualizada || dinheiroParado===null);
  cobertura.parcial=parcial;
  const kpis={dinheiroParado,vencido,faturar:aFaturar,clientes:vencido===null?null:carteira.length,
    acima90:vencido===null?null:somar(titulos.filter(t=>t.dias>90)),semContato:contar('semChamado'),promessas:contar('promessaVencida'),
    diariosAusentes:exclusivos,recuperado,recuperadoParcial,recuperacaoFora:semRecuperacao(filtros)||desde>ate,titulos:vencido===null?null:titulos.length,entregas:aFaturar===null?null:faturar.length,parcial};
  return {...filtrado,kpis,cobertura,filtros,hoje,corte,atualizadoEm,ordensEm,pagosEm,rotuloFiltros:rotuloRecorte(filtros),
    simulacao,erro,desatualizada,diario,pesos,exclusivo};
}
