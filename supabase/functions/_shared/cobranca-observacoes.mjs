import { escopoCobranca } from './cobranca-acesso.ts';
import { recortarCobrancas } from './cobranca-escopo.mjs';
import { normal } from './comercial.mjs';

// Coleção privada, fora dos overlays e do diário por nome. Um INSERT por
// observação preserva as notas simultâneas e impede a troca do autor.
const colecao = 'cobranca_observacoes';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const diaBR = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'});
const falha = () => Object.assign(new Error('Não foi possível consultar as observações.'),{status:503});
const publico = r => ({titulo:r.titulo,id:r.id,texto:r.texto,autor:r.autor,em:r.em});
const identificador = t => JSON.stringify([t.empresaId || normal(t.empresaNome),
  String(t.cnpj||'').replace(/\D/g,'') || normal(t.cliente), String(t.emissao||'').slice(0,10)]);

async function vencidos(sb,sessao,ids) {
  const acesso=await escopoCobranca(sb,sessao);
  const individual=acesso.tipo==='individual';
  const {data,error}=await sb.from('painel_cache').select('chave,valor')
    .in('chave',individual?['recebiveis','ordens']:['recebiveis']);
  if(error||!Array.isArray(data))throw falha();
  const {recebiveis,ordens}=Object.fromEntries(data.map(item=>[item.chave,item.valor]));
  if(!Array.isArray(recebiveis)||(individual&&!Array.isArray(ordens)))throw falha();
  // Mesmo recorte da leitura de títulos na porta painel-dados.
  const carteira=individual?recortarCobrancas({...acesso,ordens,recebiveis}).recebiveis:recebiveis;
  const mapa=new Map(), hoje=diaBR.format(new Date());
  for(const t of carteira){
    const id=String(t?.id??'');
    if(!ids.has(id))continue;
    const data=String(t.vencimento||'').slice(0,10);
    const centavos=Math.round(Number(t.valor)*100);
    const valido=/^\d{4}-\d{2}-\d{2}$/.test(data)&&Number.isFinite(Date.parse(data))&&
      new Date(data).toISOString().slice(0,10)===data&&data<hoje&&
      !t.incerto&&!t.cancelada&&String(t.cliente||'').trim()&&Number.isSafeInteger(centavos)&&centavos>0&&
      ['','aberto','em aberto','pendente','vencido'].includes(normal(t.situacao));
    // ID repetido ou incerto não recebe anotações.
    mapa.set(id,valido&&!mapa.has(id)?{data,centavos,cliente:String(t.cliente||'').trim(),ref:identificador(t)}:null);
  }
  return mapa;
}

export async function atenderObservacoes({sb,sessao,corpo,resposta}) {
  const nova=corpo.nova;
  const gravar=Object.hasOwn(corpo,'nova');
  const lista=gravar?[nova?.titulo]:corpo.titulos;
  if(!Array.isArray(lista)||!lista.length||lista.length>250||
      lista.some(id=>typeof id!=='string'||!/^\d{1,24}$/.test(id)))
    return resposta({erro:'Seleção de títulos inválida.'},400);
  const ids=new Set(lista);
  const mapa=await vencidos(sb,sessao,ids);
  if(gravar){
    const {titulo,id}=nova;
    const atual=mapa.get(titulo);
    if(!atual)return resposta({erro:'Título indisponível nesta carteira.'},403);
    if(atual.data!==nova.vencimento||atual.centavos!==nova.centavos||atual.cliente!==nova.cliente)
      return resposta({erro:'O título mudou. Atualize a carteira antes de anotar.'},409);
    const texto=typeof nova.texto==='string'?nova.texto.trim():'';
    if(!texto||texto.length>800||texto.includes('\0')||typeof id!=='string'||!uuid.test(id))
      return resposta({erro:'Informe o motivo do atraso em até 800 caracteres.'},422);
    const usuario=String(sessao.sub||'').trim();
    if(!usuario)return resposta({erro:'Sessão indisponível.'},403);
    const registro={titulo,id,ref:atual.ref,texto,usuario,
      autor:String(sessao.nome||'').trim()||usuario,em:new Date().toISOString()};
    const chave=titulo+':'+id;
    const {error}=await sb.from('painel_registros').insert({colecao,id:chave,registro});
    if(!error)return resposta({ok:true,itens:[publico(registro)]});
    if(error.code!=='23505')throw falha();
    // Resposta perdida: o mesmo envio devolve a anotação original uma única vez.
    const anterior=await sb.from('painel_registros').select('registro').eq('colecao',colecao).eq('id',chave).maybeSingle();
    if(anterior.error)throw falha();
    const r=anterior.data?.registro;
    if(!r||r.ref!==atual.ref||r.usuario!==usuario||r.texto!==texto||r.titulo!==titulo||r.id!==id)
      return resposta({erro:'Esta anotação mudou. Confira o histórico.'},409);
    return resposta({ok:true,itens:[publico(r)]});
  }
  const permitidos=[...ids].filter(id=>mapa.get(id));
  const itens=[];
  for(let i=0;i<permitidos.length;i+=60){
    const lote=permitidos.slice(i,i+60);
    for(let de=0;;de+=500){
      const {data,error}=await sb.from('painel_registros').select('registro').eq('colecao',colecao)
        .in('registro->>titulo',lote).order('id').range(de,de+499);
      if(error||!Array.isArray(data))throw falha();
      for(const {registro:r} of data){
        if(lote.includes(r?.titulo)&&mapa.get(r.titulo)?.ref===r.ref)itens.push(publico(r));
      }
      if(data.length<500)break;
    }
  }
  return resposta({ok:true,itens,disponiveis:permitidos});
}
