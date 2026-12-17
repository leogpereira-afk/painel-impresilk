import {dataValida} from './calc/documentos.js';
import {diasCadastro} from './licitacoes-cadastros.mjs';
import {urlOficialSegura as fonte} from './licitacoes-pesquisa.mjs';
import {normalizarMunicipio} from './licitacoes-regioes.mjs';

// Posições esquemáticas, sem geocodificar endereços ou chamar mapas externos.
export const MAPA_UF = [
  ['RR', 3, 1], ['AP', 5, 1],
  ['AM', 2, 2], ['PA', 4, 2], ['MA', 6, 2], ['CE', 8, 2], ['RN', 9, 2],
  ['AC', 1, 3], ['RO', 2, 3], ['TO', 5, 3], ['PI', 7, 3], ['PB', 9, 3],
  ['MT', 3, 4], ['BA', 7, 4], ['PE', 8, 4], ['AL', 9, 4],
  ['GO', 4, 5], ['DF', 5, 5], ['SE', 8, 5],
  ['MS', 3, 6], ['MG', 6, 6], ['ES', 7, 6],
  ['SP', 5, 7], ['RJ', 6, 7],
  ['PR', 4, 8], ['SC', 4, 9], ['RS', 3, 10],
];
const ufs = new Set(MAPA_UF.map(([uf])=>uf));
const texto = s => typeof s==='string' ? s.trim().replace(/\s+/g,' ') : '';
const chave = s => texto(s).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
const conhecido = s => !['','-','—','a confirmar','nao informado','nao informada','pendente','desconhecido','sem informacao'].includes(chave(s));
const positivo = n => Number.isFinite(n) && n>0;
const cmp = (a,b) => a.localeCompare(b,'pt-BR');
const ufDe = c => ufs.has(texto(c.uf).toUpperCase()) ? texto(c.uf).toUpperCase() : '';
const credenciamento = l => l.comando?.natureza==='credenciamento' || l.etapa==='credenciada';
const resultadoValido = l => Boolean(l.ganha)!==Boolean(l.perdida);
const fechado = l => ['desistencia','cancelada','suspensa','revogada','anulada','encerrada','fora'].includes(l.etapa)
  || ['fora','suspensa','cancelada','revogada','anulada','encerrada'].includes(l.item?.status)
  || l.comando?.situacaoResultado==='anulado';

// A camada de comando já validou identidade e desfecho.
// Revalidar o limite temporal do relatório e a fonte antes de oferecer links.
export function evidenciaResultado(l,hoje) {
  const c=l.comando||{};
  if (l.duplicada) return 'Possível duplicidade';
  if (credenciamento(l)) return 'Credenciamento';
  if (fechado(l)) return 'Suspenso, anulado ou fora de disputa';
  if (c.situacaoResultado==='preliminar') return 'Resultado preliminar';
  if (!resultadoValido(l) || c.situacaoResultado!=='homologado') return 'Sem desfecho homologado';
  if (!dataValida(c.resultadoEm) || !dataValida(hoje) || c.resultadoEm>hoje) return 'Conferir data do resultado';
  if (!fonte(c.fonteResultado)) return 'Conferir fonte do resultado';
  if (!l.decidida) return 'Conferir identificação e prova do resultado';
  return '';
}

function agrupar(linhas,identificar) {
  const grupos=new Map();
  for (const l of linhas) {
    const {nome,id=chave(nome)}=identificar(l);
    if (!grupos.has(id)) grupos.set(id,{id,nome,linhas:[]});
    grupos.get(id).linhas.push(l);
  }
  return [...grupos.values()].map(g=>{
    const n=g.linhas.length, ganhas=g.linhas.filter(l=>l.ganha).length;
    return {...g,n,ganhas,perdidas:n-ganhas,taxa:100*ganhas/n};
  }).sort((a,b)=>b.n-a.n || cmp(a.nome,b.nome));
}

function perdasPorMotivo(perdas) {
  const motivo=l=>texto(l.comando.motivoPerda).replace(/\.+$/,'');
  const semClassificacao=[], conhecidas=[];
  for (const l of perdas) (conhecido(motivo(l))?conhecidas:semClassificacao).push(l);
  let soma=0;
  const pareto=agrupar(conhecidas,l=>({nome:motivo(l)}))
    .map(g=>({...g,percentual:g.n*100/conhecidas.length,acumulado:(soma+=g.n)*100/conhecidas.length}));
  return {pareto,comMotivo:conhecidas.length,semMotivo:semClassificacao.length,semClassificacao};
}

