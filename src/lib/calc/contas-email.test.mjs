import test from 'node:test';
import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import {atenderEmail} from '../../../supabase/functions/painel-email/atendimento.mjs';
import {enderecoUnico,validarPedidoEmail,LIMITE_ANEXOS,MAX_ANEXOS} from '../../../supabase/functions/_shared/pedido-email.mjs';

// Apenas Request e Response locais. Nenhum teste importa o transporte de correio.
const contas=['a','b'].map((id,i)=>({
  usuario:'simulacao-'+id,vendedorId:String(11+i),
  email:'caixa-ficticia-teste-'+id+'@impresilk.com.br',senha:'marcador-privado-'+id,
}));
const [a,b]=contas;
const sessao=c=>({sub:c.usuario,vend:c.vendedorId,perms:['orcamentos'],exp:Math.floor(Date.now()/1000)+600});
const lista={action:'listar',pasta:'entrada',pagina:1};
const leitura={action:'ler',pasta:'entrada',id:'2:8'};
const envio={action:'enviar',para:'compras+loja@example.org',assunto:'Proposta de teste',texto:'Texto fictício.'};

function simular({usuario=sessao(a),config=contas,transporte,autenticar}={}){
  const chamadas=[];
  let acessos=0;
  const deps={
    autenticar:autenticar??(async token=>token==='sessao-teste'?usuario:null),
    configuracao:()=>{acessos++;return JSON.stringify(config);},
    executar:async (conta,pedido)=>{
      chamadas.push({conta,pedido});
      if(transporte)return transporte(conta,pedido);
      if(pedido.action==='listar')return {mensagens:[],mais:false};
      if(pedido.action==='ler')return {mensagem:{id:pedido.id,para:conta.email}};
      return {enviado:true,copiaSalva:true};
    },
  };
  async function pedir(pedido,{token='sessao-teste',esperado=usuario?.sub,corpo}={}){
    const req=new Request('https://painel.example/painel-email',{
      method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},
      body:corpo??JSON.stringify({...pedido,usuarioEsperado:esperado}),
    });
    const r=await atenderEmail(req,deps);
    assert.match(r.headers.get('cache-control'),/no-store/);
    const texto=await r.text();
    assert.doesNotMatch(texto,/marcador-privado|sessao-teste|detalhe-interno/);
    return {status:r.status,dados:JSON.parse(texto)};
  }
  return {pedir,chamadas,acessos:()=>acessos};
}

test('a mesma referência de mensagem é resolvida somente na caixa do vendedor autenticado',async()=>{
  for(const dono of contas){
    const m=simular({usuario:{...sessao(dono),vend:Number(dono.vendedorId)}});
    assert.deepEqual(await m.pedir(lista),{status:200,dados:{email:dono.email,mensagens:[],mais:false}});
    assert.deepEqual(await m.pedir(leitura),{status:200,dados:{mensagem:{id:leitura.id,para:dono.email}}});
    assert.deepEqual(m.chamadas.map(c=>c.pedido),[lista,leitura]);
    for(const chamada of m.chamadas)assert.deepEqual(chamada.conta,{email:dono.email,senha:dono.senha});
  }
});

test('sessão revogada, expirada ou sem acesso ao Comercial é barrada antes do vínculo privado',async()=>{
  for(const [opcoes,status] of [
    [{autenticar:async()=>null},401],
    [{usuario:{...sessao(a),exp:0}},401],
    [{usuario:{...sessao(a),exp:undefined}},401],
    [{usuario:{...sessao(a),perms:['bancos']}},403],
    [{autenticar:async()=>{throw new Error('detalhe-interno');}},503],
  ]){
    const m=simular(opcoes);
    const r=await m.pedir(envio);
    assert.equal(r.status,status);
    if(status===401)assert.equal(r.dados.semSessao,true);
    assert.equal(m.acessos(),0);
    assert.deepEqual(m.chamadas,[]);
  }
});

