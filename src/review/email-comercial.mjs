// Modo review. Apenas dados fictícios, sem rede ou credenciais. Estado guardado por perfil da prévia.
import {PASTAS,normal,assuntoBase,corpoPedido,silkLocal} from '../lib/calc/organizarEmail.js';
import {validarPedidoEmail} from '../../supabase/functions/_shared/pedido-email.mjs';
const caixas=new Map(), filas=new Map();
const tamanhoPagina = 20;

function criarCaixa(usuario) {
  const nome = usuario === 'direcao-exemplo' ? 'direcao' : usuario === 'ana-exemplo' ? 'ana' : usuario === 'beatriz-exemplo' ? 'beatriz' : usuario==='bancos-exemplo'?'administrativo':'vendas' + (caixas.size + 1);
  const email = nome + '@impresilk.example';
  const agora = Date.now();
  function mensagem(id, minutos, de, assunto, texto, lida = true, anexos = []) {
    const para = de === email ? 'projetos@estudioarco.example' : email;
    const responderPara = de.match(/<([^>]+)>$/)?.[1] || de;
    return {id:'1:' + id, de, para, assunto, texto, responderPara, data:new Date(agora - minutos * 60000).toISOString(), lida, anexos};
  }
  const base={
    email,
    entrada: [
      mensagem(7, 8, 'Marina Costa <marina@estudioarco.example>', 'Medidas da fachada',
        'Olá, tudo bem?\n\nSeguem as medidas da nova loja no anexo. Queremos o letreiro em alto-relevo e a base em ACM azul. Vocês conseguem cotar a versão com iluminação e a sem iluminação?\n\nPodemos receber a equipe de medição na quinta de manhã.\n\nObrigada,\nMarina Costa\nEstúdio Arco', false,
        [{nome:'medidas.txt', base64:btoa('Fachada da loja\nLargura: 5,80 m\nAltura: 1,20 m\nLetreiro centralizado: 3,40 m\nConfirmar medidas no local.')}]),
      mensagem(6, 31, 'Rafael Nunes <rafael@cafeaurora.example>', 'Aprovação da arte',
        'Bom dia!\n\nAprovamos a segunda versão da arte da vitrine, com o fundo transparente. Podem confirmar a data de instalação antes da inauguração?\n\nRafael Nunes\nCafé Aurora', false),
      mensagem(5, 84, 'Luísa Prado <luisa@vertice.example>', 'Sinalização dos consultórios',
        'Olá!\n\nVamos precisar de 18 placas de porta e duas placas de orientação para a recepção. Podem indicar um acabamento que facilite a limpeza?\n\nLuísa Prado'),
      mensagem(4, 260, 'Pedro Leal <pedro@galeriaoliva.example>', 'Prazo para os adesivos de vitrine',
        'Boa tarde!\n\nA entrega dos adesivos das três vitrines continua prevista para sexta-feira? Vou reservar um horário com a equipe do shopping.\n\nPedro Leal', false),
      mensagem(3, 1460, 'Camila Lins <camila@brisa.example>', 'Visita técnica à unidade Centro',
        'Confirmamos a visita para as 9h. A entrada da equipe será pela portaria lateral. Por favor, confirmem quantas pessoas virão.\n\nCamila Lins'),
      mensagem(2, 1710, 'André Maia <andre@viaoeste.example>', 'Orçamento para quatro veículos',
        'Olá!\n\nPodem separar os valores de impressão e aplicação para o envelopamento das quatro vans? Temos o logotipo em vetor.\n\nAndré Maia'),
      mensagem(1, 3100, 'Isabela Reis <isabela@casaclara.example>', 'Recebimento dos displays',
        'Os displays chegaram e já estão no salão. Muito obrigada pela atenção e pelo cuidado com a embalagem!\n\nIsabela Reis'),
    ],
    enviados: [
      mensagem(2, 130, email, 'Próximos passos da fachada', 'Olá, Marina!\n\nAssim que recebermos as medidas, podemos montar as duas opções de orçamento e agendar a conferência no local.'),
      mensagem(1, 1660, email, 'Materiais para o novo letreiro', 'Boa tarde!\n\nPodemos levar amostras de ACM e de acrílico para comparar as cores com a identidade da loja.'),
    ],
  };
  base.entrada[0].estrela=true;
  base.entrada[2].respondida=true;
  base.entrada[4].estrela=true;
  base.enviados[0].para='marina@estudioarco.example';
  base.enviados[0].assunto='Medidas da fachada';
  base.rascunhos=[];
  base.promocoes=[mensagem(8,65,'Clube das Cores <ofertas@cores.example>','Newsletter · Novidades em vinil','Veja as novidades da semana e os acabamentos disponíveis.',false)];
  base.notificacoes=[mensagem(9,200,'Agenda <avisos@agenda.example>','Lembrete de reunião','Sua reunião de equipe está agendada para amanhã às 10h.')];
  base.spam=[mensagem(10,850,'Remetente desconhecido <alertas@exemplo.invalid>','Aviso recebido de origem desconhecida','Esta mensagem de demonstração aparece na pasta Spam do provedor.',false)];
  base.arquivados=[mensagem(11,2800,'Ana Souza <ana@empresa.example>','Entrega concluída','Confirmamos o recebimento dos materiais. Obrigada!')];
  base.lixeira=[mensagem(12,3400,'Rafael Nunes <rafael@cafeaurora.example>','Referência antiga da vitrine','Esta era a primeira versão da referência.')];
  return {...base,nomes:{...PASTAS},seq:40,versao:0,valor:{pendentes:['enviados/1:2'],origens:{'lixeira/1:12':'entrada'}}};
}

