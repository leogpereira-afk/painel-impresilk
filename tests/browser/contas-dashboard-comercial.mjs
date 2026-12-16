// Execute contra Vite em modo review. Nenhuma chamada externa, gravação ou mensagem.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.NAV_PLAYWRIGHT_MODULE||'playwright');
const base=new URL(process.env.NAV_BASE_URL||'http://127.0.0.1:4281');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const browser=await chromium.launch({headless:true,...(process.env.NAV_CHROME_EXECUTABLE?{executablePath:process.env.NAV_CHROME_EXECUTABLE}:{})});
const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
page.setDefaultTimeout(6500);
const erros=[];
page.on('pageerror',e=>erros.push(e.message));
let modo='normal';
await page.route('**/*',async rota=>{
 const url=new URL(rota.request().url());
 if(url.origin!==base.origin)return rota.abort();
 if(url.pathname==='/src/review/dashboard.mjs' && modo==='funilAnterior'){
  // Um servidor anterior ainda pode mandar a estrutura zerada com estado indisponível.
  const resposta=await rota.fetch(),codigo=await resposta.text();
  const antigo='if(resposta.inteligencia) resposta.inteligencia.funil={estado:"indisponivel",total:null,situacoes:{aberto:0,ganho:0,perdido:0,conferir:0}};';
  return rota.fulfill({response:resposta,body:codigo.replace('return Response.json(resposta);',antigo+'return Response.json(resposta);')});
 }
 if(url.pathname==='/src/services/demo/dados.js' && modo!=='normal'){
  const resposta=await rota.fetch(),codigo=await resposta.text();
  const falha='throw new Error("Falha de teste 503");';
  const mudanca={
   semRecebiveis:['return RECEBIVEIS;',falha],
   semAcesso:['return RECEBIVEIS;','throw new Error("403");'],
   formatoInvalido:['return RECEBIVEIS;','return null;'],
   vazio:['return RECEBIVEIS;','return [];'],
   semOrdens:['return ORDENS;',falha],
  }[modo];
  if(mudanca)return rota.fulfill({response:resposta,body:codigo.replace(...mudanca)});
 }
 return rota.continue();
});
const abrir=async estado=>{
 modo=estado;
 const endereco=new URL('/revisao-local.html?cenario='+estado+'#/comercial/contas-atrasadas',base);
 await page.goto(endereco.href,{waitUntil:'networkidle'});
};
const titulos=page.getByText(/Títulos e meses/).first();
const total=page.getByText('Total atrasado',{exact:true}).first();
try{
 for(const estado of ['semRecebiveis','semAcesso','formatoInvalido']){
  await abrir(estado);
  assert.equal(await titulos.count(),0,estado+' não pode exibir títulos ou PDF');
  await page.getByText(/Não foi possível consultar os recebíveis|Seu acesso não inclui os recebíveis/).first().waitFor();
  assert.equal(await total.count(),0);
  console.log('OK:',estado);
 }
 await abrir('vazio');
 await titulos.click();
 await total.waitFor();
 assert.match(await page.locator('body').innerText(),/Mostrando 0 de 0 títulos/);
 console.log('OK: lista vazia confirmada');
 await abrir('semOrdens');
 await titulos.click();
 await total.waitFor();
 assert.match(await page.locator('body').innerText(),/Mostrando [1-9]\d* de [1-9]\d* títulos/);
 await page.getByText('Vendas em aberto',{exact:true}).first().click();
 await page.getByText(/Não foi possível consultar as ordens de serviço/).first().waitFor();
 console.log('OK: falha de O.S. não apaga os títulos');
 await abrir('normal');
 await titulos.click();
 await page.getByText('Vence em 7 dias',{exact:true}).first().click();
 const abrirFicha=page.locator('button[title="Ver a ficha do título"]');
 await abrirFicha.first().click();
 const corpo=await page.locator('body').innerText();
 assert.doesNotMatch(corpo,/venceu em|-[1-7] dias|Por que está atrasado/i);
 assert.match(corpo,/Vence (em|hoje)/i);
 const meses=page.locator('#mes-titulos');
 if(!await meses.isVisible())await page.getByRole('button',{name:/filtros/i}).first().click();
 const mes=await page.evaluate(()=>String((new Date().getMonth()+6)%12+1).padStart(2,'0'));
 await meses.selectOption(mes);
 assert.equal(await abrirFicha.count(),0);
 assert.match(await page.locator('body').innerText(),/Mostrando 0 de [1-9]\d* títulos a vencer/);
 await meses.selectOption('');
 assert.ok(await abrirFicha.count()>0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
 console.log('OK: recuperação, filtros e ficha a vencer no celular');
 modo='funilAnterior';
 await page.goto(new URL('/revisao-local.html?cenario=funil#/comercial/dashboard?analise=inteligencia',base).href,{waitUntil:'networkidle'});
 const funil=page.getByRole('heading',{name:'Funil e perdas'}).locator('..');
 assert.match(await funil.innerText(),/Fonte de orçamentos não disponível/);
 assert.doesNotMatch(await funil.innerText(),/Aprovados|Perdidos/);
 console.log('OK: servidor anterior com funil indisponível não simula valores');
 await page.locator('.dash-filters > summary').click();
 await page.getByLabel('Equipe',{exact:true}).selectOption('com2');
 await page.locator('.commercial-dashboard[aria-busy="false"]').waitFor();
 assert.match(page.url(),/equipe=com2/);
 assert.equal(await page.getByLabel('Equipe',{exact:true}).inputValue(),'com2');
 assert.deepEqual(erros,[]);
 console.log('OK: direção seleciona equipe existente');
}finally{await browser.close();}
