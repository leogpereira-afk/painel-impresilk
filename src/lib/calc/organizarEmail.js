export const PASTAS={entrada:'Entrada',enviados:'Enviados',rascunhos:'Rascunhos',arquivados:'Arquivados',promocoes:'Propagandas',notificacoes:'Notificações',spam:'Spam',lixeira:'Lixeira'};
export const VISOES={...PASTAS,favoritos:'Favoritos',aguardando:'Aguardando retorno',anexos:'Anexos',busca:'Busca global',orcamentos:'Orçamentos pendentes',clientes:'Clientes sem resposta',naolidos:'Não lidos'};
export const normal=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function emailDe(valor){
  const linha=String(valor||'');
  const endereco=linha.match(/<([^<>]+)>/)?.[1]||linha;
  return endereco.match(/[\w.+-]+@[\w.-]+\.\w+/)?.[0]?.toLowerCase()||'';
}
export const nomeDe=v=>(String(v||'').split('<')[0].trim().replaceAll('"','')||emailDe(v)||'Sem identificação');
export const chaveEmail=m=>m.pasta+'/'+m.id;
export const pessoa=m=>['enviados','rascunhos'].includes(m.pasta)?m.para:m.de;
export const assuntoBase=s=>String(s||'').replace(/^\s*(?:(?:re|enc|fwd?|res)\s*:\s*)+/i,'').trim();
export function agrupar(lista){
  const vistos=new Map(),out=[];
  for(const m of lista){
    const assunto=normal(assuntoBase(m.assunto));
    const k=assunto+'|'+emailDe(pessoa(m));
    if(!assunto||['rascunhos','spam','lixeira'].includes(m.pasta)||!emailDe(pessoa(m))||assunto==='(sem assunto)'){out.push(m);continue;}
    const cabeca=vistos.get(k);
    if(cabeca){cabeca.grupo.push(m);cabeca.lida=cabeca.lida&&m.lida;}
    else{const item={...m,grupo:[m]};vistos.set(k,item);out.push(item);}
  }
  return out;
}
// Índice de consulta da caixa. A carteira original conserva todos os vínculos do CRM.
export function indexarContatos(contatos=[]){
  if(contatos instanceof Map)return contatos;
  const indice=new Map();
  for(const c of contatos){
    const email=normal(c.email);
    if(!email)continue;
    const outro=indice.get(email);
    if(outro){
      outro.compartilhado=true;
      outro.nome='Endereço compartilhado';
      outro.busca+=' '+normal(c.nome);
    }else indice.set(email,{email,nome:c.nome,busca:normal(c.nome)+' '+email});
  }
  return indice;
}
export function destinoAutomatico(m,prefs,contatos=[]){
  if(m.pasta!=='entrada'||m.estrela||prefs.mantidas?.includes(chaveEmail(m)))return '';
  const email=emailDe(m.de),assunto=normal(m.assunto);
  if(!email)return '';
  const regras=prefs.regras||[];
  const porEmail=regras.find(r=>r.tipo==='email'&&normal(r.valor)===email);
  if(porEmail)return porEmail.destino==='entrada'?'':porEmail.destino;
  const cliente=contatos instanceof Map?contatos.has(email):contatos.some(c=>normal(c.email)===email);
  if(cliente||/^(re|enc|res|fw|fwd):/.test(assunto))return '';
  if(/\b(orcamentos?|propostas?|pedidos?|aprovacao|contrato|pagamento|boleto|cotacoes|cotacao|instalacao|projeto|arte|nota fiscal|nf-e)\b/.test(assunto))return '';
  const regra=regras.find(r=>r.tipo==='dominio'?normal(r.valor).replace(/^@/,'')===email.split('@')[1]:r.tipo==='assunto'&&normal(r.valor)&&assunto.includes(normal(r.valor)));
  if(regra)return regra.destino==='entrada'?'':regra.destino;
  if(prefs.automatico===false)return '';
  if(/\b(newsletter|cupom|ofertas da semana|promocao|black friday|desconto exclusivo|descadastre-se)\b|\d+\s*%\s*(off|de desconto)/.test(assunto))return 'promocoes';
  if(/^(no[._-]?reply|nao[._-]?responda|notifications?|avisos?)@/.test(email)&&/\b(notificacao|relatorio automatico|lembrete|atualizacao|alerta|resumo semanal)\b/.test(assunto))return 'notificacoes';
  return '';
}
export function indicadores(mensagens,preferencias,contatos){
  const marcados=new Set(preferencias.pendentes||[]);
  const entrada=mensagens.filter(m=>m.pasta==='entrada');
  const retorno=mensagens.filter(m=>marcados.has(chaveEmail(m))&&!['lixeira','spam','rascunhos'].includes(m.pasta));
  const indice=indexarContatos(contatos);
  const clientes=entrada.filter(m=>!m.respondida&&indice.has(emailDe(m.de)));
  const orcamentos=entrada.filter(m=>!m.respondida&&/\b(orcamento|proposta|cotacao|medidas da fachada|aprovacao da arte)\b/.test(normal(m.assunto)));
  return {naolidos:entrada.filter(m=>!m.lida),aguardando:retorno,orcamentos,clientes};
}
export function prepararResposta(m,modo,meuEmail){
  const encaminhar=modo==='encaminhar';
  const para=encaminhar?'':m.pasta==='enviados'?m.para:m.responderPara||emailDe(m.de);
  const outros=[m.para,m.cc].join(',').split(/[,;]/).map(emailDe).filter(Boolean);
  const exclusoes=[meuEmail,...para.split(/[,;]/)].map(emailDe);
  const cc=modo==='todos'?[...new Set(outros.filter(e=>!exclusoes.includes(e)))].join(', '):'';
  const base=assuntoBase(m.assunto);
  return {tipo:encaminhar?'encaminhar':'resposta',para,cc,cco:'',assunto:((encaminhar?'Enc: ':'Re: ')+base).slice(0,200),
    texto:encaminhar?'\n\n---------- Mensagem encaminhada ----------\nDe: '+m.de+'\nAssunto: '+m.assunto+'\n\n'+m.texto:'',
    anexos:encaminhar?(m.anexos||[]).filter(a=>a.base64):[],
    ...(!encaminhar?{respostaId:m.id,respostaPasta:m.pasta}:{})};
}
export function corpoPedido(r){
  return {para:r.para||'',cc:r.cc||'',cco:r.cco||'',assunto:r.assunto||'',texto:r.texto||'',anexos:r.anexos||[],
    ...(r.html?{html:r.html}:{}),...(r.respostaId?{respostaId:r.respostaId,respostaPasta:r.respostaPasta||'entrada'}:{})};
}
export const modelosPadrao=[
 ['Primeiro atendimento','Vamos conversar sobre seu projeto?','Olá, {cliente}!\n\nSou {vendedor}, da Impresilk. O que você gostaria de comunicar e onde a peça será instalada? Com essas informações, posso indicar os materiais mais adequados.'],
 ['Medidas e fotos','Medidas para o orçamento','Olá, {cliente}!\n\nPode nos enviar a largura e a altura do espaço, uma foto de frente e outra de lado? Se houver uma data prevista para a instalação, conte para a gente também.'],
 ['Enviar orçamento','Proposta da Impresilk','Olá, {cliente}!\n\nSegue em anexo o orçamento para sua avaliação. Posso esclarecer alguma dúvida sobre os materiais, o acabamento ou as condições da proposta?'],
 ['Aprovação de arte','Conferência da arte','Olá, {cliente}!\n\nPor favor, confira os textos, as cores e as medidas da arte. Para seguirmos com a produção, precisamos da sua aprovação por escrito.'],
 ['Confirmar pedido','Confirmação do pedido','Olá, {cliente}!\n\nRecebemos a confirmação do pedido. Vou acompanhar as próximas etapas e manter você a par do andamento.'],
 ['Acompanhar proposta','Retorno sobre nossa proposta','Olá, {cliente}!\n\nConseguiu avaliar a proposta? Se algum item precisar de ajuste, podemos rever juntos.'],
 ['Agendar instalação','Agendamento de instalação','Olá, {cliente}!\n\nQuais dias e horários são melhores para receber a equipe? Pode confirmar o endereço e se há restrições de acesso?'],
 ['Pós-venda','Como ficou o resultado?','Olá, {cliente}!\n\nGostaria de saber se o resultado atendeu às suas expectativas. Algum detalhe precisa de atenção?'],
 ['Retomar contato','Novidades para sua comunicação visual','Olá, {cliente}!\n\nFaz algum tempo desde o nosso último projeto. Há alguma nova demanda de sinalização, fachada ou material de divulgação em que possamos ajudar?']
].map(([nome,assunto,texto])=>({nome,assunto,texto}));
export function completarModelos(modelos,contatos,para,vendedor){
  const contato=/[,;]/.test(para)?null:indexarContatos(contatos).get(emailDe(para));
  const cliente=contato?.compartilhado?'':contato?.nome?.split(' ')[0]||'';
  const preencher=s=>s.replaceAll('{vendedor}',vendedor||'a equipe').replaceAll('{cliente}',cliente).replace('Olá, !','Olá!');
  return (modelos||modelosPadrao).map(m=>({...m,texto:preencher(m.texto),assunto:preencher(m.assunto)}));
}
export function silkLocal(tipo,texto){
  const linhas=texto.split(/(?:\n+|(?<=[.!?])\s+)/).map(l=>l.trim()).filter(Boolean);
  const pedidos=linhas.filter(l=>/\?|\b(precisamos|queremos|solicito|gostaria|enviem|confirmar|favor)\b/i.test(l));
  const prazos=linhas.filter(l=>/\d{1,2}(?:h|\/|:)\d{0,2}|\b(hoje|amanha|ontem|prazo|segunda|terca|quarta|quinta|sexta|sabado|domingo)\b/.test(normal(l)));
  const resumo=[...new Set([...pedidos,...prazos])].slice(0,4).join('\n');
  if(tipo==='resumir')return resumo||linhas.slice(0,3).join('\n');
  if(tipo==='prazos')return (prazos.join('\n')||'Nenhuma data explícita identificada.')+'\n\n'+(pedidos.length?'Próximo passo sugerido · Confirmar o pedido e combinar o retorno com o cliente.':'Próximo passo sugerido · Revisar a mensagem antes de responder.');
  if(tipo==='responder'){
    const assunto=normal(texto);
    const foco=assunto.includes('iluminacao')?'Vou conferir as medidas e avaliar as opções com e sem iluminação.':assunto.includes('instalacao')?'Vou confirmar a disponibilidade da equipe de instalação.':assunto.includes('orcamento')?'Vou conferir os itens para preparar o orçamento.':'Vou conferir os detalhes da sua solicitação.';
    return 'Olá! Agradeço o contato.\n\n'+foco+(prazos.length?' Também vou verificar a data mencionada e retorno com a confirmação.':' Posso confirmar se há uma data prevista para o projeto?');
  }
  const preservar=[];
  const corpo=texto.replace(/(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w.-]+\.\w+/gi,m=>'\u0001'+(preservar.push(m)-1)+'\u0002');
  const limpo=corpo.trim().replace(/[ \t]+/g,' ').replace(/\s+([,!?])/g,'$1').replace(/\bvoce\b/gi,'você').replace(/\borcamento\b/gi,'orçamento').replace(/\batencao\b/gi,'atenção').replace(/\bnao\b/gi,'não').replace(/\bsegue em anexo o\b/gi,'Segue em anexo o').replace(/(^|\n|[.!?] )([a-zà-ü])/g,(_,a,b)=>a+b.toUpperCase());
  const revisado=tipo==='melhorar'?'Olá!\n\n'+limpo.replace(/^olá[!,.\s]*/i,'').replace(/\bvc\b/gi,'você').replace(/\bpra\b/gi,'para').replace(/\bp[fv]v?\b/gi,'por favor')+'\n\nFico à disposição.':limpo;
  return revisado.replace(/\u0001(\d+)\u0002/g,(_,i)=>preservar[i]);
}
