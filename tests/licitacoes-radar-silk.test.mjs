import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {buildSync} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {consultarCompraPNCP, consultarResultadosPNCP, identificarPNCP, dataPNCP, lerCompraLocalPNCP, projetarItemPNCP} from '../src/lib/licitacoes-pncp.mjs';
import {prazoItemPesquisa,filtrarOportunidades} from '../src/lib/licitacoes-pesquisa.mjs';
import {montarParticipacao} from '../supabase/functions/_shared/licitacoes-participacao.mjs';
import {MUNICIPIOS,gerarRelatorio,validarDossiePublico} from '../supabase/functions/_shared/licitacoes-controle.mjs';
import {coletarPropostasPNCP,integrarColetaPublica} from '../scripts/licitacoes/coleta-publica.mjs';

const agora=()=>new Date('2031-02-01T12:00:00Z');
const pausar=async()=>{};
const cnpj='00000000000000';
const controle=n=>cnpj+'-1-'+String(n).padStart(6,'0')+'/2031';
const exemplo=n=>({numeroControlePNCP:controle(n),orgaoEntidade:{cnpj,razaoSocial:'Órgão de exemplo'},sequencialCompra:n,anoCompra:2031,
  unidadeOrgao:{municipioNome:MUNICIPIOS[0]},situacaoCompraId:1,objetoCompra:'Plotagem e fachadas',dataEncerramentoProposta:'2031-03-01T09:00:00'});
const compra=exemplo(1);
const chave=identificarPNCP(controle(1));
const item={numeroItem:1,descricao:'Faixas impressas',unidadeMedida:'m',quantidade:20,valorUnitarioEstimado:3.501,valorTotal:70.02};
const lista=(data,numeroPagina=1,totalPaginas=1,totalRegistros=data.length)=>Response.json({data,numeroPagina,totalPaginas,totalRegistros,paginasRestantes:totalPaginas-numeroPagina});
const ler=fetcher=>coletarPropostasPNCP({agora,pausar,tentativas:1,fetcher});
const json=v=>Response.json(v);

test('o corte considera o envio em Brasília e bloqueia exatamente no limite, sem usar a sessão',async()=>{
 const prazo='2031-02-04T13:00:00Z';
 const a={id:'a',item:'1',orgao:'Órgão exemplo',processo:'Exemplo',prazo,classificacao:'GO',oficialUrl:chave.url,datasEdital:{envioProposta:{dataHora:'2031-02-01T09:00:00-03:00'},sessaoPublica:{dataHora:prazo}}};
 const b={id:'b',prazo:'2031-02-05T13:00:00Z'};
 assert.equal(prazoItemPesquisa(a,agora().toISOString()).encerrado,true);
 assert.deepEqual(filtrarOportunidades([a,b],{},agora().toISOString()),[b,a]);
 const pesquisa={estado:'disponivel',id:'exemplo',origem:'relatorio_publico_licitacoes',somenteLeitura:true,hash:'a'.repeat(64),geradoEm:agora().toISOString(),oportunidades:[a]};
 const criar=()=>montarParticipacao(pesquisa,{relatorioId:'exemplo',itemId:'a'},{agora:agora()});
 await assert.rejects(criar,/já terminou/);
 a.datasEdital.envioProposta.dataHora='2031-02-01T10:00:00-03:00';
 assert.equal((await criar()).ficha.hora,'10:00');
 a.situacaoEdital={codigo:4};
 await assert.rejects(criar,/situação/);
});

test('página repetida, número divergente e 204 intermediário nunca completam a varredura',async()=>{
 for(const segunda of [()=>lista([compra],2,2,2),()=>lista([exemplo(2)],1,2,2),()=>new Response(null,{status:204})]) {
   const c=await ler(async url=>url.includes('pagina=1')?lista([compra],1,2,2):segunda());
   assert.equal(c.paginacaoCompleta,false);assert.deepEqual(c.paginas,[1]);assert.equal(c.registros.length,1);
 }
});

