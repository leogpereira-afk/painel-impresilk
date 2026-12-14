// Use Vite em modo review. Todas as contas são fictícias, com rede externa bloqueada.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const {chromium}=await import(process.env.NAV_PLAYWRIGHT_MODULE||'playwright');
const base=new URL(process.env.NAV_BASE_URL||'http://127.0.0.1:4296');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
const saida=process.env.NAV_SCREENSHOTS||'/tmp/impresilk-meu-email';
await mkdir(saida,{recursive:true});
const navegador=await chromium.launch({headless:true,executablePath:process.env.NAV_CHROME_EXECUTABLE||undefined});
const contexto=await navegador.newContext({serviceWorkers:'block',reducedMotion:'reduce',locale:'pt-BR'});
const externas=[],erros=[],crm=[];
contexto.on('weberror',e=>erros.push(e.error().message));
await contexto.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.origin===base.origin||['blob:','data:'].includes(url.protocol)){
    // O simulador de rotas importa todas as fixtures. O serviço que consulta a carteira é separado.
    if(/\/(EmailCliente\.jsx|services\/comercial\.js|painel-comercial)$/.test(url.pathname))crm.push(url.pathname);
    return r.continue();
  }
  externas.push(url.origin);
  return r.abort();
});
const p=await contexto.newPage();
p.setDefaultTimeout(7000);
const abrir=(perfil,rota='/meu-email')=>p.goto(base.origin+'/revisao-local.html?perfil='+perfil+'#'+rota,{waitUntil:'networkidle'});
const caixa=p.locator('.em-individual');
const botao=name=>caixa.getByRole('button',{name,exact:typeof name==='string'});
const capturar=async nome=>{
  await p.evaluate(()=>document.fonts.ready);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await p.screenshot({path:saida+'/'+nome+'.png'});
};
async function verificarCaixa(email){
  await caixa.locator('.em-titulo').getByText(email,{exact:true}).waitFor();
  assert.equal(await p.locator('.central-comercial,.atend').count(),0);
  assert.equal(await caixa.locator('a[href*="/comercial"]').count(),0);
  assert.equal(await caixa.locator('.em-metricas button').count(),2);
  assert.doesNotMatch(await caixa.innerText(),/Clientes sem resposta|Orçamentos pendentes|Carteira indisponível/);
  await botao(/Marina Costa.*Medidas da fachada/).click();
  await botao('Responder').waitFor();
  assert.equal(await botao('Ações comerciais').count(),0);
  await botao('Responder').click();
  assert.equal(await caixa.getByLabel('Para',{exact:true}).inputValue(),'marina@estudioarco.example');
  assert.equal(await caixa.locator('datalist option').count(),0);
  p.once('dialog',d=>d.accept());
  await botao('Descartar').click();
  await caixa.locator('.em-layout').waitFor();
}
try{
  await p.setViewportSize({width:1430,height:960});
  await abrir('central-bancos');
  await verificarCaixa('administrativo@impresilk.example');
  await capturar('administrativo');
  await p.setViewportSize({width:375,height:844});
  await capturar('administrativo-375');
  await botao('Configurações do e-mail').click();
  assert.equal(await caixa.getByLabel('Cargo',{exact:true}).inputValue(),'');
  await botao('Filtros e regras').click();
  assert.doesNotMatch(await caixa.locator('.em-regras').innerText(),/carteira/i);
  // Uma regra ampla não deve desviar uma conversa de negócio, mesmo sem carteira.
  await caixa.getByLabel('Condição').selectOption('assunto');
  await caixa.getByLabel('Valor da regra').fill('para');
  await caixa.getByLabel('Destino da regra').selectOption('promocoes');
  await botao('Adicionar regra').click();await botao('Salvar alterações').click();
  await caixa.getByText('Preferências salvas.',{exact:true}).waitFor();
  await caixa.locator('.em-paginacao span').filter({hasText:'6 mensagens'}).waitFor();
  await botao(/Orçamento para quatro veículos/).waitFor();
  assert.equal(await botao(/Prazo para os adesivos de vitrine/).count(),0);
  await botao('Mostrar ou recolher pastas').click();
  await caixa.locator('.em-nav').getByRole('button',{name:'Propagandas'}).click();
  await botao(/Prazo para os adesivos de vitrine/).waitFor();
  console.log('OK: abertura individual, assinatura neutra e classificação sem consultar o CRM.');
  await abrir('comercial-ana');
  await verificarCaixa('ana@impresilk.example');

  console.log('OK: a entrada individual permanece sem CRM até para um perfil com Comercial.');
  await abrir('empresa');
  await caixa.getByRole('alert').filter({hasText:'Seu e-mail ainda não está vinculado ao Painel'}).waitFor();
  assert.equal(await caixa.locator('.em-layout,.em-pesquisa,.im-editor-raiz,.em-novo,.em-config').count(),0);
  await capturar('sem-vinculo');
  assert.deepEqual(crm,[]);
  console.log('OK: conta sem vínculo apresenta orientação, sem opções de leitura ou envio.');
  await abrir('central-bancos','/comercial/email');
  await p.getByText('Acesso não liberado',{exact:true}).waitFor();
  assert.equal(await p.locator('.atend,.em-mail').count(),0);
  console.log('OK: o e-mail individual não concede acesso ao Comercial.');
  assert.deepEqual(erros,[]);assert.deepEqual(externas,[]);
} catch(e){
  console.error((await p.locator('body').innerText()).slice(-820));
  await p.screenshot({path:saida+'/meu-email-falha.png'});
  throw e;
} finally {await navegador.close();}
