// Teste sem rede externa, disparos reais ou credenciais. Usa Vite em modo review ou a prévia file://.
import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {pathToFileURL,fileURLToPath} from 'node:url';
const {chromium}=await import(process.env.NAV_PLAYWRIGHT_MODULE||'playwright');
const base=new URL(process.env.NAV_BASE_URL||'http://127.0.0.1:4296').origin;
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname));
const caminho=process.env.EMAIL_PREVIA_LOCAL;
const html=caminho&&pathToFileURL(caminho.startsWith('file:')?fileURLToPath(caminho):caminho).href;
const saida=process.env.NAV_SCREENSHOTS||'/tmp/central-comercial-navegacao';
await mkdir(saida,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.NAV_CHROME_EXECUTABLE||undefined});
const ctx=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce'});
const externas=[],erros=[];
ctx.on('weberror',e=>erros.push(e.error().message));
await ctx.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(html?url.href.split('#')[0]===html:url.origin===base)return r.continue();
  if(['data:','blob:'].includes(url.protocol))return r.continue();
  externas.push(url.origin);
  return r.abort();
});
const p=await ctx.newPage();
p.setDefaultTimeout(6000);
const botao=name=>p.getByRole('button',{name,exact:typeof name==='string'});
const link=name=>p.getByRole('link',{name,exact:true});
const abrir=(perfil='comercial-ana',rota='/comercial')=>p.goto(html?html+'#'+rota:base+'/revisao-local.html?perfil='+perfil+'#'+rota,{waitUntil:'networkidle'});
const largura=width=>p.setViewportSize({width,height:width>800?1060:879});
const capturar=async nome=>{
  await p.evaluate(()=>document.fonts.ready);
  await p.screenshot({path:saida+'/'+nome+'.png'});
};
async function verificarTela(){
  const falhas=await p.evaluate(()=>{
    const out=[];
    if(document.documentElement.scrollWidth>innerWidth)out.push('documento');
    for(const el of document.querySelectorAll('.atend-barra,.atend-canal,.com-rotina-topo,.com-tabs,.em-mail,.em-cab,.em-layout,.em-caixa,.em-nav,.em-metricas,.em-filtros,.em-leitor,.em-leitor-tools,.em-item,.em-config,.im-editor-raiz,.ime-linha,.ime-toolbar')){
      if(el.scrollWidth>el.clientWidth+1)out.push(el.className+' ('+el.scrollWidth+' > '+el.clientWidth+')');
    }
    const links=Array.from(document.querySelectorAll('.central-comercial__nav a'),a=>a.getBoundingClientRect());
    if(links.some((l,i)=>i>0&&(l.left<links[i-1].right||l.top!==links[0].top)))out.push('menu');
    return out;
  });
  assert.deepEqual(falhas,[],'largura '+p.viewportSize().width+' '+falhas.join(','));
}
const nav=p.locator('.em-nav');
const lista=p.locator('.em-caixa');
const item=name=>lista.getByRole('button',{name});
const primeira=item(/Marina Costa.*Medidas da fachada/);
const aplicar=nome=>p.locator('.em-filtros').getByLabel(nome,{exact:true}).check();
const para=p.getByLabel('Para',{exact:true});
const assunto=p.getByLabel('Assunto',{exact:true});
const mensagem=p.getByRole('textbox',{name:'Mensagem',exact:true});
async function pasta(nome){
  const alvo=nav.getByRole('button',{name:nome,exact:true});
  await nav.waitFor({state:'attached'});
  if(!await nav.isVisible())await botao('Mostrar ou recolher pastas').click();
  await alvo.click();
  await lista.locator('.em-listatitulo').getByText(nome,{exact:true}).filter({visible:true}).first().waitFor();
}
async function quantidade(mensagens,conversas=mensagens){
  // A mesma conversa pode reunir várias mensagens de um contato.
  const rotulo=mensagens===1?'1 mensagem':mensagens+' mensagens';
  await lista.locator('.em-paginacao span').filter({hasText:rotulo+' · Página 1'}).waitFor();
  assert.equal(await lista.locator('.em-item').count(),conversas);
}
async function simular(){
  await botao('Revisar envio').click();
  await botao('Simular envio').click();
  await p.getByText('Simulação concluída. A mensagem está em Enviados.',{exact:true}).waitFor();
}
try{
  await largura(1500);await abrir();
  assert.equal(await link('WhatsApp Web').getAttribute('href'),'https://web.whatsapp.com/');
  assert.equal(await link('WhatsApp Web').getAttribute('target'),'_blank');
  assert.equal(await p.locator('a[href*="webmail"],a[href^="mailto:"],.atend input').count(),0);
  const menu=p.locator('.com-tools-drawer summary');
  await menu.click();await menu.press('Escape');
  assert.equal(await p.locator('.com-tools-drawer[open]').count(),0);
  await menu.click();await p.locator('.atend-marca').click();
  assert.equal(await p.locator('.com-tools-drawer[open]').count(),0);
  const busca=p.getByRole('searchbox',{name:'Buscar cliente na fila'});
  await busca.fill('atelie');await p.getByText('Ateliê Raízes · exemplo',{exact:true}).first().waitFor();
  await busca.fill('ausente_xyz');await p.getByText('Limpar busca',{exact:true}).first().click();
  assert.equal(await busca.inputValue(),'');
  await busca.fill('cafe');await botao('Ver contato').first().click();
  await botao('Escrever e-mail').click();
  await para.waitFor();
  assert.equal(await para.inputValue(),'contato@example.com');
  assert.ok(!p.url().includes('example.com'));
  assert.equal(ctx.pages().length,1);
  await assunto.fill('Salvo durante a consulta');
  await link('Visão geral').click();await link('Meu e-mail').click();
  assert.equal(await assunto.inputValue(),'Salvo durante a consulta');
  p.once('dialog',d=>d.accept());
  await botao('Descartar').click();
  console.log('OK: ficha autorizada abre editor interno, preserva rascunho na Central, sem mailto e sem outra aba.');
  await primeira.waitFor();
  await quantidade(7);
  for(const width of [320,375,390,768,1024,1101,1280,1500]){
    await largura(width);await verificarTela();
    if(width===390||width===1500)await capturar('entrada-'+width);
  }
  const filtro=p.getByRole('searchbox',{name:'Buscar em todas as pastas'});
  await filtro.fill('aprovacao');await filtro.press('Enter');
  await item(/Rafael Nunes.*Aprovação da arte/).waitFor();await quantidade(1);
  await lista.getByRole('button',{name:'Limpar busca'}).click();await quantidade(7);
  await botao('Não lidas').click();await quantidade(3);
  assert.equal(await lista.locator('.em-linha.nova').count(),3);
  await pasta('Entrada');await quantidade(7);
  await botao('Filtros da busca').click();
  await aplicar('Com anexo');await aplicar('Não lidas');
  await botao('Aplicar').click();await quantidade(1);await primeira.waitFor();
  await lista.getByRole('button',{name:'Limpar busca'}).click();await quantidade(7);
  await botao('Filtros da busca').click();
  const datas=p.locator('.em-filtros');
  await datas.getByLabel('De',{exact:true}).fill('2026-12-14');
  await datas.getByLabel('Até',{exact:true}).fill('2026-12-13');
  await botao('Aplicar').click();await p.getByText('Confira o período da busca.',{exact:true}).waitFor();
  await botao('Fechar aviso de e-mail').click();await datas.getByRole('button',{name:'Limpar'}).click();
  await pasta('Favoritos');await quantidade(2);await primeira.waitFor();
  await pasta('Anexos');await quantidade(1);await primeira.waitFor();
  await pasta('Propagandas');await item(/Novidades em vinil/).waitFor();
  await pasta('Notificações');await item(/Lembrete de reunião/).waitFor();
  await pasta('Arquivados');await item(/Entrega concluída/).waitFor();
  await pasta('Aguardando retorno');await item(/Medidas da fachada/).waitFor();
  console.log('OK: busca global sem acentos, filtros combinados, oito larguras e pastas inteligentes.');

  await largura(375);
  await nav.waitFor({state:'hidden'});
  await botao('Mostrar ou recolher pastas').click();await nav.waitFor();
  await verificarTela();await capturar('pastas-375');
  await pasta('Spam');await nav.waitFor({state:'hidden'});await verificarTela();
  const desconhecida=item(/Aviso recebido de origem desconhecida/);
  await desconhecida.click();await botao('Não é spam').waitFor();
  await verificarTela();await capturar('spam-375');
  assert.equal(await botao('Responder').count(),0);
  await botao('Não é spam').click();await quantidade(0);
  await pasta('Entrada');await quantidade(8);await desconhecida.waitFor();
  await desconhecida.click();await botao('Mover para a lixeira').click();await quantidade(7);
  await pasta('Lixeira');await desconhecida.click();
  await botao('Restaurar').click();
  await desconhecida.waitFor({state:'detached'});
  await pasta('Entrada');await quantidade(8);await desconhecida.waitFor();
  await primeira.click();await botao('Responder').waitFor();
  await botao('Voltar à lista').click();await primeira.waitFor();
  console.log('OK: navegação móvel, saída de Spam, Lixeira, restauração e retorno à lista.');

  await largura(1500);
  await botao('Tela cheia').click();await botao('Sair da tela cheia').waitFor();
  await p.keyboard.press('Escape');await botao('Tela cheia').waitFor();
  await botao('Nova pasta').click();
  await p.getByLabel('Nome da pasta',{exact:true}).fill('Visitas');
  await botao('Criar pasta').click();await quantidade(0);
  await botao('Configurações do e-mail').click();
  await p.getByLabel('Cargo',{exact:true}).fill('Consultora de vendas');
  await p.locator('.em-amostra').getByText(/Consultora de vendas/).waitFor();
  await botao('Filtros e regras').click();
  await p.locator('.em-regra').filter({hasText:'alertas@exemplo.invalid'}).getByText('→ Entrada',{exact:true}).waitFor();
  await p.getByLabel('Condição').selectOption('email');
  await p.getByLabel('Valor da regra').fill('pedro@galeriaoliva.example');
  await p.getByLabel('Destino da regra').selectOption({label:'Visitas'});
  await botao('Adicionar regra').click();await verificarTela();await capturar('regras');
  await botao('Salvar alterações').click();
  await p.getByText('Preferências salvas.',{exact:true}).waitFor();
  await pasta('Entrada');await quantidade(7);
  assert.equal(await item(/Prazo para os adesivos de vitrine/).count(),0);
  await pasta('Visitas');await item(/Prazo para os adesivos de vitrine/).waitFor();
  await pasta('Entrada');await desconhecida.click();
  await botao('Mover ou filtrar').click();
  await p.getByLabel('Mover para',{exact:true}).selectOption({label:'Visitas'});
  await botao('Mover').click();await quantidade(6);
  await pasta('Visitas');await quantidade(2);await desconhecida.click();
  await botao('Mover para a lixeira').click();await quantidade(1);
  await pasta('Lixeira');await desconhecida.click();await botao('Restaurar').click();
  await desconhecida.waitFor({state:'detached'});
  await pasta('Visitas');await quantidade(2);await desconhecida.waitFor();
  await pasta('Entrada');await primeira.waitFor();
  console.log('OK: nova pasta, regra automática por remetente e exceção de Spam.');

  await primeira.click();
  await botao('Responder').waitFor();await verificarTela();await capturar('leitura');
  const arquivo=p.waitForEvent('download');
  await botao('medidas.txt').click();assert.equal((await arquivo).suggestedFilename(),'medidas.txt');
  await largura(375);await verificarTela();
  await botao('Responder').click();await verificarTela();
  assert.equal(await para.inputValue(),'marina@estudioarco.example');
  assert.equal(await assunto.inputValue(),'Re: Medidas da fachada');
  await mensagem.fill('Retorno fictício com orçamento em anexo.');
  await p.getByLabel('Anexar arquivos').setInputFiles({name:'proposta.txt',mimeType:'text/plain',buffer:Buffer.from('Teste')});
  await botao('Remover proposta.txt').waitFor();
  await botao('Minimizar rascunho').click();await botao('Retomar rascunho').waitFor();
  await pasta('Rascunhos');await item(/Re: Medidas da fachada/).waitFor();
  await botao('Retomar rascunho').click();await botao('Remover proposta.txt').waitFor();
  await largura(1500);await capturar('resposta');
  await botao('Revisar envio').click();await botao('Voltar à edição').click();
  await simular();
  await item(/Re: Medidas da fachada/).waitFor();
  await quantidade(3,2);
  await item(/Re: Medidas da fachada/).click();
  const proposta=p.waitForEvent('download');
  await botao('proposta.txt').click();
  const arquivoEnviado=await proposta;
  assert.equal(await readFile(await arquivoEnviado.path(),'utf8'),'Teste');
  await botao('Voltar à lista').click();
  await botao('Novo e-mail').click();
  await para.fill('contato@example.org');
  await assunto.fill('Pedido fictício');
  await mensagem.fill('Teste só na simulação.');
  await simular();
  await item(/Pedido fictício/).waitFor();await quantidade(4,3);
  await item(/Pedido fictício/).click();
  await p.locator('.em-texto').filter({hasText:'Consultora de vendas'}).waitFor();
  assert.equal(ctx.pages().length,1);
  assert.equal(await p.evaluate(()=>[localStorage,sessionStorage].some(s=>Object.values(s).join(' ').includes('Pedido fictício'))),false);
  console.log('OK: resposta, rascunho, anexo íntegro, assinatura, agrupamento e composição sem outra aba.');
  if(!html){
    await abrir('comercial-beatriz','/comercial/email');
    await p.locator('.em-titulo').getByText('beatriz@impresilk.example').waitFor();
    await pasta('Enviados');await quantidade(2);
    assert.equal(await item(/Pedido fictício/).count(),0);
    assert.equal(await nav.getByText('Visitas',{exact:true}).count(),0);
    await abrir('comercial-ana','/comercial/email');
    await p.locator('.em-titulo').getByText('ana@impresilk.example').waitFor();
    await pasta('Visitas');await item(/Prazo para os adesivos de vitrine/).waitFor();
    await pasta('Enviados');await item(/Pedido fictício/).waitFor();
    console.log('OK: caixas de vendedores separadas e alterações mantidas ao reabrir a prévia.');
    await abrir('central-bancos','/comercial/email');
    await p.getByText('Acesso não liberado',{exact:true}).waitFor();
    assert.equal(await p.locator('.atend,.em-mail').count(),0);
    console.log('OK: rota direta bloqueada para perfil sem Comercial.');
  }
  assert.deepEqual(erros,[]);assert.deepEqual(externas,[]);
  console.log('OK: sem erro de JavaScript ou requisição fora da simulação.');
}catch(e){
  console.error('Estado da simulação:',(await p.locator('body').innerText()).slice(-800));
  await capturar('atendimento-falha');
  throw e;
}finally{await browser.close();}
