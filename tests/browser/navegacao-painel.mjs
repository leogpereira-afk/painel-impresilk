// Executar depois de npm run build:review. Só a demonstração local pode carregar.
import assert from 'node:assert/strict';
import {resolve, sep} from 'node:path';
const {chromium} = await import(process.env.NAV_PLAYWRIGHT_MODULE || 'playwright');
const dist = resolve(process.env.NAV_REVIEW_DIR || 'dist-review');
const endereco = 'https://painel.test/dist-review/';
const browser = await chromium.launch({executablePath: process.env.NAV_CHROME_EXECUTABLE});
try {
  for (const [width,height] of [[390,780],[1366,800]]) {
    const page = await browser.newPage({viewport:{width,height},hasTouch:width<600,reducedMotion:'reduce'});
    const erros = [];
    page.on('pageerror', erro=>erros.push(erro.message));
    page.setDefaultTimeout(10000);
    await page.route('**/*', route=>{
      const url=route.request().url();
      if (!url.startsWith(endereco)) return route.abort();
      const arquivo=resolve(dist, decodeURIComponent(new URL(url).pathname.slice('/dist-review/'.length)));
      return arquivo.startsWith(dist+sep) ? route.fulfill({path:arquivo}) : route.abort();
    });
    const abrir = async (rota,perfil='')=>{
      await page.goto(endereco+'revisao-local.html?perfil='+perfil+'#'+rota);
      await page.locator('.painel-abas').waitFor();
    };
    const main=page.locator('#conteudo-painel');
    const abas=page.locator('.painel-abas');
    const y=()=>main.evaluate(el=>el.scrollTop);
    await abrir('/');
    await page.locator('.review-fabrica').waitFor();
    const rodape=await abas.boundingBox();
    await main.evaluate(el=>{el.scrollTop=el.scrollHeight;});
    assert.ok(await y()>0);
    assert.deepEqual(await abas.boundingBox(),rodape);
    assert.equal(await page.evaluate(()=>window.scrollY),0);
    await abas.getByText('Início').click();
    assert.equal(await y(),0);
    await abas.getByText('Mais').click();
    const busca=page.getByRole('textbox',{name:'Buscar no menu'});
    await busca.fill('patrimonio');
    await busca.press('Enter');
    await page.waitForURL(/#\/patrimonio/);
    await page.locator('#menu-painel').waitFor({state:'hidden'});
    for (const destino of ['Comercial','Calendário','Sistemas','Início']) {
      await abas.getByText(destino).click();
      await abas.locator('[aria-current=page]').getByText(destino).waitFor();
      assert.equal(await abas.evaluate(el=>el.scrollWidth),width);
    }
    await abrir('/patrimonio/manutencoes','almoxarifado');
    assert.equal(await page.locator('.review-fabrica,[href="#/fiscal"]').count(),0);
    const ficha=page.locator('.mv-person:visible').last();
    await ficha.waitFor();
    await ficha.evaluate(el=>el.scrollIntoView({block:'center'}));
    const posicao=await y();
    assert.ok(posicao>0);
    await ficha.click();
    await page.locator('.mv-back').click();
    await page.waitForFunction(top=>Math.abs(document.getElementById('conteudo-painel').scrollTop-top)<=1,posicao);
    await abrir('/patrimonio?aba=maquinas','almoxarifado');
    const manual=page.locator('a[id^="pat-manual-"]').last();
    await manual.waitFor();
    await manual.evaluate(el=>el.scrollIntoView({block:'center'}));
    const origem=await y();
    await manual.click();
    await page.getByText('Voltar à lista de máquinas',{exact:true}).click();
    await manual.waitFor();
    await page.waitForFunction(top=>Math.abs(document.getElementById('conteudo-painel').scrollTop-top)<=1,origem);
    await page.emulateMedia({media:'print'});
    assert.equal(await abas.isVisible(),false);
    assert.equal(await main.evaluate(el=>getComputedStyle(el).overflow),'visible');
    assert.deepEqual(erros,[]);
    console.log('Navegação, perfil, impressão e retorno conferidos em',width,height);
    await page.close();
  }
} finally {await browser.close();}
