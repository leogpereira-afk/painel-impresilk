// Somente contas fictícias. Usa os conversores MIME reais e substitui os dois transportes.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import PostalMime from 'postal-mime';
import { executarLocaweb } from './locaweb.mjs';
import { atenderEmail } from './atendimento.mjs';
import { validarPedidoEmail } from '../_shared/pedido-email.mjs';

const conta = { email: 'ana@example.org', senha: 'valor-ficticio' };
const escrever = {
  action: 'enviar', para: 'cliente@example.org', assunto: 'Orçamento', texto: 'Pedido confirmado.',
  anexos: [{ nome: 'medida.txt', base64: 'MTIw' }],
};
const ler = { action: 'ler', pasta: 'entrada', id: '73:4' };
const listar = { action: 'listar', pasta: 'entrada', pagina: 1 };

function simular(contaDoServidor = conta) {
  const chamadas = [];
  const bytes = Buffer.from([
    'From: Cliente <cliente@example.org>', 'Reply-To: retorno@example.org', 'Subject: Pedido',
    'Content-Type: text/html; charset=UTF-8', '',
    '<p>Medidas da placa</p><img src="https://example.org/imagem"><script>alert(1)</script>',
  ].join('\r\n'));
  const cabecalho = {
    uid: 4, flags: new Set(), internalDate: new Date('2026-12-01T10:12:00Z'),
    envelope: { from: [{ name: 'Cliente', address: 'cliente@example.org' }], subject: 'Pedido',
      messageId: '<id-1@example.org>' },
    headers: Buffer.from('References: <anterior@example.org> lixo\r\n\r\n'),
  };
  const caixa = { exists: 21, uidValidity: 73n };
  const imap = {
    on() {}, connect() {}, close() { chamadas.push(['fechar']); },
    list: () => [{ path: 'INBOX.Trabalho', specialUse: '\\Sent' }],
    mailboxOpen: (path, op) => { chamadas.push(['abrir', path, op]); return caixa; },
    fetchAll: (intervalo, op) => {
      chamadas.push(['listar', intervalo, op]);
      return [cabecalho, { ...cabecalho, uid: 8, bodyStructure: { childNodes: [{ disposition: 'attachment' }] } }];
    },
    fetchOne: (uid, campos, op) => {
      chamadas.push(['buscar', uid, campos, op]);
      return campos.source ? { uid: 4, source: bytes } : { size: bytes.length, ...cabecalho };
    },
    messageFlagsAdd: (...args) => { chamadas.push(['marcar', ...args]); return true; },
    append: (...args) => { chamadas.push(['copia', ...args]); return { uid: 23 }; },
  };
  const smtp = {
    sendMail: args => { chamadas.push(['smtp', args]); return { accepted: [escrever.para] }; },
    close: () => chamadas.push(['fimSmtp']),
  };
  const deps = {
    imap(op) { chamadas.push(['configImap', op]); return imap; },
    smtp(op) { chamadas.push(['configSmtp', op]); return smtp; },
  };
  return {
    caixa, cabecalho, imap, smtp, executar: p => executarLocaweb(contaDoServidor, p, deps),
    atos: nome => chamadas.filter(([ato]) => ato === nome),
  };
}

Deno.test('paginação consulta somente os metadados das últimas 20 mensagens, com TLS', async () => {
  const a = simular();
  const r = await a.executar(listar);
  assert.deepEqual(r.mensagens.map(m => [m.id, m.anexos]), [['73:8', true], ['73:4', false]]);
  assert.equal(r.mais, true);
  assert.equal(a.atos('listar')[0][1], '2:21');
  assert.equal(a.atos('listar')[0][2].source, undefined);
  assert.equal(a.atos('abrir')[0][2].readOnly, true);
  assert.equal(a.atos('fechar').length, 1);
  const cfg = a.atos('configImap')[0][1];
  assert.equal(cfg.port, 993);
  assert.equal(cfg.host, 'email-ssl.com.br');
  assert.ok(cfg.secure && cfg.tls.rejectUnauthorized && !cfg.logger);
  assert.equal((await a.executar({ ...listar, pagina: 2 })).mais, false);
  assert.equal(a.atos('listar')[1][1], '1:1');
  assert.deepEqual(await a.executar({ ...listar, pagina: 3 }), { mensagens: [], mais: false });
});