export function mercadoSilk(linhas=[],hoje) {
  const base=linhas.filter(l=>!l.duplicada);
  const decididas=[], pendentes=[];
  for (const l of base) {
    const motivo=evidenciaResultado(l,hoje);
    if (!motivo) decididas.push(l);
    else if (!credenciamento(l) && (l.ganha || l.perdida || l.comando?.situacaoResultado)) pendentes.push({linha:l,motivo});
  }
  decididas.sort((a,b)=>cmp(b.comando.resultadoEm,a.comando.resultadoEm));
  const perdas=decididas.filter(l=>l.perdida);
  const comVencedor=perdas.filter(l=>conhecido(l.comando.vencedor) || conhecido(l.comando.cnpjVencedor));
  const vencedores=agrupar(comVencedor,l=>{
    const c=l.comando, cnpj=texto(c.cnpjVencedor).replace(/[.\s/-]/g,'').toUpperCase();
    // Sem CNPJ, nem nomes idênticos são evidência da mesma entidade.
    return {id:cnpj || 'ficha:'+l.item.id, nome:texto(c.vencedor)||'Nome a confirmar'};
  }).map(({id,nome,n,linhas})=>({id,nome,n,linhas}));
  const destinos=agrupar(decididas,l=>{
    const c=l.comando, uf=ufDe(c), cidade=conhecido(c.municipio)?texto(c.municipio):'';
    return {id:JSON.stringify([uf,normalizarMunicipio(cidade)]),nome:`${cidade||'Município pendente'} · ${uf||'UF pendente'}`};
  }).map(g=>{
    const km=g.linhas.map(l=>l.comando.distanciaKm).filter(v=>Number.isFinite(v)&&v>=0);
    return {...g,uf:ufDe(g.linhas[0].comando),distancias:km.length,kmMin:km.length?Math.min(...km):null,kmMax:km.length?Math.max(...km):null};
  });
  const estados=agrupar(decididas,l=>({nome:ufDe(l.comando)}));
  const porProduto=agrupar(decididas,l=>({nome:texto(l.comando.produto)||'Produto pendente'}));
  const porOrgao=agrupar(decididas,l=>({nome:texto(l.orgao)||'Órgão pendente'}));
  const n=decididas.length, ganhas=n-perdas.length;
  return {
    n,ganhas,taxa:n?100*ganhas/n:null,perdas,decididas,pendentes,
    duplicadas:linhas.length-base.length,credenciamentos:base.filter(credenciamento).length,
    inicio:decididas[n-1]?.comando.resultadoEm||'',fim:decididas[0]?.comando.resultadoEm||'',
    destinos,estados,porProduto,porOrgao,vencedores,semVencedor:perdas.length-comVencedor.length,
    ...perdasPorMotivo(perdas),
  };
}

function perfilUnitario(l) {
  const c=l.comando||{};
  if (fechado(l)) return {erro:'Processo fora de disputa. Verifique a situação na sala.'};
  if (l.duplicada) return {erro:'Revisar possível duplicidade'};
  if (credenciamento(l)) return {erro:'Credenciamento usa tabela e regra de distribuição'};
  if (c.natureza!=='disputa') return {erro:'Confirmar a natureza da disputa'};
  if (c.criterio!=='unitario'||c.loteCompleto==='sim'||(texto(c.lote)&&c.loteCompleto!=='nao')) return {erro:'Só comparamos disputa unitária por item'};
  if (!conhecido(l.processo) || !(conhecido(c.item)||conhecido(c.codigoItem))) return {erro:'Identificar processo e item'};
  const campos=[
    ['produto',chave(c.produto)],['unidade',chave(c.preco?.unidade)],['material',chave(c.material)],
    ['espessura',chave(c.espessura)],['acabamento',chave(c.acabamento)],
    ['instalação',['sim','nao'].includes(c.instalacao)?c.instalacao:''],
    ['município',conhecido(c.municipio)?normalizarMunicipio(c.municipio):''],['UF',ufDe(c)],
    ['quantidade',positivo(c.quantidade)?c.quantidade:null],
  ];
  const faltam=campos.filter(([,v])=>!positivo(v)&&!conhecido(v)).map(([k])=>k);
  if (faltam.length) return {erro:`Completar ${faltam.join(', ')}`};
  return {campos};
}

// Uma adjudicação parcial pode ter outra quantidade. Não inferir o preço dividindo o total.
function totalIncompativel(c) {
  return positivo(c.valorVencedor) && positivo(c.precoVencedor) && positivo(c.quantidade)
    && Math.abs(c.precoVencedor*c.quantidade-c.valorVencedor)>.01+.00005*c.quantidade+1e-8;
}

