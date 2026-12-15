// Após BASE_PATH=/painel-impresilk/ vite build. Rede toda interceptada.
// Nenhuma conta real, envio, acesso a planilha externa ou alteração no servidor.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {setTimeout as esperar} from 'node:timers/promises';
import {previaEmail} from '../../src/review/email-comercial.mjs';
import {alterarDiario,verDiario} from '../../supabase/functions/_shared/diario-bordo.mjs';

const {chromium}=await import(process.env.NAV_PLAYWRIGHT_MODULE||'playwright');
const chrome=await chromium.launch({headless:true,executablePath:process.env.NAV_CHROME_EXECUTABLE||undefined,
  args:['--disable-background-networking','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND']});
const local='http://127.0.0.1:4318',base='/painel-impresilk/',dist=resolve('dist');
const cadastro={id:'teste',nome:'Equipe Teste'},direcao={direcao:true};
let ciclo={id:crypto.randomUUID(),versao:1,historico:[],diarioBordo:[
  {id:crypto.randomUUID(),rhId:cadastro.id,nome:cadastro.nome,rotina:{pic:0,role:'Direção',system:'Sistema',agenda:'Agenda',
    rows:[['07h30–08h00',Array(5).fill('Abertura do dia')]]}},
]};
const planilhas={},chaves=[],rascunhos=[],erros=[];
let perder='',envios=0;
const botao=(p,name)=>p.getByRole('button',{name,exact:true});
async function abrir(tela,usuario='teste'){
  const ctx=await chrome.newContext({serviceWorkers:'block',locale:'pt-BR',reducedMotion:'reduce'});
  const sessao={usuario,nome:'Teste',master:usuario==='teste',vendedorId:'101',
    permissoes:usuario==='teste'?['*']:['orcamentos','calendario-empresa'],visto:Date.now()};
  await ctx.addInitScript(({local,sessao})=>{
    if(location.origin!==local)return;
    localStorage.setItem('painel_auth_token','teste');
    localStorage.setItem('painel_auth_sessao',JSON.stringify(sessao));
  },{local,sessao});
  await ctx.route('**/*',async rota=>{
    const req=rota.request(),url=new URL(req.url());
    if(url.origin===local&&url.pathname.startsWith(base)&&req.method()==='GET'){
      const arq=resolve(dist,req.isNavigationRequest()?'index.html':url.pathname.slice(base.length));
      assert.ok(arq.startsWith(dist+'/'));
      return rota.fulfill({path:arq});
    }
    if(!url.hostname.endsWith('.supabase.co')||!url.pathname.startsWith('/functions/v1/'))return rota.abort();
    const headers={'Access-Control-Allow-Origin':local,'Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS'};
    if(req.method()==='OPTIONS')return rota.fulfill({headers,status:204});
    const servico=url.pathname.split('/').at(-1),d=req.postDataJSON()||{};
    let json={...sessao,ok:true,dados:[],avisos:[],itens:[],eventos:[],reunioes:[],contatos:[],bens:[]};
    if(servico==='painel-config'){
      json.valor=d.chave==='planilhas'?planilhas:d.chave==='setores'?{x:{sigla:'TST',nome:'Teste'}}:{};
      if(d.chave==='planilhas'&&d.action==='merge'){
        chaves.push(Object.keys(d.patch)[0]);Object.assign(planilhas,d.patch);
      }
    }
    if(servico==='painel-virada'){
      if(d.action==='diarioSalvar'){
        try{ciclo=alterarDiario(ciclo,direcao,d,[cadastro]);}
        catch(e){return rota.fulfill({headers,status:e.status,json:{ok:false,erro:e.message}});}
      }
      json=d.action==='pessoas'?{ok:true,pessoas:[cadastro]}:{...verDiario(ciclo,direcao),materiais:[]};
    }
    if(servico==='painel-email'){
      if(d.action==='enviar'){envios++;return rota.abort();}
      assert.equal(d.usuarioEsperado,usuario);
      assert.equal(d.caixaId,undefined);
      const {usuarioEsperado,...pedido}=d;
      if(d.action==='rascunho')rascunhos.push(d.id);
      json=await previaEmail(pedido,usuarioEsperado);
    }
    if(perder&&perder===d.action){perder='';return rota.abort('connectionreset');}
    return rota.fulfill({headers,json});
  });
  const page=await ctx.newPage();
  page.on('pageerror',e=>erros.push(e.message));page.setDefaultTimeout(6500);
  await page.goto(local+base+tela,{waitUntil:'domcontentloaded'});
  return page;
}

