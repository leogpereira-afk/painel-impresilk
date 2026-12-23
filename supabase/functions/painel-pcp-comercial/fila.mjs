import { normal, pertence, resolverEscopo, gestorComercial } from '../_shared/comercial.mjs';
import { dia, somarDias, diasAgenda, canceladaPCP, canceladaNoERP, encerradaERP } from '../_shared/agenda-pcp.ts';
import { causa, historico, motivoValido, movimentosEfetivos, ocorrenciasDaOrdem, responsavelAtual } from './retrabalho.mjs';
import { equipePcp } from './pessoas.mjs';
import { medirPassagens, saidaRegularizada } from './tempos.mjs';
import { contarFotosPcp, fotosPcp } from './fotos.mjs';

const abertas = new Set(['aguardando','designer','producao','instalacao','pronto','retrabalho']);
const comandosFoto=new Set(['anexar','foto','fotos']);
const texto = v => typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
const instante = v => !!v && Number.isFinite(Date.parse(v));
const lista = v => Array.isArray(v) ? v : [];
export class ErroPcp extends Error {
  constructor(status, mensagem) { super(mensagem); this.status=status; }
}
export function exigir(condicao, status, mensagem) {
  if (!condicao) throw new ErroPcp(status,mensagem);
}
const negar = 'Acesso ao PCP Comercial não liberado para esta conta.';
const indisponivel = 'Não foi possível conferir a fila do PCP. Tente novamente.';
const conflito = 'A ordem mudou em outro acesso. Atualize e confira antes de repetir.';
const uuid=v=>typeof v==='string'&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(v);
const gestao=a=>a.geral===true&&a.gestao!==false;
const podeAtribuir=a=>gestao(a)&&a.podeMover===true;
async function pessoas(sb,id){
  try{return await equipePcp(sb,id);}
  catch{throw new ErroPcp(503,'Não foi possível consultar a equipe no RH. Tente novamente.');}
}
async function validarFicha(sb,id){
  if(id==null)return null;
  exigir(typeof id==='string'&&id.trim()===id&&id.length>0&&id.length<=180&&!id.includes('\u0000'),400,'Escolha uma ficha do RH.');
  const [pessoa]=await pessoas(sb,id);
  exigir(pessoa,400,'Ficha indisponível. Atualize a equipe do RH.');
  return pessoa;
}
async function consultar(q) {
  const {data,error}=await q;
  exigir(!error,503,indisponivel);
  return data;
}
export const permiteComercial = s => !!s?.sub && (gestorComercial(s) || lista(s.perms).includes('orcamentos'));

// O catálogo e os papéis vêm do servidor mesmo se a aba ficou aberta
// quando o vínculo do vendedor ou o acesso ao PCP foram alterados.
export async function acessoAtual(sb,sessao) {
  exigir(permiteComercial(sessao),403,negar);
  const [pessoa,conta,base,config] = await Promise.all([
    consultar(sb.from('acesso_conta').select('id,nome,ativo,trocar_senha,valido_ate').eq('usuario',sessao.sub).maybeSingle()),
    consultar(sb.from('painel_contas').select('nome,permissoes,vendedor_id').eq('usuario',sessao.sub).maybeSingle()),
    consultar(sb.from('painel_cache').select('valor').eq('chave','comercial_catalogo').maybeSingle()),
    consultar(sb.from('painel_registros').select('registro').eq('colecao','comercial_config').eq('id','regras').maybeSingle()),
  ]);
  const master=sessao.master===true;
  exigir(pessoa?.id && pessoa.ativo===true && !pessoa.trocar_senha &&
    (!pessoa.valido_ate || dia(pessoa.valido_ate)>=dia(new Date())),403,negar);
  const papeis=await consultar(sb.from('acesso_papel').select('sistema,papel,login,ativo')
    .eq('conta_id',pessoa.id).in('sistema',['painel']));
  const painel=lista(papeis).find(p=>p.sistema==='painel');
  exigir(painel?.ativo===true&&(!painel.login||painel.login===sessao.sub),403,negar);
  const s={sub:sessao.sub,master,perms:lista(conta?.permissoes),vend:conta?.vendedor_id||''};
  exigir(permiteComercial(s),403,negar);
  // Uma permissão ampliada só vale após a nova sessão.
  if(!master&&!gestorComercial(sessao))s.perms=['orcamentos'];
  const catalogo=base?.valor;
  exigir(catalogo?.completo===true&&Array.isArray(catalogo.vendedores),503,indisponivel);
  let escopo;
  try { escopo=resolverEscopo(s,catalogo,config?.registro||{}); }
  catch { throw new ErroPcp(403,'Confira o vínculo com seu vendedor do Mubisys na Central Comercial.'); }
  const gerente=escopo.ids===null;
  exigir(gerente || (escopo.nomes.length===1&&escopo.nomes[0]&&escopo.vendedores.length===1),403,
    'A carteira não tem um vendedor único. Consulte a direção.');
  const proprio=escopo.vendedores.find(v=>String(v.id)===String(escopo.vendedorId));
  const meuVendedor=proprio && escopo.nomes.includes(normal(proprio.nome)) ? texto(proprio.nome) : null;
  // O acesso ampliado é individual, exclusivo desta fila e não confere poderes de gestão.
  const permissao=gerente?null:await consultar(sb.from('painel_pcp_comercial_visao')
    .select('conta_id').eq('conta_id',pessoa.id).maybeSingle());
  const geral=gerente||permissao?.conta_id===pessoa.id;
  if(geral&&!gerente)escopo={...escopo,vendedores:catalogo.vendedores};
  return {escopo,geral,gestao:gerente,meuVendedor,podeMover:true,podeAnotar:true,usuario:s.sub,
    autor:texto(pessoa.nome||conta?.nome||s.sub).slice(0,150)};
}

