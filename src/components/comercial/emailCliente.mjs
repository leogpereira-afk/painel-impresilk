import {enderecoUnico} from '../../../supabase/functions/_shared/pedido-email.mjs';
import {encodePDF,escapePDF,measure,wrap} from '../../lib/pdf-texto-a4.mjs';

export function emailContato(mensagem){
  // A identificação usa o endereço real, nunca o nome de exibição ou um Reply-To arbitrário.
  const raw=mensagem.pasta==='enviados'||mensagem.pasta==='rascunhos'?mensagem.para:mensagem.de;
  if(typeof raw!=='string'||/[\n\r]/.test(raw))return '';
  const s=raw.trim();
  const email=(/^[^<>]*<([^<>]+)>$/.exec(s)?.[1]||s).trim().toLowerCase();
  return enderecoUnico(email)?email:'';
}

export function contatosCarteira(clientes){
  return clientes.flatMap(c=>{
    const email=typeof c.email==='string'?c.email.trim().toLowerCase():'';
    if(!c.id||!enderecoUnico(email))return [];
    return [{id:String(c.id),nome:typeof c.contato==='string'&&c.contato.trim()?c.contato.trim():c.nome,email,empresa:c.nome}];
  });
}

export function conferirFicha(resposta,contato){
  const c=resposta?.cliente;
  return !!(resposta?.autorizado===true&&contato?.email&&String(c?.id)===contato.id&&
    String(c?.email||'').trim().toLowerCase()===contato.email);
}

export function propostasDoCliente(ficha,contato){
  if(!conferirFicha(ficha,contato))return [];
  return (ficha.orcamentos||[]).filter(o=>o.id&&o.numero&&String(o.clienteId)===contato.id&&
    o.situacao==='aberto'&&o.valorConfirmado!==false&&Number.isFinite(o.valor)&&o.valor>0&&o.trabalho?.trim());
}

export const moeda=valor=>Number.isFinite(valor)?valor.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'Valor não informado';

// Reutiliza o mesmo codificador dos relatórios do Painel. Apenas os campos comerciais
// autorizados entram no resumo. Não inclui notas, histórico interno ou contatos do CRM.
export function resumoPDF(ficha,contato,id,simulacao){
  const o=propostasDoCliente(ficha,contato).find(p=>String(p.id)===String(id));
  if(!o)throw Error('Não há orçamento em aberto com valor confirmado.');
  const titulo='Resumo do orçamento #'+o.numero, data=new Date().toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'});
  const paginas=[];
  let comandos;
  const navy='0.074 0.178 0.295',teal='0.03 0.39 0.39',slate='0.31 0.39 0.49',branco='1 1 1';
  const ret=(x,y,w,h,cor)=>comandos.push(cor+' rg '+x+' '+(842-y-h)+' '+w+' '+h+' re f');
  function txt(valor,x,y,tam,cor=navy,negrito=false){
    comandos.push('BT '+cor+' rg /'+(negrito?'FB':'FN')+' '+tam+' Tf '+x+' '+(842-y)+' Td ('+escapePDF(valor)+') Tj ET');
  }
  function pagina(){
    comandos=[];paginas.push({commands:comandos,links:[]});
    ret(0,0,595,96,navy);ret(0,96,595,4,'0.19 0.8 0.72');
    txt('IMPRESILK',44,42,19,branco,true);
    txt('COMERCIAL',44,65,10,'0.57 0.89 0.88',true);
    txt('Resumo gerado em '+data,390,45,11,branco);
    if(simulacao)txt('Demonstração sem valor comercial',355,66,11,branco,true);
    ret(44,765,507,1,'0.8 0.85 0.89');txt('Impresilk    /    Comercial',44,790,10,slate);
    txt('Página '+paginas.length,500,790,10,slate);
  }
  pagina();
  let y=150;
  function linhas(valor,tamanho,cor,negrito=false){
    for(const linha of wrap(valor,505,tamanho,negrito)){
      if(y>731){pagina();y=144;}
      txt(linha,44,y,tamanho,cor,negrito);
      y+=tamanho*1.52;
    }
    y+=14;
  }
  linhas(titulo,25,navy,true);
  linhas('CLIENTE',10,teal,true);
  linhas(ficha.cliente.nome,17,navy,true);
  linhas('DESCRIÇÃO',10,teal,true);
  linhas(o.trabalho,14,navy);
  if(y>588){pagina();y=144;}
  ret(44,y,507,68,'0.9 0.96 0.96');
  txt('Valor do orçamento',62,y+41,14,teal,true);
  txt(moeda(o.valor),530-measure(moeda(o.valor),20,true),y+41,20,navy,true);
  y+=100;
  linhas('Este resumo acompanha o orçamento original. Consulte a proposta original para as condições de pagamento, prazo e validade.',11,slate);
  const bytes=encodePDF(paginas,titulo,'Resumo comercial da Impresilk');
  let bin='';
  for(let i=0;i<bytes.length;i+=16384)bin+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return {nome:'Orcamento-'+String(o.numero).replace(/[^A-Za-z0-9_-]/g,'').slice(0,48)+'.pdf',base64:btoa(bin)};
}