// Cada item pesa uma vez. Não misturar referência, lance simulado e preço homologado.
export function compararPrecosSilk(alvo,linhas=[],hoje,janela=365) {
  const base=perfilUnitario(alvo);
  const c=alvo.comando||{};
  const data=(alvo.ganha||alvo.perdida)?c.resultadoEm:hoje;
  const erro=base.erro || (!dataValida(data)||!dataValida(hoje)||data>hoje?'Conferir a data de referência':'')
    || (!positivo(janela)?'Conferir intervalo de comparação':'');
  const motivos=new Map(), amostra=[];
  const excluir=motivo=>motivos.set(motivo,(motivos.get(motivo)||0)+1);
  if (!erro) for (const l of linhas) {
    if (l===alvo || (alvo.item?.id && alvo.item.id===l.item?.id)) continue;
    const motivo=evidenciaResultado(l,hoje);
    if (motivo) { excluir(motivo);continue; }
    if (alvo.chaveProcesso && alvo.chaveProcesso===l.chaveProcesso
      || chave(alvo.processo)===chave(l.processo) && chave(alvo.orgao)===chave(l.orgao)) {
      excluir('Mesmo processo');continue;
    }
    const perfil=perfilUnitario(l);
    if (perfil.erro) { excluir(perfil.erro);continue; }
    const diferente=base.campos.find(([,valor],i)=>perfil.campos[i][1]!==valor);
    if (diferente) { excluir(`Variação de ${diferente[0]}`);continue; }
    const dias=diasCadastro(l.comando.resultadoEm,data);
    if (dias===null || dias<0 || dias>janela) { excluir('Fora do período de comparação');continue; }
    if (!positivo(l.comando.precoVencedor)) { excluir('Preço vencedor ausente ou sem valor público');continue; }
    if (totalIncompativel(l.comando)) { excluir('Conferir quantidade e total homologados');continue; }
    amostra.push(l);
  }
  amostra.sort((a,b)=>cmp(b.comando.resultadoEm,a.comando.resultadoEm));
  const precos=amostra.map(l=>l.comando.precoVencedor).sort((a,b)=>a-b);
  const n=precos.length;
  const mediana=n?(precos[Math.floor((n-1)/2)]+precos[Math.floor(n/2)])/2:null;
  const piso=alvo.preco?.valido && positivo(alvo.preco.piso)?alvo.preco.piso:null;
  return {amostra,n,mediana,min:precos[0]??null,max:precos[n-1]??null,data,erro,piso,
    diferencaPiso:piso!==null&&mediana!==null?100*(piso-mediana)/mediana:null,
    excluidos:[...motivos].sort((a,b)=>b[1]-a[1]||cmp(a[0],b[0]))};
}

export function precoHistorico(l,hoje) {
  if (evidenciaResultado(l,hoje) || perfilUnitario(l).erro) return null;
  return positivo(l.comando.precoVencedor)&&!totalIncompativel(l.comando)?l.comando.precoVencedor:null;
}

export function diferencaOferta(l,hoje) {
  const vencedor=precoHistorico(l,hoje), oferta=l.comando?.precoOfertado;
  return positivo(oferta)&&vencedor!==null?100*(oferta-vencedor)/vencedor:null;
}


const brl = n=>n.toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:4});
const dataBR = n=>dataValida(n)?n.split('-').reverse().join('/'):'';
const primeiro = lista => Array.isArray(lista)?lista.find(x=>texto(x)):'';

