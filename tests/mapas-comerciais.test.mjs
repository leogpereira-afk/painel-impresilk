import test from 'node:test';
import assert from 'node:assert/strict';
import {buscar,carregarEdicao,pontuar,lerPosicao,guardarPosicao} from '../src/components/comercial/mapas/modelo.js';
const url='https://drive.google.com/file/d/ficticio/view';
function exemplo(){
 const ramo={nome:'Visita',figura:1,itens:['Medidas e fotos'],destino:'guia'};
 const mapa={etapa:'01',titulo:'Medição',rotulo:'Medir',tema:'Campo',resumo:'Visita',dica:'Anote',figura:1,ramos:Array(6).fill(ramo),atalhos:[{nome:'Centro',destino:1}]};
 return {edicao:'exemplo',versao:1,links:{guia:url,home:url,pop:url,et01:url,pop01:url},mapas:[mapa,mapa],questoes:[{pergunta:'Qual?',opcoes:['Um','Dois','Três'],correta:1,explicacao:'Texto',mapa:2}]};
}
test('aceita o roteiro completo e localiza uma etapa por número, detalhe ou texto sem acento',()=>{
 const base=exemplo(),roteiro=carregarEdicao(base);
 assert.deepEqual(roteiro,base);
 for(const termo of ['medicao','01','foto','centro','CAMPO']) assert.equal(buscar(roteiro.mapas[0],termo),true);
 assert.equal(buscar(roteiro.mapas[1],'estoque'),false);
});
test('rejeita documentos externos, destinos incompletos, mapas inválidos e questões sem gabarito',()=>{
 for(const invalido of [d=>d.links.guia='https://drive.google.com.evil.test/arquivo',d=>d.links.home='javascript:alert(1)',d=>delete d.links.pop01,d=>d.mapas[1].ramos[0].destino=0,d=>d.mapas[0].atalhos[0].destino=3,d=>d.mapas[1].ramos[1].destino='constructor',d=>d.questoes[0].correta=3,d=>d.questoes[0].mapa=4,d=>d.versao=2]){
  const ed=exemplo();invalido(ed);assert.throws(()=>carregarEdicao(ed));
 }
});
test('corrige perguntas sem contar alternativas ainda não marcadas',()=>{
 const q=exemplo().questoes[0],qs=[q,{...q,correta:0}];
 assert.equal(pontuar(qs,[]),0);assert.equal(pontuar(qs,[1,2]),1);assert.equal(pontuar(qs,[1,0]),2);
});
test('lembra a página por usuário e versão e funciona com armazenamento bloqueado',()=>{
 const m=new Map(),s={getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v)},d=exemplo();
 guardarPosicao(d,'ana',2,s);
 assert.equal(lerPosicao(d,'ana',s),2);assert.equal(lerPosicao(d,'bia',s),1);
 assert.equal(lerPosicao({...d,edicao:'nova'},'ana',s),1);
 assert.equal(lerPosicao({...d,mapas:[d.mapas[0]]},'ana',s),1);
 assert.equal(lerPosicao(d,'ana',null),1);guardarPosicao(d,'ana',2,null);
});
test('o leitor só aceita procedimentos completos para as etapas da edição',()=>{
 const ed=exemplo();
 ed.procedimentos={'01':{titulo:'Procedimento',intro:'',como:'Como fazer',passos:['Medir'],caso:'Dúvida',resposta:'Rever',conferir:['Verificar medidas'],pratica:'Exercício'}};
 assert.equal(carregarEdicao(ed),ed);
 ed.procedimentos['01'].conferir=[];
 assert.throws(()=>carregarEdicao(ed));
 delete ed.procedimentos['01'];
 assert.throws(()=>carregarEdicao(ed));
});