test('vínculo exige usuário e vendedor da mesma conta, mesmo com permissão ampla',async()=>{
  for(const usuario of [
    {...sessao(a),vend:b.vendedorId},
    {...sessao(a),vend:'outro'},
    {...sessao(a),sub:'direcao-ficticia',master:true,perms:['*']},
    {...sessao(a),vend:'',master:true},
  ]){
    const m=simular({usuario});
    const r=await m.pedir(lista);
    assert.equal(r.status,403);
    assert.equal(r.dados.codigo,'sem_vinculo');
    assert.equal(m.chamadas.length,0);
  }
});

test('contas ausentes, ambíguas ou fora do domínio não liberam a caixa',async()=>{
  for(const config of [
    [],null,{},[a,{...b,usuario:a.usuario}],[a,{...b,vendedorId:a.vendedorId}],
    [a,{...b,email:a.email.toUpperCase()}],[{...a,email:'teste@example.org'}],[{...a,senha:''}],
  ]){
    const m=simular({config});
    assert.equal((await m.pedir(envio)).status,403);
    assert.deepEqual(m.chamadas,[]);
  }
});

test('a troca de login em outra aba impede enviar o rascunho anterior ou escolher outra caixa',async()=>{
  const m=simular({usuario:sessao(b)});
  assert.equal((await m.pedir(envio,{esperado:a.usuario})).status,403);
  assert.equal((await m.pedir(leitura,{corpo:JSON.stringify(leitura)})).status,403);
  assert.equal(m.acessos(),0);
  for(const pedido of [
    {...lista,usuario:a.usuario},{...leitura,vendedorId:a.vendedorId},{...envio,de:a.email},
    {...envio,cc:a.email+'\nBcc: x@example.org'},{...envio,remetente:a.email},{...envio,senha:a.senha},
  ])assert.equal((await m.pedir(pedido)).status,400);
  assert.deepEqual(m.chamadas,[]);
});

test('só uma ação de envio explícita e válida chega ao transporte como envio',async()=>{
  const m=simular();
  for(const pedido of [{},{...envio,action:'rascunho',id:'invalido'},{...envio,action:'ler'}, {...lista,para:envio.para}]){
    assert.equal((await m.pedir(pedido)).status,400);
  }
  await m.pedir(lista);
  await m.pedir(leitura);
  assert.deepEqual(m.chamadas.map(c=>c.pedido.action),['listar','ler']);
  const resposta={...envio,respostaId:leitura.id,anexos:[{nome:'medidas.txt',base64:'YWJj'}]};
  assert.deepEqual(await m.pedir(resposta),{status:200,dados:{enviado:true,copiaSalva:true}});
  assert.equal(m.chamadas.length,3);
  assert.deepEqual(m.chamadas[2].pedido,resposta);
  assert.equal(m.chamadas[2].conta.email,a.email);
});

test('erros do serviço não revelam credenciais nem conteúdo e não repetem envios',async()=>{
  for(const [pedido,codigo,esperado,status] of [
    [leitura,'ausente','ausente',404],[leitura,'grande','grande',413],
    [lista,'interno','indisponivel',502],[envio,'interno','envio_incerto',502],
  ]){
    const m=simular({transporte:conta=>{throw Object.assign(new Error('detalhe-interno '+conta.senha+' '+conta.email),{codigo});}});
    const r=await m.pedir(pedido);
    assert.equal(r.status,status);
    assert.equal(r.dados.codigo,esperado);
    assert.ok(!r.dados.erro.includes(a.email));
    assert.equal(m.chamadas.length,1);
  }
  const m=simular({transporte:()=>({enviado:true,copiaSalva:false})});
  assert.deepEqual((await m.pedir(envio)).dados,{enviado:true,copiaSalva:false});
  assert.equal(m.chamadas.length,1);
});

test('pastas, páginas e identificadores de mensagem têm formato restrito',()=>{
  for(const pedido of [
    {...lista,pasta:'outra'},{...lista,pagina:0},{...lista,pagina:1.5},{...lista,pagina:10001},
    {...leitura,id:'8'},{...leitura,id:'2:0'},{...envio,respostaId:'1:abc'},
  ])assert.throws(()=>validarPedidoEmail(pedido));
  const enviados={...lista,pasta:'enviados',pagina:10000};
  assert.deepEqual(validarPedidoEmail(enviados),enviados);
});

