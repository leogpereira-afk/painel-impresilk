import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {ENDERECO_DIRETO} from '../src/lib/sistemas.js';

const require=createRequire(import.meta.url);
const {build}=createRequire(require.resolve('vite'))('esbuild');
const SRC=fileURLToPath(new URL('../src/',import.meta.url));
const paginas=['Comercial','CobrancasComercial','PcpComercial','Compromissos','Bancos','GlossarioComercial','ContasAtrasadas','FerramentaBrief','DashboardComercial'];
let tela;
async function renderizar(permissoes,caminho){
  if(!tela){
    const saida=await build({
      stdin:{contents:`
        import React from 'react';
        import {renderToReadableStream} from 'react-dom/server.browser';
        import {MemoryRouter} from 'react-router-dom';
        import Central from './pages/CentralComercial.jsx';
        export async function renderizar(permissoes,caminho){
          const stream=await renderToReadableStream(React.createElement(MemoryRouter,{initialEntries:[caminho]},React.createElement(Central,{sessao:{usuario:'teste',master:false,permissoes}})));
          await stream.allReady;
          return new Response(stream).text();
        }
      `,resolveDir:SRC,loader:'jsx',sourcefile:'central-comercial-test.jsx'},
      bundle:true,format:'esm',platform:'neutral',write:false,logLevel:'silent',jsx:'automatic',
      mainFields:['module','main'],conditions:['browser','import','default'],loader:{'.css':'empty','.webp':'dataurl','.png':'dataurl'},
      define:{'import.meta.env':'{"MODE":"test"}','process.env.NODE_ENV':'"production"'},
      plugins:[{name:'conteudos-ficticios-sem-api',setup(b){
        b.onLoad({filter:/\/pages\/[^/]+\.jsx$/},args=>{
          const nome=args.path.split('/').at(-1).replace('.jsx','');
          if(!paginas.includes(nome))return;
          return {contents:`export default function Tela(){return <div data-tela="${nome}">Conteúdo completo de ${nome}</div>}`,loader:'jsx'};
        });
      }}],
    });
    tela=await import('data:text/javascript;base64,'+Buffer.from(saida.outputFiles[0].text).toString('base64'));
  }
  return tela.renderizar(permissoes,caminho);
}
const links=html=>[...html.matchAll(/<a[^>]*href="([^"]+)"/g)].map(m=>m[1]);

test('conta somente Bancos abre tela completa sem obter acesso a vendas ou Dashboard',async()=>{
  const html=await renderizar(['bancos'],'/comercial/bancos');
  assert.deepEqual(links(html),['/comercial/bancos','/comercial/brief']);
  assert.match(html,/data-tela="Bancos"/);
  assert.doesNotMatch(html,/data-tela="Comercial"|data-tela="DashboardComercial"/);
  assert.match(html,/aria-current="page"/);
});

test('acesso direto a Dashboard, cobranças ou e-mail comercial sem permissão não monta a página',async()=>{
  for(const path of ['/comercial/dashboard','/comercial/contas-atrasadas','/comercial/email']){
    const html=await renderizar(['bancos'],path);
    assert.match(html,/Acesso não liberado/);
    assert.doesNotMatch(html,/data-tela=/);
  }
});

