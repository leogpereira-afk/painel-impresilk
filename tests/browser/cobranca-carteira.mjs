// npm run build:review antes deste teste. Dados fictícios, sem servidor ou rede externa.
import assert from 'node:assert/strict';
import { resolve, sep } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
const {chromium}=await import(process.env.NAV_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.NAV_CHROME_EXECUTABLE||undefined});
const pasta=resolve('dist-review');
const origem='https://carteira.invalid';
const erros=[], rede=[];
try{
  const ctx=await browser.newContext({viewport:{width:1280,height:850},timezoneId:'America/Sao_Paulo',locale:'pt-BR',serviceWorkers:'block',reducedMotion:'reduce'});
  await ctx.route('**/*',rota=>{
    const url=new URL(rota.request().url());
    const local=resolve(pasta,url.pathname.replace(/^\/dist-review\//,''));
    if(url.origin===origem && local.startsWith(pasta+sep) && existsSync(local))return rota.fulfill({path:local});
    if(url.origin!==origem)rede.push(url.hostname);
    return rota.abort();
  });
  const p=await ctx.newPage();
  p.on('pageerror',e=>erros.push(e.message));
  p.setDefaultTimeout(8000);
  await p.clock.setFixedTime(new Date('2026-12-16T17:00:00Z'));
  await p.goto(origem+'/dist-review/revisao-local.html#/comercial/contas-atrasadas');
  const pagina=p.locator('.ca2');
  const abas=pagina.locator('.ca2-nav');
  const clicar=async nome=>abas.getByRole('button',{name:nome}).click();
  const saldos=async()=>(await pagina.locator('.ca2-saldos strong').allInnerTexts()).map(s=>Number(s.replace(/\D/g,'')));
  const cabe=async()=>assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await pagina.locator('.ca2-caso-topo').first().waitFor();
  await pagina.getByText(/O.S. com saldo/).first().waitFor();
  await pagina.locator('.ca2-score').filter({hasText:/100/}).first().waitFor();
  const geral=await saldos();
  assert.ok(geral[1]>0 && geral[2]>0);
  assert.equal(geral[0],geral[1]+geral[2]);
  const emTela=async()=> (await pagina.locator('.ca2-caso-topo .ca2-valor strong').allInnerTexts()).reduce((s,v)=>s+Number(v.replace(/\D/g,'')),0);
  assert.equal(await emTela(),geral[1]);
  const indic=pagina.locator('.ca2-medidas button');
  const atraso=Number((await indic.nth(0).locator('b').innerText()).replace(/\D/g,''));
  assert.ok(atraso>0);
  await indic.nth(0).click();
  assert.equal((await saldos())[1],atraso);
  await pagina.getByRole('button',{name:/Limpar tudo/}).click();
  for(const indice of [2,1]){
    const quant=Number((await indic.nth(indice).locator('b').innerText()).replace(/\D/g,''));
    assert.ok(quant>0);
    await indic.nth(indice).click();
    assert.equal(await pagina.locator('.ca2-caso-topo').count(),quant);
    await pagina.getByRole('button',{name:/Limpar tudo/}).click();
  }
  await clicar(/Próximos contatos/);
  assert.deepEqual(await saldos(),geral);
  console.log('OK · indicadores de 90 dias, promessas e clientes sem contato');
  const vendedores=pagina.locator('.ca2-vendedor>button');
  await vendedores.click();
  await pagina.getByLabel('Ana Exemplo',{exact:true}).check();
  await p.keyboard.press('Escape');
  assert.equal(await vendedores.getAttribute('aria-expanded'),'false');
  const uma=await saldos();
  await vendedores.click();
  await pagina.getByLabel('Davi Exemplo',{exact:true}).check();
  await pagina.getByRole('button',{name:'Concluir',exact:true}).click();
  const duas=await saldos();
  assert.ok(uma[0]>0&&duas[0]>uma[0]&&duas[0]<geral[0]);
  assert.equal(await emTela(),duas[1]);
  await clicar(/Vendas em aberto/);
  await pagina.locator('.ca2-barra-vendas').getByRole('button',{name:/2 selecionados/}).waitFor();
  await pagina.locator('#va-ordem').selectOption('menor');
  assert.deepEqual(await saldos(),duas);
  await clicar(/Títulos e meses/);
  await pagina.getByText('Vence em 7 dias',{exact:true}).click();
  await pagina.getByRole('heading',{name:'Títulos a vencer',exact:true}).waitFor();
  assert.equal(await pagina.getByRole('button',{name:/Remover filtro .*Exemplo/}).count(),2);
  const impressao=await pagina.locator('.apenas-impressao').first().textContent();
  assert.match(impressao,/DADOS FICTÍCIOS/);
  assert.match(impressao,/Vencimento mais próximo/);
  assert.doesNotMatch(impressao,/Dados do ERP de/);
  assert.deepEqual(await saldos(),duas);
  await pagina.getByText('Total atrasado',{exact:true}).first().click();
  await clicar(/Não faturadas/);
  assert.equal(await emTela(),duas[2]);
  for(const ordem of ['novas','antigas','maior','menor']){
    await pagina.getByLabel('Ordenar por').selectOption(ordem);
    const linhas=await pagina.locator('.ca2-caso-topo').evaluateAll(lista=>lista.map(b=>({
      data:b.querySelector('.ca2-dados').textContent.match(/\d\d\/\d\d\/\d{4}/)[0].split('/').reverse().join('-'),
      saldo:Number(b.querySelector('.ca2-valor strong').textContent.replace(/\D/g,'')),
    })));
    const valores=linhas.map(l=>['novas','antigas'].includes(ordem)?l.data:l.saldo);
    assert.deepEqual(valores,[...valores].sort((a,b)=>(['novas','maior'].includes(ordem)?-1:1)*(a>b?1:a<b?-1:0)));
    assert.equal(await emTela(),duas[2]);
  }
  await pagina.locator('.ca2-caso-topo').first().click();
  await pagina.getByText('Orientação interna',{exact:true}).waitFor();
  assert.equal(await pagina.locator('a[href^="mailto:"],a[href*="whatsapp"]').count(),0);
  assert.doesNotMatch(decodeURIComponent(p.url()),/Ana|Davi|Exemplo/);
  console.log('OK · seleção múltipla, soma, entregas, quatro ordenações e uso interno');
  await pagina.getByRole('button',{name:/Limpar tudo/}).click();
  assert.deepEqual(await saldos(),geral);
  await clicar(/Próximos contatos/);
  await pagina.locator('.ca2-caso-topo').first().click();
  assert.deepEqual(await pagina.evaluate(el=>Array.from(el.querySelectorAll('input,select,textarea')).filter(i=>i.offsetParent&&!i.matches('[aria-label],[aria-labelledby],[title]')&&!i.labels?.length).map(i=>i.placeholder||i.tagName)),[]);
  await clicar(/Títulos e meses/);
  await pagina.getByText('Pendentes de cobrança',{exact:true}).click();
  const pendentes=await saldos();
  assert.ok(pendentes[1]>0&&pendentes[1]<geral[1]);
  assert.equal(pendentes[1],Number((await pagina.locator('.ca2-pagina p').filter({hasText:'Mostrando'}).locator('b').first().innerText()).replace(/\D/g,'')));
  await clicar(/Relatórios/);
  assert.deepEqual(await saldos(),pendentes);
  await pagina.getByRole('button',{name:'Remover filtro Pendentes de cobrança'}).click();
  assert.deepEqual(await saldos(),geral);
  await clicar(/Próximos contatos/);
  console.log('OK · vendedores na semana a vencer, acessibilidade e subtotal em Relatórios');
  const busca=pagina.getByLabel('Buscar cliente, O.S. ou nota');
  await busca.fill('empresa-inexistente-xy');
  assert.deepEqual(await saldos(),[0,0,0]);
  await busca.fill('');
  await pagina.locator('.ca2-barra').getByRole('button',{name:/Filtros/}).click();
  await pagina.getByLabel('Saldo mínimo').fill('1000');
  await pagina.getByLabel('Saldo máximo').fill('100');
  await pagina.getByRole('alert').filter({hasText:'mínimo'}).waitFor();
  assert.equal(await pagina.getByRole('button',{name:'Salvar PDF'}).isDisabled(),true);
  await pagina.getByLabel('Saldo máximo').fill('2000');
  assert.equal(await emTela(),(await saldos())[1]);
  await pagina.getByLabel('Histórico de contato').selectOption('sem');
  assert.equal((await pagina.locator('.ca2-parte').last().innerText()).includes('Fora do filtro'),true);
  await pagina.getByRole('button',{name:/Limpar tudo/}).click();
  await pagina.locator('.ca2-barra').getByRole('button',{name:/Filtros/}).click();
  await pagina.getByText('Critérios do Silk',{exact:true}).click();
  const aplicar=pagina.getByRole('button',{name:'Aplicar pesos'});
  await pagina.getByLabel('Dias em aberto',{exact:true}).fill('20');
  assert.equal(await aplicar.isDisabled(),true);
  await pagina.getByLabel('Reincidência',{exact:true}).fill('20');
  assert.equal(await aplicar.isDisabled(),false);
  await aplicar.click();
  assert.deepEqual(await saldos(),geral);
  console.log('OK · filtros, sem contato, intervalo inválido e pesos da priorização');
  for(const largura of [320,390,768,1280]){
    await p.setViewportSize({width:largura,height:855});
    await clicar(/Próximos contatos/);
    await pagina.getByRole('button',{name:'Salvar PDF',exact:true}).first().click();
    await abas.locator('[aria-current]').filter({hasText:'Relatórios'}).waitFor();
    await p.waitForTimeout(300);
    const pos=await abas.locator('[aria-current]').boundingBox();
    assert.ok(pos.x>=0&&pos.x+pos.width<=largura+1,JSON.stringify({largura,pos}));
    for(const nome of [/Próximos contatos/,/Títulos e meses/,/Não faturadas/,/Vendedores/,/Análise/,/Relatórios/,/Vendas em aberto/]){
      await clicar(nome);
      await p.waitForTimeout(75);
      await cabe();
      assert.deepEqual(erros,[]);
    }
  }
  console.log('OK · sete abas em quatro larguras');
  await clicar(/Análise/);
  await pagina.getByRole('button',{name:'Semestre',exact:true}).click();
  await pagina.getByRole('button',{name:'Ano',exact:true}).click();
  await pagina.getByRole('button',{name:'Tabela',exact:true}).click();
  assert.equal(await pagina.locator('.caa-tabela tbody tr').count(),12);
  await pagina.getByText('Análise detalhada de títulos e ações').click();
  await pagina.getByText('Ranking de devedores',{exact:true}).first().waitFor();
  await clicar(/Relatórios/);
  const arquivos=pagina.locator('.car-opcao button');
  await arquivos.first().waitFor();
  assert.equal(await arquivos.count(),7);
  for(let i=0;i<7;i++){
    const baixar=p.waitForEvent('download');
    await arquivos.nth(i).click();
    const d=await baixar;
    assert.match(d.suggestedFilename(),/\.pdf$/);
    assert.equal(readFileSync(await d.path()).subarray(0,5).toString(),'%PDF-');
  }
  assert.deepEqual(erros,[]);
  assert.deepEqual(rede,[]);
  console.log('OK · gráficos, histórico detalhado e sete downloads sem rede externa');
}finally{await browser.close();}