function emVisita(o,hoje) {
  if(o.tipo==='interno'||o.horaRetorno||o.retornoEm||!(o.horaSaida||o.saidaEm))return false;
  if(saidaRegularizada(o))return false;
  const saida=dia(o.saidaEm)||dia(o.instalacao?.data);
  const dias=diasAgenda(o);
  return !!saida&&(saida===hoje||(saida<hoje&&dias.includes(saida)&&dias.includes(hoje)));
}

// O PCP mantém as baixas, a agenda e a saída. Um pedido pronto para
// retirada não é uma entrega. Pagamentos e notas fiscais não participam.
export function origem(o,hoje) {
  if((!o.pcpId&&!o.abertaMubisys)||o.ambigua)return 'conferir';
  if((o.retrabalho && (o.filhaAberta??!o.dataResolvido))||o.osOriginal||o.retrabalhoERP)return 'retrabalho';
  if(emVisita(o,hoje))return 'instalacao';
  if(o.liberadoPCP && (o.tipo==='interno'||o.paradoClienteEm||o.avisadoEm))return 'pronto';
  if(['producao','em producao','concluido','concluida','pausado','pausada'].includes(normal(o.statusERP))||o.liberadoPCP)return 'producao';
  return 'aguardando';
}

// Uma anotação não muda a etapa. Fatos operacionais novos prevalecem sobre
// o último ajuste manual, sem tocar em check-in, liberação ou baixa.
function marco(o,base) {
  return JSON.stringify([base,o.statusERP,o.liberadoPCP,o.saidaEm,o.horaSaida,o.retornoEm,
    o.horaRetorno,o.paradoClienteEm,o.avisadoEm,o.dataResolvido,o.retrabalho,o.filhaAberta]);
}
// A carteira integral vem da consulta protegida. A baixa manual da
// instalação não retira uma O.S. que o Comercial ainda vê no Mubisys.
const chaveOrdem = o => o.chave || o.numero;
function autorizada(o,a) {
  if(o.abertaMubisys===false&&!o.finalizadaEm)return false;
  if(o.abertaMubisys!==true&&(!o.pcpId||canceladaPCP(o)||canceladaNoERP(o)||
    (o.cancelamento?.cancelar===true&&texto(o.cancelamento.motivo))))return false;
  if(a.geral)return true;
  const nomes=[o.vendedorERP,o.vendedor].map(normal).filter(Boolean);
  return !o.ambigua && nomes.length>0 && nomes.every(vendedor=>pertence({vendedor},a.escopo));
}
function pendencia(o,etapa) {
  if(o.ambigua||o.origemId&&o.pcpId!==o.origemId)return 'Confira o vínculo desta O.S. no PCP.';
  if(o.abertaMubisys&&!o.pcpId)return 'O.S. no Mubisys sem vínculo único com o PCP. Somente consulta.';
  if(o.abertaMubisys&&o.baixaLocalEm)return 'Baixa no PCP de instalação. A O.S. continua aberta no Mubisys.';
  if(o.abertaMubisys&&canceladaPCP(o))return 'Cancelada na instalação. A O.S. continua aberta no Mubisys.';
  if(!texto(o.numero))return 'O.S. sem número no PCP. Confira o cadastro de origem.';
  if(o.numeroRepetido)return 'Outra O.S. tem o mesmo número. Os dados e o histórico desta ordem são independentes.';
  if(!o.abertaMubisys&&(o.erpComSaldo||o.erpSaiuDaCarteiraEm))return 'O ERP sinalizou encerramento. O PCP ainda precisa conferir a entrega.';
  if(normal(o.statusERP).startsWith('pausad'))return 'O.S. pausada no Mubisys.';
  if(etapa==='producao'&&o.liberadoPCP&&o.tipo!=='interno')return 'Liberada para instalação. Aguardando saída da equipe.';
  return '';
}
export function projetar(o,a,hoje) {
  if(!autorizada(o,a))return null;
  const diarioValido=!o.ambigua&&(!o.origemId||o.origemId===o.pcpId);
  const base=origem(o,hoje);
  const ajuste=diarioValido&&o.ajuste;
  const aplicado=abertas.has(ajuste?.etapa)&&ajuste.marco===marco(o,base);
  const finalizada=!o.abertaMubisys&&!!o.finalizadaEm;
  const etapa=finalizada?'finalizado':aplicado?ajuste.etapa:base;
  const podeAnotar=!!(a.podeAnotar&&o.pcpId&&diarioValido);
  const vendedor=texto(o.vendedorERP||o.vendedor);
  const nome=a.escopo.vendedores.find(v=>normal(v.nome)===normal(vendedor))?.nome;
  const divergencia=o.vendedorERP&&o.vendedor&&normal(o.vendedorERP)!==normal(o.vendedor);
  return {id:chaveOrdem(o),numero:texto(o.numero)||'Sem número',cliente:texto(o.cliente)||'Cliente não informado',
    telefone:o.ambigua?'':texto(o.whatsapp).slice(0,50),vendedor:o.ambigua?'':texto(nome||vendedor),
    etapa,concluidaEm:finalizada?o.finalizadaEm:null,baixaLocal:!!(o.abertaMubisys&&o.baixaLocalEm),
    ...(gestao(a)&&aplicado&&etapa==='retrabalho'?causa(ajuste):null),
    ...(etapa==='designer'?{aguardaAprovacao:aplicado&&ajuste.aguardaAprovacao===true}:{}),
    totalObservacoes:diarioValido?Number(o.totalObservacoes)||0:0,
    pendencia:divergencia?'Confira o vendedor. O cadastro comercial e o PCP divergem.':
      finalizada?'':pendencia(o,etapa),
    podeAnotar,podeMover:!!(podeAnotar&&a.podeMover&&abertas.has(etapa)),
    versao:[o.carimbo||'',o.rev||0,etapa].join('|')};
}

