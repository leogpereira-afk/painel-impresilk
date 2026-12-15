// Após o build com BASE_PATH=/painel-impresilk/. Tudo é local e fictício.
// O Google, fontes e consultas do servidor são simulados, sem acessar contas.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
const {chromium} = await import(process.env.NAV_PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({headless:true, executablePath:process.env.NAV_CHROME_EXECUTABLE || undefined});
const base = 'http://127.0.0.1:4319/painel-impresilk/';
const resposta = 'cliente-teste.apps.googleusercontent.com';

async function cenario(nome, largura, verificar) {
  const ctx = await browser.newContext({serviceWorkers:'block', viewport:{width:largura,height:840}});
  const p = await ctx.newPage();
  const chamadas = [], imagens = [], erros = [];
  let resolver;
  const espera = new Promise(ok=>{resolver=ok;});
  p.setDefaultTimeout(6000);
  p.on('pageerror', e=>erros.push(e.message));
  if (nome==='sair') await p.addInitScript(()=>localStorage.setItem('impresilk_google_sem_auto','1'));
  await ctx.route('**/*',async rota=>{
    const req=rota.request(), url=req.url();
    if(url.startsWith(base)){
      const arquivo=url.slice(base.length).split('?')[0]||'index.html';
      if (req.resourceType()==='image') imagens.push(arquivo);
      return rota.fulfill({path:resolve('dist',arquivo)});
    }
    if (url.includes('fonts.googleapis.com')) {
      if (nome==='fontes') await espera;
      return rota.fulfill({contentType:'text/css',body:''});
    }
    if(url.endsWith('/acesso-entrar')){
      const acao=req.postDataJSON().action;
      chamadas.push(acao);
      if (nome===acao) await espera;
      if (acao==='configGoogle') return rota.fulfill({json:{clientId:resposta}});
      if (acao==='entrarGoogle') return rota.fulfill({json:{ok:true,crachas:{painel:{token:'ficticio',usuario:'exemplo',permissoes:[]}}}});
    }
    if(url.startsWith('https://accounts.google.com/gsi/client')){
      chamadas.push('script');
      if(nome==='script') await espera;
      return rota.fulfill({contentType:'application/javascript',body:
        'window.google={accounts:{id:{'+
        'initialize(opts){window.op=opts},cancel(){window.cancelou=true},'+
        'prompt(cb){window.auto=true;'+
          (nome==='prompt'?'window.depois=window.op.callback;':
           nome==='entrarGoogle'||nome==='sucesso'?'window.op.callback({credential:"ficticia"});':
           'cb({isNotDisplayed:()=>true,getNotDisplayedReason:()=>"opt_out_or_no_session"})')+
        '},renderButton(el){el.textContent="Google de teste"} }}}'});
    }
    return rota.abort();
  });
  try {
    const inicio=Date.now();
    await p.goto(base,{waitUntil:'commit'});
    await verificar({p,chamadas,imagens,resolver});
    assert.deepEqual(erros,[]);
    assert.equal(chamadas.filter(s=>s==='configGoogle').length,1);
    assert.equal(chamadas.filter(s=>s==='entrarGoogle').length,['sucesso','entrarGoogle'].includes(nome)?1:0);
    console.log('OK',nome,Date.now()-inicio,'ms',chamadas.join(', '));
  } finally { resolver(); await ctx.close(); }
}

const casos = {
  normal: [390,async({p,imagens})=>{
    await p.getByText('Google de teste').waitFor();
    assert.equal(await p.evaluate(()=>window.op.client_id),resposta);
    await p.waitForFunction(()=>[...document.images].some(i=>i.src.includes('silk-compacto')&&i.naturalWidth));
    await p.waitForFunction(()=>[...document.images].some(i=>i.src.includes('logo-color')&&i.naturalWidth));
    assert.ok(!imagens.some(s=>/silk-boas-vindas|logo-white/.test(s)),imagens.join(', '));
    await p.evaluate(()=>document.documentElement.classList.add('dark'));
    await p.waitForFunction(()=>[...document.images].some(i=>i.src.includes('logo-white')&&i.naturalWidth));
    await p.setViewportSize({width:1440,height:900});
    await p.waitForFunction(()=>[...document.images].some(i=>i.src.includes('silk-boas-vindas')&&i.naturalWidth));
    await p.locator('#abrir-senha').click();
    await p.locator('#senha').fill('fictícia');
  }],
  sair: [1440,async({p,imagens})=>{
    await p.getByText('Google de teste').waitFor();
    assert.equal(await p.evaluate(()=>!!window.auto),false);
    assert.ok(!imagens.some(s=>s.includes('silk-compacto')));
  }],
  fontes:[390,async({p})=>p.locator('#abrir-senha').waitFor({timeout:2500})],
  configGoogle:[390,async({p,chamadas})=>{
    await p.getByText('Google de teste').waitFor({timeout:4200});
    assert.equal(chamadas.filter(s=>s==='script').length,1);
  }],
  script:[390,async({p})=>p.locator('#senha').waitFor()],
  prompt:[390,async({p})=>{
    await p.waitForFunction(()=>!!window.depois);
    await p.getByRole('button',{name:'Entrar com usuário e senha',exact:true}).click({timeout:2000});
    await p.locator('#usuario').fill('exemplo');
    await p.evaluate(()=>window.depois({credential:'atrasada'}));
    await p.getByText('Google de teste').waitFor();
    assert.equal(await p.locator('#usuario').inputValue(),'exemplo');
    assert.ok(await p.evaluate(()=>window.cancelou));
  }],
  entrarGoogle:[390,async({p,resolver})=>{
    await p.waitForFunction(()=>!!window.auto);
    await p.getByRole('button',{name:'Entrar com usuário e senha',exact:true}).click({timeout:2000});
    await p.locator('#usuario').fill('exemplo');
    resolver();
    await p.waitForTimeout(250);
    assert.equal(await p.evaluate(()=>localStorage.getItem('painel_auth_token')),null);
    assert.equal(await p.locator('#usuario').inputValue(),'exemplo');
  }],
  sucesso:[390,async({p})=>p.waitForFunction(()=>localStorage.getItem('painel_auth_token')==='ficticio')],
};
try {
  for(const [nome,args] of Object.entries(casos)){
    if(process.argv.length>2&&!process.argv.slice(2).includes(nome)) continue;
    try {await cenario(nome,...args);}catch(e){console.error(nome,e.message.slice(0,340));process.exitCode=1;}
  }
} finally {await browser.close();}
