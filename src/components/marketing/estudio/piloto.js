// Carregado exclusivamente no build de revisão. Todas as referências são fictícias.
import { pecasPiloto, respostasPiloto } from './editorial-piloto.js';
import { validarAlteracao, visaoPermitida } from '../../../../supabase/functions/_shared/mkt-estudio.mjs';
import { validarOportunidades } from '../../../../supabase/functions/_shared/mkt-comercial.mjs';
import { propostaMensal } from './plano-modelo.js';

function iniciar(comercial){
  const pecas=pecasPiloto('2027-01');
  const ordens=[1,2].map(n=>({id:'demo-os'+n,numero:'OS-0'+n,clienteId:'cliente-'+(n===1?1:6),data:n===1?'2027-01-12':'2027-01-24',valor:n===1?1000:800,cancelada:false}));
  const orcamentos=Array.from({length:9},(_,i)=>({id:'demo-orc'+(i+1),numero:'P-00'+(i+1),clienteId:'cliente-'+(i+1),valor:i===0?1000:800,
    dataCadastro:'2027-01-05',situacao:i===0||i===5?'ganho':'aberto',negociacaoId:'projeto'+i}));
  orcamentos.push({...orcamentos[0],id:'demo-revisao',numero:'P-001-R2'});
  const base={orcamentos,ordens,avisos:[],cobertura:true,hoje:'2027-01-31',atualizadoEm:'2027-01-31T23:59:00-03:00',gastos:[{data:'2027-01-04',canal:'google_ads',valor:100,cliques:32,impressoes:400}]};
  const oportunidades=validarOportunidades(Array.from({length:12},(_,i)=>{
    const canal=i<3?'google_ads':i===5?'desconhecida':i<8?'instagram':'facebook';
    return {id:'projeto-'+(i+1),projeto:['Fachada da loja piloto','Letreiro de entrada','Renovação do painel','Abertura da loja','Fachada lateral','Placa de acesso','Porta pivotante','Sinalização externa','Troca de lona','Iluminação da marca','Painel vazado','Adesivo para vitrine'][i],
      entrada:'2027-01-05',tipoEntrada:'mensagem',produto:i<6?'Fachada em ACM':'Comunicação visual',cidade:'Montes Claros',escopo:'Renovação da identidade da loja',
      dimensoes:'Vistoria',prazo:'A combinar',contato:'CRM-'+(i+1),proximoPasso:'Conferir medidas',responsavel:'Equipe de vendas',canalEntrada:'whatsapp',
      canal,origem:i===5?'desconhecida':'confirmada',evidencia:i===5?'':'Referência do atendimento piloto '+(i+1),
      assistencias:i===0?['instagram','facebook']:[],pecaId:[0,3,4].includes(i)?pecas[0].id:'',
      orcamentoIds:i===0?['demo-orc1','demo-revisao']:i<6?['demo-orc'+(i+1)]:[],ordemIds:i===0?['demo-os1']:i===5?['demo-os2']:[],
      aceiteEm:i<9?'2027-01-06':'',envioConfirmadoEm:i<6?'2027-01-08':'',envioPor:i<6?'Equipe piloto':''};
  }),[],base);
  const dados={pecas,respostas:respostasPiloto(pecas),planos:{'2027-01':{...propostaMensal('2027-01'),verba:180,meta:8}},
    recomendacoes:[],edicoes:[{id:'demo-expo',nome:'Feira de demonstração',ano:'2027',desde:'2027-01-01',ate:'2027-12-31'}]};
  if(comercial) dados.oportunidades=oportunidades;
  return {dados,versoes:{},base:comercial?base:null,comercial,avisos:[]};
}
const amostras=new Map();
export function simular(painel,patch){
  const comercial=painel.podeMigrar, gestao=painel.papel==='gestao',editar=painel.papel!=='visualizacao'&&!painel.semIdentidade;
  const key=painel.papel+':'+comercial;
  if(!amostras.has(key))amostras.set(key,iniciar(comercial));
  const atual=amostras.get(key);

  if(!comercial)atual.dados.edicoes=[];
  if(!patch)return {...atual,dados:visaoPermitida(atual.dados,{comercial,gestao}),gestao,editar};
  const registro=validarAlteracao(patch,atual.dados,{gestao,comercial,editar,base:atual.base,quem:'Revisão',agora:new Date().toISOString()});
  atual.dados={...atual.dados,...registro};
  return {patch:visaoPermitida(registro,{comercial,gestao})};
}