test('navegação completa conserva ordem e só monta a ferramenta selecionada',async()=>{
  const html=await renderizar(['*'],'/comercial/dashboard?aba=produtos&ano=2026');
  assert.deepEqual(links(html),['/comercial/cobrancas','/comercial/pcp','https://web.whatsapp.com/','/comercial/email','/comercial','/comercial/compromissos','/comercial/bancos','/comercial/glossario','/comercial/contas-atrasadas','/comercial/brief',`${ENDERECO_DIRETO.compras}#/acompanhamento`,'/comercial/dashboard?aba=produtos&amp;ano=2026']);
  assert.deepEqual([...html.matchAll(/data-tela="([^"]+)"/g)].map(m=>m[1]),['DashboardComercial']);
});

test('PCP abre só com acesso comercial, independente de cobrança e sem duplicação na barra de seções',async()=>{
  for(const permissoes of [['orcamentos'],['*']]){
    const html=await renderizar(permissoes,'/comercial/pcp/');
    assert.deepEqual([...html.matchAll(/data-tela="([^"]+)"/g)].map(m=>m[1]),['PcpComercial']);
    assert.equal(links(html).filter(l=>l==='/comercial/pcp').length,1);
    assert.match(html,/atend-pcp[^>]+aria-current="page".*Mapas Mentais/s);
    if(permissoes[0]==='orcamentos')assert.ok(!links(html).includes('/comercial/cobrancas'));
  }
  const negada=await renderizar(['bancos','contas-atrasadas'],'/comercial/pcp');
  assert.match(negada,/Acesso não liberado/);
  assert.doesNotMatch(negada,/data-tela=|atend-pcp/);
});

test('Comercial abre diretamente o acompanhamento em nova aba sem copiar seus filtros',async()=>{
  const html=await renderizar(['orcamentos'],'/comercial?aba=clientes&de=2026-11-01');
  const link=html.match(/<a\b[^>]*class="central-comercial__link central-comercial__link--compras"[^>]*>/)?.[0];
  assert.ok(link,'o perfil comercial precisa do atalho de acompanhamento');
  assert.ok(link.includes(`href="${ENDERECO_DIRETO.compras}#/acompanhamento"`));
  assert.match(link,/target="_blank"/);
  assert.match(link,/rel="noopener noreferrer"/);
  assert.doesNotMatch(link,/aria-current=|\?aba=|\?de=/);
  assert.match(html,/Acompanhamento de compras/);
  assert.match(html,/data-tela="Comercial"/);
});

test('Compromissos usa tela completa e permissão própria, sem abrir dados comerciais',async()=>{
  const html=await renderizar(['compromissos'],'/comercial/compromissos');
  assert.deepEqual(links(html),['/comercial/compromissos','/comercial/brief']);
  assert.deepEqual([...html.matchAll(/data-tela="([^"]+)"/g)].map(m=>m[1]),['Compromissos']);
  const negada=await renderizar(['orcamentos'],'/comercial/compromissos');
  assert.match(negada,/Acesso não liberado/);
  assert.doesNotMatch(negada,/data-tela=/);
});

test('Brief permanece acessível pela autenticação própria sem montar outra ferramenta',async()=>{
  const html=await renderizar([],'/comercial/brief');
  assert.deepEqual(links(html),['/comercial/brief']);
  assert.match(html,/data-tela="FerramentaBrief"/);
});

test('rota desconhecida não abre outra ferramenta silenciosamente',async()=>{
  const html=await renderizar(['*'],'/comercial/inexistente');
  assert.match(html,/Área não encontrada/);
  assert.doesNotMatch(html,/data-tela=/);
});

test('cobranças e não faturados exige as carteiras já liberadas e aparece só no cabeçalho',async()=>{
  for (const p of [['orcamentos'],['orcamentos','contas-atrasadas'],['orcamentos','permutas'],['contas-atrasadas','campanhas']]) {
    const html=await renderizar(p,'/comercial/cobrancas');
    assert.match(html,/Acesso não liberado/);
    assert.doesNotMatch(html,/data-tela=|href="\/comercial\/cobrancas"/);
  }
  for (const vendas of ['campanhas','permutas','produtos']) {
    const html=await renderizar(['orcamentos','contas-atrasadas',vendas],'/comercial/cobrancas');
    assert.match(html,/data-tela="CobrancasComercial"/);
    assert.equal(links(html).filter(l=>l==='/comercial/cobrancas').length,1);
    assert.match(html,/atend-cobrancas[^>]+aria-current="page".*Mapas Mentais/s);
  }
});
