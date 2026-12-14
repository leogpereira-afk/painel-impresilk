// Vite em modo review. Somente perfis fictícios e rede externa bloqueada.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const {chromium}=await import(process.env.NAV_PLAYWRIGHT_MODULE||'playwright');
const base=new URL(process.env.NAV_BASE_URL||'http://127.0.0.1:4296');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
const saida=process.env.NAV_SCREENSHOTS;
if(saida)await mkdir(saida,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.NAV_CHROME_EXECUTABLE||undefined});
const contexto=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',locale:'pt-BR'});
const erros=[],externas=[];
contexto.on('weberror',e=>erros.push(e.error().message));
await contexto.route('**/*',rota=>{
  const url=new URL(rota.request().url());
  if(['data:','blob:'].includes(url.protocol))return rota.continue();
  if(url.origin!==base.origin){externas.push(url.origin);return rota.abort();}
  // O serviço original opera a prévia. Podemos segurar uma resposta já pronta
  // para reproduzir o retorno de uma leitura depois da troca de caixa.
  if(url.pathname==='/src/services/emailComercial.js'&&!url.searchParams.has('originalDirecao')){
    url.searchParams.set('originalDirecao','1');
    return rota.fulfill({contentType:'application/javascript',body:`
      import {solicitarEmail as original} from ${JSON.stringify(url.href)};
      window.consultasDeTeste=[];
      export async function solicitarEmail(usuario,dados,signal,caixa){
        if(caixa)window.consultasDeTeste.push(dados.action);
        const r=await original(usuario,dados,signal,caixa);
        if(caixa&&dados.action==='ler'&&window.adiarLeitura){
          window.adiarLeitura=false;
          await new Promise(resolve=>{window.entregarLeitura=resolve;});
        }
        return r;
      }`});
  }
  return rota.continue();
});
const p=await contexto.newPage();
p.setDefaultTimeout(12000);
const caixa=p.locator('.em-mail');
const botao=name=>caixa.getByRole('button',{name,exact:typeof name==='string'});
const seletor=botao('Escolher caixa');
const dialog=p.getByRole('dialog',{name:'Escolher caixa'});
const busca=dialog.getByRole('searchbox',{name:'Buscar caixa por nome ou e-mail'});
const opcao=endereco=>dialog.getByRole('button').filter({hasText:endereco});
const primeira=caixa.locator('.em-caixa').getByRole('button',{name:/Não lida.*Marina Costa.*Medidas da fachada/});
const ana='ana@impresilk.example',bia='beatriz@impresilk.example',direcao='direcao@impresilk.example';
const largura=width=>p.setViewportSize({width,height:width>800?980:844});
const titulo=email=>caixa.locator('.em-titulo').filter({hasText:email}).waitFor();
const assunto=caixa.getByLabel('Assunto',{exact:true});
async function conferirLargura(foto){
  await p.evaluate(()=>document.fonts.ready);
  const falhas=await p.evaluate(()=>{
    const elementos=[document.documentElement,...document.querySelectorAll(
      '.em-mail,.em-cab,.em-direcao,.em-caixas[open],.em-opcoes-caixa,.em-leitor,.em-leitor-tools')];
    return elementos.filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+1).map(el=>el.className||el.tagName);
  });
  assert.deepEqual(falhas,[],'Conteúdo cortado a '+p.viewportSize().width+' px: '+falhas);
  if(saida&&foto)await p.screenshot({path:saida+'/'+foto+'.png'});
}
async function abrir(perfil,rota='/comercial/email'){
  await p.goto(base.origin+'/revisao-local.html?perfil='+perfil+'#'+rota,{waitUntil:'domcontentloaded',timeout:30000});
  await primeira.waitFor();
}
async function abrirSeletor(){
  await seletor.click();
  await busca.waitFor();
  assert.equal(await busca.inputValue(),'');
}
async function escolher(email){
  await opcao(email).click();
  await dialog.waitFor({state:'hidden'});
  await titulo(email);
  await primeira.waitFor();
  await caixa.locator('.em-direcao').getByText('Somente leitura').waitFor();
  assert.doesNotMatch(p.url(),/impresilk\.example|caixaId/);
  await somenteLeitura();
}
async function somenteLeitura(){
  assert.equal(await caixa.locator('.em-novo,button.em-estrela,.im-editor-raiz,.em-silk,.em-respostas,.em-config').count(),0);
  assert.equal(await botao(/^(Novo e-mail|Configurações|Nova pasta|Retomar rascunho|Ações comerciais|Marcar como|Responder|Encaminhar|Mover |Arquivar|Favoritar|Restaurar|Aguardando retorno)/).count(),0);
}
async function ler(email){
  await primeira.click();
  await caixa.locator('.em-leitor .em-para').filter({hasText:email}).waitFor();
  await botao('medidas.txt').waitFor();
  await somenteLeitura();
}
async function rascunho(texto){
  await botao('Novo e-mail').click();
  await caixa.getByLabel('Para',{exact:true}).fill('destino@example.org');
  await assunto.fill(texto);
  assert.ok(!await seletor.isVisible()||await seletor.isDisabled());
  await botao('Minimizar rascunho').click();
  await botao('Retomar rascunho').waitFor();
}
try{
  await largura(1440);
  await abrir('central-bancos','/meu-email');
  assert.equal(await seletor.count(),0);
  await abrir('comercial-ana');
  assert.equal(await seletor.count(),0);
  await rascunho('Rascunho de Ana');
  console.log('OK: sem seletor nas caixas individuais dos dois perfis.');
  await abrir('comercial-direcao');
  await titulo(direcao);
  await rascunho('Rascunho pessoal da direção');
  await abrirSeletor();
  assert.equal(await opcao(direcao).getAttribute('aria-current'),'true');
  await conferirLargura('direcao-escolher-caixa');
  await busca.fill('sem-correspondencia');
  await dialog.getByText('Nenhuma caixa encontrada.').waitFor();
  await busca.fill('ANA EXEMPLO');
  assert.equal(await opcao(bia).count(),0);
  await escolher(ana);
  await ler(ana);
  await botao('Voltar à lista').click();
  await primeira.waitFor();
  await caixa.locator('.em-nav').getByRole('button',{name:'Rascunhos',exact:true}).click();
  await botao(/Rascunho de Ana/).click();
  await caixa.locator('.em-leitor').getByRole('heading',{name:'Rascunho de Ana'}).waitFor();
  await somenteLeitura();
  await botao('Voltar à lista').click();
  await caixa.locator('.em-nav').getByRole('button',{name:'Entrada',exact:true}).click();
  await primeira.waitFor();
  await p.evaluate(()=>{window.adiarLeitura=true;});
  await primeira.click();
  await p.waitForFunction(()=>typeof window.entregarLeitura==='function');
  await abrirSeletor();
  await busca.fill(bia);
  await escolher(bia);
  await ler(bia);
  await p.evaluate(async()=>{
    window.entregarLeitura();
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  });
  assert.ok((await caixa.locator('.em-para').innerText()).includes(bia));
  assert.ok(!(await caixa.locator('.em-leitor').innerText()).includes(ana));
  const consultas=await p.evaluate(()=>window.consultasDeTeste);
  assert.ok(consultas.includes('ler')&&consultas.includes('listar'));
  assert.deepEqual(consultas.filter(a=>!['pastas','listar','ler','buscar'].includes(a)),[]);
  await botao('Minha caixa').click();
  await titulo(direcao);
  await botao('Retomar rascunho').click();
  assert.equal(await assunto.inputValue(),'Rascunho pessoal da direção');
  await botao('Minimizar rascunho').click();
  await botao('Retomar rascunho').waitFor();
  console.log('OK: seletor por nome e endereço, anexos e rascunhos em leitura, resposta atrasada e rascunho pessoal isolados.');
  await largura(390);
  await abrir('comercial-direcao','/meu-email');
  await abrirSeletor();
  await conferirLargura();
  await escolher(ana);
  await ler(ana);
  await conferirLargura('direcao-leitura-celular');
  await largura(320);
  await conferirLargura();
  await abrirSeletor();
  await conferirLargura();
  await p.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await botao('Minha caixa').click();
  await titulo(direcao);
  await botao('Novo e-mail').waitFor();
  await abrir('comercial-ana');
  assert.equal(await seletor.count(),0);
  assert.equal(await caixa.locator('.em-linha.nova').count(),3);
  await titulo(ana);
  assert.equal(contexto.pages().length,1);
  assert.deepEqual(erros,[]);
  assert.deepEqual(externas,[]);
  console.log('OK: acesso direto, telas de 390 e 320 px, retorno à caixa pessoal e mensagens da titular ainda não lidas.');
} finally {await browser.close();}
