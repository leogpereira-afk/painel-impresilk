// Somente Vite em modo review. A caixa e a sessão são fictícias e efêmeras.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const { chromium } = await import(process.env.NAV_PLAYWRIGHT_MODULE || 'playwright');
const base = new URL(process.env.NAV_BASE_URL || 'http://127.0.0.1:4296');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
const browser = await chromium.launch({headless:true, executablePath:process.env.NAV_CHROME_EXECUTABLE || undefined});
const contexto = await browser.newContext({serviceWorkers:'block', reducedMotion:'reduce'});
const saida = process.env.NAV_SCREENSHOTS;
const erros = [];
contexto.on('weberror', e => erros.push(e.error().message));
await contexto.route('**/*', rota => {
  const url = new URL(rota.request().url());
  if (url.origin === base.origin || ['blob:', 'data:'].includes(url.protocol)) return rota.continue();
  erros.push(url.origin);
  return rota.abort();
});
const tela = await contexto.newPage();
tela.setDefaultTimeout(6500);
// Cada cenário espera o conteúdo relevante. Conexões do Vite não indicam se a Home está pronta.
const ir = perfil => tela.goto(base.origin+'/revisao-local.html?perfil='+perfil+'#/', {waitUntil:'domcontentloaded',timeout:30000});
const aviso = tela.locator('.aviso-email');
const salvar = async nome => {
  if (!saida) return;
  await mkdir(saida,{recursive:true});
  await tela.screenshot({path:saida+'/aviso-'+nome+'.png'});
};
try {
  await ir('comercial-ana');
  await aviso.getByText('3 e-mails não lidos').waitFor();
  assert.equal(await aviso.getAttribute('href'),'#/comercial/email');
  assert.doesNotMatch(await aviso.innerText(),/@|Marina|fachada|nov[oa]/i);
  for (const width of [1440,390,320]) {
    await tela.setViewportSize({width,height:900});
    assert.ok(await aviso.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth));
    await salvar(width);
  }
  await tela.setViewportSize({width:1440,height:900});
  await aviso.click();
  await tela.locator('.em-linha.nova').first().waitFor();
  assert.equal(await tela.locator('.em-linha.nova').count(),3);
  for (const assunto of ['Medidas da fachada','Aprovação da arte','Prazo para os adesivos de vitrine']) {
    await tela.locator('.em-linha.nova .em-assunto').filter({hasText:assunto}).click();
    await tela.getByRole('heading',{name:assunto,exact:true}).waitFor();
    await tela.getByRole('button',{name:'Voltar à lista',exact:true}).click();
  }
  await tela.goBack();
  await aviso.getByText('Meu e-mail',{exact:true}).waitFor();
  assert.equal(await aviso.getAttribute('href'),'#/comercial/email');
  await salvar('lidos');
  await ir('central-bancos');
  await aviso.getByText('3 e-mails não lidos').waitFor();
  assert.equal(await aviso.getAttribute('href'),'#/meu-email');
  await aviso.click();
  await tela.locator('.em-linha.nova').first().waitFor();
  assert.equal(await tela.locator('.central-comercial__nav').count(),0);
  await ir('virada-sem-acesso');
  await tela.locator('.silk-home').waitFor();
  assert.equal(await aviso.count(),0);

  // Um UID novo na mesma geração com total inalterado significa que chegou
  // outra mensagem. Este adaptador fictício não abre a caixa nem acessa a rede.
  await tela.route(/\/src\/review\/email-comercial\.mjs(?:\?|$)/, rota => rota.fulfill({
    contentType:'application/javascript',
    body:"export async function previaEmail({action}) { if(action!=='aviso')throw Error(); return {naoLidas:3,ultimaNaoLida:window.ultimaDoTeste||'5:17'}; }"
  }));
  await tela.setViewportSize({width:390,height:844});
  await tela.clock.install();
  await ir('comercial-beatriz');
  await aviso.getByText('3 e-mails não lidos').waitFor();
  await tela.clock.fastForward(11000);
  await tela.evaluate(()=>{
    window.ultimaDoTeste='5:18';
    window.dispatchEvent(new Event('focus'));
  });
  await aviso.getByText('Chegou e-mail novo!').waitFor();
  assert.equal(await aviso.getAttribute('data-novo'),'true');
  assert.ok(await aviso.evaluate(el=>el.scrollWidth<=el.clientWidth));
  await salvar('novo');
  assert.deepEqual(erros,[]);
  console.log('OK: nova chegada simulada, contagem privada, sem leitura automática, 3 larguras, caixa sem pendências e acesso por perfil.');
} finally {
  await browser.close();
}