function detalhe(o,a,hoje) {
  const ordem=projetar(o,a,hoje);
  exigir(ordem,404,'O.S. indisponível nesta carteira.');
  const j=ordem.podeAnotar?o.diario:null;
  const observacoes=lista(j?.observacoes).map(({autor,em,texto})=>({autor,em,texto}));
  const movimentacoes=historico(lista(j?.movimentacoes),gestao(a),gestao(a),podeAtribuir(a),lista(j?.atribuicoes));
  for(const {autor,em,aguardaAprovacao} of lista(j?.aprovacoes))movimentacoes.push({autor,em,aguardaAprovacao});
  if(ordem.concluidaEm)movimentacoes.push({autor:encerradaERP(o)?'Mubisys':texto(o.finalizadoPor)||'PCP',em:o.finalizadaEm,para:'finalizado'});
  else if(instante(o.reabertaEm))movimentacoes.push({autor:texto(o.reabertaPor)||'PCP',em:o.reabertaEm,de:'finalizado',para:ordem.etapa});
  else if(o.erpCarteira?.aberta===true&&instante(o.erpCarteira.em))movimentacoes.push({autor:'Mubisys',em:o.erpCarteira.em,de:null,para:ordem.etapa});
  movimentacoes.sort((x,y)=>Date.parse(y.em)-Date.parse(x.em));
  return {ordem,observacoes,movimentacoes};
}
function mesmaMovimentacao(salvo,b) {
  if(!salvo.para||salvo.para!==b.etapa||salvo.desfazerDe!==b.desfazerDe)return false;
  if(b.etapa!=='retrabalho'||b.desfazerDe)return true;
  const dados=causa(b);
  return !!dados&&dados.setor===salvo.setor&&dados.tipoFalha===salvo.tipoFalha&&dados.motivo===salvo.motivo&&
    (salvo.responsavel?.id??null)===(b.responsavelId??null);
}

