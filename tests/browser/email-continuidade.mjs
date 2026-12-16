// Vite em modo review. Intercepta apenas as fontes de demonstração, sem enviar mensagens.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.NAV_PLAYWRIGHT_MODULE||'playwright');
const base=new URL(process.env.NAV_BASE_URL||'http://127.0.0.1:4296');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
const browser=await chromium.launch({headless:true,executablePath:process.env.NAV_CHROME_EXECUTABLE||undefined});
try{
  const ctx=await browser.newContext({viewport:{width:1340,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
  const falhas=[];
  const conferir=(ok,descricao)=>{if(!ok)falhas.push(descricao);};
  ctx.on('weberror',e=>falhas.push(e.error().message));
  await ctx.route('**/*',r=>{
    const url=new URL(r.request().url());
    if(['blob:','data:'].includes(url.protocol))return r.continue();
    if(url.origin!==base.origin)return r.abort();
    if(url.searchParams.has('original'))return r.continue();
    url.searchParams.set('original','1');
    const original=JSON.stringify(url.href);
    if(url.pathname==='/src/services/emailComercial.js')return r.fulfill({contentType:'application/javascript',body:`
      export * from ${original};
      import {solicitarEmail as simular} from ${original};
      window.travar=new URLSearchParams(location.search).get('travar');
      window.tentativas=0;
      export async function solicitarEmail(u,b,signal,caixa){
        if(b.action===window.travar&&++window.tentativas===1){
          window.sinal=signal;
          await new Promise(()=>{});
        }
        const r=await simular(u,b,signal,caixa);
        if(b.action==='listar'&&b.pasta==='entrada'&&location.search.includes('grupo=1')){
          const nova=r.mensagens.find(m=>m.lida);
          const antiga=r.mensagens.find(m=>!m.lida);
          r.mensagens=[{...nova,de:antiga.de,assunto:antiga.assunto},...r.mensagens.filter(m=>m!==nova)];
        }
        return r;
      }`});
    if(url.pathname==='/src/services/comercial.js')return r.fulfill({contentType:'application/javascript',body:`
      export * from ${original};
      import {chamarComercial as simular} from ${original};
      export async function chamarComercial(action,dados,signal){
        const r=await simular(action,dados,signal);
        if(action==='contatosEmail')r.contatos=[
          {id:'c1',nome:'Pessoa A',empresa:'Empresa A',email:'caixa@empresa.example'},
          {id:'c2',nome:'Pessoa B',empresa:'Empresa B',email:'caixa@empresa.example'},
        ];
        return r;
      }`});
    return r.continue();
  });
  const p=await ctx.newPage();
  p.on('console',m=>{if(m.type()==='error'&&/same key/i.test(m.text()))falhas.push('Opções duplicadas no editor');});
  p.setDefaultTimeout(7000);
  const el=s=>p.locator(s);
  const botao=name=>el('.em-mail').getByRole('button',{name,exact:true});
  const lista=el('.em-caixa .em-item');
  const abrir=extra=>p.goto(new URL('/revisao-local.html?perfil=comercial-ana'+extra+'#/comercial/email',base).href,
    {waitUntil:'domcontentloaded',timeout:25000});
  const ler=async item=>{
    await item.click();
    await el('.em-leitor .em-texto').waitFor();
    await botao('Voltar à lista').click();
  };
  await abrir('&grupo=1');
  await lista.first().waitFor();
  const badge=()=>el('.em-nav [aria-label=Entrada] b').allTextContents();
  const antes=await badge();
  assert.ok(antes.length);
  const grupo=lista.filter({hasText:'(2)'}).first();
  for(let i=0;i<3;i++)await ler(grupo);
  conferir(String(await badge())===String(antes),'Uma leitura repetida alterou a contagem da pasta');

  await abrir('');
  await botao('Não lidas').click();
  for(const selecao of ['pasta','busca']){
    if(selecao==='busca'){
      await botao('Filtros da busca').click();
      await el('.em-filtros').getByLabel('Não lidas').check();
      await botao('Aplicar').click();
    }
    await lista.first().waitFor();
    const quantidade=await lista.count();
    await ler(lista.first());
    conferir(await lista.count()===quantidade-1&&!await el('.em-linha:not(.nova)').count(),'Lidas ficaram na seleção de '+selecao);
  }

  await botao('Novo e-mail').click();
  await p.getByLabel('Para',{exact:true}).fill('caixa@empresa.example');
  await botao('Modelos').click();
  await botao('Primeiro atendimento').click();
  conferir(await el('datalist option').count()===1,'Sugestão duplicada para caixa compartilhada');
  conferir((await el('.ime-corpo').innerText()).startsWith('Olá!'),'Modelo escolheu um cliente ambíguo');
  const assunto=p.getByLabel('Assunto',{exact:true});
  await assunto.fill('Texto de demonstração');
  await botao('Minimizar rascunho').click();
  await botao('Retomar rascunho').waitFor();
  await el('.atend-locaweb').click();
  conferir(await assunto.isVisible()&&await assunto.inputValue()==='Texto de demonstração','Cabeçalho não retomou o rascunho');

  await p.clock.install();
  for(const acao of ['pastas','preferencias']){
    await abrir('&travar='+acao);
    await p.waitForFunction(()=>window.tentativas===1);
    await p.clock.fastForward(46000);
    const tentar=botao('Tentar novamente');
    if(!await tentar.isVisible()){falhas.push('Sem nova tentativa para '+acao);continue;}
    conferir(await p.evaluate(()=>window.sinal.aborted&&window.tentativas===1),'Leitura não cancelada ou repetida sem solicitação');
    await tentar.click();
    await lista.first().waitFor();
    conferir(await p.evaluate(()=>window.tentativas===2),'A tentativa recarregou a página ou repetiu a consulta');
  }
  assert.deepEqual([...new Set(falhas)],[]);
  console.log('E-mail validado com grupo, filtros, destinatários, cabeçalho e retomada após espera.');
}finally{await browser.close();}
