import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import {buildSync} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {fichasComandoDemo} from '../src/review/licitacoes-comando.mjs';
import {montarCarteira,indicadores} from '../src/lib/licitacoes-comando.mjs';
import {
  compararPrecosSilk,mercadoSilk,evidenciaResultado,precoHistorico,diferencaOferta,orientarSilk,MAPA_UF,
} from '../src/lib/licitacoes-inteligencia.mjs';

const hoje='2030-01-03', agora=hoje+'T16:00';
function demo() {
  const lista=fichasComandoDemo(new Date('2030-01-04T02:15:00Z'));
  return montarCarteira(lista,{agora});
}

test('prévia usa Brasília e conserva etapa, conflito de agendas e exemplo de execução parcial',()=>{
  const linhas=demo();
  assert.equal(linhas.length,11);
  const [primeira]=linhas;
  assert.equal(primeira.item.nome,'Banners para o festival de inverno');
  assert.equal(primeira.comando.propostaEm,'2030-01-05T09:00');
  assert.equal(primeira.referencia,25560);
  assert.equal(primeira.preco.viavel,true);
  assert.ok(primeira.pendencias.some(p=>p.includes('outra sala')||p.includes('Outra sala')));
  assert.equal(linhas[4].financeiro.vencido,2000);
  assert.equal(linhas[4].financeiro.aFaturar,1020);
  assert.equal(linhas[4].financeiro.parado,3020);
  assert.equal(linhas[9].ganha,true);
  assert.equal(linhas[9].decidida,false);
});

test('cenário optativo em location.search, todas as fichas aceitam alteração e o cenário anterior continua isolado',async t=>{
  const anterior=globalThis.location;
  t.after(()=>{ if (anterior===undefined) delete globalThis.location; else globalThis.location=anterior; });
  const sessao={perms:['licitacoes']};
  globalThis.location={search:'?cenario=licitacoes-comando'};
  const comandos=await import('../src/review/licitacoes-agenda.mjs?previa-nova');
  assert.deepEqual(comandos.listarLicitacoesDemo({perms:[]}),[]);
  const fichas=comandos.listarLicitacoesDemo(sessao);
  assert.equal(fichas.length,11);
  for(const ficha of fichas) {
    const {id,tipo,nome,status,acompanhamento,comando}=ficha;
    const res=await comandos.salvarLicitacaoDemo({
      action:'salvar',versao:'',item:{id,tipo,nome,status,responsavel:'Núcleo de testes',acompanhamento,comando},
    },sessao);
    const corpo=await res.json();
    assert.equal(res.status,200,corpo.erro);
    assert.equal(corpo.item.responsavel,'Núcleo de testes');
  }
  globalThis.location.search='?cenario=licitacoes-workspace';
  const antiga=await import('../src/review/licitacoes-agenda.mjs?previa-antiga');
  assert.equal(antiga.listarLicitacoesDemo(sessao).length,5);
  assert.equal(antiga.listarLicitacoesDemo(sessao)[0].id,'demo-trabalho-1');
  globalThis.location={search:'',hash:'#/?cenario=licitacoes-comando'};
  const hash=await import('../src/review/licitacoes-agenda.mjs?previa-hash');
  assert.equal(hash.listarLicitacoesDemo(sessao).length,0);
});

test('taxa só sobre provas homologadas, compatível com indicadores. Ausência de base conserva taxa nula',()=>{
  const linhas=demo();
  const m=mercadoSilk(linhas,hoje);
  assert.equal(m.n,5);
  assert.equal(m.credenciamentos,1);
  assert.equal(m.ganhas,2);
  assert.equal(m.taxa,40);
  assert.equal(m.taxa,indicadores(linhas).taxa);
  assert.equal(m.pendentes.length,1);
  assert.equal(mercadoSilk([],hoje).taxa,null);
  const origem=linhas[5];
  for(const extra of [{duplicada:true},{decidida:false},{ganha:true},{etapa:'suspensa'},{etapa:'revogada'}]) {
    assert.ok(evidenciaResultado({...origem,...extra},hoje));
  }
  for(const extra of [{resultadoEm:'2030-01-04'},{resultadoEm:'2029-02-29'},{fonteResultado:'javascript:void(0)'},
    {fonteResultado:'https://localhost/'},{situacaoResultado:'anulado'},{situacaoResultado:'preliminar'},{natureza:'credenciamento'}]) {
    assert.ok(evidenciaResultado({...origem,comando:{...origem.comando,...extra}},hoje));
  }
});