export async function preparar(o,a,b,agora,sb) {
  const hoje=dia(agora);
  const ordem=projetar(o,a,hoje);
  exigir(ordem,404,'O.S. indisponível nesta carteira.');
  exigir(ordem.podeAnotar,409,'Confira o vínculo da O.S. com o PCP antes de registrar alterações.');
  const mover=b.action==='mover',atribuir=b.action==='atribuir',aprovar=b.action==='aprovacao';
  exigir(!(mover||aprovar)||a.podeMover,403,'A movimentação exige acesso à carteira do PCP.');
  exigir(!mover||b.responsavelId==null||podeAtribuir(a),403,negar);
  exigir(!atribuir||podeAtribuir(a),403,negar);
  exigir(uuid(b.chave),400,'Identificação da gravação inválida.');
  const j=o.diario||{};
  const atribuicoes=lista(j.atribuicoes);
  const aprovacoes=lista(j.aprovacoes);
  const eventos=[...lista(j.observacoes),...lista(j.movimentacoes),...atribuicoes,...aprovacoes];
  const salvo=eventos.find(e=>e.chave===b.chave);
  const mensagem=typeof b.texto==='string'?b.texto.trim():'';
  const justificativa=typeof b.justificativa==='string'?b.justificativa.trim():'';
  if(salvo){
    const igual=aprovar?typeof b.aguardaAprovacao==='boolean'&&salvo.aguardaAprovacao===b.aguardaAprovacao:
      atribuir?salvo.eventoId===b.eventoId&&salvo.justificativa===justificativa&&
      (salvo.responsavel?.id??null)===b.responsavelId:
      mover?mesmaMovimentacao(salvo,b):salvo.texto===mensagem&&!!mensagem;
    exigir(salvo.usuario===a.usuario&&igual,409,conflito);
    return null;
  }
  const proximo={...j,origemId:o.pcpId,rev:(j.rev||0)+1};
  const cabecalho={autor:a.autor,usuario:a.usuario,em:agora,chave:b.chave};
  if(aprovar){
    exigir(ordem.podeMover&&ordem.etapa==='designer'&&ordem.versao===b.versao,409,conflito);
    const {aguardaAprovacao}=b;
    exigir(typeof aguardaAprovacao==='boolean'&&aguardaAprovacao!==ordem.aguardaAprovacao,400,'Escolha outra situação de aprovação.');
    proximo.aprovacoes=[{...cabecalho,aguardaAprovacao},...aprovacoes];
    proximo.ajuste={...j.ajuste,aguardaAprovacao};
  }else if(atribuir){
    exigir(ordem.versao===b.versao,409,conflito);
    exigir(uuid(b.eventoId)&&b.responsavelId!==undefined&&motivoValido(b.justificativa),400,
      'Confirme a ocorrência, escolha a ficha ou Em apuração e justifique em até 500 caracteres.');
    const entrada=movimentosEfetivos(lista(j.movimentacoes)).find(m=>m.chave===b.eventoId);
    exigir(entrada?.para==='retrabalho'&&causa(entrada),409,conflito);
    const anterior=responsavelAtual(entrada,atribuicoes);
    exigir((anterior?.id??null)!==b.responsavelId,400,'Escolha outra pessoa ou altere para Em apuração.');
    const responsavel=await validarFicha(sb,b.responsavelId);
    proximo.atribuicoes=[{...cabecalho,eventoId:entrada.chave,anterior,responsavel,justificativa},...atribuicoes];
  }else if(mover){
    exigir(ordem.podeMover&&ordem.versao===b.versao,409,conflito);
    exigir(abertas.has(b.etapa)&&b.etapa!==ordem.etapa,400,'Escolha outra etapa aberta.');
    const anteriores=lista(j.movimentacoes);
    const atual=marco(o,origem(o,hoje));
    const mov={...cabecalho,de:ordem.etapa,para:b.etapa};
    if(ordem.aguardaAprovacao)mov.aguardavaAprovacao=true;
    let dados=null;
    if(b.desfazerDe!==undefined){
      const ultimo=anteriores[0];
      exigir(ultimo?.chave&&ultimo.chave===b.desfazerDe&&!ultimo.desfazerDe&&ultimo.usuario===a.usuario&&
        ultimo.para===ordem.etapa&&ultimo.de===b.etapa&&j.ajuste?.marco===atual,409,conflito);
      mov.desfazerDe=ultimo.chave;
      if(b.etapa==='designer'&&ultimo.aguardavaAprovacao)dados={aguardaAprovacao:true};
      if(b.etapa==='retrabalho'){
        const entrada=movimentosEfetivos(anteriores.slice(1))[0];
        if(entrada?.para==='retrabalho')dados=causa(entrada);
      }
    }else if(b.etapa==='retrabalho'){
      dados=causa(b);
      exigir(dados,400,'Informe o setor de origem e escreva um motivo de até 500 caracteres. Confira o tipo de falha.');
      Object.assign(mov,dados);
      if(b.responsavelId!=null)mov.responsavel=await validarFicha(sb,b.responsavelId);
    }
    proximo.movimentacoes=[mov,...anteriores];
    // Evita reler diários inteiros de serviços que nunca voltaram à produção.
    const temRetrabalho=proximo.movimentacoes.some(m=>m.para==='retrabalho'&&!m.desfazerDe);
    proximo.ajuste={etapa:b.etapa,marco:atual,temRetrabalho,...dados};
  }else{
    exigir(b.action==='observar'&&mensagem&&mensagem.length<=1000&&!mensagem.includes('\u0000'),400,'Escreva uma observação de até 1.000 caracteres.');
    proximo.observacoes=[{...cabecalho,texto:mensagem},...lista(j.observacoes)];
  }
  return proximo;
}

