// Fluxo integrado do Comercial com conta fictícia e contexto efêmero.
// NAV_BASE_URL aponta para Vite em modo review. EMAIL_PREVIA_LOCAL permite testar a entrega file://.
// A navegação é local, sem abrir o WhatsApp nem conectar uma conta Locaweb.
import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';

const {chromium}=await import(process.env.NAV_PLAYWRIGHT_MODULE||'playwright');
const html=process.env.EMAIL_PREVIA_LOCAL;
const base=new URL(process.env.NAV_BASE_URL||'http://127.0.0.1:4296');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
const inicio=html?pathToFileURL(html.startsWith('file:')?fileURLToPath(html):html):new URL('/revisao-local.html?perfil=comercial-ana',base);
const saida=process.env.NAV_SCREENSHOTS||'/tmp/impresilk-email-v2';
await mkdir(saida,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.NAV_CHROME_EXECUTABLE||undefined});
const ctx=await browser.newContext({reducedMotion:'reduce',locale:'pt-BR'});
// O bloqueio global do Playwright tenta acessar navigator.serviceWorker até no leitor de PDF isolado.
await ctx.addInitScript(()=>{
  if(window===window.top&&navigator.serviceWorker){
    navigator.serviceWorker.register=async()=>{throw Error('Service worker indisponível no teste local.');};
  }
});
const erros=[],externas=[];
ctx.on('serviceworker',()=>erros.push('Registro de worker inesperado'));
ctx.on('weberror',e=>erros.push(e.error().message));
await ctx.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(html?url.href.split('#')[0]===inicio.href:url.origin===base.origin)return r.continue();
  if(url.protocol==='blob:'||url.protocol==='data:')return r.continue();
  // Recursos locais do leitor de PDF embutido no Chrome.
  if(url.href.startsWith('chrome://resources/')||url.href.startsWith('chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/'))return r.continue();
  externas.push([url.origin==='null'?url.protocol+'//'+url.host:url.origin,url.pathname.slice(0,80),r.request().resourceType()]);
  return r.abort();
});
const p=await ctx.newPage();
p.on('console',item=>{
  if(item.type()==='error'&&/frame-src|framing.*violates|refused to frame/i.test(item.text()))erros.push(item.text().slice(0,220));
});
p.setDefaultTimeout(6500);
const botao=name=>p.getByRole('button',{name,exact:typeof name==='string'});
const link=name=>p.getByRole('link',{name,exact:true});
const editor=p.locator('.im-editor-raiz');
const campo=name=>['Para','Cc','Cco'].includes(name)?editor.locator('input[aria-label="'+name+'"]'):editor.getByRole('textbox',{name,exact:true});
const marina=botao(/Marina Costa.*Medidas da fachada/i);
const mostrar=async largura=>p.setViewportSize({width:largura,height:largura>800?1050:880});
const revisar=async nome=>{
  await p.evaluate(()=>document.fonts.ready);
  const falhas=await p.evaluate(()=>{
    const erros=[];
    if(document.documentElement.scrollWidth>innerWidth+1)erros.push('página');
    for(const item of document.querySelectorAll('.im-editor-raiz,.ime-linha,.ime-toolbar,.ime-arquivos,.ime-wrap,.em-config,.ec-form')){
      if(item.scrollWidth>item.clientWidth+2)erros.push(item.className);
    }
    return erros;
  });
  assert.deepEqual(falhas,[],nome+' em '+p.viewportSize().width+'px');
  await p.screenshot({path:saida+'/email-v2-'+nome+'.png'});
};
async function navegarPasta(nome){
  const pasta=p.locator('button[aria-label="'+nome+'"]');
  await pasta.waitFor({state:'attached'});
  if(await pasta.getAttribute('aria-current')==='page'&&await p.locator('.em-item:visible').count())return;
  if(!await pasta.isVisible()){
    const seletor=p.locator('.em-mobile-toggle');
    if(await seletor.isVisible())await seletor.click();
    else await botao('Mostrar ou recolher pastas').click();
  }
  await pasta.click();
}
async function baixar(botaoArquivo){
  const promessa=p.waitForEvent('download');
  await botaoArquivo.click();
  const download=await promessa;
  return readFile(await download.path());
}
async function voltarEntrada(){
  await navegarPasta('Entrada');
  await marina.waitFor();
}
const assinatura='Ana Exemplo · Comercial';
const assunto='Nova comunicação visual';
const original=Buffer.from('Texto fictício para testar o rascunho.');
try{
  await mostrar(1500);
  await p.goto(inicio.href+'#/comercial',{waitUntil:'networkidle'});
  await link('Meu e-mail').click();
  await p.locator('.em-titulo').getByText('ana@impresilk.example',{exact:true}).waitFor();
  await marina.waitFor();
  assert.equal(ctx.pages().length,1);
  assert.ok(p.url().endsWith('/comercial/email'));
  assert.equal(await link('WhatsApp Web').getAttribute('href'),'https://web.whatsapp.com/');
  assert.equal(await link('WhatsApp Web').getAttribute('target'),'_blank');
  await revisar('entrada');
  await mostrar(390);
  await revisar('entrada-390');
  await navegarPasta('Lixeira');
  await voltarEntrada();
  await marina.click();
  await botao('Responder').waitFor();
  await revisar('leitura-390');
  await botao('Voltar à lista').click();
  await marina.waitFor();
  await mostrar(1500);
  await botao('Configurações do e-mail').click();
  const config=p.locator('.em-config');
  const nome=config.getByLabel('Nome completo',{exact:true});
  await nome.fill(assinatura);
  await config.getByLabel('Cargo',{exact:true}).fill('Consultora comercial');
  await config.locator('.em-amostra').getByText(assinatura,{exact:true}).waitFor();
  await revisar('assinatura');
  await mostrar(390);await revisar('assinatura-390');
  await mostrar(1500);
  await botao('Salvar alterações').click();
  await config.waitFor({state:'hidden'});
  await botao('Novo e-mail').click();
  await editor.locator('.ime-assinatura').getByText(assinatura,{exact:true}).waitFor();
  await campo('Para').fill('paula@example.org');
  await botao('Cc').click();await botao('Cco').click();
  await campo('Cc').fill('equipe@example.org');
  await campo('Cco').fill('copia@example.org');
  await editor.getByRole('button',{name:'Modelos',exact:true}).click();
  await botao('Primeiro atendimento').click();
  assert.match(await campo('Mensagem').innerText(),/gostaria de comunicar/);
  await campo('Assunto').fill(assunto);
  await editor.locator('.cx-file input').setInputFiles({
    name:'medidas-novas.txt',mimeType:'text/plain',buffer:original
  });
  await botao('Remover medidas-novas.txt').waitFor();
  await revisar('editor');
  const texto=await campo('Mensagem').innerText();
  assert.ok(texto.length>30&&!texto.includes('{vendedor}'));
  await botao('Minimizar rascunho').click();
  await editor.waitFor({state:'hidden'});
  await navegarPasta('Rascunhos');
  const salvo=botao(new RegExp(assunto));
  await salvo.waitFor();
  await p.reload({waitUntil:'networkidle'});
  if(!await editor.isVisible()){
    await navegarPasta('Rascunhos');
    await salvo.click();
  }
  await campo('Para').waitFor();
  assert.equal(await campo('Assunto').inputValue(),assunto);
  assert.equal(await campo('Para').inputValue(),'paula@example.org');
  assert.equal(await campo('Cc').inputValue(),'equipe@example.org');
  assert.equal(await campo('Cco').inputValue(),'copia@example.org');
  assert.equal(await campo('Mensagem').innerText(),texto);
  await botao('Remover medidas-novas.txt').waitFor();
  await editor.locator('.ime-assinatura').getByText(assinatura,{exact:true}).waitFor();
  console.log('OK: assinatura, modelos, Cc, Cco e anexo persistem no rascunho após recarregar.');
  for(const largura of [320,390,768]){
    await mostrar(largura);await revisar('rascunho-'+largura);
  }
  await mostrar(1500);
  await botao('Revisar envio').click();
  assert.equal(await editor.locator('.ime-revisao').getByText(assinatura,{exact:true}).count(),1);
  await botao('Simular envio').click();
  await editor.waitFor({state:'hidden'});
  await navegarPasta('Enviados');
  await salvo.waitFor();
  assert.equal(await salvo.count(),1);
  await salvo.click();
  assert.deepEqual(await baixar(botao('medidas-novas.txt')),original);
  const textoEnviado=await p.locator('.em-texto').innerText();
  assert.ok(textoEnviado.includes(assinatura));
  assert.ok(!textoEnviado.includes('copia@example.org'));
  console.log('OK: revisão, registro único em Enviados, assinatura incluída e Cco ausente do corpo.');
  await voltarEntrada();
  await marina.click();
  await botao('Responder').waitFor();
  await revisar('leitura');
  await botao('Responder').click();
  assert.equal(await campo('Para').inputValue(),'marina@estudioarco.example');
  assert.equal(await campo('Assunto').inputValue(),'Re: Medidas da fachada');
  await campo('Mensagem').fill('envio em anexo o orcamento para sua análise.');
  await editor.getByRole('button',{name:'Silk',exact:true}).click();
  await editor.getByText(/O Silk usa regras locais/).waitFor();
  await botao('Corrigir português').click();
  await botao('Aplicar sugestão').waitFor();
  assert.match(await campo('Mensagem').innerText(),/orcamento/);
  await botao('Aplicar sugestão').click();
  assert.match(await campo('Mensagem').innerText(),/orçamento/);
  await botao('Revisar envio').click();
  assert.equal(await botao('Simular envio').isDisabled(),true);
  await editor.getByLabel('Enviar sem anexo').check();
  assert.equal(await botao('Simular envio').isEnabled(),true);
  await botao('Voltar à edição').click();
  await campo('Mensagem').fill('Obrigada pelas medidas, Marina. Confirmamos a visita de quinta-feira.');
  await botao('Revisar envio').click();
  await botao('Simular envio').click();
  await editor.waitFor({state:'hidden'});
  await voltarEntrada();
  await marina.click();
  await botao('Ações comerciais').click();
  await botao('Enviar orçamento em PDF').click();
  await botao('Anexar PDF ao rascunho').waitFor();
  await revisar('acoes');
  await botao('Anexar PDF ao rascunho').click();
  assert.equal(await campo('Para').inputValue(),'marina@estudioarco.example');
  assert.match(await campo('Assunto').inputValue(),/^Orçamento #\d+/);
  await botao(/^Visualizar .*\.pdf$/i).waitFor();
  await revisar('orcamento');
  await mostrar(390);await revisar('orcamento-390');
  await botao(/^Visualizar .*\.pdf$/i).click();
  await editor.locator('iframe[title^="PDF "][src^="blob:"]').waitFor();
  const bytes=await baixar(botao('Baixar arquivo'));
  assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
  assert.ok(bytes.includes('%%EOF'));
  // O leitor de PDF do Chrome abre frames internos que podem nunca sinalizar
  // networkidle. Verificamos o documento PDF carregado, além dos bytes baixados.
  await p.waitForFunction(()=>document.querySelector('iframe[title^="PDF "]')?.contentDocument?.contentType==='application/pdf');
  await revisar('pdf-390');
  await botao('Fechar prévia').click();
  assert.equal(ctx.pages().length,1);
  assert.deepEqual(erros,[]);
  assert.deepEqual(externas,[]);
  console.log('OK: resposta, sugestão do Silk, alerta de anexo e PDF do orçamento baixado, sem acesso externo ou envio real.');
} catch(e) {
  console.error('Estado da simulação:',(await p.locator('body').innerText()).slice(-900));
  await p.screenshot({path:saida+'/email-v2-falha.png'});
  throw e;
} finally {await browser.close();}