test('validação dos destinatários e limites do assunto e da mensagem são verificados antes do envio',async()=>{
  const m=simular();
  for(const para of ['',null,['x@example.org'],'a@example.org,sem-dominio','a@example.org\r\nBcc: b@example.org','mailto:x@example.org']){
    assert.equal(enderecoUnico(para),false);
    assert.equal((await m.pedir({...envio,para})).status,400);
  }
  for(const campos of [{assunto:' '},{assunto:'a\nb'},{assunto:'x'.repeat(201)},{texto:' '},{texto:'x'.repeat(50001)}]){
    assert.equal((await m.pedir({...envio,...campos})).status,400);
  }
  assert.deepEqual(m.chamadas,[]);
  assert.equal(validarPedidoEmail({...envio,assunto:'a'.repeat(200),texto:'b'.repeat(50000)}).texto.length,50000);
});

test('até cinco anexos somam no máximo 4 MiB decodificados e o corpo HTTP tem limite próprio',async()=>{
  assert.equal(LIMITE_ANEXOS,4*1024*1024);
  assert.equal(MAX_ANEXOS,5);
  const m=simular();
  const pequeno={nome:'foto.png',base64:'YQ=='};
  const limite={nome:'arte.pdf',base64:Buffer.alloc(LIMITE_ANEXOS).toString('base64')};
  assert.equal(validarPedidoEmail({...envio,anexos:[limite]}).anexos.length,1);
  assert.equal(validarPedidoEmail({...envio,anexos:Array(5).fill(pequeno)}).anexos.length,5);
  for(const anexos of [
    [limite,pequeno],Array(6).fill(pequeno),[{...pequeno,nome:'../teste.pdf'}],
    [{...pequeno,nome:'teste.html'}],[{...pequeno,base64:'**=='}],[{...pequeno,origem:'outra'}],
  ])assert.equal((await m.pedir({...envio,anexos})).status,400);
  const corpo=JSON.stringify({...lista,usuarioEsperado:a.usuario})+' '.repeat(6800001);
  assert.equal((await m.pedir(lista,{corpo})).status,400);
  assert.deepEqual(m.chamadas,[]);
});

test('vínculo do vendedor vale para todas as operações, inclusive preferências e assistente',async()=>{
  for(const action of ['pastas','buscar','pendencias','mover','criarPasta','marcar','rascunho','silk','preferencias']){
    const m=simular({usuario:{...sessao(a),vend:b.vendedorId}});
    assert.equal((await m.pedir({action})).status,403);
    assert.deepEqual(m.chamadas,[]);
  }
});

test('filtros e operações aceitam apenas pastas, campos e referências válidos',()=>{
  const conferir=p=>assert.deepEqual(validarPedidoEmail(p),p);
  conferir({action:'pastas'});
  conferir({action:'buscar',pagina:1,de:'2026-12-01',ate:'2026-12-31',busca:'Café',naoLidas:true,comAnexo:true});
  conferir({action:'criarPasta',nome:'Clientes ativos'});
  conferir({action:'marcar',pasta:'p-Q2xpZW50ZXM',id:'45:9',estrela:true,lida:false});
  conferir({action:'mover',pasta:'lixeira',id:'45:9',destino:'entrada'});
  for(const p of [
    {action:'pastas',usuario:'outro'},{action:'buscar',pasta:'../INBOX'},
    {action:'buscar',de:'2026-02-30'},{action:'buscar',de:'2026-10-31',ate:'2026-10-01'},
    {action:'buscar',comAnexo:'sim'},{action:'buscar',busca:'Olá\r\n'},
    {action:'criarPasta',nome:'Pasta/Fora'},{action:'criarPasta',nome:'INBOX.Corpo'},
    {action:'marcar',pasta:'spam',id:'1:2'},{action:'marcar',pasta:'entrada',id:'1:2',lida:false,removida:true},
    {action:'mover',pasta:'entrada',id:'3:2',destino:'entrada'},
    {action:'mover',pasta:'entrada',id:'3:2',destino:'enviados'},
    {action:'excluir',pasta:'lixeira',id:'1:2'},
  ])assert.throws(()=>validarPedidoEmail(p));
});