// Consulta exclusiva do painel. A fila já delimita a carteira e informa a
// revisão de cada diário. Conferir identidade e revisão entre as duas leituras
// evita misturar ordens de mesmo número ou mostrar dados de instantes distintos.
async function retrabalhos(sb,ordens,a,hoje,agora) {
  const permitidas=[];
  const ids=new Set();
  for(const o of ordens){
    const ordem=projetar(o,a,hoje);
    if(!ordem)continue;
    const comDiario=!!(ordem.podeAnotar&&o.ajuste&&o.ajuste.temRetrabalho!==false&&o.rev&&o.origemId===o.pcpId);
    if(comDiario){
      ids.add(ordem.id);
      if(o.numero)ids.add(o.numero); // diários antigos eram indexados pelo número
    }
    if(comDiario||ordem.etapa==='retrabalho')permitidas.push({o,ordem,comDiario});
  }
  const chaves=[...ids],diarios=new Map();
  for(let i=0;i<chaves.length;i+=80){
    const linhas=await consultar(sb.from('painel_registros')
      .select('id,origemId:registro->>origemId,rev:registro->rev,movimentacoes:registro->movimentacoes,atribuicoes:registro->atribuicoes')
      .eq('colecao','pcp_comercial').in('id',chaves.slice(i,i+80)));
    exigir(Array.isArray(linhas),503,indisponivel);
    for(const linha of linhas)diarios.set(linha.id,linha);
  }
  const inicio=somarDias(hoje,-89),fim=Date.parse(agora);
  const noPeriodo=em=>dia(em)>=inicio&&Date.parse(em)<=fim;
  const ocorrencias=[];
  for(const {o,ordem,comDiario} of permitidas){
    const j=comDiario&&(diarios.get(ordem.id)||diarios.get(o.numero));
    exigir(!comDiario||j?.origemId===o.pcpId&&j.rev===o.rev,409,conflito);
    ocorrencias.push(...ocorrenciasDaOrdem(ordem,lista(j?.movimentacoes),noPeriodo,lista(j?.atribuicoes),podeAtribuir(a)));
  }
  ocorrencias.sort((x,y)=>(Date.parse(y.em)||0)-(Date.parse(x.em)||0));
  return {ocorrencias,consultadoEm:agora};
}

function etapaObservada(estado,em){
  const o={...estado,abertaMubisys:true};
  const base=origem(o,dia(em));
  return abertas.has(o.ajuste?.etapa)&&o.ajuste.marco===marco(o,base)?o.ajuste.etapa:base;
}