let banco;
function armazenamento(){
  if(typeof indexedDB==='undefined')return Promise.resolve(null);
  if(!banco)banco=new Promise(resolve=>{
    const abrir=indexedDB.open('impresilk.email.comercial.demo.v2',1);
    abrir.onupgradeneeded=()=>abrir.result.createObjectStore('caixas');
    abrir.onerror=abrir.onblocked=()=>resolve(null);
    abrir.onsuccess=()=>resolve(abrir.result);
  });
  return banco;
}
async function guardar(usuario,c){
  const db=await armazenamento();
  if(!db)return;
  await new Promise((resolve,reject)=>{
    const tx=db.transaction('caixas','readwrite');
    tx.objectStore('caixas').put(c,usuario);tx.oncomplete=resolve;
    tx.onabort=tx.onerror=()=>reject(Error('Sem espaço para guardar esta alteração na prévia.'));
  });
}
async function carregar(usuario){
  const db=await armazenamento().catch(()=>null);
  if(!db)return caixas.get(usuario)||criarCaixa(usuario);
  return new Promise((resolve,reject)=>{
    const req=db.transaction('caixas','readonly').objectStore('caixas').get(usuario);
    req.onsuccess=()=>resolve(req.result||caixas.get(usuario)||criarCaixa(usuario));
    req.onerror=()=>reject(Error('Armazenamento da prévia indisponível.'));
  });
}
const resumo=(m,pasta)=>{
  const {id,de,para,cc,assunto,data,lida,anexos,estrela,respondida}=m;
  return {id,pasta,de,para,cc,assunto,data,lida,estrela:!!estrela,respondida:!!respondida,anexos:anexos.length>0};
};
const diretorio=[
  {id:'direcao-exemplo',nome:'Direção',email:'direcao@impresilk.example',propria:true},
  {id:'ana-exemplo',nome:'Ana Exemplo',email:'ana@impresilk.example',propria:false},
  {id:'beatriz-exemplo',nome:'Beatriz Exemplo',email:'beatriz@impresilk.example',propria:false},
];
export function previaEmail(pedido,usuario='ana-exemplo',caixaId){
  if(pedido.action==='caixas')return Promise.resolve({caixas:usuario==='direcao-exemplo'?diretorio:[]});
  if(caixaId!==undefined){
    if(usuario!=='direcao-exemplo'||!diretorio.some(c=>!c.propria&&c.id===caixaId)||
        !['pastas','listar','buscar','ler'].includes(pedido.action))throw Error('Consulta indisponível.');
    usuario=caixaId;
  }
  const proxima=(filas.get(usuario)||Promise.resolve()).then(()=>operar(pedido,usuario,caixaId!==undefined));
  filas.set(usuario,proxima.catch(()=>{}));
  return proxima;
}
async function operar(dados,usuario,leitura=false){
  if(typeof usuario!=='string'||!usuario.trim())throw Error('Entre no Painel para consultar sua caixa.');
  const b=['preferencias','silk'].includes(dados?.action)?dados:validarPedidoEmail(dados);
  const {action,pasta,pagina=1,id}=b;
  const c=await carregar(usuario);
  caixas.set(usuario,c);
  const email=c.email;
  async function salvar(resultado){await guardar(usuario,c);return resultado;}
  function achar(p,id){
    const m=c[p]?.find(x=>x.id===id);
    if(!m)throw Error('A mensagem não está mais nesta pasta.');
    return m;
  }
  if(action==='aviso'){
    if(!['ana-exemplo','beatriz-exemplo','bancos-exemplo','direcao-exemplo'].includes(usuario))return {naoLidas:0,ultimaNaoLida:null};
    const novas=c.entrada.filter(m=>!m.lida);
    return {naoLidas:novas.length,ultimaNaoLida:novas[0]?.id||null};
  }
  if(action==='preferencias'){
    if(!b.valor)return {valor:structuredClone(c.valor),versao:c.versao,silk:false};
    if(b.versao!==c.versao)return {conflito:true};
    c.valor=structuredClone(b.valor);
    return salvar({versao:++c.versao});
  }
  if(action==='silk')return {sugestao:silkLocal(b.tipo,b.texto)};
  if(action==='pastas')return {email,pastas:Object.entries(c.nomes).map(([id,nome])=>({id,nome,total:c[id].length,naoLidas:c[id].filter(m=>!m.lida).length}))};
  if(action==='criarPasta'){
    if(Object.values(c.nomes).some(x=>normal(x)===normal(b.nome)))throw Error('Essa pasta já existe.');
    const id='p-'+(++c.seq); c.nomes[id]=b.nome;c[id]=[];
    return salvar({pasta:{id,nome:b.nome}});
  }
  if(action==='enviar'||action==='rascunho'){
    const original=b.respostaId?achar(b.respostaPasta||'entrada',b.respostaId):null;
    const apagar=action==='rascunho'?b.id:b.rascunhoId;
    if(apagar){achar('rascunhos',apagar);c.rascunhos=c.rascunhos.filter(m=>m.id!==apagar);}
    const item={...structuredClone(corpoPedido(b)),id:'1:'+(++c.seq),de:email,data:new Date().toISOString(),lida:true,responderPara:email};
    if(action==='rascunho'){c.rascunhos.unshift(item);return salvar({id:item.id});}
    if(original)original.respondida=true;
    delete item.cco;delete item.html;
    c.enviados.unshift(item);
    return salvar({enviado:true,copiaSalva:true});
  }
  if(pasta&&!c.nomes[pasta])throw Error('Pasta indisponível.');
  if(action==='pendencias'){
    const selecionadas=b.chaves.slice((pagina-1)*tamanhoPagina,pagina*tamanhoPagina);
    const mensagens=selecionadas.flatMap(k=>{
      const [p,uid]=k.split('/');
      const m=c[p]?.find(o=>o.id===uid);
      return m?[resumo(m,p)]:[];
    });
    return {mensagens,mais:b.chaves.length>pagina*tamanhoPagina,parcial:mensagens.length<selecionadas.length};
  }
  if(action==='listar'||action==='buscar'){
    const s=normal(b.busca);
    const itens=(pasta?[pasta]:Object.keys(c.nomes)).flatMap(p=>c[p].map(m=>resumo(m,p))).filter(m=>{
      const d=m.data.slice(0,10);
      const campos=normal([m.de,m.para,m.cc,m.assunto,assuntoBase(m.assunto)].join(' '));
      return (!s||campos.includes(s))&&(!b.de||d>=b.de)&&(!b.ate||d<=b.ate)&&(!b.comAnexo||m.anexos)&&(!b.naoLidas||!m.lida)&&(!b.estrela||m.estrela);
    }).sort((a,b)=>b.data.localeCompare(a.data));
    return {email,mensagens:itens.slice((pagina-1)*tamanhoPagina,pagina*tamanhoPagina),mais:pagina*tamanhoPagina<itens.length};
  }
  const m=achar(pasta,id);
  if(action==='ler'){
    if(leitura)return {mensagem:structuredClone({...m,pasta})};
    m.lida=true;
    return salvar({mensagem:structuredClone({...m,pasta})});
  }
  if(action==='marcar'){
    for(const k of ['estrela','lida'])if(typeof b[k]==='boolean')m[k]=b[k];
    return salvar({ok:true});
  }
  if(action==='mover'){
    if(!c.nomes[b.destino])throw Error('Pasta indisponível.');
    c[pasta]=c[pasta].filter(a=>a!==m);m.id='1:'+(++c.seq);
    c[b.destino].unshift(m);
    return salvar({movido:true,id:m.id,pasta:b.destino});
  }
  throw Error('Ação indisponível nesta prévia.');
}