test('correspondência no objeto ou em item oculto vai à triagem, sem GO, sem duplicar na nova coleta',async()=>{
 const registros=[compra,{...exemplo(2),objetoCompra:'Serviços gráficos'},...([2,3,4,0].map(id=>({...exemplo(3+id),situacaoCompraId:id}))),
   {...exemplo(8),dataEncerramentoProposta:'2031-02-01T09:00:00'}, {...exemplo(9),objetoCompra:'Placa de vídeo'}];
 const c=await ler(async u=>u.includes('/itens?')?json(u.includes('pagina=1')?[item]:[]):lista(registros));
 assert.equal(c.amostra.consultados,1);assert.equal(c.amostra.pistas.length,1);assert.equal(c.amostra.parciais,0);
 const d=integrarColetaPublica(null,c,agora());
 validarDossiePublico(d);
 const r=gerarRelatorio(d);
 assert.equal(r.oportunidades.length,0);assert.equal(r.candidatosRetidos.length,2);
 assert.deepEqual(d.candidatos.map(a=>a.item),['','1']);
 assert.equal(d.candidatos[0].prazo,'2031-03-01T09:00:00-03:00');
 assert.equal(integrarColetaPublica(d,c,agora()).candidatos.length,2);
 assert.equal(d.recibos[0].itensExaminadosIntegralmente,false);
});

test('coleta não apaga nem atualiza manualmente candidato com origem verificada e marca cobertura inconsistente',async()=>{
 const c=await ler(async()=>lista([compra],1,1,3));
 const base={candidatos:[{id:'manual',oficialUrl:chave.url,exigencias:['Exemplo']}],recibos:[],fontes:[]};
 const d=integrarColetaPublica(base,c,agora());
 assert.deepEqual(d.candidatos,base.candidatos);assert.equal(d.recibos[0].paginacao.completa,false);
});

test('controle PNCP e URL fixa. Bloqueia hosts, credenciais, parâmetros, anos e sequenciais inválidos',async()=>{
 assert.deepEqual(identificarPNCP(chave.url),chave);
 assert.equal(dataPNCP('2031-03-01T09:00'),'2031-03-01T09:00:00-03:00');
 assert.equal(dataPNCP('2031-03-01T09:00:00Z'),'2031-03-01T09:00:00Z');
 assert.equal(dataPNCP('2031-02-29T09:00:00'),'');
 for(const id of [chave.url+'?destino=1',chave.url.replace('pncp.gov.br','pncp.gov.br.exemplo.org'),chave.url.replace('pncp.gov.br','x@pncp.gov.br'),controle(0),controle(1).replace('2031','1999')]){
   assert.equal(identificarPNCP(id),null);
   await assert.rejects(consultarCompraPNCP(id,{fetcher:()=>assert.fail('rede inesperada')}),/controle/);
 }
});

test('leitura sob demanda usa só a origem pública, pagina itens, valida anexos e não projeta atributos alheios',async()=>{
 const consultas=[];
 const anexo={statusAtivo:true,cnpj,anoCompra:2031,sequencialCompra:1,sequencialDocumento:2,titulo:'Errata fictícia',dataInclusao:'2031-01-31T08:00:00'};
 const dados=await consultarCompraPNCP(chave.url,{fetcher:async(u,o)=>{
   consultas.push(u);
   assert.equal(o.credentials,'omit');assert.equal(o.referrerPolicy,'no-referrer');assert.equal(o.redirect,'error');
   assert.equal(o.headers,undefined);assert.equal(new URL(u).origin,'https://pncp.gov.br');
   if(u===chave.detalhe)return json({...compra,extra:'nao-exibir'});
   if(u.endsWith('/arquivos'))return json([anexo,{...anexo,statusAtivo:false},{...anexo,cnpj:'invalido'}]);
   return json(u.includes('pagina=1')?[item]:[]);
 }});
 assert.equal(consultas.length,4);assert.equal(dados.itens.length,1);assert.equal(dados.arquivos.length,1);
 assert.ok(dados.arquivos[0].retificacao);assert.match(dados.arquivos[0].data,/-03:00$/);
 assert.equal(dados.avisos.length,1);assert.doesNotMatch(JSON.stringify(dados),/nao-exibir/);
 await assert.rejects(consultarCompraPNCP(chave.url,{fetcher:async()=>json(exemplo(4))}),/coincidir/);
});

