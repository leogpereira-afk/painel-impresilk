// Vite em modo review, somente perfis fictícios e respostas locais.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.NAV_PLAYWRIGHT_MODULE||'playwright');
const base=new URL(process.env.NAV_BASE_URL||'http://127.0.0.1:4297');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
const browser=await chromium.launch({headless:true,executablePath:process.env.NAV_CHROME_EXECUTABLE||undefined});
const contexto=await browser.newContext({serviceWorkers:'block',locale:'pt-BR',reducedMotion:'reduce',viewport:{width:1500,height:1024}});
const erros=[];
contexto.on('weberror',e=>erros.push(e.error().message));
await contexto.addInitScript(()=>{
  window.pedidos=[];
  window.marcas=0;
  const decode=HTMLImageElement.prototype.decode;
  HTMLImageElement.prototype.decode=async function(){
    if(this.src.includes('/logo-color.png')){
      window.marcas++;
      await new Promise(resolve=>{window.liberarMarca=resolve;});
    }
    return decode.call(this);
  };
});
await contexto.route('**/*',rota=>{
  const url=new URL(rota.request().url());
  if(['data:','blob:'].includes(url.protocol))return rota.continue();
  if(url.origin!==base.origin){erros.push(url.origin);return rota.abort();}
  if(url.searchParams.has('originalTeste'))return rota.continue();
  url.searchParams.set('originalTeste','1');
  if(url.pathname==='/src/services/emailComercial.js')return rota.fulfill({contentType:'application/javascript',body:`
    import {solicitarEmail as original} from ${JSON.stringify(url.href)};
    export async function solicitarEmail(usuario,dados,signal,caixa){
      const {action,pasta,id,destino}=dados;
      window.pedidos.push({action,pasta,id,destino,caixa});
      const r=await original(usuario,dados,signal,caixa);
      if(action==='listar'&&pasta==='entrada'){
        // Dois assuntos idênticos de remetentes diferentes. A cliente está na carteira.
        r.mensagens=r.mensagens.map(m=>['1:7','1:4'].includes(m.id)?{...m,estrela:false,assunto:'Newsletter de dezembro'}:m);
      }
      return r;
    }`});
  if(url.pathname==='/src/services/comercial.js')return rota.fulfill({contentType:'application/javascript',body:`
    export * from ${JSON.stringify(url.href)};
    import {chamarComercial as original} from ${JSON.stringify(url.href)};
    export async function chamarComercial(action,dados,signal){
      window.pedidos.push({action,filtro:dados?.filtro});
      const r=await original(action,dados,signal);
      if(action!=='contatosEmail')return r;
      const modo=await new Promise(resolve=>{window.liberarCarteira=resolve;});
      window.liberarCarteira=null;
      if(modo==='falha')throw Error('CRM indisponível na prévia');
      if(modo==='invalido')return {contatos:[{}]};
      return r;
    }`});
  return rota.continue();
});
const p=await contexto.newPage();
p.setDefaultTimeout(12000);
const caixa=p.locator('.em-mail');
const botao=name=>caixa.getByRole('button',{name,exact:typeof name==='string'});
const cliente=botao(/Marina Costa.*Newsletter/),propaganda=botao(/Pedro Leal.*Newsletter/);
const chamadas=action=>p.evaluate(acao=>window.pedidos.filter(p=>p.action===acao),action);
const total=async action=>(await chamadas(action)).length;
const liberar=modo=>p.evaluate(m=>window.liberarCarteira(m),modo);
async function abrir(perfil){
  await p.goto(base.origin+'/revisao-local.html?perfil='+perfil+'#/comercial/email',{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>!!window.liberarCarteira);
  await cliente.waitFor();await propaganda.waitFor();
  assert.equal(await total('painel'),0);
  assert.equal(await total('contatosEmail'),1);
  assert.ok((await chamadas('contatosEmail'))[0].filtro.de);
  assert.equal(await total('preferencias'),1);
  assert.equal(await total('pastas'),1);
  assert.equal(await total('listar'),1);
  assert.equal(await total('mover'),0);
  assert.equal(await p.evaluate(()=>window.marcas),0);
}
try{
  await abrir('comercial-ana');
  await cliente.click();
  await botao('Ver conversa').waitFor();
  assert.equal(await total('buscar'),0);
  await botao('Ver conversa').click();
  await caixa.locator('.em-conversa button').filter({hasText:'Medidas da fachada'}).waitFor();
  assert.equal(await total('buscar'),1);
  await botao('Voltar à lista').click();
  await liberar('falha');
  const repetir=botao('Consultar carteira novamente');
  await repetir.waitFor();
  assert.equal(await total('mover'),0);
  await repetir.click();
  await p.waitForFunction(()=>!!window.liberarCarteira);
  await liberar('invalido');
  await repetir.waitFor();
  assert.equal(await total('mover'),0);
  await repetir.click();
  await p.waitForFunction(()=>!!window.liberarCarteira);
  await liberar('ok');
  await propaganda.waitFor({state:'detached'});
  await cliente.waitFor();
  assert.deepEqual((await chamadas('mover')).map(c=>[c.id,c.destino]),[['1:4','promocoes']]);
  assert.equal(await total('listar'),1);
  assert.equal(await total('pastas'),1);
  console.log('OK: entrada e leitura sem aguardar o CRM, conversa sob demanda e triagem somente após validar os contatos.');

  await cliente.click();
  await botao('Ações comerciais').click();
  await botao('Registrar atendimento no CRM').click();
  await p.waitForFunction(()=>window.pedidos.some(p=>p.action==='apoioComercial'));
  await p.getByRole('dialog').waitFor();
  assert.equal(await total('painel'),0);
  assert.equal(await total('contatosEmail'),3);
  await p.keyboard.press('Escape');
  await botao('Voltar à lista').click();
  await botao('Enviados').click();
  await botao(/Materiais para o novo letreiro/).waitFor();
  await botao('Arquivados').click();
  await p.waitForFunction(()=>window.pedidos.some(p=>p.action==='listar'&&p.pasta==='arquivados'));
  assert.equal((await chamadas('listar')).filter(p=>p.pasta==='entrada').length,1);
  assert.equal(await total('pastas'),1);
  assert.equal(await p.evaluate(()=>window.marcas),0);
  await botao('Novo e-mail').click();
  await p.waitForFunction(()=>!!window.liberarMarca);
  assert.equal(await botao('Revisar envio').isDisabled(),true);
  await p.evaluate(()=>window.liberarMarca());
  await caixa.locator('.ime-assinatura img[src^="data:image/png"]').waitFor();
  assert.equal(await botao('Revisar envio').isEnabled(),true);
  await botao('Editar assinatura').click();
  await caixa.locator('.em-amostra img[src^="data:image/png"]').waitFor();
  assert.equal(await p.evaluate(()=>window.marcas),1);
  console.log('OK: troca de pastas sem releitura da Entrada, apoio sob demanda e logomarca única ao redigir.');

  await abrir('comercial-direcao');
  await botao('Escolher caixa').click();
  await p.getByRole('dialog').getByRole('button').filter({hasText:'ana@impresilk.example'}).click();
  await caixa.getByText('Somente leitura').waitFor();
  await cliente.waitFor();
  await liberar('ok');
  await cliente.click();
  await botao('Ver conversa').click();
  await caixa.locator('.em-conversa button').filter({hasText:'Medidas da fachada'}).waitFor();
  assert.equal(await total('contatosEmail'),1);
  assert.equal(await total('mover'),0);
  assert.deepEqual(await p.evaluate(()=>window.pedidos.filter(p=>p.caixa).map(p=>p.action).sort()),['buscar','ler','listar','pastas']);
  assert.deepEqual(erros,[]);
  console.log('OK: contatos atrasados não disparam triagem nem consultam CRM na caixa de outra pessoa.');
}catch(e){
  console.error('Estado da simulação:',(await caixa.innerText({timeout:1500}).catch(()=>'')).slice(-800),await p.evaluate(()=>window.pedidos.map(p=>p.action)),erros);
  throw e;
}finally{await browser.close();}
