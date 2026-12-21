// Carteira fictícia, somente na revisão local. Nenhuma chamada ao banco.
import {nomesDoDiarioDemo,getSeedOverridesRecebiveis} from '../services/demo/dados.js';
import {chaveCliente} from '../lib/calc/cobrancas.js';
const dia=n=>new Date(Date.now()-(n*24+3)*3600000).toISOString().slice(0,10);
const diario={};
const marcacoes=getSeedOverridesRecebiveis();
const nomes=nomesDoDiarioDemo();

for(const [id,dias,situacao,promessa,resumo] of [
  ['rec-v-13',19,'prometeu',4,'Conferir se o pagamento combinado entrou.'],
  ['rec-v-2',2,'prometeu',-3,'Aguardar a data combinada antes de retornar.'],
  ['rec-v-16',5,'contestou',null,'Validar o documento com o faturamento.'],
  ['rec-v-6',12,'negociar',null,'Aguardando retorno interno.'],
]){
  const cliente=nomes[id];
  if(!cliente)continue;
  const data=dia(dias);
  diario[chaveCliente(cliente)]={cliente,prioridade:dias>14?'alta':'normal',chamados:{
    ['exemplo-'+id]:{data,canal:'Ligação',situacao,promessa:promessa==null?'':dia(promessa),
      em:data+'T15:00:00Z',quemNome:'Conta de demonstração',resumo},
  }};
  marcacoes[id].cobradoEm=data;
}
export function respostaCobranca({chave,action,patch={}}){
  const mapa=chave==='ov_rec'?marcacoes:diario;
  if(action==='merge')for(const [id,d] of Object.entries(patch)){
    if(!id||Object.hasOwn(Object.prototype,id))continue;
    const ant=Object.hasOwn(mapa,id)?mapa[id]:{};
    if(chave==='ov_rec'){mapa[id]={...ant,...d};continue;}
    const chamados={...ant.chamados};
    if(d.chamadoId){
      if(d.chamado==null)delete chamados[d.chamadoId];
      else chamados[d.chamadoId]={...d.chamado,quemNome:'Conta de demonstração',em:new Date().toISOString()};
    }
    mapa[id]={cliente:d.cliente,prioridade:d.prioridade||ant.prioridade||'normal',chamados};
  }
  return {ok:true,valor:structuredClone(mapa)};
}

const observacoes=new Map();
export function observacoesDemo({nova,titulos},sessao){
  if(nova){
    const {id,titulo,texto}=nova;
    if(!observacoes.has(id))observacoes.set(id,{id,titulo,texto,autor:sessao.nome,em:new Date().toISOString()});
    return {ok:true,itens:[observacoes.get(id)]};
  }
  return {ok:true,disponiveis:titulos,itens:[...observacoes.values()].filter(o=>titulos.includes(o.titulo))};
}