Deno.test('pasta especial do servidor e nome local de Enviados, sem criar pastas', async () => {
  const a = simular();
  const p = { ...listar, pasta: 'enviados' };
  await a.executar(p);
  assert.equal(a.atos('abrir')[0][1], 'INBOX.Trabalho');
  a.imap.list = () => [{ path: 'Enviados' }];
  await a.executar(p);
  assert.equal(a.atos('abrir')[1][1], 'Enviados');
  a.imap.list = () => [{ path: 'Arquivo' }];
  await assert.rejects(a.executar(p), { codigo: 'pasta' });
});

Deno.test('lê por UID, extrai somente texto e marca lida depois de converter', async () => {
  const a = simular();
  const { mensagem } = await a.executar(ler);
  assert.equal(mensagem.responderPara, 'retorno@example.org');
  assert.equal(mensagem.texto.trim(), 'Medidas da placa');
  assert.ok(mensagem.lida);
  assert.deepEqual(a.atos('marcar'), [['marcar', '4', ['\\Seen'], { uid: true }]]);
  assert.equal(a.atos('buscar')[1][2].source.maxLength, 7 * 1024 * 1024 + 1);
  assert.deepEqual(a.atos('buscar')[1][3], { uid: true });
});

Deno.test('consulta da direção abre pastas só para leitura e preserva a marca de não lida', async () => {
  const a = simular({ ...conta, somenteLeitura: true });
  a.imap.search = () => [4, 8];
  const { pastas } = await a.executar({ action: 'pastas' });
  assert.ok(pastas.some(p => p.id === 'entrada'));
  assert.equal((await a.executar(listar)).mensagens.length, 2);
  const busca = await a.executar({ action: 'buscar', pasta: 'enviados', busca: 'Pedido', pagina: 1 });
  assert.equal(busca.mensagens.length, 2);
  const { mensagem } = await a.executar({ ...ler, somenteLeitura: false });
  assert.equal(mensagem.texto.trim(), 'Medidas da placa');
  assert.equal(mensagem.lida, false);
  a.cabecalho.flags.add('\\Seen');
  assert.equal((await a.executar(ler)).mensagem.lida, true);
  assert.deepEqual(a.atos('abrir').map(([, path, op]) => [path, op.readOnly]), [
    ['INBOX', true], ['INBOX.Trabalho', true], ['INBOX', true], ['INBOX', true],
  ]);
  assert.equal(a.atos('marcar').length, 0);
  assert.equal(a.atos('configSmtp').length, 0);
});

Deno.test('consulta da direção recusa qualquer outra ação antes de conectar a IMAP ou SMTP', async () => {
  const a = simular({ ...conta, somenteLeitura: true });
  for (const action of ['enviar', 'rascunho', 'criarPasta', 'mover', 'marcar', 'aviso', 'pendencias', 'preferencias', 'silk', 'nova']) {
    await assert.rejects(a.executar({ ...escrever, ...ler, action, somenteLeitura: false }), { codigo: 'invalido' });
  }
  assert.equal(a.atos('configImap').length, 0);
  assert.equal(a.atos('configSmtp').length, 0);
});

Deno.test('o UID precisa ser único e pertencer à geração atual da pasta', async () => {
  const a = simular();
  for (const id of ['72:4', '73:1,*', '73:5', '73:0']) {
    await assert.rejects(a.executar({ ...ler, id }), { codigo: 'ausente' });
  }
  assert.equal(a.atos('marcar').length, 0);
  await assert.rejects(a.executar({ ...escrever, respostaId: '72:4' }), { codigo: 'ausente' });
  assert.equal(a.atos('smtp').length, 0);
});

Deno.test('não baixa nem marca como lida a mensagem acima do limite de MIME', async () => {
  const a = simular();
  a.cabecalho.size = 7 * 1024 * 1024 + 1;
  await assert.rejects(a.executar(ler), { codigo: 'grande' });
  assert.equal(a.atos('buscar').length, 1);
  assert.equal(a.atos('marcar').length, 0);
});

Deno.test('resposta com anexo usa exatamente os mesmos bytes no SMTP e na cópia', async () => {
  const a = simular();
  const r = await a.executar({ ...escrever, respostaId: '73:4', de: 'outra@example.org' });
  assert.deepEqual(r, { enviado: true, copiaSalva: true });
  const cfg = a.atos('configSmtp')[0][1];
  assert.equal(cfg.port, 465);
  assert.equal(cfg.auth.user, conta.email);
  assert.ok(cfg.secure && cfg.tls.rejectUnauthorized && cfg.disableFileAccess && cfg.disableUrlAccess);
  const { envelope, raw } = a.atos('smtp')[0][1];
  assert.deepEqual(envelope, { from: conta.email, to: [escrever.para] });
  assert.equal(a.atos('copia')[0][2], raw);
  const mime = await PostalMime.parse(raw);
  assert.equal(mime.from.address, conta.email);
  assert.equal(mime.inReplyTo, '<id-1@example.org>');
  assert.ok(mime.references.includes('<anterior@example.org>') && !mime.references.includes('lixo'));
  assert.equal(mime.subject, 'Orçamento');
  assert.equal(mime.text.trim(), escrever.texto);
  const b = simular();
  b.imap.fetchOne = () => ({ uid: 4, source: raw, size: raw.length, ...b.cabecalho });
  assert.deepEqual((await b.executar(ler)).mensagem.anexos, escrever.anexos);
});