async function metricas(sb,a,b,agora,hoje){
  exigir(gestao(a),403,'As métricas são reservadas à gestão comercial.');
  const id=b.id??null;
  exigir(id===null||typeof id==='string'&&id.trim()&&id.length<=100,400,'O.S. inválida.');
  const fonte=await consultar(sb.rpc('painel_pcp_comercial_metricas',{
    p_id:id,p_desde:id?null:somarDias(hoje,-90),
  }));
  exigir(fonte?.temBase===true&&Array.isArray(fonte.ordens),503,indisponivel);
  const ordens=[];
  for(const o of fonte.ordens){
    if(id&&chaveOrdem(o)!==id)continue;
    const ordem=projetar(o,a,hoje);
    if(!ordem||ordem.etapa==='conferir')continue;
    const vinculo=o.pcpId&&!o.ambigua&&(!o.origemId||o.origemId===o.pcpId);
    const {id:chave,numero,cliente,vendedor,etapa,concluidaEm}=ordem;
    const abertaEm=vinculo&&instante(o.abertaEm)&&Date.parse(o.abertaEm)<=Date.parse(concluidaEm||agora)?o.abertaEm:null;
    ordens.push({id:chave,numero,cliente,vendedor,etapa,concluidaEm,abertaEm,aguardaAprovacao:!!ordem.aguardaAprovacao,
      passagens:vinculo?medirPassagens(o,ordem,agora,etapaObservada):[]});
  }
  return {ordens,consultadoEm:agora};
}

export async function executarPcp(sb,a,b,agora=new Date().toISOString()){
  const hoje=dia(agora);
  exigir(comandosFoto.has(b?.action)||['listar','detalhe','observar','mover','retrabalhos','pessoas','atribuir','metricas','aprovacao'].includes(b?.action),400,'Comando de PCP inválido.');
  if(b.action==='metricas')return metricas(sb,a,b,agora,hoje);
  if(b.action==='pessoas'){
    exigir(podeAtribuir(a),403,negar);
    return {pessoas:await pessoas(sb)};
  }
  exigir(b.action!=='atribuir'||podeAtribuir(a),403,negar);
  const painel=b.action==='retrabalhos',listar=b.action==='listar'||painel;
  exigir(!painel||gestao(a),403,'O painel de retrabalho é reservado à gestão comercial.');
  exigir(listar||typeof b.id==='string'&&b.id.trim()&&b.id.length<=100,400,'O.S. inválida.');
  // O SQL pré-filtra por dia. O corte exato é pelo instante da baixa,
  // inclusive para abas antigas que ainda solicitam o histórico completo.
  const limite=Date.parse(agora)-72*60*60*1000;
  const desde=painel?somarDias(hoje,-90):listar?somarDias(dia(new Date(limite)),-1):null;
  const fonte=await consultar(sb.rpc('painel_pcp_comercial_fila',{p_id:listar?null:b.id,p_desde:desde}));
  exigir(fonte?.temBase===true&&Array.isArray(fonte.ordens),503,indisponivel);
  if(painel)return retrabalhos(sb,fonte.ordens,a,hoje,agora);
  if(listar){
    const ordens=fonte.ordens.map(o=>projetar(o,a,hoje)).filter(o=>o&&(!o.concluidaEm||Date.parse(o.concluidaEm)>limite));
    const sync=fonte.sincronizacao;
    const atualizadoEm=instante(sync?.em)?sync.em:null;
    const atraso=!atualizadoEm||!sync.ok||!sync.completa||Date.parse(agora)-Date.parse(atualizadoEm)>7200000;
    await contarFotosPcp(sb,ordens);
    return {ordens,meuVendedor:a.meuVendedor,podeMover:a.podeMover,podeAnotar:a.podeAnotar,geral:a.geral,gestao:gestao(a),
      atualizadoEm,consultadoEm:agora,aviso:atraso?'Sincronização com o Mubisys pendente. Confira o horário da última atualização.':''};
  }
  const o=fonte.ordens.find(l=>chaveOrdem(l)===b.id);
  exigir(o,404,'O.S. indisponível nesta carteira.');
  if(comandosFoto.has(b.action))return fotosPcp(sb,a,b,projetar(o,a,hoje),agora,exigir);
  if(b.action==='detalhe')return detalhe(o,a,hoje);
  const proximo=await preparar(o,a,b,agora,sb);
  if(!proximo)return detalhe(o,a,hoje);
  const {data,error}=await sb.rpc('painel_pcp_comercial_gravar',{
    p_id:chaveOrdem(o),p_pcp_id:o.pcpId,p_carimbo:o.carimbo,p_registro:proximo,p_anterior:o.diario??null,
  });
  if(error?.code==='40001')throw new ErroPcp(409,conflito);
  exigir(!error&&data?.rev===proximo.rev,503,'Não foi possível confirmar a gravação. Atualize o histórico.');
  return detalhe({...o,diario:data,rev:data.rev,origemId:data.origemId,ajuste:data.ajuste,totalObservacoes:lista(data.observacoes).length},a,hoje);
}