test('Pareto normaliza apenas grafia, revela faltas e separa concorrentes sem identificador',()=>{
  const linhas=demo();
  linhas[7].comando.motivoPerda=' PRECO. ';
  const m=mercadoSilk(linhas,hoje);
  assert.deepEqual(m.pareto.map(g=>[g.id,g.n]),[['preco',2],['atestado',1]]);
  assert.equal(m.pareto[1].acumulado,100);
  linhas[5].comando.motivoPerda='';
  linhas[6].comando.vencedor=linhas[5].comando.vencedor;
  linhas[7].comando.vencedor='';
  const faltas=mercadoSilk(linhas,hoje);
  assert.equal(faltas.semMotivo,1);
  assert.equal(faltas.comMotivo,2);
  assert.equal(faltas.vencedores.length,2);
  assert.ok(faltas.vencedores.every(g=>!Object.hasOwn(g,'taxa')));
  assert.equal(faltas.semVencedor,1);
  assert.equal(faltas.pareto[0].percentual,50);
  // Rótulos sintéticos, apenas para provar a chave da agregação sem usar dado de empresa.
  linhas[5].comando.cnpjVencedor='FICTICIO-A';
  linhas[6].comando.cnpjVencedor='FICTICIOA';
  assert.equal(mercadoSilk(linhas,hoje).vencedores[0].n,2);
});

test('mesma especificação e destino, outro processo, peso igual, corte temporal e preços de quatro casas',()=>{
  const linhas=demo();
  const [alvo]=linhas;
  const r=compararPrecosSilk(alvo,linhas,hoje);
  assert.equal(r.n,3);
  assert.equal(r.mediana,85);
  assert.deepEqual([r.min,r.max],[82.35,87.4]);
  assert.equal(r.piso,70.78);
  assert.ok(r.diferencaPiso<0);
  assert.equal(compararPrecosSilk(alvo,linhas,hoje,42).n,2);
  assert.equal(compararPrecosSilk(linhas[6],linhas,hoje).n,1);
  assert.equal(compararPrecosSilk(alvo,[alvo],hoje).mediana,null);
  const equivalente=linhas[5];
  equivalente.comando.precoVencedor=.0001;
  equivalente.comando.valorVencedor=.02;
  equivalente.comando.precoOfertado=null;
  assert.equal(compararPrecosSilk(alvo,[equivalente],hoje).mediana,.0001);
  assert.equal(precoHistorico(equivalente,hoje),.0001);
  assert.equal(diferencaOferta(equivalente,hoje),null);
  equivalente.chaveProcesso=alvo.chaveProcesso;
  assert.equal(compararPrecosSilk(alvo,[equivalente],hoje).n,0);
});

test('sem converter lote, preço sigiloso ou diferença de escopo em preço comparável',()=>{
  const linhas=demo(),alvo=linhas[0],h=linhas[5];
  for(const patch of [{criterio:'lote'},{criterio:'global'},{loteCompleto:'sim'},{criterio:'desconto'},
    {precoVencedor:0},{valorVencedor:1000},{precoVencedor:null},{precoVencedor:'80'},{produto:'Adesivo'},{preco:{unidade:'un'}},
    {material:'Tecido'},{espessura:''},{instalacao:''},{quantidade:10},{acabamento:'Ilhós'},{instalacao:'sim'},
    {uf:'RJ'},{uf:''},{municipio:'Outro destino'},{item:'',codigoItem:''},{resultadoEm:''},{fonteResultado:''}]) {
    const outro={...h,comando:{...h.comando,...patch}};
    const r=compararPrecosSilk(alvo,[outro],hoje);
    assert.equal(r.n,0,JSON.stringify(patch));
    assert.equal(r.mediana,null);
    assert.equal(r.excluidos.length,1);
  }
  assert.match(compararPrecosSilk(linhas[10],linhas,hoje).erro,/unitária/);
  assert.match(compararPrecosSilk(linhas[2],linhas,hoje).erro,/Credenciamento/);
  assert.ok(diferencaOferta(linhas[6],hoje)<0);
});

