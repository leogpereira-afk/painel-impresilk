// Vite em modo review. Apenas dados fictícios e requisições locais.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.NAV_PLAYWRIGHT_MODULE||'playwright');
const base=new URL(process.env.NAV_BASE_URL||'http://127.0.0.1:4296').origin;
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname));
const browser=await chromium.launch({headless:true,executablePath:process.env.NAV_CHROME_EXECUTABLE||undefined});
try{
  const ctx=await browser.newContext({serviceWorkers:'block',hasTouch:true,reducedMotion:'reduce'});
  const erros=[];
  ctx.on('weberror',e=>erros.push(e.error().message));
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  const p=await ctx.newPage();
  p.setDefaultTimeout(6500);
  const botao=name=>p.getByRole('button',{name,exact:true});
  const pagina=n=>p.locator('.mm-navegar').getByText(n+' / 2',{exact:true}).waitFor();
  await p.goto(base+'/revisao-local.html?perfil=comercial-ana#/comercial',{waitUntil:'networkidle'});
  await botao('Mapas Mentais').click();
  await pagina(1);
  await p.keyboard.press('ArrowRight');
  await pagina(2);
  await botao('Ler POP').click();
  await p.getByRole('checkbox').first().check();
  await botao('Voltar ao mapa').click();
  await botao('Fechar mapas').click();
  await botao('Mapas Mentais').click();
  await pagina(2);
  await botao('Consulta rápida').click();
  await p.getByRole('searchbox',{name:'Buscar nos mapas'}).fill('indice');
  await p.locator('.mm-item').click();
  await pagina(1);
  await p.setViewportSize({width:360,height:740});
  const visor=p.locator('.mm-visor');
  assert.ok(await visor.evaluate(e=>e.scrollWidth===e.clientWidth));
  const sessao=await ctx.newCDPSession(p);
  for(const [type,x] of [['touchStart',310],['touchMove',180],['touchMove',53],['touchEnd',0]]){
    await sessao.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y:330}]:[]});
  }
  await pagina(2);
  await botao('Teste').click();
  await p.locator('.mm-respostas button').last().click();
  await p.locator('.mm-retorno button').click();
  await pagina(1);
  await botao('Voltar ao teste').click();
  await p.locator('.mm-passo .mm-primario').click();
  await botao('Refazer teste').click();
  await p.keyboard.press('Escape');
  await p.locator('.mm-modal').waitFor({state:'detached'});
  assert.deepEqual(erros,[]);
  console.log('OK · abertura, leitura, retomada, busca, gesto, teste e revisão');
}finally{await browser.close();}
