// Executar somente no servidor Vite de revisão, com perfis e cadastros fictícios.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.NAV_PLAYWRIGHT_MODULE||'playwright');
const base=new URL(process.env.NAV_BASE_URL||'http://127.0.0.1:4296').origin;
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname));
const browser=await chromium.launch({headless:true,executablePath:process.env.NAV_CHROME_EXECUTABLE||undefined});
try{
 const ctx=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce'});
 const erros=[],externas=[];
 ctx.on('weberror',e=>erros.push(e.error().message));
 await ctx.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin===base||['data:','blob:'].includes(u.protocol))return r.continue();
  externas.push(u.origin);return r.abort();
 });
 const p=await ctx.newPage();
 p.setDefaultTimeout(8000);
 const abrir=(rota='',perfil='comercial-ana')=>p.goto(base+'/revisao-local.html?perfil='+perfil+'#/comercial'+rota,{waitUntil:'networkidle'});
 const botao=name=>p.getByRole('button',{name,exact:typeof name==='string'});
 const campo=name=>p.getByLabel(name,{exact:true});
 const modal=p.locator('dialog'),sair=()=>p.keyboard.press('Escape');
 const fila=campo('Buscar cliente na fila'),buscar=campo('Pesquisar orçamento');
 const linhas=()=>p.locator('.com-table tbody tr').count();
 // Telefones sintéticos. Conferir o endereço gerado sem abrir o canal.
 await p.route(base+'/src/review/comercial.mjs*',async r=>{
  const response=await r.fetch();
  const body=(await response.text())
   .replace("telefone:'Contato de demonstração'","telefone:'(38) 3000-0001 ramal 12',celular:'(38) 90000-0001'")
   .replace("id:'c2',nome:'Clínica Aurora · exemplo',","id:'c2',telefone:'(38) 90000-0002',nome:'Clínica Aurora · exemplo',");
  await r.fulfill({response,body});
 });
 await abrir('?acao=a1');
 const nota=modal.getByLabel('Observação da ação');
 await modal.getByText('Estratégia e pendências').click();
 const original=await nota.inputValue();assert.ok(original);
 await modal.getByRole('button',{name:'Registrar contato',exact:true}).click();
 await botao('Planejar / editar ação').click();
 await botao('Salvar ação').click();await modal.waitFor({state:'detached'});
 await p.setViewportSize({width:320,height:830});
 const venda=p.locator('.com-kpi-sales strong');
 await venda.waitFor();await p.evaluate(()=>document.fonts.ready);
 assert.ok(await venda.evaluate(el=>{
  const r=document.createRange();r.selectNodeContents(el);
  return r.getClientRects().length===1&&r.getBoundingClientRect().right<=el.closest('button').getBoundingClientRect().right;
 }),'O total em reais e centavos deve caber em uma linha no celular.');
 await p.setViewportSize({width:1280,height:860});
 await fila.fill('cafe');
 await botao('Negociações').click();
 await buscar.fill('Café');const antes=await linhas();assert.ok(antes>0);
 for(const t of ['cafe','   Café   ']){await buscar.fill(t);assert.equal(await linhas(),antes);}
 await buscar.fill('#7200');assert.equal(await linhas(),1);
 await botao('Abrir e acompanhar').click();
 const proximo='Confirmar medidas da fachada';
 assert.ok((await modal.innerText()).includes(proximo));
 await botao('Histórico do cliente').click();
 await modal.getByText('Preparar mensagem no WhatsApp').click();
 const ficha=new URL(await modal.getByRole('link',{name:/WhatsApp/}).getAttribute('href'));
 assert.equal(ficha.pathname,'/5538900000001');
 assert.doesNotMatch(ficha.searchParams.get('text'),/medidas|fachada|acabamento/i);
 await modal.getByRole('button',{name:/^#7200/}).click();assert.ok((await modal.innerText()).includes(proximo));
 await botao('Combinar próximo passo').click();
 await modal.getByText('Estratégia e pendências').click();assert.equal(await nota.inputValue(),original);
 console.log('Ação preservada no orçamento e no histórico.');
 await sair();await buscar.fill('');await botao('Aprovados').click();
 await campo('Situação do orçamento').selectOption('aberto');
 assert.equal(await botao('Aprovados').getAttribute('aria-pressed'),'false');
 assert.ok(await linhas()>0);
 await botao('Aprovados').click();
 assert.equal(await campo('Situação do orçamento').inputValue(),'');
 await botao('Clientes').click();
 const carteira=campo('Filtrar minha carteira por nome ou documento');
 await carteira.fill('cafe');await botao('Planejar estratégia').click();
 await nota.fill('Anotação exclusiva do cliente A');
 await modal.getByText('Preparar mensagem no WhatsApp').click();
 const mensagem=modal.getByLabel('Revise a mensagem');
 assert.ok(await mensagem.isVisible());await mensagem.fill('Mensagem exclusiva de A sobre #7200');
 p.once('dialog',d=>d.dismiss());await botao('Trocar cliente').click();
 assert.equal(await mensagem.inputValue(),'Mensagem exclusiva de A sobre #7200');
 p.once('dialog',d=>d.accept());await botao('Trocar cliente').click();
 await modal.getByPlaceholder('Nome da empresa ou CNPJ').fill('Aurora');
 await modal.getByRole('button',{name:'Buscar cliente'}).click();
 await modal.locator('.com-picker-results button').first().click();
 await modal.getByText('Preparar mensagem no WhatsApp').click();
 const nova=new URL(await modal.getByRole('link',{name:/WhatsApp/}).getAttribute('href'));
 assert.equal(nova.pathname,'/5538900000002');
 assert.doesNotMatch(nova.searchParams.get('text'),/exclusiva|7200|Café/);assert.equal(await nota.inputValue(),'');
 console.log('Troca de cliente confirmada. Sem acesso externo.');
 await sair();await botao('Meu dia').click();assert.equal(await fila.inputValue(),'cafe');
 await botao('Pós-venda').click();
 await p.locator('.com-pos-row').first().waitFor();
 for(const busca of ['9100','#9100','O.S. #9100']){
  await campo('Buscar O.S., cliente, vendedor ou ação').fill(busca);
  assert.equal(await p.locator('.com-pos-row').count(),1);
 }
 console.log('Buscas e filtros conferidos.');
 await abrir('?vendedor=102');
 await botao('Voltar à minha carteira').click();await fila.waitFor();
 assert.doesNotMatch(p.url(),/vendedor=/);
 await abrir('?acao=indisponivel');
 await botao('Continuar sem este atalho').click();assert.doesNotMatch(p.url(),/acao=/);
 assert.equal(await p.getByText(/Atividade não localizada/).count(),0);
 await fila.fill('Busca exclusiva da Ana');
 await abrir('','comercial-beatriz');
 assert.equal(await fila.inputValue(),'');assert.doesNotMatch(await p.locator('.com-queue-main').allInnerTexts().then(t=>t.join(' ')),/Café Horizonte/);
 // Primeira consulta lenta falha. Uma nova tentativa deve recuperar a ficha.
 await p.route(base+'/src/services/comercial.js*',async r=>{
  const response=await r.fetch();
  const body=(await response.text()).replace('async function chamarComercial(action,dados={},signal){',`async function chamarComercial(action,dados={},signal){
   if(action==='contextoRelacionamento'&&!globalThis.testeFalha){
    globalThis.testeFalha=true;await new Promise(r=>setTimeout(r,600));throw new Error('Falha simulada.');
   }`);
  await r.fulfill({response,body});
 });
 await abrir('?aba=clientes');await carteira.fill('cafe');await botao('Histórico e contato').click();
 await modal.getByRole('status').first().waitFor();
 const ausente=/Sem próximo passo registrado|Não registrado/;
 assert.doesNotMatch(await modal.innerText(),ausente);
 await modal.getByRole('alert').waitFor();assert.doesNotMatch(await modal.innerText(),ausente);
 await modal.getByRole('button',{name:'Tentar novamente'}).click();
 await modal.getByText('Histórico de compras autorizado').waitFor();
 assert.match(await modal.innerText(),/Confirmar medidas/);
 assert.deepEqual(erros,[]);assert.deepEqual(externas,[]);
 console.log('CRM OK: ação, troca de cadastro, mensagem, histórico, pesquisa, filtros, carteiras e recuperação de falha.');
}finally{await browser.close();}