test('o território usa município de execução, não a sede. Distância zero difere de distância desconhecida',()=>{
  const linhas=demo().slice(4,7);
  linhas[0].comando.municipio='VÍLA-SAFIRA';
  linhas[1].comando.distanciaKm=0;
  linhas[2].comando.uf='';
  linhas[2].comando.distanciaKm=null;
  const m=mercadoSilk(linhas,hoje);
  assert.equal(m.destinos.length,2);
  assert.equal(m.destinos[0].n,2);
  assert.equal(m.destinos[0].kmMin,0);
  assert.equal(m.destinos[1].kmMin,null);
  assert.equal(m.destinos[1].uf,'');
  assert.equal(new Set(MAPA_UF.map(([sigla])=>sigla)).size,27);
  assert.equal(new Set(MAPA_UF.map(([,x,y])=>x+','+y)).size,27);
});

test('Silk indica ação com evidência sem liberar operação ou sugerir preço a partir de vitória alheia',()=>{
  const linhas=demo();
  const antes=structuredClone(linhas);
  const fila=orientarSilk(linhas,hoje);
  assert.deepEqual(linhas,antes);
  assert.equal(fila.length,linhas.length);
  assert.equal(fila[0].linha.prioridade,'Urgente');
  const ler=i=>fila.find(s=>s.linha===linhas[i]);
  assert.equal(ler(1).grupo,'Bloqueios');
  assert.match(ler(2).evidencia,/não garante ordem/);
  assert.match(ler(4).evidencia,/2\.000/);
  assert.match(ler(6).evidencia,/abaixo/);
  assert.equal(ler(9).grupo,'Conferir');
  assert.ok(fila.every(s=>s.evidencia&&s.acao));
  const suspensa={...linhas[1],etapa:'suspensa',comando:{portalUrl:'javascript:alert(1)'}};
  assert.equal(orientarSilk([suspensa],hoje)[0].url,null);
});

const carregar=createRequire(import.meta.url);
function renderizar(nome,linhas,aba='historico',todas=linhas) {
  const bundle=buildSync({
    entryPoints:['src/components/licitacoes/'+nome+'.jsx'],bundle:true,packages:'external',platform:'node',
    format:'cjs',write:false,jsx:'automatic',loader:{'.css':'empty','.webp':'empty'},
  });
  const modulo={exports:{}};
  const hooks={...React,useState:v=>React.useState(v==='historico'?aba:v)};
  runInNewContext(bundle.outputFiles[0].text,{module:modulo,require:n=>n==='react'?hooks:carregar(n),URL,URLSearchParams,Intl});
  return renderToStaticMarkup(React.createElement(modulo.exports.default,{linhas,todas,hoje,aoAbrir:()=>assert.fail('Edição automática')}));
}

test('prévia das duas telas e três seções, sem acionar rede nem mostrar fichas fora do filtro',()=>{
  const linhas=demo();
  const historico=renderizar('MercadoSilk',linhas);
  assert.match(historico,/Pareto das perdas/);
  assert.match(historico,/40%/);
  assert.match(historico,/rel="noopener noreferrer"/);
  assert.match(renderizar('MercadoSilk',linhas,'precos'),/85,00/);
  assert.match(renderizar('MercadoSilk',linhas,'mapa'),/Municípios de execução/);
  assert.match(renderizar('MercadoSilk',[]),/Sem resultados comprovados/);
  const silk=renderizar('AssistenteSilk',[linhas[0]],'historico',linhas);
  assert.match(silk,/Base da sugestão/);
  assert.doesNotMatch(silk,/Lagoa das Andorinhas|Abrir sala/);
});
