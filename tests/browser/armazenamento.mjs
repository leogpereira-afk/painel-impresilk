// Build com BASE_PATH=/painel-impresilk/. A rede é interceptada e os totais são fictícios.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {writeFileSync} from 'node:fs';
import {setTimeout as pausa} from 'node:timers/promises';
import {medicaoExemplo} from '../../src/review/armazenamento.mjs';

const {chromium,webkit}=await import(process.env.NAV_PLAYWRIGHT_MODULE||'playwright');
const chrome=process.env.NAV_ENGINE==='webkit'?await webkit.launch({headless:true}):await chromium.launch({headless:true,executablePath:process.env.NAV_CHROME_EXECUTABLE||undefined,
  args:['--disable-background-networking','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND']});
const local='http://127.0.0.1:4377',base='/painel-impresilk/',dist=resolve(process.env.DIST||'dist');
const rotulo=process.env.ARM_SAIDA;
const resultados=[],erros=[];
const gravar=()=>{if(rotulo)writeFileSync(rotulo+'.json',JSON.stringify(resultados,null,2))};
const botao=(p,name)=>p.getByRole('button',{name,exact:true});
const medir=async(nome,perfil,larg,teste)=>{
  const registro={nome,perfil,larg,aprovado:false};
  const t=Date.now();
  try{await teste(registro);registro.aprovado=true}finally{
    registro.total=Date.now()-t;
    resultados.push(registro);gravar();
  }
};
async function entrar(larg,perfil,atraso){
  const ctx=await chrome.newContext({locale:'pt-BR',timezoneId:'America/Sao_Paulo',serviceWorkers:'block',reducedMotion:'reduce',
    viewport:{width:larg,height:larg<821?840:950},isMobile:larg<821,hasTouch:larg<821});
  const sessao={usuario:'perfil-teste',nome:'Teste',master:perfil!=='equipe',permissoes:['*'],visto:Date.now()};
  const estado={modo:'normal',pedidos:[],atraso};
  await ctx.addInitScript(({sessao,local})=>{
    if(location.origin!==local)return;
    localStorage.setItem('painel_auth_token','teste');
    localStorage.setItem('painel_auth_sessao',JSON.stringify(sessao));
    localStorage.setItem('impresilk_inst_fila',JSON.stringify([{enfileiradoEm:Date.now()-600000,texto:'conteudo-privado-teste'}]));
    localStorage.setItem('compras_fila_v1','[]');
    localStorage.setItem('app_sync_fila','{');
    window.contadorLocal=0;
    Object.defineProperty(navigator,'storage',{configurable:true,value:{estimate:async()=>{
      window.contadorLocal++;
      return {usage:7e6,quota:15e6,usageDetails:{indexedDB:5e6,caches:2e6}};
    }}});
  },{sessao,local});
  await ctx.route('**/*',async r=>{
    const req=r.request(),url=new URL(req.url());
    if(url.origin===local&&url.pathname.startsWith(base)){
      const nome=req.resourceType()==='document'?'index.html':decodeURIComponent(url.pathname.slice(base.length));
      const path=resolve(dist,nome);
      if(!path.startsWith(dist+'/'))return r.abort();
      return r.fulfill({path});
    }
    if(!url.hostname.endsWith('.supabase.co')||!url.pathname.startsWith('/functions/v1/'))return r.abort();
    const headers={'Access-Control-Allow-Origin':local,'Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS'};
    if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});
    const d=req.postDataJSON()||{};
    if(url.pathname.endsWith('/painel-backup')&&['armazenamento','registrarMedicao'].includes(d.action)){
      estado.pedidos.push(d.action);
      const {modo,atraso}=estado;
      await pausa(atraso);
      if(modo==='negado')return r.fulfill({headers,status:403,json:{erro:'detalhe-restrito-teste'}});
      if(modo==='offline')return r.abort();
      if(modo==='incompleto')return r.fulfill({headers,json:{ok:true,medicao:{}}});
      const medicao=medicaoExemplo(d.action==='registrarMedicao');
      delete medicao.exemplo;
      if(modo==='parcial'){medicao.infra=null;medicao.historico=[];medicao.arquivosBytes=null}
      return r.fulfill({headers,json:{ok:true,medicao}});
    }
    return r.fulfill({headers,json:{ok:true,valor:null,dados:[],sistemas:{},eventos:[],avisos:[],reunioes:[],itens:[],bens:[],compromissos:[],...sessao}});
  });
  const p=await ctx.newPage();
  p.setDefaultTimeout(9000);
  p.on('pageerror',e=>erros.push(e.message.slice(0,100)));
  const raiz=p.locator('.arm-central');
  const abrir=()=>p.goto(local+base+'armazenamento',{waitUntil:'domcontentloaded',timeout:15000});
  const aba=n=>raiz.locator('.arm-abas').getByRole('button',{name:n,exact:true});
  const foto=async nome=>{if(rotulo)await p.screenshot({path:rotulo+'-'+larg+'-'+nome+'.png'})};
  const conferir=async()=>{
    const excesso=await p.evaluate(()=>Math.max(document.documentElement.scrollWidth-innerWidth,
      ...Array.from(document.querySelectorAll('.arm-central :is(button,summary,.arm-dl,.arm-cartao,.arm-painel,form)')).filter(x=>x.clientWidth).map(x=>x.scrollWidth-x.clientWidth)));
    assert.ok(excesso<=2,'Estouro de '+excesso+'px em '+larg);
    assert.doesNotMatch(await p.locator('body').innerText(),/conteudo-privado-teste|detalhe-restrito-teste|undefined|NaN/);
    assert.deepEqual(erros,[]);
  };
  return {p,ctx,estado,raiz,abrir,aba,foto,conferir};
}
async function funcional(larg){
  const {p,ctx,estado,raiz,abrir,aba,foto,conferir}=await entrar(larg,'direção',105);
  const caso=(nome,teste)=>medir(nome,'direção',larg,teste);
  try{
    await caso('Abrir e verificar a fila local',async()=>{
      await abrir();
      await raiz.locator('.arm-grid summary, summary.arm-grid').first().waitFor();
      assert.deepEqual(estado.pedidos,['armazenamento']);
      assert.equal(await raiz.locator('summary.arm-grid').count(),8);
      await raiz.getByText('1 pendência',{exact:true}).waitFor();
      await conferir();await foto('geral');
      const linha=raiz.locator('summary.arm-grid').first();
      await linha.focus();await p.keyboard.press('Enter');
      await raiz.getByText('Última cópia válida',{exact:true}).first().waitFor();
      await conferir();
    });
    await caso('Espaço e tendência sem gravação automática',async()=>{
      if(larg<800)await aba('Espaço e histórico').tap();else await aba('Espaço e histórico').click();
      await raiz.getByText('720 MB',{exact:true}).first().waitFor();
      await raiz.getByText(/7 dias · \+7 MB/).waitFor();
      await raiz.getByText(/30 dias · \+120 MB \(25% a mais\)/).waitFor();
      await raiz.locator('.arm-comp').last().click();
      await conferir();await foto('espaco');
      assert.deepEqual(estado.pedidos,['armazenamento']);
      if(larg===1440){
        await botao(raiz,'Registrar medição').evaluate(b=>{b.click();b.click()});
        await botao(raiz,'Registrado hoje').waitFor();
        assert.ok(await botao(raiz,'Registrado hoje').isDisabled());
        assert.deepEqual(estado.pedidos,['armazenamento','registrarMedicao']);
      }
    });
    await caso('Backups, desempenho e navegação',async()=>{
      await aba('Backups').click();
      await raiz.locator('.arm-resumo').first().click();
      await raiz.getByText('Retenção confirmada').first().waitFor();
      await conferir();
      await aba('Desempenho').click();
      await raiz.getByText('Consulta da Central').waitFor();
      await p.evaluate(()=>document.documentElement.classList.add('dark'));
      await conferir();await foto('escuro');
      await p.goBack();
      await raiz.getByText('Cópias por sistema').waitFor();
      await p.evaluate(()=>document.documentElement.classList.remove('dark'));
    });
    await caso('Avisos configuráveis e persistentes',async()=>{
      await raiz.locator('.arm-limites summary').click();
      await raiz.getByLabel('Atenção (%)',{exact:true}).fill('55');
      await raiz.getByLabel('Crítico (%)',{exact:true}).fill('40');
      await botao(raiz,'Aplicar limites').click();
      await raiz.getByText(/Use valores/).waitFor();
      await conferir();
      await raiz.getByLabel('Atenção (%)',{exact:true}).fill('25');
      await botao(raiz,'Aplicar limites').click();
      await raiz.getByText(/Alertas salvos/).waitFor();
      await p.reload();
      await raiz.getByText(/Cota deste navegador · 46,67%/).waitFor();
      await conferir();
    });
    await caso('Sem cota, sem histórico ou sem medição',async()=>{
      estado.modo='parcial';
      await p.evaluate(()=>Object.defineProperty(navigator,'storage',{value:{estimate:()=>Promise.reject(Error('sem recurso'))}}));
      await botao(raiz,'Atualizar').click();
      await raiz.getByText('Consulta atualizada.').waitFor();
      await aba('Espaço e histórico').click();
      await raiz.getByText(/Sem histórico suficiente/).first().waitFor();
      assert.equal(await raiz.locator('.arm-cartao strong').filter({hasText:'Indisponível'}).count(),3);
      await conferir();
    });
    if(larg===1440)await caso('Fila reserva do PCP após recusa por falta de espaço',async()=>{
      await p.evaluate(()=>new Promise((resolve,reject)=>{
        const req=indexedDB.open('impresilk_inst',2);
        req.onupgradeneeded=()=>req.result.createObjectStore('os');
        req.onsuccess=()=>{
          const db=req.result,tx=db.transaction('os','readwrite');
          tx.objectStore('os').put([{autorLocal:'conteudo-privado-teste'},{}],'fila');
          tx.oncomplete=()=>{db.close();resolve()};
          tx.onabort=()=>reject(Error('sem base de teste'));
        };
        req.onerror=()=>reject(Error('sem acesso de teste'));
      }));
      estado.modo='normal';
      await botao(raiz,'Atualizar').click();
      await raiz.getByText('2 pendências',{exact:true}).waitFor();
      await aba('Salvamentos').click();
      await raiz.locator('summary.arm-grid').first().click();
      await raiz.getByText('Fila reserva do PCP no IndexedDB').waitFor();
      await conferir();
    });
    await caso('Negativa do servidor oculta os dados e permite tentar novamente',async()=>{
      estado.modo='negado';
      const chamadas=await p.evaluate(()=>window.contadorLocal);
      await botao(raiz,'Atualizar').click();
      await raiz.getByText(/acesso da Direção/).waitFor();
      assert.equal(await raiz.locator('.arm-cartao').count(),0);
      assert.equal(await p.evaluate(()=>window.contadorLocal),chamadas);
      await conferir();
      for(const modo of ['offline','incompleto','normal']){
        estado.modo=modo;
        await botao(raiz,'Tentar novamente').click();
        await (modo==='normal'?raiz.locator('.arm-cartao').first():raiz.locator('[role=alert]')).waitFor();
      }
      await conferir();
    });
  }finally{await ctx.close()}
}
async function negativa(perfil){
  const {ctx,p,abrir,estado,raiz,conferir}=await entrar(390,perfil,100);
  try{
    estado.modo='negado';
    await medir('Restringir área da Direção',perfil,390,async()=>{
      await abrir();
      if(perfil==='equipe'){
        await p.waitForURL(/minha-conta/);
        assert.equal(await p.getByText('Armazenamento e salvamentos',{exact:true}).count(),0);
        assert.deepEqual(estado.pedidos,[]);
      }else await raiz.getByText(/acesso da Direção/).waitFor();
      assert.equal(await p.evaluate(()=>window.contadorLocal),0);
      assert.equal(await raiz.locator('.arm-cartao').count(),0);
      await conferir();
    });
  }finally{await ctx.close()}
}
async function desempenho(larg,atraso){
  for(let i=0;i<5;i++){
    const {p,ctx,estado,raiz,abrir,conferir}=await entrar(larg,'direção',atraso);
    try{
      await medir('Medir abertura e troca de visão','direção',larg,async r=>{
        r.atraso=atraso;r.volta=i+1;
        const t=Date.now();await abrir();
        await raiz.locator('summary.arm-grid').first().waitFor();
        r.ms=Date.now()-t;
        const t1=Date.now();await raiz.locator('.arm-cartao').nth(2).click();
        await raiz.getByText('Histórico de uso',{exact:true}).waitFor();
        r.espaco=Date.now()-t1;
        r.consultas=estado.pedidos.length;
        assert.deepEqual(estado.pedidos,['armazenamento']);
        await conferir();
      });
    }finally{await ctx.close()}
    await pausa(125);
  }
}
try{
  if(!process.env.ARM_SO_TEMPO){
    await negativa('equipe');await negativa('revogado');
    for(const larg of [1440,390,820,360,320])await funcional(larg);
  }
  if(process.env.ARM_TEMPO)for(const larg of [1440,390,820])for(const atraso of [110,540])await desempenho(larg,atraso);
  assert.deepEqual(erros,[]);console.log(resultados.length+' cenários aprovados');
}catch(e){console.error(erros,resultados.at(-1));throw e}finally{await chrome.close()}