Deno.test('arquivo recebido fora da lista de formatos não entrega conteúdo para baixar', async () => {
  const a = simular();
  const source = Buffer.from([
    'Content-Type: multipart/mixed; boundary="abc"', '',
    '--abc', 'Content-Type: text/plain', '', 'Ficha do cliente',
    '--abc', 'Content-Type: application/octet-stream', 'Content-Disposition: attachment; filename="arquivo.bin"',
    'Content-Transfer-Encoding: base64', '', 'YQ==', '--abc--', '',
  ].join('\r\n'));
  a.imap.fetchOne = () => ({ source, size: source.length, ...a.cabecalho });
  const { mensagem } = await a.executar(ler);
  assert.equal(mensagem.texto.trim(), 'Ficha do cliente');
  assert.deepEqual(mensagem.anexos, [{ nome: 'arquivo.bin', base64: '' }]);
});

Deno.test('cópia indisponível após aceite de SMTP não repete nem disfarça o envio', async () => {
  const a = simular();
  a.imap.append = () => { throw new Error('detalhe interno'); };
  assert.deepEqual(await a.executar(escrever), { enviado: true, copiaSalva: false });
  assert.equal(a.atos('smtp').length, 1);
  assert.equal(a.atos('fechar').length, 1);
});

Deno.test('falha após envio fica incerta e não expõe o erro original', async () => {
  const a = simular();
  a.smtp.sendMail = () => { throw new Error(conta.senha); };
  await assert.rejects(a.executar(escrever), { codigo: 'envio_incerto', message: 'envio_incerto' });
  assert.equal(a.atos('fimSmtp').length, 1);
  assert.equal(a.atos('copia').length, 0);
});

Deno.test('recusa destinatários repetidos, cabeçalhos inválidos e anexos excessivos antes de conectar', async () => {
  const a = simular();
  for (const entrada of [{ para: 'a@example.org,A@example.org' }, { assunto: 'Oi\r\nBcc: x@example.org' }]) {
    await assert.rejects(a.executar({ ...escrever, ...entrada }), { codigo: 'invalido' });
  }
  for (const anexos of [Array(6).fill(escrever.anexos[0]), [{ nome: 'x.txt', base64: Buffer.alloc(4194305).toString('base64') }]]) {
    await assert.rejects(a.executar({ ...escrever, anexos }), { codigo: 'grande' });
  }
  assert.equal(a.atos('configSmtp').length, 0);
});

Deno.test('lista pastas pessoais com contadores e resolve nomes personalizados sem aceitar caminhos externos',async()=>{
  const a=simular();
  const pastas=[
    {path:'INBOX',status:{messages:9,unseen:2}},
    {path:'INBOX.Lixo',specialUse:'\\Trash'},
    {path:'INBOX.Indesejados',specialUse:'\\Junk'},
    {path:'INBOX.Drafts',specialUse:'\\Drafts'},
    {path:'INBOX.Promoções'},{path:'INBOX.Notificações'},
    {path:'INBOX.Arquivo'},
    {path:'INBOX.Teste',flags:new Set(['\\Noselect'])},
    {path:'Shared.Pedidos'},
    {path:'Outra.Pasta'},
  ];
  a.imap.namespaces={shared:[{prefix:'Shared.'}],other:[{prefix:'Outra.'}]};
  a.imap.list=()=>pastas;
  const r=await a.executar({action:'pastas'});
  assert.deepEqual(r.pastas.map(p=>p.id),['entrada','rascunhos','spam','lixeira','arquivados','promocoes','notificacoes']);
  assert.deepEqual(r.pastas[0],{id:'entrada',nome:'Entrada',total:9,naoLidas:2});
  await assert.rejects(a.executar({...listar,pasta:'Shared.Pedidos'}),{codigo:'pasta'});
  await assert.rejects(a.executar({action:'criarPasta',nome:'spam'}),{codigo:'nome_pasta'});
  a.imap.mailboxCreate=nome=>{const p={path:'INBOX.'+nome};pastas.push(p);return {...p,created:true};};
  const {pasta}=await a.executar({action:'criarPasta',nome:'Eventos'});
  assert.match(pasta.id,/^p-/);
  await a.executar({...listar,pasta:pasta.id});
  assert.equal(a.atos('abrir').at(-1)[1],'INBOX.Eventos');
});

