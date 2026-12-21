import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {chromium}=await import(process.env.NAV_PLAYWRIGHT_MODULE||'playwright');
const base=new URL(process.env.NAV_BASE_URL||'http://127.0.0.1:4489').origin;
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname));
const browser=await chromium.launch({headless:true,executablePath:process.env.NAV_CHROME_EXECUTABLE||undefined});
try{
  const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'America/Sao_Paulo'});
  const erros=[];
  context.on('weberror',e=>erros.push(e.error().message));
  await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  const p=await context.newPage();
  p.setDefaultTimeout(10000);
  await p.goto(base+'/revisao-local.html?perfil=comercial-direcao#/comercial',{waitUntil:'networkidle'});
  const botao=p.getByRole('link',{name:'Cobranças e não faturados',exact:true});
  await botao.click();
  await p.locator('#rc-vencidos .rc-grupo').first().waitFor();
  assert.equal(await p.locator('.atend-cobrancas + .atend-mapas').count(),1);
  assert.equal(await p.locator('.rc select').count(),1);
  assert.ok(await p.locator('#rc-os .rc-grupo').count()>0);
  const salvar=p.getByRole('button',{name:'Salvar PDF'});
  async function baixar(){
    const aguardando=p.waitForEvent('download');
    await salvar.click();
    const arquivo=await aguardando;
    const texto=(await readFile(await arquivo.path())).toString('latin1');
    assert.ok(texto.startsWith('%PDF-1.4'));
    assert.ok(texto.includes('DEMONSTRAÇÃO'));
    assert.ok(texto.indexOf('1. Títulos vencidos')>0&&texto.indexOf('2. Pedidos não faturados')>texto.indexOf('1. Títulos vencidos'));
    assert.ok(texto.includes('Resumo de cobranças'));
    return texto;
  }
  const pdf=await baixar();
  const totaisGerais=await p.locator('.rc-totais b').allTextContents();
  for (const largura of [1440,1250,1150,1024,820,760,390,360,320]){
    await p.setViewportSize({width:largura,height:930});
    if(process.env.NAV_SCREENSHOTS&&[1440,390,1024].includes(largura))await p.screenshot({path:process.env.NAV_SCREENSHOTS+'/rc-'+largura+'.png'});
    const falhas=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('.atend-barra,.atend-canais,.rc,.rc-bloco,.rc-controles,.rc-totais, .atend-canal')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>[e.className,e.scrollWidth,e.clientWidth]));
    assert.deepEqual(falhas,[],String(largura)+' '+JSON.stringify(falhas));
    const mapas=await p.locator('.atend-mapas').boundingBox();
    const rc=await botao.boundingBox();
    assert.ok(Math.abs(rc.y-mapas.y)<2&&rc.x+rc.width<=mapas.x, 'atalhos lado a lado '+largura);
  }
  const filtro=p.getByRole('combobox',{name:'Vendedor'});
  const antes=await p.locator('#rc-vencidos tbody').count();
  await filtro.selectOption({label:'Ana Exemplo'});
  assert.ok(await p.locator('#rc-vencidos tbody').count()<antes);
  const filtrado=await baixar();
  const totaisAna=await p.locator('.rc-totais b').allTextContents();
  assert.ok(filtrado.includes('Ana Exemplo')&&!filtrado.includes('Bruno Exemplo'));
  assert.ok(filtrado.length<pdf.length);
  for(const b of await p.locator('.rc-totais b').allTextContents())assert.ok(filtrado.includes(b),'Total no PDF '+b);
  await p.getByRole('button',{name:'Atualizar cobranças'}).click();
  await p.locator('#rc-os .rc-grupo').first().waitFor();
  assert.equal(await filtro.inputValue(),'Ana Exemplo');
  await p.getByRole('button',{name:/^Não faturados/}).click();
  assert.equal(await p.evaluate(()=>document.activeElement.id),'rc-os');
  await p.locator('#rc-os .rc-voltar').click();
  await p.getByRole('button',{name:'Mapas Mentais'}).click();
  await p.getByRole('button',{name:'Fechar mapas'}).click();
  assert.equal(await filtro.inputValue(),'Ana Exemplo');
  // O link não escolhe carteira. Um vendedor não recebe o seletor de gestão.
  const proprio=base+'/revisao-local.html?perfil=comercial-carteira';
  await p.goto(proprio+'#/comercial/cobrancas?vendedor=Bruno');
  await p.locator('#rc-vencidos .rc-grupo').first().waitFor();
  await p.locator('.rc-carteira').getByText('Ana Exemplo',{exact:true}).waitFor();
  assert.equal(await p.locator('.rc select').count(),0);
  assert.deepEqual(await p.locator('.rc-totais b').allTextContents(),totaisAna);
  const alheios=/Todos os vendedores|Bruno Exemplo|Clara Exemplo|Davi Exemplo/;
  assert.doesNotMatch(await p.locator('.rc').innerText(),alheios);
  const individual=await baixar();
  assert.match(individual,/Ana Exemplo/);
  assert.doesNotMatch(individual,alheios);
  for(const b of totaisAna)assert.ok(individual.includes(b),'Total individual no PDF '+b);
  await p.getByRole('button',{name:'Atualizar cobranças'}).click();
  await p.getByRole('button',{name:'Atualizar cobranças',disabled:false}).waitFor();
  assert.equal(await p.locator('.rc select').count(),0);
  assert.deepEqual(await p.locator('.rc-totais b').allTextContents(),totaisAna);
  assert.ok(await p.locator('.rc-controles').evaluate(el=>el.scrollWidth<=el.clientWidth+2));
  for(const cenario of ['escopo-ausente','escopo-divergente']){
    await p.goto(proprio+'&cenario='+cenario+'#/comercial/cobrancas');
    await p.getByText(/Não foi possível confirmar sua carteira/).waitFor();
    assert.equal(await p.locator('.rc select, .rc-totais, .rc-lista, .rc-pdf').count(),0);
  }
  // Supervisão delegada a uma conta comercial sem o papel de direção.
  await p.goto(proprio+'&cenario=supervisao#/comercial/cobrancas');
  await p.locator('#rc-vencidos .rc-grupo').first().waitFor();
  assert.deepEqual(await p.locator('.rc-totais b').allTextContents(),totaisGerais);
  await filtro.selectOption({label:'Ana Exemplo'});
  assert.deepEqual(await p.locator('.rc-totais b').allTextContents(),totaisAna);
  await p.goto(base+'/revisao-local.html?perfil=comercial-ana#/comercial/cobrancas');
  await p.getByText('Acesso não liberado',{exact:true}).waitFor();
  assert.equal(await botao.count(),0);
  assert.equal(await p.locator('.rc').count(),0);
  assert.deepEqual(erros,[]);
  console.log('OK · desktop e celular · direção, supervisão e carteira individual · três PDFs · recarga · mapas · acesso negado e escopos inválidos');
}finally{await browser.close();}