try{
  const p=await abrir('planilhas');
  await botao(p,'Planilha').click();
  await p.getByPlaceholder('Ex.: Caixinha').fill('Teste');
  await p.locator('main form select').selectOption({index:1});
  await p.getByPlaceholder('https://docs.google.com/spreadsheets/d/…').fill('https://docs.google.com/spreadsheets/d/ficticio00000000000000000000000000/edit#gid=4');
  perder='merge';await botao(p,'Salvar').click();await p.getByText(/internet e tente/).waitFor();
  await botao(p,'Salvar').click();await p.locator('.pl-cel a').waitFor();
  assert.equal(chaves.length,2);assert.match(chaves[0],/^pl-[a-f0-9-]{36}$/);
  assert.equal(chaves[0],chaves[1]);assert.equal(Object.keys(planilhas).length,1);
  await p.context().close();
  console.log('Planilhas preservou a chave entre as tentativas.');

  const a=await abrir('diario-de-bordo'),b=await abrir('diario-de-bordo');
  const campo=p=>p.locator('.db-row textarea').first();
  for(const t of [a,b]){
    await botao(t,'Editar rotina').click();
    await campo(t).fill(t===a?'Rotina A':'Rotina B');
  }
  perder='diarioSalvar';await botao(a,'Salvar rotina').click();
  await botao(a,'Atualizar e comparar').click();await a.getByText(/já está salva/).waitFor();
  assert.equal(ciclo.historico.length,1);
  await botao(b,'Salvar rotina').click();await botao(b,'Atualizar e comparar').click();
  await botao(b,'Salvar minha versão').waitFor();
  const diferenca=await b.locator('.db-revisao li').innerText();
  assert.match(diferenca,/Rotina A/);assert.match(diferenca,/Rotina B/);
  assert.equal(await campo(b).inputValue(),'Rotina B');assert.equal(ciclo.historico.length,1);
  b.once('dialog',d=>d.accept());await botao(b,'Salvar minha versão').click();
  await b.getByText('Rotina salva.').waitFor();
  assert.equal(ciclo.historico.length,2);
  assert.equal(ciclo.diarioBordo[0].rotina.rows[0][1][0],'Rotina B');
  await a.context().close();await b.context().close();
  console.log('Diário conferiu a versão persistida e pediu confirmação no conflito.');

  const usuario='ana-exemplo',m=await abrir('comercial/email',usuario);
  await botao(m,'Novo e-mail').click();
  const assunto=m.getByRole('textbox',{name:'Assunto',exact:true});
  perder='rascunho';await assunto.fill('Teste de rascunho');
  await m.getByRole('textbox',{name:'Mensagem',exact:true}).fill('Conteúdo de teste');
  await botao(m,'Conferir Rascunhos').waitFor();
  let avisado=false;
  m.once('dialog',d=>{avisado=true;return d.dismiss();});
  await m.locator('a[href="'+base+'calendario-empresa"]').first().click();
  assert.ok(avisado);assert.equal(await assunto.inputValue(),'Teste de rascunho');
  await assunto.fill('Revisão mais recente');
  await esperar(950);assert.equal(rascunhos.length,1);
  const listar=async()=>(await previaEmail({action:'listar',pasta:'rascunhos',pagina:1},usuario)).mensagens;
  const antes=await listar();assert.equal(antes.length,1);
  await botao(m,'Conferir Rascunhos').click();await botao(m,'Comparar cópia').click();
  await botao(m,'Usar cópia verificada').click();await m.getByText('Rascunho salvo',{exact:true}).waitFor();
  const depois=await listar();
  assert.equal(depois.length,1);assert.equal(depois[0].assunto,'Revisão mais recente');
  assert.deepEqual(rascunhos,[undefined,antes[0].id]);
  assert.equal(await m.evaluate(()=>JSON.stringify(localStorage).includes('Revisão mais recente')),false);
  assert.equal(envios,0);assert.deepEqual(erros,[]);
  console.log('E-mail preservou o rascunho sem repetir a inclusão ou enviar uma mensagem.');
}finally{await chrome.close();}
