// Apenas dados simulados do Vite de revisão. Nenhum servidor externo é consultado.
import assert from 'node:assert/strict';
const {chromium} = await import(process.env.NAV_PLAYWRIGHT_MODULE || 'playwright');
const base = new URL(process.env.NAV_BASE_URL || 'http://127.0.0.1:4296').origin;
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname));
const browser = await chromium.launch({headless:true, executablePath:process.env.NAV_CHROME_EXECUTABLE || undefined});
try {
  const ctx = await browser.newContext({serviceWorkers:'block', viewport:{width:390,height:844}, reducedMotion:'reduce'});
  const erros = [];
  ctx.on('weberror', e => erros.push(e.error().message));
  await ctx.route('**/*', async r => {
    const u = new URL(r.request().url());
    if (u.origin !== base) return r.abort();
    if (!u.pathname.endsWith('/src/review/painel.mjs')) return r.continue();
    const res = await r.fetch();
    const assinatura = 'export async function respostaPreview(url,opcoes={}){';
    const body = (await res.text()).replace(assinatura, assinatura + `
      if(url.includes('painel-config') && window.incompleta && JSON.parse(opcoes.body||'{}').chave==='compromissos')
        return Response.json({});
      if(url.includes('painel-agenda')) return new Promise(()=>{});
      if(url.includes('painel-comercial')){
        const {action,projecao} = JSON.parse(opcoes.body || '{}');
        if(action === 'painel') window.projecaoPainel=projecao;
        if(action === 'painel' && window.invalida==='semVendas')
          return Response.json({projecao:'central-v1',base:{orcamentos:[],acoes:[],clientes:[]},
            relatorio:{},escopo:{},config:{},fontes:{},catalogo:{vendedores:[]},avisos:[]});
        if(action === 'atalhosNf') window.nf = (window.nf || 0) + 1;
        if(action === window.travar) return new Promise(()=>{});
        if(action === 'painel' && window.invalida==='parcial')
          return Response.json({base:{},relatorio:{},catalogo:{vendedores:[]}});
        if(action === 'painel' && window.invalida) return new Response('<html>erro</html>');
      }`);
    return r.fulfill({response:res, body});
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(7000);
  await p.clock.install();
  const botao = name => p.getByRole('button',{name,exact:true});
  const aba = name => p.getByRole('navigation',{name:'Central Comercial',exact:true}).getByRole('link',{name,exact:true});
  await p.goto(base + '/revisao-local.html#/comercial',{waitUntil:'networkidle'});
  await p.locator('.com-horarios').waitFor();
  assert.equal(await p.evaluate(()=>window.nf),1);
  await aba('Compromissos').click();
  await p.getByRole('heading',{name:'Compromissos',exact:true}).waitFor();
  await p.clock.fastForward(31000);
  await p.getByText(/Atividades comerciais indisponíveis/).waitFor();
  await aba('Visão geral').click();
  await p.locator('.com-horarios').waitFor();
  assert.equal(await p.evaluate(()=>window.nf),1);
  await p.clock.fastForward(26*60000);
  await p.getByText(/Dados desatualizados/).waitFor();
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await aba('Brief').click();
  const externo = p.getByRole('link',{name:/Abrir Brief em nova aba/});
  await externo.waitFor();
  assert.equal(await externo.getAttribute('href'),await p.getByTitle('Brief',{exact:true}).getAttribute('src'));
  await aba('Visão geral').click();
  await p.locator('.com-horarios').waitFor();
  assert.equal(await p.evaluate(()=>window.nf),2);
  await p.evaluate(()=>window.travar='mapasMentais');
  await botao('Mapas Mentais').click();
  await p.getByText(/Abrindo os mapas/).waitFor();
  await p.clock.fastForward(21000);
  await p.locator('.mm-modal').getByText('Tentar novamente').waitFor();
  await p.keyboard.press('Escape');
  await p.evaluate(()=>window.travar='painel');
  await botao('Atualizar').click();
  await p.getByText('Conferindo suas informações…').waitFor();
  await p.clock.fastForward(46000);
  await botao('Tentar novamente').waitFor();
  await p.evaluate(()=>{window.travar=null; window.invalida=true;});
  await botao('Tentar novamente').click();
  await p.getByText(/Resposta incompleta do Comercial/).waitFor();
  await p.evaluate(()=>window.invalida='parcial');
  await botao('Tentar novamente').click();
  await p.getByText(/Resposta incompleta do Comercial/).waitFor();
  assert.equal(await p.evaluate(()=>window.projecaoPainel),'central-v1');
  await p.evaluate(()=>window.invalida='semVendas');
  await botao('Tentar novamente').click();
  await p.getByText(/Resposta incompleta do Comercial/).waitFor();
  await p.evaluate(()=>window.invalida=false);
  await botao('Tentar novamente').click();
  await botao('Tentar novamente').waitFor({state:'detached'});
  await p.locator('.com-horarios').waitFor();
  await p.evaluate(()=>window.incompleta=true);
  await aba('Compromissos').click();
  await p.getByText(/Resposta incompleta ao consultar os compromissos/).waitFor();
  await p.evaluate(()=>window.incompleta=false);
  await botao('Tentar de novo').click();
  await p.getByRole('heading',{name:'Compromissos',exact:true}).waitFor();
  assert.deepEqual(erros,[]);
  console.log('OK · agenda parcial, expiração dos atalhos, atraso, Brief, resposta inválida e recuperação.');
} finally {await browser.close();}