test('múltiplos destinatários e HTML são explícitos e um rascunho incompleto não envia',async()=>{
  const m=simular({transporte:(_,p)=>p.action==='rascunho'?{id:'3:1'}:{enviado:true,copiaSalva:true}});
  const e={...envio,para:'a@example.org,b@example.org',cc:'c@example.org;d@example.org',cco:'e@example.org',html:'<b>Pedido</b>'};
  assert.equal((await m.pedir(e)).status,200);
  const r=await m.pedir({action:'rascunho',para:'parcial@',texto:''});
  assert.equal(r.dados.id,'3:1');
  assert.deepEqual(m.chamadas.map(c=>c.pedido.action),['enviar','rascunho']);
  for(const erros of [{cc:'A@example.org'},{cc:'c@example.org\nCc: x@example.org'},{cco:[]},{html:123},{html:'x'.repeat(430081)},
    {para:Array.from({length:101},(_,i)=>i+'@example.org').join(',')},{respostaPasta:'entrada'},{rascunhoId:'42:*'}]){
    assert.equal((await m.pedir({...e,...erros})).status,400);
  }
  assert.equal(m.chamadas.length,2);
});

test('preferências e Silk são vinculados à sessão e falhas não expõem conteúdo',async()=>{
  for(const action of ['preferencias','silk']){
    const req=()=>new Request('https://teste.example/email',{method:'POST',headers:{authorization:'Bearer teste','content-type':'application/json'},body:JSON.stringify({action,usuarioEsperado:a.usuario})});
    let chamadas=0;
    const deps={autenticar:async()=>sessao(a),configuracao:()=>JSON.stringify(contas),
      preferencias:async(s,p)=>{chamadas++;assert.equal(s.sub,a.usuario);assert.equal(p.action,action);return {ok:true};}};
    assert.deepEqual(await (await atenderEmail(req(),deps)).json(),{ok:true});
    const sem=await atenderEmail(req(),{...deps,configuracao:()=>JSON.stringify([b])});
    assert.equal(sem.status,403);assert.equal(chamadas,1);
    const falha=await atenderEmail(req(),{...deps,preferencias:async()=>{throw new Error('interno');}});
    assert.equal(falha.status,503);assert.doesNotMatch(await falha.text(),/interno/);
  }
});

test('pendências são paginadas apenas na conta autenticada, com chaves únicas e UIDs estritos',async()=>{
  const chaves=Array.from({length:5000},(_,i)=>'entrada/73:'+(i+1));
  const pedido={action:'pendencias',pagina:250,chaves};
  const retorno={mensagens:[{pasta:'entrada',id:'73:5000'}],mais:false,parcial:true};
  const m=simular({transporte:()=>({...retorno,privado:'detalhe-interno'})});
  assert.deepEqual(await m.pedir(pedido),{status:200,dados:retorno});
  assert.deepEqual(m.chamadas[0].pedido,pedido);
  assert.equal(m.chamadas[0].conta.email,a.email);
  for(const campos of [{chaves:[...chaves,'entrada/73:5001']},{chaves:['entrada/1:1','entrada/1:1']},
    {chaves:null},{chaves:'entrada/1:1'},{pagina:0},{pagina:1.5},{usuario:b.usuario},
    ...['INBOX/1:1','entrada/0:1','entrada/1:4294967296','entrada/1:1,2','../1:1','entrada/1:1/','entrada/1:*',7].map(k=>({chaves:[k]}))]){
    assert.equal((await m.pedir({action:'pendencias',chaves:[],pagina:1,...campos})).status,400);
  }
  assert.equal(m.chamadas.length,1);
});
