import {mapasDemo} from "./mapas-comerciais.mjs";
import {contatosCarteira} from '../../supabase/functions/_shared/comercial-contatos-email.mjs';
import {pedidosPosVendaPendentes} from '../../supabase/functions/_shared/pos-venda-comercial.mjs';
import {projetarAcoesComerciais} from '../../supabase/functions/_shared/comercial-agenda.mjs';
import {validarFichasProdutos} from '../../supabase/functions/_shared/fichas-produtos.mjs';
import {clienteBasico} from '../../supabase/functions/_shared/relacionamento-comercial.mjs';
import {consultarClientes} from '../../supabase/functions/_shared/consulta-clientes.mjs';
import {apurarCarteiraHistorica} from '../../supabase/functions/_shared/carteira-historica.mjs';
import {apurarComercial,resolverEscopo,pertence,validarAcao,validarMeta,metaDoPeriodo} from '../../supabase/functions/_shared/comercial.mjs';
import {respostaDashboardDemo,baseDashboardDemo} from './dashboard.mjs';
import {installationOrdersPage} from '../../supabase/functions/_shared/acm-installation-orders.mjs';
const hoje=new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'}),mes=hoje.slice(0,7),ano=Number(hoje.slice(0,4));
const vendedores=[{id:'101',nome:'Ana Exemplo'},{id:'102',nome:'Beatriz Exemplo'}];
const produtos=baseDashboardDemo(hoje).catalogo.produtos;
const clientes=[{id:'c1',nome:'Café Horizonte · exemplo',responsavel:'Ana Exemplo',telefone:'Contato de demonstração',email:'contato@example.com',contatos:[]},{id:'c2',nome:'Clínica Aurora · exemplo',responsavel:'Ana Exemplo',contatos:[]},{id:'c3',nome:'Loja Estação · exemplo',razaoSocial:'Estação Comércio · demonstração',documento:'00000000000000',responsavel:'Beatriz Exemplo',contatos:[]}];
const ordens=Array.from({length:15},(_,i)=>{const d=new Date(`${hoje}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-(i<6?Math.min(i,3):i*6));const p=produtos[i%3];return {id:'os'+i,numero:String(9100+i),clienteId:clientes[i%3].id,cliente:clientes[i%3].nome,vendedor:clientes[i%3].responsavel,tipo:'Normal',data:d.toISOString().slice(0,10),valor:1800+i*355.53,valorBruto:1900+i*355.53,desconto:100,sinalPago:i===0?650:i===1?0:null,itens:[{produto:p.nome,produtoId:p.id,categoria:p.categoria,unidade:p.unidade,quantidade:10+i,valorTotal:1900+i*355.53}]};});
for(const o of ordens)o.dataAprovacao=o.data;
ordens.push({...ordens[0],id:'retrabalho-exemplo',numero:'R-demo',tipo:'Retrabalho',valor:125,valorBruto:125,desconto:0,sinalPago:null,itens:[]});
const orcamentos=Array.from({length:6},(_,i)=>({id:'orc'+i,numero:String(7200+i),clienteId:clientes[i%3].id,cliente:clientes[i%3].nome,vendedorNome:clientes[i%3].responsavel,vendedorId:clientes[i%3].responsavel,situacao:i===5?'ganho':'aberto',dataCadastro:mes+'-01',dataEnvio:mes+'-01',valor:5800+i*1350,valorBruto:5900+i*1350,desconto:100,validade:10,trabalho:produtos[i%3].nome}));
clientes.push({id:'c-antigo',nome:'Ateliê Raízes · exemplo',responsavel:'Beatriz Exemplo',documento:'Cadastro de demonstração',contatos:[]});
ordens.push({id:'os-antiga',numero:'1100',clienteId:'c-antigo',cliente:'Ateliê Raízes · exemplo',vendedor:'Ana Exemplo',vendedorErpId:'101',tipo:'Normal',data:`${ano-2}-04-10`,dataAprovacao:hoje,valor:4250.90,valorConfirmado:true,itens:[]});
const mesAnterior=new Date(Date.UTC(ano,Number(mes.slice(5))-1,0,12)).toISOString().slice(0,10);
orcamentos.push({id:'orc-antiga',numero:'6800',clienteId:'c-antigo',cliente:'Ateliê Raízes · exemplo',vendedorNome:'Ana Exemplo',vendedorErpId:'101',situacao:'aberto',dataCadastro:mesAnterior,valor:8200,validade:2,trabalho:'Renovação da fachada'});
orcamentos.push({id:'orc-conferir',numero:'6801',clienteId:'c1',cliente:clientes[0].nome,vendedorNome:'Ana Exemplo',situacao:'conferir',statusErp:'NOVO_STATUS',dataCadastro:mes+'-01',valor:900,trabalho:'Sinalização em revisão'});
orcamentos.push({id:'orc-sem-data',numero:'6802',clienteId:'c2',cliente:clientes[1].nome,vendedorNome:'Ana Exemplo',situacao:'aberto',valor:1250,trabalho:'Proposta sincronizada sem data · exemplo'});
Object.assign(ordens[0],{elegivelPosVenda:true,entregaRealEm:hoje+'T12:00:00Z'});
let config={diasSemResposta:7,diasVencimento:3,diasReativacao:90,vinculos:{'ana-exemplo':'101','beatriz-exemplo':'102'},fichasProdutos:{},equipes:[{id:'com1',nome:'Comercial Impresilk',vendedores:['101','102']},{id:'com2',nome:'Carteira de Ana · exemplo',vendedores:['101']}],calendario:{configurado:true,diasSemana:[1,2,3,4,5],feriados:[]}};
const acoes=[{id:'a1',clienteId:'c1',cliente:clientes[0].nome,orcamentoId:'orc0',vendedorId:'101',data:hoje,descricao:'Confirmar medidas da fachada',valor:5800,status:'pendente',versao:1,atualizadoEm:new Date().toISOString(),atualizadoPor:'Ana Exemplo',nota:'Cliente pediu uma alternativa de acabamento.'},{id:'a2',clienteId:'c2',cliente:clientes[1].nome,orcamentoId:'orc1',vendedorId:'101',data:mes+'-01',descricao:'Retomar aprovação da sinalização',valor:7150,status:'pendente',versao:1,atualizadoEm:mes+'-01T12:00:00Z',atualizadoPor:'Ana Exemplo'}];
acoes.push({id:'acao-antiga',clienteId:'c-antigo',cliente:'Ateliê Raízes · exemplo',orcamentoId:'orc-antiga',vendedorId:'101',data:mesAnterior,descricao:'Retomar orçamento do mês anterior',status:'pendente',versao:1,atualizadoEm:mesAnterior+'T12:00:00Z',atualizadoPor:'Ana Exemplo'});
acoes.push({id:'pos-exemplo',tipoAcao:'pos_venda',clienteId:'c1',cliente:clientes[0].nome,vendedorId:'101',ordemId:'os0',ordemNumero:'9100',objetivo:'Conferir a satisfação com a nova fachada',descricao:'Confirmar acabamento e legibilidade com o cliente',data:hoje,status:'pendente',fase:'aguardando_cliente',canal:'ligacao',prioridade:'normal',versao:1,atualizadoEm:new Date().toISOString(),atualizadoPor:'Ana Exemplo'}, {id:'prospec-exemplo',tipoAcao:'prospeccao',clienteId:'c3',cliente:clientes[2].nome,clienteDocumento:clientes[2].documento,vendedorId:'102',objetivo:'Conquistar a comunicação visual da nova unidade',descricao:'Agendar apresentação de referências de sinalização',estrategia:'Entender a abertura prevista e envolver quem aprova a identidade visual.',data:hoje,status:'pendente',fase:'planejada',canal:'visita',prioridade:'alta',versao:1,atualizadoEm:new Date().toISOString(),atualizadoPor:'Beatriz Exemplo'});
// Cenários inteiramente fictícios de acompanhamento após a entrega.
const diaRelativo=n=>{const d=new Date(hoje+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
for(const o of ordens)o.vendedorErpId=o.vendedorErpId||vendedores.find(v=>v.nome===o.vendedor)?.id;
for(const i of [1,2,3,4,5])Object.assign(ordens[i],{elegivelPosVenda:true,entregaRealEm:diaRelativo(-Math.min(i,3))+'T12:00:00Z'});
Object.assign(ordens.find(o=>o.id==='os-antiga'),{elegivelPosVenda:true,entregaRealEm:diaRelativo(-45)+'T12:00:00Z'});
const posDemo=(i,campos)=>({id:'pos-exemplo-'+i,tipoAcao:'pos_venda',clienteId:ordens[i].clienteId,cliente:ordens[i].cliente,vendedorId:ordens[i].vendedorErpId,ordemId:ordens[i].id,ordemNumero:ordens[i].numero,objetivo:'Conferir a experiência depois da entrega',descricao:'Conferir acabamento e satisfação do cliente',data:hoje,status:'pendente',fase:'planejada',canal:'ligacao',prioridade:'normal',versao:1,atualizadoEm:hoje+'T10:00:00Z',atualizadoPor:'Conta de demonstração',...campos});
acoes.push(posDemo(2,{data:diaRelativo(-1)}),posDemo(4,{data:diaRelativo(3)}),posDemo(5,{status:'concluida',resultado:'Conclusão anterior sem contato confirmado'}));
const contatoConcluido={em:hoje+'T10:00:00Z',autor:'Ana Exemplo',resultadoContato:'outro',resultado:'Cliente satisfeito com a instalação e sem necessidade de ajustes.',relatoAtendimento:'Liguei para o cliente, conferi o acabamento e confirmei se a instalação atendeu ao combinado.',nota:'Cliente autorizou novo contato para avaliar sinalização interna.',concluida:true};
acoes.push(posDemo(3,{status:'concluida',resultado:contatoConcluido.resultado,relatoAtendimento:contatoConcluido.relatoAtendimento,contatoEm:contatoConcluido.em,contatos:[contatoConcluido]}));
const metas=baseDashboardDemo(hoje).metas;
export function respostaComercial(b,sessao={sub:'demo',master:true}){try{
 if(b.action==='mapasMentais')return Response.json(mapasDemo());
 if(b.action==='atalhosNf')return Response.json({planilha:'https://docs.google.com/spreadsheets/d/planilha-exemplo/edit#gid=0',pagamento:'https://docs.google.com/spreadsheets/d/pagamento-exemplo/edit?gid=0#gid=0',pasta:'https://drive.google.com/drive/folders/pasta-exemplo'});
 if(b.action==='consultarOrdensInstalacao'){const base=baseDashboardDemo(hoje),scope=resolverEscopo(sessao,base.catalogo,base.config,b.filtro);return Response.json(installationOrdersPage(base.ordens,scope,b));}
 if(['dashboard','dashboardDetalhe'].includes(b.action))return respostaDashboardDemo(b,sessao,hoje,{config,metas});
 if(b.action==='consultarClientes')return Response.json(consultarClientes({valor:{completo:true,clientes:Object.fromEntries(clientes.map(c=>[c.id,c]))},atualizado_em:new Date().toISOString()},b));
 const escopo=resolverEscopo(sessao, {vendedores},config,b.filtro);
 const os=ordens.filter(o=>pertence(o,escopo)),orcs=orcamentos.filter(o=>pertence(o,escopo));
 const baseDashboard=baseDashboardDemo(hoje),ordensDashboard=baseDashboard.ordens.filter(o=>o.empresaNome==='Impresilk'&&pertence(o,escopo));
 const clientesDashboard=[...new Map(ordensDashboard.map(o=>[o.clienteId,{id:o.clienteId,nome:o.cliente,responsavel:o.vendedor}])).values()];
 const respostaDetalhe=consultaDashboardOperacional(b,ordensDashboard,clientesDashboard,acoes,escopo,hoje);if(respostaDetalhe)return respostaDetalhe;
 if(b.action==='apoioComercial')return Response.json({catalogo:{vendedores:escopo.vendedores,produtos},config,metas:metas.filter(m=>!escopo.ids||escopo.ids.includes(m.vendedorId)),escopo,base:{acoes:acoes.filter(a=>!escopo.ids||escopo.ids.includes(a.vendedorId)),clientes:[],orcamentos:[]},fontes:{comercial_catalogo:{atualizadoEm:new Date().toISOString()}},consultadoEm:new Date().toISOString()});
 const carteira=apurarCarteiraHistorica({ordens,clientes,orcamentos:orcs,escopo,catalogo:{vendedores},fontes:{historico_status:{valor:{ok:true,desde:'2020-01-01',ate:hoje}}},hoje}),cs=carteira.clientes;
 // Exemplo isolado do e-mail da Ana. Nenhum valor é acrescentado aos indicadores gerais.
 if(sessao.sub==='ana-exemplo' && (!escopo.ids||escopo.ids.includes('101')) &&
    (b.action==='contatosEmail'||b.origemEmail===true||b.clienteId==='email-arco'||b.acao?.clienteId==='email-arco')){
   const empresa={id:'email-arco',nome:'Estúdio Arco',contato:'Marina Costa',responsavel:'Ana Exemplo',email:'marina@estudioarco.example',contatos:[]};
   cs.push(empresa);
   orcs.push({id:'orc-email-arco',numero:'8421',trabalho:'Letreiro em alto-relevo com base em ACM azul',situacao:'aberto',valor:4280,cliente:empresa.nome,clienteId:empresa.id,vendedorErpId:'101',vendedorNome:empresa.responsavel,dataCadastro:hoje});
   os.push({id:'os-email-arco',numero:'8218',tipo:'Normal',clienteId:empresa.id,cliente:empresa.nome,vendedor:'Ana Exemplo',vendedorErpId:'101',valor:980,data:diaRelativo(-60),dataAprovacao:diaRelativo(-60),itens:[{produto:'Adesivos de vitrine'}]});
 }
 if(b.action==='contatosEmail')return Response.json({contatos:contatosCarteira(cs)});
 if(b.action==='contextoRelacionamento'){
  const c=clientes.find(c=>String(c.id)===String(b.clienteId))||cs.find(c=>String(c.id)===String(b.clienteId));
  if(!c)return Response.json({erro:'Cliente não localizado.'},{status:404});
  const autorizado=cs.some(x=>x.id===c.id),todas=autorizado?os.filter(o=>o.clienteId===c.id).sort((a,b)=>b.data.localeCompare(a.data)):[],pagina=Math.max(1,Number(b.pagina)||1),tamanho=30,vendas=todas.slice((pagina-1)*tamanho,pagina*tamanho).map(o=>({...o,trabalho:(o.itens||[]).map(i=>i.produto).join(' · ')})),atividades=acoes.filter(a=>a.clienteId===c.id&&(!escopo.ids||escopo.ids.includes(a.vendedorId)));
  return Response.json({cliente:autorizado?c:clienteBasico(c),autorizado,orcamentos:orcs.filter(o=>o.clienteId===c.id),vendas,vendasCliente:vendas,acoes:atividades,timelineContatos:atividades.flatMap(a=>(a.contatos||[]).map(ct=>({...ct,acaoId:a.id}))),coberturaHistorica:carteira.coberturaHistorica,paginacao:{pagina,tamanho,total:todas.length,paginas:Math.max(1,Math.ceil(todas.length/tamanho)),temMais:pagina*tamanho<todas.length},fontes:{historico:{atualizadoEm:new Date().toISOString()}},consultadoEm:new Date().toISOString()});
 }
 if(b.action==='consultarPosVenda'){
  const candidatos=os.filter(o=>String(o.tipo).toLowerCase()==='normal'&&!o.cancelada&&(!b.vendasDesde||o.data>=b.vendasDesde)).sort((a,b)=>b.data.localeCompare(a.data)),pagina=Number(b.pagina)||1,tamanho=Number(b.tamanho)||20,daPagina=candidatos.slice((pagina-1)*tamanho,pagina*tamanho);
  const resultado=pedidosPosVendaPendentes(daPagina,acoes.filter(a=>!escopo.ids||escopo.ids.includes(a.vendedorId)),{incluirConcluidos:b.incluirConcluidos===true});
  return Response.json({...resultado,vendasDesde:b.vendasDesde??null,incluiConcluidos:b.incluirConcluidos===true,paginacao:{pagina,tamanho,total:candidatos.length,paginas:Math.max(1,Math.ceil(candidatos.length/tamanho)),temMais:pagina*tamanho<candidatos.length},cobertura:{totalCandidatos:candidatos.length,candidatosNaPagina:daPagina.length,verificadosNaPagina:daPagina.length,elegiveisNaPagina:resultado.elegiveisNaPagina,pendentesNaPagina:resultado.pendentesNaPagina,completa:true,criterio:'Entrega efetiva comprovada no PCP; os candidatos incluem pedidos antigos.'},coberturaHistorica:carteira.coberturaHistorica,consultadoEm:new Date().toISOString()});
 }
 if(b.action==='consultarPedido'){const p=os.find(o=>String(o.id)===String(b.ordemId));if(!p)return Response.json({erro:'Pedido fora da carteira autorizada.'},{status:403});const disponivel=p.id!=='os2';return Response.json({pedido:p,operacao:{estado:disponivel?'disponivel':'sem_vinculo',fonte:'PCP · demonstração',responsavelPCP:'Equipe de demonstração',pendencias:{estado:'nao_informado',itens:[],motivo:'Pendências estruturadas não disponíveis nesta fonte.'},pcpId:disponivel?'pcp-'+p.id:null,ordemId:p.id,status:p.elegivelPosVenda?'finalizada':'producao',rotuloStatus:p.elegivelPosVenda?'Entrega concluída':disponivel?'Em produção':'Vínculo não confirmado',previsaoEstimada:hoje,previsaoConfirmada:p.id==='os0'?hoje:null,entregaRealEm:p.entregaRealEm||null,elegivelPosVenda:p.elegivelPosVenda===true,encerradaERP:false,cancelada:false,atualizadoEm:new Date().toISOString(),consultadoEm:new Date().toISOString()},financeiro:{estado:'disponivel',temPagos:true,desdeDados:'2025-01-01',consultadas:[p.numero],abertos:p.numero==='9100'?[{id:'titulo-exemplo',os:'9100',valor:1150,pago:650}]:[],pagos:[],permutaDaOS:{}},fontes:{},consultadoEm:new Date().toISOString()});}
 if(b.action==='salvarAcao'){const anterior=acoes.find(a=>a.id===b.acao.id);if((anterior?.versao??null)!==(b.versao??null))return Response.json({erro:'A atividade mudou. Atualize antes de salvar.'},{status:409});const a=validarAcao({...anterior,...b.acao},escopo,{vendedores,clientes:cs,orcamentos:orcs,vendasCliente:[...os,...ordensDashboard].filter(o=>String(o.clienteId)===String(b.acao.clienteId)),clientesConsulta:[...clientes,...clientesDashboard].map(clienteBasico),cadastroCompleto:true,acaoAnterior:anterior||{}},'Conta de demonstração',new Date().toISOString());const nova={...a,versao:(anterior?.versao||0)+1,historico:[...(anterior?.historico||[]),{em:new Date().toISOString(),autor:'Conta de demonstração',descricao:a.descricao,anterior:anterior?Object.fromEntries(Object.entries(anterior).filter(([k])=>k!=='historico')):null}]};if(anterior)acoes[acoes.indexOf(anterior)]=nova;else acoes.push(nova);return Response.json({acao:nova});}
 if(b.action==='salvarMeta'){if(!escopo.gestor)return Response.json({erro:'Somente a direção cadastra metas.'},{status:403});const m=validarMeta(b.meta,{vendedores},'Conta de demonstração',new Date().toISOString());const i=metas.findIndex(x=>x.id===m.id);if(i>=0)metas[i]=m;else metas.push(m);return Response.json({meta:m});}
 if(b.action==='configurar'){if(!escopo.gestor)return Response.json({erro:'Somente a direção configura as regras.'},{status:403});config={...b.config,fichasProdutos:validarFichasProdutos(b.config.fichasProdutos,produtos,'Conta de demonstração',new Date().toISOString(),config.fichasProdutos),atualizadoEm:new Date().toISOString()};return Response.json({ok:true});}
 const base={criterioVendas:'aprovacao',ordens:os,orcamentos:orcs,clientes:cs,acoes:acoes.filter(a=>!escopo.ids||escopo.ids.includes(a.vendedorId)),config,meta:metaDoPeriodo(metas,escopo,{vendedores},b.filtro,config),coberturaHistorica:carteira.coberturaHistorica,cobertura:{desde:'2020-01-01',ate:hoje},coberturaOrcamentos:{desde:mes.slice(0,4)+'-01-01',ate:hoje}};
 const resposta={base,metas:metas.filter(m=>!escopo.ids||escopo.ids.includes(m.vendedorId)),relatorio:apurarComercial(base,b.filtro,hoje),financeiro:{temPagos:true,desdeDados:'2025-01-01',consultadas:os.map(o=>o.numero),abertos:[{id:'titulo-exemplo',os:'9100',valor:1150,pago:650}],pagos:[],permutaDaOS:{}},escopo,catalogo:{produtos,vendedores},config,fontes:{orcamentos:{atualizadoEm:new Date().toISOString()},ordens:{atualizadoEm:new Date().toISOString()}},avisos:['Demonstração com dados fictícios; nada é gravado no servidor.'],atualizadoEm:new Date().toISOString()};
 if(b.action==='painel'&&b.projecao==='central-v1'){
  const {ordens:_ordens,...baseCentral}=base;
  return Response.json({...resposta,projecao:'central-v1',base:baseCentral});
 }
 return Response.json(resposta);
 }catch(e){return Response.json({erro:e.message},{status:e.status||400});}}

export function funilComercialDemo(){return {atualizadoEm:new Date().toISOString(),escopo:'ATIVO',grupos:[{id:'1',nome:'Comercial · demonstração',fases:[{id:'1',nome:'Primeiro contato'},{id:'2',nome:'Negociação'},{id:'3',nome:'Visita técnica'}]}],cards:[{id:'1',clienteId:clientes[0].id,cliente:clientes[0].nome,titulo:'Fachada e comunicação visual',grupoId:'1',faseId:'2',fase:'Negociação',responsavel:'Ana Exemplo',responsavelId:'101',valor:12500,origem:'Indicação',status:'EM_ABERTO',ultimaInteracao:hoje}]};}

export function agendaComercialDemo(mes,sessao={sub:'demo',master:true}){const escopo=resolverEscopo(sessao,{vendedores},config,{});return {eventos:projetarAcoesComerciais(acoes,escopo,mes),vinculosLegados:[],fonte:'Comercial · demonstração',consultadoEm:new Date().toISOString()};}

// The analytical fixture and the operational dialogs share typed identities.
// This remains in-memory and review-only, including edits to actions and goals.
function consultaDashboardOperacional(b,ordens,clientes,acoes,escopo,hoje){
 if(b.action==='consultarPedido'&&String(b.ordemId).startsWith('demo-')){
  const p=ordens.find(o=>o.id===String(b.ordemId));if(!p)return Response.json({erro:'Pedido fora da carteira autorizada.'},{status:403});
  const pago=Math.round(p.valor*25)/100,aberto=Math.round((p.valor-pago)*100)/100;
  return Response.json({pedido:{...p,sinalPago:pago},operacao:{estado:'disponivel',fonte:'PCP · demonstração',ordemId:p.id,rotuloStatus:'Em produção',previsaoEstimada:hoje,previsaoConfirmada:null,entregaRealEm:null,elegivelPosVenda:false,pendencias:{estado:'nao_informado',itens:[]},atualizadoEm:hoje+'T08:00:00Z'},financeiro:{estado:'disponivel',temPagos:true,desdeDados:'2020-01-01',consultadas:[p.numero],abertos:[{id:'titulo-'+p.id,os:p.numero,valor:aberto,pago}],pagos:[],permutaDaOS:{}},consultadoEm:new Date().toISOString()});
 }
 if(b.action==='contextoRelacionamento'&&/^dc\d+$/.test(String(b.clienteId))){
  const cliente=clientes.find(c=>c.id===String(b.clienteId));if(!cliente)return Response.json({erro:'Cliente fora da carteira autorizada.'},{status:403});
  const todas=ordens.filter(o=>o.clienteId===cliente.id).sort((a,b)=>b.data.localeCompare(a.data)),pagina=Math.max(1,Number(b.pagina)||1),tamanho=30,vendas=todas.slice((pagina-1)*tamanho,pagina*tamanho),atividades=acoes.filter(a=>a.clienteId===cliente.id&&(!escopo.ids||escopo.ids.includes(a.vendedorId)));
  return Response.json({cliente,autorizado:true,orcamentos:[],vendas,vendasCliente:vendas,acoes:atividades,timelineContatos:[],coberturaHistorica:{completo:true,desde:todas.at(-1)?.data,ate:hoje},paginacao:{pagina,tamanho,total:todas.length,paginas:Math.max(1,Math.ceil(todas.length/tamanho)),temMais:pagina*tamanho<todas.length},fontes:{},consultadoEm:new Date().toISOString()});
 }
 return null;
}
