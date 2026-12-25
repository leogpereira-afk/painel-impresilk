import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import {verificarJwt,crachaRevogado} from '../_shared/cripto.ts';
import {contatosCarteira} from '../_shared/comercial-contatos-email.mjs';
import {consultarClientes} from '../_shared/consulta-clientes.mjs';
import {clienteBasico,vendedorOriginalPosVenda} from '../_shared/relacionamento-comercial.mjs';
import {contextoComercial} from '../_shared/comercial-contexto.ts';
import {escopoCobranca} from '../_shared/cobranca-acesso.ts';
import {consultarDashboard} from '../_shared/comercial-dashboard-consulta.ts';
import {consultarApoioComercial} from '../_shared/comercial-apoio.mjs';
import {consultarOrdensInstalacao} from '../_shared/acm-installation-orders.mjs';
import {lerHistoricoComercial,mesclarOrdensComerciais,janelasHistoricas} from '../_shared/carteira-historica.mjs';
import {consultarFinanceiroComercial,detalharVendasCliente,paginarVendasCliente,projetarVendaCliente,timelineContatosCliente,pedidosPosVendaPendentes} from '../_shared/comercial-consultas.ts';
import {consultarOperacoesComerciais,enriquecerVendasOperacao} from '../_shared/comercial-operacao.ts';
import {validarFichasProdutos} from '../_shared/fichas-produtos.mjs';
import {conferirValorComercial,pertence,validarPeriodo,validarAcao,gestorComercial,dataISO,apurarComercial,validarMeta,metaDoPeriodo} from '../_shared/comercial.mjs';
import {cabecalhosCors} from '../_shared/cors-painel.mjs';
const sb=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
const secret=Deno.env.get('PAINEL_JWT_SECRET')||'';
const corsDe=(req:Request)=>cabecalhosCors(req,{'Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'POST,OPTIONS'});
async function todas(criar:any){
 const tamanho=500,xs:any[]=[];
 for(let inicio=0;inicio<100000;inicio+=tamanho){
  const {data,error}=await criar().range(inicio,inicio+tamanho-1);
  if(error||!Array.isArray(data))throw Object.assign(new Error('Não foi possível ler todos os registros.'),{status:503});
  xs.push(...data);
  if(data.length<tamanho)return xs;
 }
 throw Object.assign(new Error('Consulta excedeu o limite. Reduza o período.'),{status:422});
}
const hojeLocal=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());

async function consultarAtalhosNf() {
  async function registro(colecao: string, id: string) {
    const {data, error} = await sb.from('painel_registros').select('registro')
      .eq('colecao', colecao).eq('id', id).maybeSingle();
    if (error) throw new Error('Falha ao consultar os atalhos de NF.');
    return data?.registro;
  }

  const config = await registro('comercial_atalhos', 'nf');
  const idGoogle = (id: unknown): id is string =>
    typeof id === 'string' && /^[A-Za-z0-9_-]{20,}$/.test(id);
  const pasta = idGoogle(config?.pastaId)
    ? `https://drive.google.com/drive/folders/${config.pastaId}` : null;

  const destinos = idGoogle(config?.pagamentoDocId)
    ? {pasta, pagamento: `https://docs.google.com/spreadsheets/d/${config.pagamentoDocId}/edit?gid=0#gid=0`}
    : {pasta};

  // A referência vem exclusivamente da configuração privada da direção.
  const id = config?.planilhaRegistroId;
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(id)) return {planilha: null, ...destinos};
  const planilha = await registro('planilhas', id);
  if (!idGoogle(planilha?.docId)) return {planilha: null, ...destinos};
  const gid = planilha.gid ?? '';
  const abaValida = (typeof gid === 'string' && /^\d*$/.test(gid))
    || (Number.isSafeInteger(gid) && gid >= 0);
  if (!abaValida) return {planilha: null, ...destinos};
  const url = `https://docs.google.com/spreadsheets/d/${planilha.docId}/edit`;
  return {planilha: gid === '' ? url : `${url}#gid=${gid}`, ...destinos};
}

