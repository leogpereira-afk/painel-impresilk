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
  assert.equal(await p.locator('.atend-cobrancas + .atend-pcp + .atend-mapas').count(),1);
  const filtro=p.getByRole('combobox',{name:'Vendedor',exact:true});
  const ordem=p.getByRole('combobox',{name:'Ordenar por',exact:true});
  assert.equal(await filtro.count(),1);
  assert.equal(await ordem.count(),1);
  assert.ok(await p.locator('#rc-os .rc-grupo').count()>0);
  const vendedores=p.locator('#rc-vencidos td[data-label="Vendedor"]');
  assert.equal(await p.locator('#rc-vencidos').getByRole('columnheader',{name:'Vendedor',exact:true}).count(),1);
  assert.deepEqual(await p.locator('#rc-vencidos th[scope=col]').allTextContents(),['Título','O.S. / NF','Vendedor','Empresa','Vencimento','Dias','Motivo do atraso','Saldo']);
  assert.ok((await vendedores.allTextContents()).every(nome=>nome.trim()));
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
  async function baixarRecorte(rotulo){
    const baixar=p.waitForEvent('download');
    await p.getByRole('button',{name:rotulo,exact:true}).click();
    const arquivo=await baixar;
    const texto=(await readFile(await arquivo.path())).toString('latin1');
    assert.ok(texto.startsWith('%PDF-1.4'));
    assert.match(texto,/VENDEDOR/);
    assert.doesNotMatch(texto,/Resumo de cobranças|Pedidos não faturados/);
    assert.ok(texto.includes(await p.locator('.rc-recorte b').innerText()));
    return texto;
  }
  const anotar=p.locator('#rc-vencidos .rc-motivo').first();
  const dialogo=p.getByRole('dialog',{name:'Motivo do atraso'});
  const texto=dialogo.getByRole('textbox',{name:'Observação da cobrança'});
  const gravar=dialogo.getByRole('button',{name:'Salvar observação'});
  const motivo='Aguardando segunda via do boleto';
  const antesDasNotas=await p.locator('.rc-totais b').allTextContents();
  await anotar.click();
  await texto.fill('    ');
  assert.ok(await gravar.isDisabled());
  await texto.fill(motivo);
  await gravar.click();
  await anotar.getByText(motivo).waitFor();
  assert.match(await anotar.innerText(),/Conta de demonstração · \d\d\/\d\d\/\d{4} às \d\d:\d\d/);
  await p.setViewportSize({width:320,height:800});
  await anotar.click();
  assert.equal(await dialogo.locator('article').count(),1);
  assert.equal(await dialogo.locator('article p').innerText(),motivo);
  assert.ok(await dialogo.evaluate(d=>d.scrollWidth<=d.clientWidth+1));
  if(process.env.NAV_SCREENSHOTS)await p.screenshot({path:process.env.NAV_SCREENSHOTS+'/nota-320.png'});
  assert.ok(await dialogo.locator('.rc-rodape small').last().evaluate(s=>s.clientHeight<=20));
  await texto.fill('Segunda via entregue ao financeiro');
  await gravar.click();
  await anotar.getByText('Histórico (2)').waitFor();
  await anotar.click();
  assert.deepEqual(await dialogo.locator('article p').allTextContents(),['Segunda via entregue ao financeiro',motivo]);
  await p.keyboard.press('Escape');
  await dialogo.waitFor({state:'hidden'});
  assert.equal(await p.locator('#rc-vencidos .rc-motivo').filter({hasText:'Histórico'}).count(),1);
  assert.equal(await p.locator('#rc-os .rc-motivo').count(),0);
  assert.deepEqual(await p.locator('.rc-totais b').allTextContents(),antesDasNotas);
  const pdf=await baixar();
  assert.doesNotMatch(pdf,/Aguardando segunda via|Segunda via entregue|Conta de demonstração/);
  const totaisGerais=await p.locator('.rc-totais b').allTextContents();
  for (const largura of [1440,1250,1150,1024,820,760,390,360,320]){
    await p.setViewportSize({width:largura,height:930});
    if(process.env.NAV_SCREENSHOTS&&[1440,390,1024].includes(largura))await p.screenshot({path:process.env.NAV_SCREENSHOTS+'/rc-'+largura+'.png'});
    const falhas=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('.atend-barra,.atend-canais,.rc,.rc-bloco,.rc-controles,.rc-totais, .atend-canal')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>[e.className,e.scrollWidth,e.clientWidth]));
    assert.deepEqual(falhas,[],String(largura)+' '+JSON.stringify(falhas));
    if(largura>740)assert.ok(await p.locator('#rc-vencidos td[data-label="Vencimento"]').first()
      .evaluate(el=>{const r=document.createRange();r.selectNodeContents(el);return r.getClientRects().length===1;}));
    const pcp=await p.getByRole('link',{name:'PCP',exact:true}).boundingBox();
    const rc=await botao.boundingBox();
    assert.ok(Math.abs(rc.y-pcp.y)<2&&rc.x+rc.width<=pcp.x, 'Cobranças e PCP lado a lado '+largura);
  }
  const faixas=p.locator('.rc-faixas button');
  const registros=p.locator('#rc-detalhe td[data-label="Saldo"]');
  const valor=t=>Number(t.replace(/\D/g,''));
  const soma=async()=> (await registros.allTextContents()).reduce((s,t)=>s+valor(t),0);
  assert.equal(await faixas.count(),6);
  assert.equal(await soma(),valor(totaisGerais[0]));
  for(const o of ['novas','antigas','menor','maior']){
    await ordem.selectOption(o);
    for(const seletor of ['#rc-vencidos','#rc-os']){
      const itens=await p.locator(seletor+' tbody').evaluateAll(lista=>lista.map(el=>({
        data:el.querySelector('td[data-label="Vencimento"],td[data-label="Data O.S."]').textContent.split('/').reverse().join(''),
        valor:Number(el.querySelector('.rc-grupo b').textContent.replace(/\D/g,'')),
      })));
      const valores=itens.map(i=>['novas','antigas'].includes(o)?i.data:i.valor);
      assert.deepEqual(valores,[...valores].sort((a,b)=>(['novas','maior'].includes(o)?-1:1)*(a-b)));
    }
    assert.deepEqual(await p.locator('.rc-totais b').allTextContents(),totaisGerais);
  }
  for(const largura of [1440,390,320]){
    await p.setViewportSize({width:largura,height:900});
    for(const f of await faixas.all()){
      await f.click();
      assert.equal(await f.getAttribute('aria-pressed'),'true');
      assert.equal(await soma(),valor(await f.locator('b').innerText()));
      assert.equal(await registros.count(),parseInt(await f.locator('small').innerText()));
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
    }
    await faixas.first().click();
    const abrirCliente=p.locator('#rc-detalhe .rc-cliente').filter({hasText:'Total do cliente'}).first();
    const saldo=valor(await abrirCliente.innerText());
    if(process.env.NAV_SCREENSHOTS)await p.screenshot({path:process.env.NAV_SCREENSHOTS+'/faixa-'+largura+'.png'});
    if(largura===1440)assert.match(await baixarRecorte('PDF da faixa'),/1 a 30 dias/);
    await abrirCliente.click();
    assert.equal(await soma(),saldo);
    if(largura===1440)assert.match(await baixarRecorte('PDF do cliente'),/Todos os vencidos do cliente/);
    assert.ok(await registros.count()>1);
    assert.equal(await p.locator('#rc-detalhe tbody').count(),1);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
    await p.getByRole('button',{name:/Voltar à faixa/}).click();
    assert.equal(await faixas.first().getAttribute('aria-pressed'),'true');
    await p.getByRole('button',{name:/^Títulos vencidos/}).click();
    assert.equal(await soma(),valor(totaisGerais[0]));
  }
  await faixas.first().click();
  await ordem.selectOption('antigas');
  assert.equal(await soma(),valor(await faixas.first().locator('b').innerText()));
  const antes=await p.locator('#rc-vencidos tbody').count();
  await filtro.selectOption({label:'Ana Exemplo'});
  assert.ok(await p.locator('#rc-vencidos tbody').count()<antes);
  assert.equal(await ordem.inputValue(),'antigas');
  assert.equal(await p.locator('.rc-recorte').count(),0);
  assert.ok((await vendedores.allTextContents()).every(nome=>nome==='Ana Exemplo'));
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
  await filtro.selectOption({value:''});
  await p.locator('#rc-vencidos .rc-motivo').filter({hasText:'Histórico (2)'}).waitFor();
  await filtro.selectOption({label:'Ana Exemplo'});
  // O link não escolhe carteira. Um vendedor não recebe o seletor de gestão.
  const proprio=base+'/revisao-local.html?perfil=comercial-carteira';
  await p.goto(proprio+'#/comercial/cobrancas?vendedor=Bruno');
  await p.locator('#rc-vencidos .rc-grupo').first().waitFor();
  await p.locator('.rc-carteira').getByText('Ana Exemplo',{exact:true}).waitFor();
  assert.equal(await filtro.count(),0);
  assert.equal(await ordem.count(),1);
  assert.deepEqual(await p.locator('.rc-totais b').allTextContents(),totaisAna);
  const alheios=/Todos os vendedores|Bruno Exemplo|Clara Exemplo|Davi Exemplo/;
  assert.doesNotMatch(await p.locator('.rc').innerText(),alheios);
  await ordem.selectOption('menor');
  await faixas.first().click();
  assert.doesNotMatch(await p.locator('.rc').innerText(),alheios);
  await p.getByRole('button',{name:'Ver todos os vencidos',exact:true}).click();
  const individual=await baixar();
  assert.match(individual,/Ana Exemplo/);
  assert.doesNotMatch(individual,alheios);
  for(const b of totaisAna)assert.ok(individual.includes(b),'Total individual no PDF '+b);
  await p.getByRole('button',{name:'Atualizar cobranças'}).click();
  await p.getByRole('button',{name:'Atualizar cobranças',disabled:false}).waitFor();
  assert.equal(await filtro.count(),0);
  assert.equal(await ordem.count(),1);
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
  console.log('OK · desktop e celular · direção, supervisão e carteira individual · observações, histórico e autor por título, cinco PDFs sem notas, vendedor por título, quatro ordens, seis faixas e cliente · recarga · mapas · acesso negado e escopos inválidos');
}finally{await browser.close();}