function orientar(l, hoje) {
  const c=l.comando||{}, f=l.financeiro||{};
  const obs=primeiro(l.bloqueios??l.silk?.bloqueios) || texto(c.impedimento);
  const pendencia=primeiro(l.pendencias??l.silk?.pendencias);
  const recomenda=(grupo,acao,evidencia,link='',rotulo='Ver fonte')=>({linha:l,grupo,acao,evidencia,url:fonte(link),rotulo});
  if (l.duplicada) return recomenda('Conferir','Comparar as fichas do mesmo processo e item','Possível duplicidade. O registro fica fora dos totais até a conferência.');
  if (fechado(l)) return recomenda('Conferir','Verificar a última publicação antes de retomar',
    c.situacaoResultado==='anulado'?'Resultado anulado.':`Situação na ficha • ${l.rotulo||l.etapa}.`,c.portalUrl,'Abrir sala');
  if (credenciamento(l)) {
    const alerta='O credenciamento por si só não garante ordem nem vitória.';
    if (obs) return recomenda('Credenciamento','Resolver o impedimento antes de avançar',`${obs} ${alerta}`,c.fonteEdital);
    if (!texto(c.distribuicao)) return recomenda('Credenciamento','Registrar a regra de distribuição e o menor pedido',alerta,c.fonteEdital);
    if (!l.preco?.valido || !positivo(l.preco?.piso) || !positivo(c.preco?.referencia))
      return recomenda('Credenciamento','Conferir se a tabela cobre a menor remessa',`Falta validar tabela unitária e piso. ${alerta}`,c.fonteEdital);
    const tabela=c.preco.referencia, piso=l.preco.piso;
    return recomenda('Credenciamento',tabela<piso?'Rever o custo da remessa antes de aderir':'Verificar distribuição e eventual convocação',
      `Tabela ${brl(tabela)} • piso ${brl(piso)}. ${alerta}`,c.fonteEdital);
  }
  if (l.ganha||l.perdida||c.situacaoResultado) {
    const falha=evidenciaResultado(l,hoje);
    if (falha) return recomenda('Conferir','Validar o resultado e registrar a evidência',falha,c.fonteResultado||c.portalUrl);
    if (l.perdida) {
      const diferenca=diferencaOferta(l,hoje);
      const detalhe=diferenca===null?'':` Oferta ${Math.abs(diferenca).toLocaleString('pt-BR',{maximumFractionDigits:2})}% ${diferenca<0?'abaixo':diferenca>0?'acima':'de diferença'} do valor vencedor. A diferença não comprova a causa.`;
      return recomenda('Perdas',!conhecido(c.motivoPerda)?'Classificar a perda com base no resultado':!conhecido(c.licao)?'Registrar o que mudar na próxima proposta':'Revisar a lição antes de repetir a estratégia',
        `${texto(c.motivoPerda)||'Motivo ainda não informado.'} ${texto(c.licao)}${detalhe}`,c.fonteResultado,'Ver resultado');
    }
    if (positivo(f.vencido)) return recomenda('Execução','Conferir a baixa e o vencimento na ordem',`Saldo vencido informado de ${brl(f.vencido)}.`);
    if (positivo(f.aFaturar)) return recomenda('Execução','Verificar o aceite e a emissão da nota',`Execução a faturar de ${brl(f.aFaturar)}.`);
    if (positivo(f.aReceber)) return recomenda('Execução','Acompanhar a data de recebimento',`Saldo a receber de ${brl(f.aReceber)}.`);
    if (primeiro(f.pendencias)) return recomenda('Execução','Completar a comprovação das ordens',primeiro(f.pendencias));
    if (!c.ordens?.length) return recomenda('Execução',c.tipoContrato==='ata'?'Acompanhar a primeira convocação':'Vincular o instrumento e conferir a primeira ordem',
      'Sem ordem na ficha. A homologação e o teto da ata não comprovam receita.',c.fonteResultado,'Ver resultado');
    return recomenda('Execução','Conferir o encerramento das ordens',`${c.ordens.length} ordem(ns) registrada(s). Confira saldo e custo real.`);
  }
  if (obs) return recomenda('Bloqueios','Resolver o impedimento antes de avançar',obs,c.fonteEdital);
  if (['enviada','disputa','resultado','classificada','adjudicada'].includes(l.etapa)) {
    return l.envioComprovado
      ?recomenda('Prazos','Verificar convocações e resultado na sala','Envio documentado. A sala não é monitorada automaticamente.',c.portalUrl,'Abrir sala')
      :recomenda('Conferir','Localizar o protocolo de envio','A etapa foi atualizada sem comprovação suficiente de envio.',c.portalUrl,'Abrir sala');
  }
  if (!c.propostaEm || c.propostaEm.slice(0,10)<=hoje)
    return recomenda('Prazos','Validar o encerramento da proposta na sala',
      !c.propostaEm?'Horário de envio ausente. A sessão pode ter outro horário.':`Proposta em ${dataBR(c.propostaEm.slice(0,10))} às ${c.propostaEm.slice(11,16)} de Brasília. Verifique eventuais retificações.`,c.portalUrl||c.fonteEdital);
  if (pendencia&&!l.preco?.pendencias?.includes(pendencia)) return recomenda('Conferir','Completar a ficha antes da decisão',pendencia,c.fonteEdital);
  if (!l.preco?.valido || !positivo(l.preco?.piso)) return recomenda('Preço','Simular o menor pedido com frete e acabamento','O piso unitário ainda não foi validado.',c.fontePreco||c.fonteEdital);
  if (!l.preco.viavel) return recomenda('Preço','Rever o lance e o custo da remessa',`Piso de ${brl(l.preco.piso)} por unidade. Falta demonstrar a viabilidade do lance.`,c.fontePreco||c.fonteEdital);
  return recomenda('Prazos','Revisar documentação e prazos para decisão',`Piso calculado de ${brl(l.preco.piso)} por unidade. A decisão é da equipe.`,c.fonteEdital);
}

export function orientarSilk(linhas=[],hoje) {
  const urgencia={Urgente:0,Hoje:1,Planejar:2,Acompanhar:3,Encerrada:4};
  return linhas.map(l=>orientar(l,hoje)).sort((a,b)=>
    (urgencia[a.linha.prioridade]??5)-(urgencia[b.linha.prioridade]??5)
    || cmp(a.linha.prazo||'9999',b.linha.prazo||'9999')
    || cmp(texto(a.linha.item?.nome),texto(b.linha.item?.nome)));
}