test('repetição de itens e indisponibilidade dos anexos preservam o detalhe com avisos',async()=>{
 const dados=await consultarCompraPNCP(chave.url,{fetcher:async u=>u===chave.detalhe?json(compra):u.endsWith('/arquivos')?new Response(null,{status:503}):json([item])});
 assert.equal(dados.itens.length,1);assert.equal(dados.avisos.length,2);
 assert.match(dados.avisos[0],/repetido/);
});

test('tolerância do unitário, valores pequenos, total incompatível e orçamento sigiloso',()=>{
 assert.equal(projetarItemPNCP(item).referencia,70.02);
 assert.equal(projetarItemPNCP({...item,valorTotal:70.031}).conflito,false);
 const divergente=projetarItemPNCP({...item,valorTotal:75});
 assert.equal(divergente.conflito,true);assert.equal(divergente.referencia,null);
 assert.equal(projetarItemPNCP({...item,orcamentoSigiloso:true,valorTotal:0,valorUnitarioEstimado:0}).publicado,null);
 assert.equal(projetarItemPNCP({...item,valorUnitarioEstimado:0.0001,valorTotal:0.002}).referencia,0.002);
});

test('resultado avulso só do item solicitado, sem dados do fornecedor e sem soma automática',async()=>{
 const resposta=[{numeroItem:1,sequencialResultado:1,situacaoCompraItemResultadoNome:'Cancelado',nomeRazaoSocialFornecedor:'Privado'}];
 const dados=await consultarResultadosPNCP(chave.url,1,{fetcher:async()=>json(resposta)});
 assert.equal(dados[0].situacao,'Cancelado');assert.doesNotMatch(JSON.stringify(dados),/Privado/);
 await assert.rejects(consultarResultadosPNCP(chave.url,2,{fetcher:async()=>json(resposta)}),/divergente/);
});

test('JSON avulso só retorna campos públicos da compra, sem usar links ou código externos',()=>{
 const local=lerCompraLocalPNCP(JSON.stringify({...compra,objetoCompra:'<b>Painel</b>',token:'segredo-ficticio',url:'https://exemplo.test/'}));
 assert.ok(local.local);assert.equal(local.url,chave.url);assert.equal(local.objeto,'Painel');assert.doesNotMatch(JSON.stringify(local),/segredo-ficticio/);
 assert.throws(()=>lerCompraLocalPNCP('[]'),/controle/);
});

test('o radar separa suspensos com prazo futuro e retidos, sem simular cobertura ausente',()=>{
 const js=buildSync({entryPoints:[fileURLToPath(new URL('../src/components/licitacoes/RadarSilk.jsx',import.meta.url))],
  bundle:true,write:false,format:'cjs',platform:'node',external:['react','lucide-react'],loader:{'.css':'empty'},define:{'import.meta.env':'{}'}}).outputFiles[0].text;
 const modulo={exports:{}};
 new Function('require','module','exports',js)(createRequire(import.meta.url),modulo,modulo.exports);
 const render=pesquisa=>renderToStaticMarkup(React.createElement(modulo.exports.default,{pesquisa,agora:'2031-02-01T09:00'}));
 assert.match(render(null),/Sem relatório confirmado/);
 const a={id:'exemplo',orgao:'Órgão de teste',prazo:'2031-03-01T11:00:00-03:00',situacaoEdital:{nome:'Suspensa'},oficialUrl:chave.url};
 const tela=render({estado:'disponivel',oportunidades:[a],candidatosRetidos:[{...a,id:'pendente',situacaoEdital:null}]});
 assert.match(tela,/Fora da disputa · 1/);assert.match(tela,/Com prazo futuro · 0/);assert.match(tela,/Em triagem · 1/);
});