Deno.serve(async(req:Request)=>{
 const headers={...corsDe(req),'Content-Type':'application/json','Cache-Control':'no-store'};
 const json=(v:any,status=200)=>new Response(JSON.stringify(v),{status,headers});
 if(req.method==='OPTIONS')return new Response('ok',{headers});if(req.method!=='POST')return json({erro:'Use POST.'},405);
 const token=(req.headers.get('authorization')||'').match(/^Bearer\s+(.+)$/i)?.[1];
 const sessao=secret&&token?await verificarJwt(token,secret):null;
 if(!sessao||await crachaRevogado(sb,'painel',sessao))return json({erro:'Entre novamente no Painel.',semSessao:true},401);
 if(!sessao.master && !(sessao.perms||[]).includes('*') && !(sessao.perms||[]).includes('orcamentos'))return json({erro:'Seu acesso não inclui o Comercial.'},403);
 try{
  const b=await req.json();if(!b||typeof b!=='object')return json({erro:'Solicitação inválida.'},400);const filtro=b.filtro||{},hoje=hojeLocal();
  // O treinamento também atende quem tem acesso comercial e ainda não tem carteira.
  // O cliente não escolhe a coleção, a edição ou o documento no banco.
  if(b.action==='mapasMentais'){
    const {data,error}=await sb.from('painel_registros').select('registro')
      .eq('colecao','comercial_atalhos').eq('id','mapas-v1').maybeSingle();
    if(error) return json({erro:'Não foi possível consultar o treinamento.'},503);
    if(!data?.registro) return json({erro:'O treinamento ainda não está disponível.'},404);
    return json(data.registro);
  }
  if(b.action==='atalhosNf')return json(await consultarAtalhosNf());
  // O curinga dá acesso a relatórios comerciais de toda a equipe. Só a
  // supervisão confirmada pode acrescentar dados financeiros a esses relatórios.
  const financeiroAmplo = async () => {
    if (sessao.master===true || !(sessao.perms||[]).includes('*')) return true;
    try { return (await escopoCobranca(sb,sessao)).tipo==='geral'; }
    catch { return false; }
  };
  if(b.action==='dashboard'||b.action==='dashboardDetalhe'){
    const acesso = {...sessao, bloquearFinanceiro:!(await financeiroAmplo())};
    return json(await consultarDashboard(sb,acesso,b,hoje));
  }
  if(b.action==='apoioComercial')return json(await consultarApoioComercial(sb,sessao,filtro));
  if(b.action==='consultarOrdensInstalacao')return json(await consultarOrdensInstalacao(sb,sessao,b));
  const periodo=validarPeriodo(filtro,hoje);
  let anteriorAcao:any=null;
  if(b.action==='salvarAcao'){const {data,error}=await sb.from('painel_registros').select('registro').eq('colecao','comercial_acoes').eq('id',String(b.acao?.id||'')).maybeSingle();if(error)throw error;anteriorAcao=data;}
  const inicioConsulta=Date.now();
  const ctx=await contextoComercial(sb,sessao,filtro,{
   hoje,acao:b.action,pedidoId:b.ordemId,clienteId:b.clienteId||b.acao?.clienteId||anteriorAcao?.registro?.clienteId,
   posVenda:b.action==='consultarPosVenda',operacaoCliente:b.action==='salvarAcao',
   historico:!['salvarMeta','configurar','consultarClientes'].includes(b.action),
  });
  const {escopo,catalogo,config,orcamentos,clientes,fontes,coberturaHistorica}=ctx;
  if(!catalogo.completo)return json({erro:'O catálogo de vendedores e produtos ainda não foi sincronizado. A direção pode conferir a integração.'},503);
  if(b.action==='consultarClientes')return json(consultarClientes(fontes.crm_clientes,{busca:b.busca,pagina:b.pagina}));
  if(b.action==='salvarMeta'){
   if(!gestorComercial(sessao))return json({erro:'Somente a direção pode cadastrar metas.'},403);
   const meta=validarMeta(b.meta,catalogo,String(sessao.nome||sessao.sub),new Date().toISOString());
   const {error}=await sb.rpc('painel_registro_gravar',{p_colecao:'comercial_metas',p_id:meta.id,p_registro:meta,p_anterior:b.anterior||null});
   if(error)return json({erro:'A meta mudou em outro acesso. Atualize antes de salvar.'},409);
   return json({meta});
  }
  if(b.action==='configurar'){
   if(!gestorComercial(sessao))return json({erro:'Configuração restrita à direção.'},403);
   const c=b.config;
   if(!c||![c.diasSemResposta,c.diasVencimento,c.diasReativacao].every(n=>Number.isInteger(n)&&n>=0&&n<=730))return json({erro:'Informe os prazos entre 0 e 730 dias.'},400);
   const ids=new Set((catalogo.vendedores||[]).map((v:any)=>String(v.id)));
   if(Object.values(c.vinculos||{}).some(id=>!ids.has(String(id))))return json({erro:'Vínculo de vendedor inválido.'},400);
   if(!Array.isArray(c.equipes||[])||(c.equipes||[]).some((e:any)=>!e.id||!e.nome||!Array.isArray(e.vendedores)||e.vendedores.some((id:string)=>!ids.has(id))))return json({erro:'Equipe inválida.'},400);
   if(c.calendario?.configurado && (!Array.isArray(c.calendario.diasSemana)||!c.calendario.diasSemana.every((n:number)=>Number.isInteger(n)&&n>=0&&n<=6)||!Array.isArray(c.calendario.feriados)||!c.calendario.feriados.every(dataISO)||Object.entries(c.calendario.excecoes||{}).some(([d,v])=>!dataISO(d)||typeof v!=='boolean')))return json({erro:'Calendário inválido.'},400);
   for(const campo of ['participantesMetas','excluidosMetas'])if(Object.hasOwn(c,campo)&&!(campo==='participantesMetas'&&c[campo]===null)&&(!Array.isArray(c[campo])||c[campo].some((id:any)=>typeof id!=='string'||!ids.has(id))||new Set(c[campo]).size!==c[campo].length))return json({erro:'Participantes e exclusões das metas devem usar IDs únicos do catálogo.'},400);
   const agora=new Date().toISOString();
   let fichasProdutos=config.fichasProdutos||{};
   if(Object.hasOwn(c,'fichasProdutos'))try{fichasProdutos=validarFichasProdutos(c.fichasProdutos,catalogo.produtos||[],String(sessao.nome||sessao.sub),agora,config.fichasProdutos||{});}catch(e){return json({erro:e.message||'Fichas de produtos inválidas.'},400);}
   const registro={diasSemResposta:c.diasSemResposta,diasVencimento:c.diasVencimento,diasReativacao:c.diasReativacao,vinculos:c.vinculos||{},equipes:c.equipes||[],calendario:c.calendario||null,participantesMetas:Object.hasOwn(c,'participantesMetas')?c.participantesMetas:config.participantesMetas??null,excluidosMetas:Object.hasOwn(c,'excluidosMetas')?c.excluidosMetas:config.excluidosMetas||[],fichasProdutos,atualizadoEm:agora,atualizadoPor:sessao.sub};
   const {error}=await sb.rpc('painel_registro_gravar',{p_colecao:'comercial_config',p_id:'regras',p_registro:registro,p_anterior:b.anterior||null});if(error)return json({erro:'As regras mudaram. Atualize e confira antes de salvar.'},409);return json({ok:true,config:registro});
  }
  const carregarAcoes=()=>todas(()=>{let q=sb.from('painel_registros').select('id,registro').eq('colecao','comercial_acoes').order('id');if(escopo.ids!==null)q=q.in('registro->>vendedorId',escopo.ids);return q;});
  if(b.action==='consultarPosVenda'){
   const vendasDesde=b.vendasDesde??null;
   if(vendasDesde!==null&&(!dataISO(vendasDesde)||vendasDesde>hoje))return json({erro:'Informe uma data inicial de vendas válida.'},400);
   const consultadoEm=new Date().toISOString(),candidatos=(ctx.vendasHistoricasAutorizadas||[]).filter((o:any)=>!vendasDesde||String(o.data).slice(0,10)>=vendasDesde);
   const pagina=paginarVendasCliente(candidatos,b.pagina??1,b.tamanho??20),ids=new Set(pagina.vendas.map((o:any)=>o.id)),daPagina=candidatos.filter((o:any)=>ids.has(String(o.id)));
   const detalhadas=await detalharVendasCliente(sb,daPagina,fontes.ordens?.valor||[],escopo,null,hoje);
   const operacoes=await consultarOperacoesComerciais(sb,detalhadas,consultadoEm),vendas=enriquecerVendasOperacao(detalhadas,operacoes);
   const porOrdem=new Map(vendas.map((o:any)=>[String(o.id),o]));
   // Só as O.S. autorizadas desta página podem localizar ações divergentes.
   // A vendedora recebe apenas um impedimento; os dados da outra carteira
   // continuam restritos. A direção pode conferir e corrigir o vínculo legado.
   const registros=porOrdem.size?await todas(()=>sb.from('painel_registros').select('id,registro').eq('colecao','comercial_acoes').eq('registro->>tipoAcao','pos_venda').in('registro->>ordemId',[...porOrdem.keys()]).order('id')):[];
   const acoes=registros.map((r:any)=>{
    const a=r.registro,o:any=porOrdem.get(String(a.ordemId)),visivel=escopo.gestor||escopo.ids?.includes(String(a.vendedorId)),vendedorOriginal=vendedorOriginalPosVenda(o,catalogo.vendedores||[]);
    if(!visivel||String(a.clienteId)!==String(o.clienteId))return {tipoAcao:'pos_venda',ordemId:String(o.id),clienteId:String(o.clienteId),acaoOculta:true,vinculoPosVendaDivergente:true};
    return {...a,vinculoPosVendaDivergente:!vendedorOriginal||String(a.vendedorId)!==vendedorOriginal};
   });
   const resultado=pedidosPosVendaPendentes(vendas,acoes,{incluirConcluidos:b.incluirConcluidos===true}),indisponiveis=vendas.filter((o:any)=>o.operacao?.estado==='indisponivel').length,semVinculo=vendas.filter((o:any)=>o.operacao?.estado==='sem_vinculo').length;
   return json({...resultado,vendasDesde,incluiConcluidos:b.incluirConcluidos===true,paginacao:{...pagina.paginacao,criterio:vendasDesde?`Vendas autorizadas desde ${vendasDesde}, pela data comercial da O.S.`:'Candidatos comerciais autorizados, independentemente do mês das vendas.'},cobertura:{totalCandidatos:pagina.paginacao.total,candidatosNaPagina:daPagina.length,verificadosNaPagina:detalhadas.length,elegiveisNaPagina:resultado.elegiveisNaPagina,pendentesNaPagina:resultado.pendentesNaPagina,concluidosNaPagina:resultado.concluidosNaPagina,operacaoIndisponivel:indisponiveis,semVinculo,completa:!indisponiveis&&!semVinculo&&detalhadas.length===daPagina.length,criterio:'Entrega efetiva comprovada no PCP; pós-venda concluído exige contato confirmado com resultado e relato do atendimento. A paginação conta candidatos, não um total definitivo de pós-vendas.'},coberturaHistorica,fontes:{vendas:{fonte:'Histórico comercial do Painel',atualizadoEm:coberturaHistorica?.atualizadoEm||null},operacao:{fonte:'PCP',consultadoEm}},consultadoEm});
  }
  if(b.action==='contextoRelacionamento'){
   if(!fontes.crm_clientes?.valor?.completo)return json({erro:'O cadastro de clientes ainda não foi sincronizado por completo.'},503);
   const c=Object.values(fontes.crm_clientes.valor.clientes||{}).find((c:any)=>String(c.id)===String(b.clienteId))||clientes.find((c:any)=>String(c.id)===String(b.clienteId));
   if(!c)return json({erro:'Cliente não localizado. Consulte novamente.'},404);
   const consultadoEm=new Date().toISOString(),autorizado=clientes.some((x:any)=>String(x.id)===String(b.clienteId));
   // A contagem usa todo o histórico autorizado. Carregar itens e consultar a
   // unicidade global dos números no PCP só para as vendas da página pedida.
   const {vendas:pagina,paginacao}=paginarVendasCliente(ctx.vendasCliente||[],b.pagina??1,b.tamanho??20);
   const detalhes=await detalharVendasCliente(sb,pagina,fontes.ordens?.valor||[],escopo,String(b.clienteId),hoje);
   const porId=new Map(detalhes.map((o:any)=>[String(o.id),o]));
   if(pagina.some((o:any)=>porId.get(o.id)?.data!==o.data))return json({erro:'O histórico do cliente mudou. Consulte novamente.'},503);
   const operacoes=await consultarOperacoesComerciais(sb,detalhes,consultadoEm);
   const vendas=enriquecerVendasOperacao(pagina.map((o:any)=>porId.get(o.id)),operacoes).map(projetarVendaCliente);
   const acoes=(await carregarAcoes()).map((a:any)=>a.registro).filter((a:any)=>String(a.clienteId)===String(b.clienteId));
   return json({cliente:{...clienteBasico(c),...(autorizado?{telefone:String((c as any).telefone||''),celular:String((c as any).celular||''),email:String((c as any).email||'')}: {})},autorizado,orcamentos:orcamentos.filter((o:any)=>String(o.clienteId)===String(b.clienteId)).map((o:any)=>({id:o.id,numero:o.numero,trabalho:o.trabalho,situacao:o.situacao,clienteId:o.clienteId,valor:conferirValorComercial(o).valor??null})),vendas,vendasCliente:vendas,paginacao,acoes,timelineContatos:timelineContatosCliente(acoes),coberturaHistorica,fontes:{clientes:{fonte:'Mubisys sincronizado',atualizadoEm:fontes.crm_clientes.atualizado_em||null},vendas:{fonte:'Histórico comercial do Painel',atualizadoEm:coberturaHistorica?.atualizadoEm||null},operacao:{fonte:'PCP',consultadoEm}},consultadoEm});
  }
  if(b.action==='consultarPedido'){
   const autorizada=(ctx.ordensAutorizadas||[]).find((o:any)=>String(o.id)===b.ordemId);
   if(!autorizada)return json({erro:'Pedido fora do seu acesso ou não localizado.'},403);
   const consultadoEm=new Date().toISOString();
   const detalhadas=await detalharVendasCliente(sb,[autorizada],fontes.ordens?.valor||[],escopo,String(autorizada.clienteId),hoje);
   if(!detalhadas.length)return json({erro:'Este pedido não possui identificação comercial verificável.'},422);
   const operacoes=await consultarOperacoesComerciais(sb,detalhadas,consultadoEm),pedido=enriquecerVendasOperacao(detalhadas,operacoes)[0];
   return json({pedido:projetarVendaCliente(pedido),operacao:operacoes.get(b.ordemId),financeiro:await consultarFinanceiroComercial(sb,await financeiroAmplo()?[pedido]:[],consultadoEm),fontes:{comercial:{fonte:'Histórico comercial do Painel',atualizadoEm:pedido.atualizado_em||null},operacao:{fonte:'PCP',consultadoEm}},consultadoEm});
  }
  if(b.action==='salvarAcao'){
   const anterior=anteriorAcao;if(anterior && !escopo.gestor&&!escopo.ids.includes(anterior.registro.vendedorId))return json({erro:'Esta ação pertence a outra vendedora.'},403);
   if(anterior?.registro?.tipoAcao==='pos_venda'){
    const alterouVinculo=['tipoAcao','clienteId','ordemId'].some(k=>Object.hasOwn(b.acao||{},k)&&String(b.acao[k]??'')!==String(anterior.registro[k]??''));
    if(alterouVinculo)return json({erro:'O vínculo de pós-venda preserva o tipo, o cliente e a O.S. original. Edite o atendimento nesta ação.'},400);
   }else if(anterior&&b.acao?.tipoAcao==='pos_venda')return json({erro:'Crie o pós-venda a partir da O.S. entregue.'},400);
   const entrada={...anterior?.registro,...b.acao,...(b.acao?.confirmarContato===true?{resultado:b.acao.resultado??'',resultadoContato:b.acao.resultadoContato??null,relatoAtendimento:b.acao.relatoAtendimento??'',nota:b.acao.nota??'',motivoPerda:b.acao.motivoPerda??'',observacaoPerda:b.acao.observacaoPerda??''}: {})};
   const a=validarAcao(entrada,escopo,{acaoAnterior:anterior?.registro||{},vendedores:catalogo.vendedores,orcamentos,clientes,vendasCliente:ctx.vendasCliente||[],clientesConsulta:Object.values(fontes.crm_clientes?.valor?.clientes||{}).map(clienteBasico),cadastroCompleto:fontes.crm_clientes?.valor?.completo===true},String(sessao.nome||sessao.sub),new Date().toISOString());
   if(anterior?.registro?.compromissoId)a.compromissoId=anterior.registro.compromissoId;
   const novoPosVenda=!anterior&&a.tipoAcao==='pos_venda',conflitoPosVenda='Já existe uma ação de pós-venda para este pedido. Atualize e abra a ação existente para registrar o atendimento.';
   if(novoPosVenda){
    // Validar cliente, carteira e entrega vem antes desta consulta. Todas as
    // criações para a mesma O.S. disputam o mesmo ID e a trava/versionamento
    // já existentes na RPC; nunca reaproveitamos o registro silenciosamente.
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(a.ordemId));
    a.id='pv-'+Array.from(new Uint8Array(hash)).map(n=>n.toString(16).padStart(2,'0')).join('').slice(0,48);
    const [{data:canonica,error:erroCanonica},legadas]=await Promise.all([
     sb.from('painel_registros').select('id').eq('colecao','comercial_acoes').eq('id',a.id).maybeSingle(),
     todas(()=>sb.from('painel_registros').select('id,status:registro->>status').eq('colecao','comercial_acoes').eq('registro->>tipoAcao','pos_venda').eq('registro->>ordemId',a.ordemId).order('id')),
    ]);
    if(erroCanonica)throw Object.assign(new Error('Não foi possível conferir a ação de pós-venda existente.'),{status:503});
    if(canonica||legadas.some((x:any)=>x.status!=='concluida'))return json({erro:conflitoPosVenda},409);
   }
   const {data,error}=await sb.rpc('painel_comercial_salvar_acao',{p_id:a.id,p_vendedor:a.vendedorId,p_registro:a,p_versao:novoPosVenda?null:b.versao??null,p_autor:String(sessao.sub),p_autorizados:escopo.gestor?null:escopo.ids});
   if(error)return json({erro:novoPosVenda?conflitoPosVenda:'A atividade mudou em outro acesso. Atualize antes de salvar.'},409);return json({acao:data});
  }
  if(b.action!=='painel'&&b.action!=='contatosEmail')return json({erro:'Ação inválida.'},400);
  if(!fontes.orcamentos || !fontes.crm_clientes?.valor?.completo)return json({erro:'As fontes de orçamentos e clientes ainda não estão disponíveis.'},503);
  // A caixa usa a mesma carteira (responsável, propostas e compras históricas).
  // Não montar relatório, metas ou conciliação financeira só para obter endereços.
  if(b.action==='contatosEmail')return json({contatos:contatosCarteira(clientes)});
  const inicio=`${Number(periodo.de.slice(0,4))-1}-01-01`;
  // As páginas da janela por aprovação usam o mesmo limite de concorrência
  // do histórico compacto. Somente a janela por aprovação pede itens.
  const inicioJanela=Date.now();
  const [ordensBrutas,registrosAcoes,marcacoes,registrosMetas]=await Promise.all([
   lerHistoricoComercial(sb,{de:inicio,ate:periodo.ate}),
   carregarAcoes(),
   todas(()=>sb.from('painel_registros').select('id,registro').eq('colecao','ov_orc').order('id')),
   todas(()=>{let q=sb.from('painel_registros').select('id,registro').eq('colecao','comercial_metas').order('id');if(escopo.ids!==null)q=q.in('registro->>vendedorId',escopo.ids);return q;}),
  ]);
  const inicioCalculos=Date.now();
  // Nomes de origem são legados. O segundo filtro, por identidade, é obrigatório.
  // A tabela conserva o histórico; o cache normalizado traz tipo e cliente das O.S. recentes.
  const recentes=(fontes.ordens?.valor||[]).filter((o:any)=>o.data<=periodo.ate);
  const ordens=mesclarOrdensComerciais(ordensBrutas.map((o:any)=>({...o,valorBruto:o.bruto})),recentes,fontes.ordens?.atualizado_em).filter((o:any)=>pertence(o,escopo)&&o.dataAprovacao>=inicio&&o.dataAprovacao<=periodo.ate);
  const acoes=registrosAcoes.map((a:any)=>({...a.registro}));
  const permitidos=new Map(orcamentos.map((o:any)=>[String(o.id),o]));
  for(const m of marcacoes){const o:any=permitidos.get(String(m.id)),v=m.registro||{};if(!o)continue;
   Object.assign(o,{situacaoErp:o.situacao,situacaoLocal:['ganho','perdido'].includes(v.situacao)?v.situacao:null,situacao:['ganho','perdido'].includes(v.situacao)?v.situacao:o.situacao,acompanhamento:{nota:v.nota||'',ultimoContato:v.contatoEm||null,contatoEm:v.contatoEm||null,contatoConfirmado:!!v.contatoEm,origemContatoLegado:v.chamadoEm?'abertura_canal_legada':null,proximoToque:v.proximoToque||null,motivoPerdaId:v.motivoPerdaId||null}});
   if(dataISO(v.proximoToque)&&!['ganho','perdido'].includes(v.situacao)&&o.situacao==='aberto')acoes.push({id:'mesa-'+m.id,origem:'mesa',compromissoId:v.compromissoId||null,vendedorId:o.vendedorErpId||o.vendedorId||null,clienteId:o.clienteId,cliente:o.cliente,orcamentoId:o.id,valor:o.valor,descricao:v.nota||'Retorno combinado na mesa de orçamentos',nota:v.nota||'',data:v.proximoToque,status:'pendente',atualizadoEm:v.atualizadoEm||null,contatoEm:v.contatoEm||null,vendedorNome:o.vendedorNome});
  }
  const atualizado=ordensBrutas.map((o:any)=>o.atualizado_em).sort().at(-1)||null;
  const porJanelas=(recurso:string,legado:any)=>{
   const carga=fontes.comercial_carga_status?.valor;if(!carga)return {...legado,fonte:'legado'};
   const janelas=janelasHistoricas(carga,recurso),janela=janelas.find((j:any)=>j.desde<=periodo.de&&j.ate>=periodo.de);
   return {desde:janela?.desde||null,ate:janela?.ate||null,janelas,fonte:'comercial_carga_status'};
  };
  const cobertura=porJanelas('ordens_aprovacao',{desde:null,ate:null});
  const coberturaOrcamentos=porJanelas('orcamentos',{desde:fontes.orcamentos.atualizado_em?.slice(0,4)+'-01-01',ate:fontes.orcamentos.atualizado_em?.slice(0,10)});
  const configPublica=escopo.gestor?config:{diasSemResposta:config.diasSemResposta,diasVencimento:config.diasVencimento,diasReativacao:config.diasReativacao,calendario:config.calendario,fichasProdutos:config.fichasProdutos||{}};
  const metas=registrosMetas.map((r:any)=>r.registro);
  const meta=metaDoPeriodo(metas,escopo,catalogo,periodo,config);
  const bases={criterioVendas:'aprovacao',ordens,orcamentos:orcamentos.map(conferirValorComercial),clientes,acoes,meta,config:configPublica,cobertura,coberturaHistorica,coberturaOrcamentos};
  const relatorio=apurarComercial(bases,filtro,hoje);
  const inicioFinanceiro=Date.now();
  const financeiro=await consultarFinanceiroComercial(sb,await financeiroAmplo()?relatorio.vendas:[]);
  const inicioResposta=Date.now();
  // Só a Central pede esta projeção. A importação de Indústrias e clientes
  // anteriores ainda recebem o histórico completo. A apuração é sempre igual.
  const central=b.projecao==='central-v1';
  const saida=central?{projecao:'central-v1',base:{...bases,ordens:undefined}}:{base:bases};
  const resposta=json({...saida,relatorio,financeiro,metas,escopo:{...escopo,nomes:undefined},catalogo:{produtos:catalogo.produtos||[],vendedores:escopo.vendedores},config:escopo.gestor?config:{diasSemResposta:config.diasSemResposta,diasVencimento:config.diasVencimento,diasReativacao:config.diasReativacao,calendario:config.calendario,fichasProdutos:config.fichasProdutos||{}},fontes:Object.fromEntries(Object.entries(fontes).map(([k,v]:any)=>[k,{atualizadoEm:v.atualizado_em}])),ordensEm:atualizado,avisos:[...(fontes.status?.valor?.fontesQueFalharam?.length?['A sincronização teve falhas. Confira os horários das fontes; os últimos dados válidos foram preservados.']:[]),'Metas cadastradas pela direção no Painel, por vendedora e mês. Realizado por O.S. normal, líquida, na data de aprovação. Não são metas importadas do Mubisys.','Devoluções sem vínculo não são abatidas automaticamente.','Histórico sem tipo da O.S. requer nova leitura do ERP; não compõe o realizado verificável.','A cobertura dos orçamentos é informada pelas janelas de sincronização. Datas de envio, versões e conversão em pedido não foram confirmadas pela integração.'],atualizadoEm:[atualizado,fontes.ordens?.atualizado_em].filter(Boolean).sort().at(-1)||null});
  const fim=Date.now();
  // Em consultas lentas, registrar só as durações. Sem filtros, valores ou identidade.
  if(fim-inicioConsulta>=2500)console.info('comercial.duracao_ms',JSON.stringify({
    contexto:inicioJanela-inicioConsulta,janela:inicioCalculos-inicioJanela,
    calculos:inicioFinanceiro-inicioCalculos,financeiro:inicioResposta-inicioFinanceiro,
    resposta:fim-inicioResposta,total:fim-inicioConsulta,central,
  }));
  return resposta;
 }catch(e){return json({erro:e?.status?e.message:'A consulta comercial não foi concluída. Tente atualizar.',codigo:e?.codigo||null},e?.status||503);}
});