Deno.test('mover valida a geração e o UID, restaura da lixeira e impede EXPUNGE global',async()=>{
  const a=simular();
  const mover={...ler,action:'mover',destino:'lixeira'};
  a.imap.list=()=>[{path:'INBOX.Trash',specialUse:'\\Trash'}];
  await assert.rejects(a.executar(mover),{codigo:'sem_suporte'});
  a.imap.capabilities=new Map([['MOVE',true]]);
  const operacoes=[];
  a.imap.messageMove=(uid,destino,op)=>{operacoes.push([uid,destino,op]);return {uidValidity:73n,uidMap:new Map([[4,4]])};};
  await assert.rejects(a.executar({...mover,id:'72:4'}),{codigo:'ausente'});
  assert.equal((await a.executar(mover)).id,'73:4');
  await a.executar({...mover,pasta:'lixeira',destino:'entrada'});
  assert.deepEqual(operacoes,[['4','INBOX.Trash',{uid:true}],['4','INBOX',{uid:true}]]);
});

Deno.test('lida, favorita e respondida não se confundem e uma falha SMTP não marca a resposta',async()=>{
  const a=simular();
  a.cabecalho.flags=new Set(['\\Answered','\\Flagged']);
  const m=(await a.executar(listar)).mensagens[0];
  assert.equal(m.estrela,true);assert.equal(m.respondida,true);assert.equal(m.lida,false);
  let removeu;
  a.imap.messageFlagsRemove=(...args)=>{removeu=args;return true;};
  await a.executar({...ler,action:'marcar',estrela:false,lida:true});
  assert.deepEqual(removeu,['4',['\\Flagged'],{uid:true}]);
  assert.deepEqual(a.atos('marcar')[0],['marcar','4',['\\Seen'],{uid:true}]);
  const falha=simular();
  falha.smtp.sendMail=()=>{throw new Error('tempo');};
  await assert.rejects(falha.executar({...escrever,respostaId:'73:4'}),{codigo:'envio_incerto'});
  assert.equal(falha.atos('marcar').length,0);
  const b=simular();
  await b.executar({...escrever,respostaId:'73:4'});
  assert.deepEqual(b.atos('marcar')[0],['marcar','4',['\\Answered'],{uid:true}]);
});

Deno.test('busca por pasta, termo, período, não lidas, favoritas e anexo consulta metadados sem ler conteúdo',async()=>{
  const a=simular();
  const pesquisas=[];
  a.imap.search=(filtro,op)=>{pesquisas.push([filtro,op]);return [4,8];};
  const r=await a.executar({action:'buscar',pagina:1,busca:'Cliente',de:'2026-12-01',ate:'2026-12-02',naoLidas:true,estrela:true,comAnexo:true});
  assert.deepEqual(r.mensagens.map(m=>m.pasta).sort(),['entrada','enviados']);
  assert.equal(pesquisas.length,2);
  assert.equal(pesquisas[0][0].before.toISOString(),'2026-12-03T00:00:00.000Z');
  assert.equal(pesquisas[0][0].seen,false);assert.equal(pesquisas[0][0].flagged,true);
  assert.ok(pesquisas[0][0].or.some(p=>p.subject==='Cliente'));
  assert.ok(pesquisas[0][1].uid);assert.equal(a.atos('marcar').length,0);
  assert.equal(a.atos('buscar').length,0);assert.equal(r.parcial,false);
  const especifica=await a.executar({action:'buscar',pagina:1,pasta:'entrada'});
  assert.equal(especifica.mensagens.length,2);
});

