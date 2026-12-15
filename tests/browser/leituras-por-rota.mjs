// Rodar após BASE_PATH=/painel-impresilk/ vite build. Todas as respostas
// são interceptadas no navegador, inclusive os arquivos do build.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {setTimeout as esperar} from 'node:timers/promises';
const {chromium} = await import(process.env.NAV_PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({headless:true, executablePath:process.env.NAV_CHROME_EXECUTABLE || undefined});
const local='http://127.0.0.1:4319', base='/painel-impresilk/', dist=resolve('dist');
try {
  const ctx=await browser.newContext({serviceWorkers:'block', locale:'pt-BR'});
  const page=await ctx.newPage();
  page.setDefaultTimeout(6000);
  const erros=[], leituras=[];
  page.on('pageerror', e=>erros.push(e.message));
  const total=chave=>leituras.filter(k=>k===chave).length;
  const perfil={usuario:'teste-a',nome:'Teste A',master:true,permissoes:['*'],visto:Date.now()};
  await page.addInitScript(sessao=>{
    localStorage.setItem('painel_auth_token','teste-a');
    localStorage.setItem('painel_auth_sessao',JSON.stringify(sessao));
  },perfil);
  let negar=true, atrasar=false, liberar, atrasada;
  const esperando=new Promise(ok=>{atrasada=ok;});
  const travada=new Promise(ok=>{liberar=ok;});
  await ctx.route('**/*',async rota=>{
    const req=rota.request(), url=new URL(req.url());
    if(url.origin===local && url.pathname.startsWith(base)){
      const arquivo=resolve(dist,req.isNavigationRequest()?'index.html':url.pathname.slice(base.length));
      assert.ok(arquivo.startsWith(dist+'/'));
      return rota.fulfill({path:arquivo});
    }
    if(!url.hostname.endsWith('.supabase.co') || !url.pathname.startsWith('/functions/v1/')) return rota.abort();
    const headers={'Access-Control-Allow-Origin':local,'Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS'};
    if(req.method()==='OPTIONS')return rota.fulfill({headers,status:204});
    const d=req.postDataJSON()||{};
    const chave=d.chave||url.searchParams.get('modulo')||d.action;
    leituras.push(chave);
    if(chave==='ov_rec' && negar){
      negar=false;
      return rota.fulfill({headers,status:503,json:{erro:'falha simulada'}});
    }
    if(chave==='ov_orc' && atrasar){
      atrasar=false;
      atrasada();
      await travada;
      return rota.fulfill({headers,status:503,json:{erro:'sessão anterior'}});
    }
    if(chave==='patrimonio')await esperar(180);
    const json={ok:true,valor:{},avisos:[],itens:[],pessoas:[],bens:[],eventos:[],vinculosOcultos:[],reunioes:[]};
    return rota.fulfill({headers,json});
  });
  const abrir=async destino=>page.evaluate(caminho=>{
    history.pushState({},'',caminho);
    window.dispatchEvent(new PopStateEvent('popstate'));
  },base+destino);
  await page.goto(local+base+'planilhas',{waitUntil:'networkidle'});
  assert.equal(total('config'),1);
  assert.equal(total('ov_rec')+total('ov_orc'),0);
  const antes=total('avisos');
  await page.evaluate(()=>{
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await esperar(100);
  assert.equal(total('avisos'),antes);
  await page.evaluate(()=>window.dispatchEvent(new Event('reunioes-atualizadas')));
  await esperar(150);
  assert.equal(total('avisos'),antes+1);
  await abrir('contas-atrasadas');
  const falha=page.getByRole('alert').filter({hasText:'marcações desta tela'});
  await falha.getByRole('button',{name:'Tentar novamente'}).click();
  await page.getByRole('heading',{name:/Contas Atrasadas/i}).first().waitFor();
  assert.equal(total('ov_rec'),2);
  assert.equal(total('config'),1);
  assert.equal(total('produtos'),1);
  assert.equal(total('contas-atrasadas'),1);
  await abrir('patrimonio');
  await page.getByRole('button',{name:'Atualizar estrutura'}).waitFor();
  await esperar(200);
  assert.equal(total('listarPatrimonio'),1);
  await page.getByRole('button',{name:'Atualizar estrutura'}).click();
  await esperar(200);
  assert.equal(total('listarPatrimonio'),2);
  await abrir('comercial/contas-atrasadas');
  await page.getByRole('heading',{name:/Contas Atrasadas/i}).first().waitFor();
  assert.equal(total('ov_rec'),2);
  assert.equal(total('ov_orc'),0);
  atrasar=true;
  await abrir('orcamentos/mesa');
  await Promise.race([esperando,esperar(5000).then(()=>{throw Error('A consulta de orçamentos não começou')})]);
  const trocar=async dados=>page.evaluate(sessao=>{
    localStorage.setItem('painel_auth_token',sessao.usuario);
    localStorage.setItem('painel_auth_sessao',JSON.stringify(sessao));
    window.dispatchEvent(new StorageEvent('storage',{key:'painel_auth_token'}));
  },dados);
  await trocar({...perfil,usuario:'teste-b',nome:'Teste B'});
  await page.getByRole('heading',{name:/Orçamentos/i}).first().waitFor();
  liberar();
  await esperar(240);
  assert.equal(total('ov_orc'),2);
  assert.equal(total('config'),2);
  assert.equal(await falha.count(),0);
  await trocar({...perfil,usuario:'teste-c',master:false,permissoes:['planilhas']});
  await page.getByText('Voce nao tem acesso a este modulo').waitFor();
  await esperar(150);
  assert.equal(total('ov_orc'),2);
  assert.equal(total('ov_rec'),2);
  assert.deepEqual(erros,[]);
  console.log('OK · consultas por tela, avisos, retomada, atualização, retorno, troca de sessão e permissões');
} finally { await browser.close(); }