Deno.test('CC aparece no MIME e CCo existe apenas no envelope e na cópia privada',async()=>{
  const a=simular();
  const e={...escrever,para:'a@example.org; b@example.org',cc:'c@example.org',cco:'oculto@example.org'};
  const r=await a.executar(e);
  const {envelope,raw}=a.atos('smtp')[0][1];
  assert.deepEqual(envelope.to,['a@example.org','b@example.org','c@example.org','oculto@example.org']);
  const msg=await PostalMime.parse(raw);
  assert.deepEqual(msg.to.map(a=>a.address),envelope.to.slice(0,2));
  assert.equal(msg.cc[0].address,e.cc);
  assert.equal(msg.bcc,undefined);assert.ok(!String(raw).includes(e.cco));
  const copia=await PostalMime.parse(a.atos('copia')[0][2]);
  assert.equal(copia.bcc[0].address,e.cco);
  assert.equal(copia.messageId,msg.messageId);
  assert.equal(r.parcial,true);assert.equal(a.atos('smtp').length,1);
  const b=simular();
  b.smtp.sendMail=({envelope})=>({accepted:envelope.to});
  assert.deepEqual(await b.executar(e),{enviado:true,copiaSalva:true});
});

Deno.test('formatação, assinatura, imagem embutida e texto simples saem juntos sem conteúdo ativo ou remoto',async()=>{
  const a=simular();
  const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/w8AAgMBApHU/MsAAAAASUVORK5CYII=';
  const html='<div><b>Proposta</b><p>Equipe</p><span style="color:#1100ee;background:url(https://example.org)">Impresso</span><a href="https://example.org/contato">Site</a>'+
    '<a href="javascript:nao()">texto</a><img src="data:image/png;base64,'+png+'" width="22" onerror="nao()">'+
    '<img src="https://example.org/pixel"><script>nao()</script><object data="x">arquivo</object></div>';
  await a.executar({...escrever,html});
  const msg=await PostalMime.parse(a.atos('smtp')[0][1].raw);
  assert.equal(msg.text.trim(),escrever.texto);
  assert.match(msg.html,/<b>Proposta<\/b>/);
  assert.match(msg.html,/color:#1100ee/);assert.match(msg.html,/https:\/\/example.org\/contato/);
  assert.match(msg.html,/src="cid:/);
  assert.doesNotMatch(msg.html,/javascript|onerror|pixel|script|nao\(\)|background|object/i);
  assert.equal(msg.attachments.length,2);
  assert.equal(Buffer.from(msg.attachments.find(i=>i.mimeType==='image/png').content).toString('base64'),png);
});

Deno.test('salvar rascunho preserva texto, formatação e anexos. Só a revisão confirmada substitui a antiga',async()=>{
  const a=simular(),rascunho={...escrever,action:'rascunho',para:'incompleto@',cc:'copia@example.org',cco:'privado@example.org',
    assunto:'',html:'<strong>Pedido</strong>',respostaId:'73:4',respostaPasta:'entrada'};
  a.imap.list=()=>[{path:'Drafts',specialUse:'\\Drafts'}];
  a.imap.capabilities=new Map([['UIDPLUS',true]]);
  let old,gravadas=0;
  a.imap.append=(path,bytes,flags)=>{
    assert.equal(path,'Drafts');assert.ok(flags.includes('\\Draft'));old=bytes;
    return {uidValidity:73n,uid:++gravadas};
  };
  const r=await a.executar(rascunho);
  assert.equal(r.id,'73:1');
  a.imap.fetchOne=()=>({uid:1,source:old,headers:old,flags:new Set(['\\Draft']),envelope:{from:[{address:conta.email}]}});
  const {mensagem:m}=await a.executar({action:'ler',pasta:'rascunhos',id:r.id});
  assert.equal(m.html.trim(),rascunho.html);assert.equal(m.para,rascunho.para);
  assert.equal(m.cco,rascunho.cco);assert.equal(m.respostaId,rascunho.respostaId);
  assert.deepEqual(m.anexos,rascunho.anexos);
  const retiradas=[];
  a.imap.messageDelete=(uid,op)=>{retiradas.push([uid,op]);return Promise.resolve(true);};
  assert.equal((await a.executar({...rascunho,id:r.id})).id,'73:2');
  assert.deepEqual(retiradas,[['1',{uid:true}]]);
  a.imap.append=()=>false;
  await assert.rejects(a.executar({...rascunho,id:r.id}),{codigo:'conflito'});
  assert.equal(retiradas.length,1);assert.equal(a.atos('smtp').length,0);
});

Deno.test('as novas pastas abrem vazias e o primeiro movimento cria apenas o destino',async()=>{
  const a=simular(),criadas=[];
  a.imap.mailboxCreate=nome=>{criadas.push(nome);return {path:nome,created:true};};
  for(const pasta of ['promocoes','notificacoes','rascunhos','lixeira','spam','arquivados']){
    assert.deepEqual(await a.executar({...listar,pasta}),{mensagens:[],mais:false});
  }
  await assert.rejects(a.executar({...escrever,action:'rascunho'}),{codigo:'sem_suporte'});
  assert.deepEqual(criadas,[]);
  a.imap.capabilities=new Map([['MOVE',true]]);
  a.imap.messageMove=(uid,path)=>uid==='4'&&path==='Propagandas';
  await a.executar({...ler,action:'mover',destino:'promocoes'});
  assert.deepEqual(criadas,['Propagandas']);
});

Deno.test('rascunho é preservado com cópia ausente, recusa parcial ou revisão externa',async()=>{
  for (const caso of ['semCopia','recusa','externo','aceito']) {
    const a=simular();
    a.imap.list=()=>[{path:'Drafts',specialUse:'\\Drafts'},{path:'Sent',specialUse:'\\Sent'}];
    a.imap.capabilities=new Map([['UIDPLUS',true]]);
    a.cabecalho.flags=new Set(['\\Draft']);
    a.cabecalho.envelope.from=[{address:conta.email}];
    if(caso!=='externo')a.cabecalho.headers=Buffer.from('X-Impresilk-Edicao: e30=\r\n');
    const removidas=[];
    a.imap.messageDelete=(uid,op)=>{removidas.push([uid,op]);return Promise.resolve(true);};
    if(caso==='semCopia')a.imap.append=()=>false;
    const r=await a.executar({...escrever,rascunhoId:'73:4',cc:caso==='recusa'?'copia@example.org':''});
    assert.equal(r.enviado,true);
    assert.equal(a.atos('smtp').length,1);
    assert.equal(!!r.rascunhoPreservado,caso!=='aceito');
    assert.deepEqual(removidas,caso==='aceito'?[['4',{uid:true}]]:[]);
  }
});

Deno.test('pendências antigas são buscadas por UID em cada pasta, 20 de cada vez, sem abrir o corpo',async()=>{
  const a=simular(),consultas=[];
  const chaves=Array.from({length:23},(_,i)=>(i%2?'enviados':'entrada')+'/73:'+(i+1));
  const pedido={action:'pendencias',chaves,pagina:1};
  a.caixa.exists=5000;
  a.imap.fetchAll=(uids,campos,op)=>{
    consultas.push({uids,campos,op});
    return [...uids].reverse().map(uid=>({...a.cabecalho,uid}));
  };
  for(const pagina of [1,2,3]){
    const r=await a.executar({...pedido,pagina});
    assert.deepEqual(r.mensagens.map(m=>m.pasta+'/'+m.id),chaves.slice((pagina-1)*20,pagina*20));
    assert.equal(r.mais,pagina===1);
    assert.equal(r.parcial,false);
  }
  assert.deepEqual(consultas.map(c=>c.uids),[[1,3,5,7,9,11,13,15,17,19],[2,4,6,8,10,12,14,16,18,20],[21,23],[22]]);
  for(const c of consultas){
    assert.deepEqual(c.op,{uid:true});
    assert.deepEqual(c.campos,{uid:true,flags:true,envelope:true,internalDate:true,bodyStructure:true});
  }
  assert.ok(a.atos('abrir').every(([, ,op])=>op.readOnly));
  assert.equal(a.atos('buscar').length,0);
  assert.equal(a.atos('marcar').length,0);
});

Deno.test('pendências sinalizam pasta ausente, UID antigo ou apagado sem trocar a mensagem ou omitir a próxima página',async()=>{
  const a=simular(),consultas=[];
  const personalizada='p-'+Buffer.from('Projetos').toString('base64url');
  a.imap.list=()=>[{path:'INBOX'},{path:'Projetos'},{path:'Sent',specialUse:'\\Sent'}];
  a.imap.mailboxOpen=(path,op)=>{
    assert.equal(op.readOnly,true);
    if(path==='Sent')throw Error('Sem acesso temporário');
    return {uidValidity:path==='Projetos'?15n:73n};
  };
  a.imap.fetchAll=(uids)=>{
    consultas.push(uids);
    return [{...a.cabecalho,uid:1},{...a.cabecalho,uid:2,flags:new Set(['\\Deleted'])},{...a.cabecalho,uid:4}];
  };
  const chaves=['entrada/72:1',personalizada+'/15:1','enviados/73:1','p-YWJj/2:1','entrada/73:2','entrada/73:3','entrada/73:4'];
  const r=await a.executar({action:'pendencias',pagina:1,chaves});
  assert.deepEqual(consultas,[[2,3,4],[1]]);
  assert.deepEqual(r.mensagens.map(m=>m.pasta+'/'+m.id),[chaves[1],chaves[6]]);
  assert.equal(r.parcial,true);
  const outras=Array.from({length:21},(_,i)=>'entrada/72:'+(i+1));
  assert.deepEqual(await a.executar({action:'pendencias',pagina:1,chaves:outras}),{mensagens:[],mais:true,parcial:true});
  assert.equal(consultas.length,2);
});

Deno.test('aviso aceita somente a ação e consulta os agregados da Entrada em modo de leitura',async()=>{
  const aviso={action:'aviso'};
  assert.deepEqual(validarPedidoEmail(aviso),aviso);
  for(const extra of [{pasta:'entrada'},{pasta:'spam'},{id:'73:1'},{usuario:'outro'},{pagina:1}]){
    assert.throws(()=>validarPedidoEmail({...aviso,...extra}));
  }
  const a=simular();
  const buscas=[];
  a.imap.search=(filtro,op)=>{
    buscas.push([filtro,op]);
    return {count:3,max:911,min:5};
  };
  a.imap.list=()=>assert.fail('O aviso não deve enumerar outras pastas');
  assert.deepEqual(await a.executar(aviso),{naoLidas:3,ultimaNaoLida:'73:911'});
  assert.deepEqual(buscas,[[{seen:false,deleted:false},{uid:true,returnOptions:['COUNT','MAX']}]]);
  assert.deepEqual(a.atos('abrir'),[['abrir','INBOX',{readOnly:true}]]);
  for(const ato of ['buscar','listar','marcar','copia','configSmtp'])assert.equal(a.atos(ato).length,0);
  assert.equal(a.atos('fechar').length,1);
});

Deno.test('aviso diferencia caixa sem não lidas de falha e respeita a geração do UID',async()=>{
  const a=simular(),aviso={action:'aviso'};
  a.imap.search=()=>({count:0});
  assert.deepEqual(await a.executar(aviso),{naoLidas:0,ultimaNaoLida:null});
  for(const valor of [false,{}, {count:1},{count:-1},{count:2,max:1},{count:1,max:4294967296}]){
    a.imap.search=()=>valor;
    await assert.rejects(a.executar(aviso),{codigo:'indisponivel'});
  }
  a.imap.search=()=>({count:1,max:4294967295});
  for(const geracao of [1n,4294967295n]){
    a.caixa.uidValidity=geracao;
    assert.deepEqual(await a.executar(aviso),{naoLidas:1,ultimaNaoLida:geracao+':4294967295'});
  }
  a.caixa.uidValidity=0n;
  await assert.rejects(a.executar(aviso),{codigo:'indisponivel'});
});

Deno.test('queda breve do aviso abre outra conexão e registra apenas diagnóstico anônimo', async () => {
  const primeira = simular(), segunda = simular(), eventos = [];
  primeira.imap.search = () => { throw Object.assign(Error(conta.email), { code: 'ECONNRESET' }); };
  segunda.imap.search = () => ({ count: 2, max: 971 });
  let vezes = 0;
  const deps = {
    imap() {
      if (vezes++) assert.equal(primeira.atos('fechar').length, 1);
      return vezes === 1 ? primeira.imap : segunda.imap;
    },
    diagnostico: evento => eventos.push(evento),
  };
  const r = await executarLocaweb(conta, { action: 'aviso' }, deps);
  assert.deepEqual(r, { naoLidas: 2, ultimaNaoLida: '73:971' });
  assert.equal(vezes, 2);
  assert.equal(segunda.atos('fechar').length, 1);
  assert.deepEqual(eventos, [{ evento: 'email_imap', acao: 'aviso', causa: 'rede', tentativas: 2, resultado: 'recuperado' }]);
});

Deno.test('pasta indisponível termina em erro após uma única reconexão, sem esconder a falha', async () => {
  const eventos = [];
  let vezes = 0;
  const deps = {
    imap() {
      vezes++;
      const { imap } = simular();
      imap.list = () => { throw Object.assign(Error(conta.senha), { code: 'EConnectionClosed' }); };
      return imap;
    },
    diagnostico: evento => eventos.push(evento),
  };
  await assert.rejects(executarLocaweb(conta, { action: 'pastas' }, deps), { codigo: 'indisponivel' });
  assert.equal(vezes, 2);
  assert.deepEqual(eventos, [{ evento: 'email_imap', acao: 'pastas', causa: 'rede', tentativas: 2, resultado: 'falha' }]);
});

Deno.test('falha de acesso, limitação do servidor, certificado e resposta desconhecida não reconectam', async () => {
  for (const erro of [{ authenticationFailed: true, code: 'NoConnection' }, { code: 'ETHROTTLE' },
    { code: 'CERT_HAS_EXPIRED' }, { code: 'NoConnection', reason: 'limite' }, { code: conta.senha }]) {
    const a = simular();
    a.imap.connect = () => { throw Object.assign(Error(conta.email), erro); };
    await assert.rejects(a.executar(listar), { codigo: 'indisponivel' });
    assert.equal(a.atos('configImap').length, 1);
  }
});

Deno.test('interrupção de rede não repete SMTP, rascunho, leitura com marcação ou mudanças de pasta', async () => {
  const interromper = () => { throw Object.assign(Error('conexão interrompida'), { code: 'ECONNRESET' }); };
  for (const pedido of [ler, { action: 'rascunho' }, { action: 'marcar' }, { action: 'mover' },
    { action: 'criarPasta' }, { ...escrever, respostaId: '73:4' }]) {
    const a = simular();
    a.imap.connect = interromper;
    await assert.rejects(a.executar(pedido), { codigo: 'indisponivel' });
    assert.equal(a.atos('configImap').length, 1);
    assert.equal(a.atos('smtp').length, 0);
  }
  const a = simular();
  let envios = 0;
  a.smtp.sendMail = () => { envios++; interromper(); };
  await assert.rejects(a.executar(escrever), { codigo: 'envio_incerto' });
  assert.equal(envios, 1);
});

Deno.test('HTTP 502 de listagem é recuperado só em queda breve, sem repetir vínculo nem expor conta no erro', async () => {
  for (const recuperar of [false, true]) {
    const eventos = [];
    let vezes = 0, vinculos = 0;
    const req = new Request('https://example.org/painel-email', {
      method: 'POST', headers: { authorization: 'Bearer teste', 'content-type': 'application/json' },
      body: JSON.stringify({ usuarioEsperado: 'exemplo', ...listar }),
    });
    const r = await atenderEmail(req, {
      autenticar: () => ({ sub: 'exemplo', exp: Math.floor(Date.now() / 1000) + 30 }),
      resolver: () => { vinculos++; return conta; },
      executar: (c, p) => executarLocaweb(c, p, {
        imap() {
          const { imap } = simular();
          if (vezes++ === 0) imap.connect = () => {
            throw Object.assign(Error(conta.email), { code: recuperar ? 'EPIPE' : conta.senha });
          };
          return imap;
        },
        diagnostico: e => eventos.push(e),
      }),
    });
    const corpo = await r.json();
    assert.equal(vinculos, 1);
    assert.equal(vezes, recuperar ? 2 : 1);
    assert.equal(r.status, recuperar ? 200 : 502);
    if (recuperar) assert.equal(corpo.mensagens.length, 2);
    else {
      assert.equal(corpo.codigo, 'indisponivel');
      assert.ok(!JSON.stringify(corpo).includes(conta.email));
    }
    assert.deepEqual(eventos, [{ evento: 'email_imap', acao: 'listar',
      causa: recuperar ? 'rede' : 'resposta', tentativas: vezes, resultado: recuperar ? 'recuperado' : 'falha' }]);
  }
});

Deno.test('a causa de socket recusado tem prioridade sobre o encerramento da conexão', async () => {
  let vezes = 0;
  const eventos = [];
  const deps = {
    imap() {
      vezes++;
      const { imap } = simular();
      let notificar;
      imap.on = (_, cb) => { notificar = cb; };
      imap.connect = () => {
        notificar(Object.assign(Error(conta.senha), { code: 'ETHROTTLE' }));
        throw Object.assign(Error('fechada'), { code: 'NoConnection' });
      };
      return imap;
    },
    diagnostico: e => eventos.push(e),
  };
  await assert.rejects(executarLocaweb(conta, listar, deps), { codigo: 'indisponivel' });
  assert.equal(vezes, 1);
  assert.equal(eventos[0].causa, 'limite');
});

Deno.test('interrupção após cinco segundos não prolonga a espera do aviso', async () => {
  const a = simular(), agora = Date.now;
  let ms = 0;
  try {
    Date.now = () => ms;
    a.imap.search = () => {
      ms += 5001;
      throw Object.assign(Error('queda'), { code: 'ECONNRESET' });
    };
    await assert.rejects(a.executar({ action: 'aviso' }), { codigo: 'indisponivel' });
    assert.equal(a.atos('configImap').length, 1);
  } finally { Date.now = agora; }
});
