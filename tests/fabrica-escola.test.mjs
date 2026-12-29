import {test} from 'node:test';
import assert from 'node:assert/strict';
import {atenderTrilha,canalDoSimulado,destinoEscola,guiasDaEscola} from '../src/lib/fabrica-escola.mjs';

const id = 'maq-'+'a'.repeat(64);
const tipo = 'impresilk:escola:trilha';
const ler = {tipo,acao:'ler'};
const gravar = valor=>({tipo,acao:'gravar',valor:JSON.stringify(valor)});
const curso = {etapa:3,lidas:[0,1,2],pratica:false};
const dados = {ultima:id,cursos:{[id]:curso,'jor-exemplo':curso,etica:curso}};
const banco = () => {
  const mapa = new Map();
  return {setItem:(k,v)=>mapa.set(k,v), getItem:k=>mapa.get(k)??null};
};
test('Escola só abre as rotas pessoais de leitura aprovadas',()=>{
  const base='https://leogpereira-afk.github.io/pops-fabricacao/#/';
  for (const [destino,chave,rota] of [
    ['trilha',undefined,''],['catalogo',undefined,'catalogo'],['avaliacoes',undefined,'avaliacoes'],
    ['resultados',undefined,'conquistas'],['etica',undefined,'treinamento/tre-etica'],
    ['pops',undefined,'pops'],['pop','pop-abc-01','pop/pop-abc-01'],
    ['jornada','jor-exemplo','jornada/jor-exemplo'],['curso',id,'formacao/'+id],
  ]) assert.equal(destinoEscola(destino,chave).link,base+rota);
  for(const chave of [undefined,null,'','https://example.test','/','..','a#x','admin?x=1','%2f','a~b',{},['abc']]) {
    for (const dest of ['curso','pop','jornada']) assert.equal(destinoEscola(dest,chave),null);
  }
  for (const alvo of ['__proto__','escola','avaliacoes/equipe','/admin','https://example.test'])
    assert.equal(destinoEscola(alvo),null);
  assert.equal(destinoEscola('avaliacoes','equipe').link,base+'avaliacoes');
});
test('a trilha local isola contas e conserva apenas etapas, leitura e prática',()=>{
  const db = banco();
  const canal = (u,m) => atenderTrilha(u,m,()=>db);
  assert.equal(canal('A',gravar({...dados,nota:90,cursos:{...dados.cursos,etica:{...curso,respostas:[1,2]}}})).acao,'gravado');
  assert.deepEqual(JSON.parse(canal('A',ler).valor),dados);
  assert.deepEqual(JSON.parse(canal('B',ler).valor),{ultima:'',cursos:{}});
  assert.equal(canal('A',{tipo,acao:'apagar'}),null);
  assert.equal(canal(null,ler).acao,'falha');
  assert.equal(atenderTrilha('A',ler,()=>{throw Error();}).acao,'falha');
  for (const msg of [
    gravar({...dados,ultima:'outra'}),gravar({ultima:id,cursos:{__invalido__:curso}}),
    gravar({...dados,cursos:{etica:{...curso,lidas:[1,'2']}}}),
    gravar({...dados,cursos:{etica:{...curso,pratica:'aprovado'}}}),
    gravar({...dados,cursos:{etica:{...curso,etapa:-1}}}),
    {...ler,acao:'gravar',valor:'{'},{...ler,acao:'gravar',valor:' '.repeat(16385)},
    gravar({...dados,livre:'ç'.repeat(8192)}),
  ]) assert.equal(canal('A',msg).acao,'falha');
  assert.deepEqual(JSON.parse(canal('A',ler).valor),dados);
});

const pedido = {tipo:'impresilk:escola:simulado',id,respostas:[2,3,0,7]};
function porta() {
  return {fechada:false,recebida:[],postMessage(o){this.recebida.push(o);},close(){this.fechada=true;}};
}
test('o simulado envia apenas dados da prova e devolve a resposta na mesma porta',async()=>{
  const ch = canalDoSimulado(async op=>{
    assert.deepEqual(JSON.parse(op.body),{id,respostas:pedido.respostas});
    assert.deepEqual(op.headers,{'Content-Type':'application/json'});
    assert.equal(op.method,'POST');
    assert.equal(op.cache,'no-store');
    return Response.json({nota:75});
  });
  const p=porta();
  await ch.atender({...pedido,usuario:'outro',url:'https://example.test'},[p]);
  assert.deepEqual(p.recebida,[{nota:75}]);
  assert.ok(p.fechada);
});
test('o simulado exige uma porta, um curso conhecido e uma a quarenta respostas válidas',async()=>{
  let chamadas=0;
  const ch = canalDoSimulado(async()=>{chamadas++;});
  for (const portas of [[],[porta(),porta()]]) await ch.atender(pedido,portas);
  for (const parte of [{id:'outro'},{id:0},{id:'maq-a'},...[[],[1,-1],[8],[1.2],['3'],Array(41).fill(0),new Array(2),null].map(respostas=>({respostas}))]) {
    const p=porta();
    await ch.atender({...pedido,...parte},[p]);
    assert.deepEqual(p.recebida,[{erro:true}]);
    assert.ok(p.fechada);
  }
  assert.equal(chamadas,0);
});
test('erro de rede, resposta indevida e pedido concorrente não vazam dados',async()=>{
  for(const consulta of [async()=>{throw Error();},async()=>new Response('erro',{status:401}),async()=>new Response('texto'),async()=>Response.json(null)]) {
    const p=porta();
    await canalDoSimulado(consulta).atender(pedido,[p]);
    assert.deepEqual(p.recebida,[{erro:true}]);
    assert.ok(p.fechada);
  }
  let responder;
  const p=porta(),q=porta();
  const ch=canalDoSimulado(()=>new Promise(r=>{responder=r;}));
  const anterior=ch.atender(pedido,[p]);
  await ch.atender(pedido,[q]);
  ch.fechar();
  responder(Response.json({nota:90}));
  await anterior;
  assert.deepEqual(p.recebida,[]);
  assert.deepEqual(q.recebida,[{erro:true}]);
  assert.ok(p.fechada&&q.fechada);
});

test('o link do documento vem do pacote e ignora o destino externo sugerido pelo quadro',()=>{
  const ref='material-exemplo-1234567890123';
  const docs=guiasDaEscola('/*escola3d-guias*/'+JSON.stringify({codigo:ref,ninacut:'../qualquer',outro:ref})+'/*fim-guias*/');
  assert.equal(destinoEscola('codigo','https://example.test',docs).link,'https://drive.google.com/file/d/'+ref+'/view');
  assert.equal(destinoEscola('outro',ref,docs),null);
  assert.equal(destinoEscola('ninacut',ref,docs),null);
  assert.equal(destinoEscola('ampla',ref,docs),null);
  assert.equal(destinoEscola('codigo',ref,guiasDaEscola('/*escola3d-guias*/{invalid}/*fim-guias*/')),null);
});

test('a oficina usa endereços fixos e exige a referência privada para documentos internos',()=>{
  const ref='documento-da-escola-exemplo-123456789';
  const docs=guiasDaEscola('/*escola3d-guias*/'+JSON.stringify({caderno:ref,sgdrive:'../invalido'})+'/*fim-guias*/');
  assert.equal(destinoEscola('caderno','https://example.org',docs)?.link,'https://drive.google.com/file/d/'+ref+'/view');
  assert.equal(destinoEscola('sgdrive','123',docs),null);
  assert.equal(destinoEscola('caderno',ref),null);
  for (const alvo of ['flama','mig','prool','gweike','metalique','esab','roland','baydtf','bayroll','myprinter','magic','schulz','ninal','plotter']) {
    const a=destinoEscola(alvo,'https://example.org',docs);
    assert.equal(a.fabricante,true);
    assert.equal(new URL(a.link).protocol,'https:');
    assert.equal(a.link.includes('example.org'),false);
    assert.deepEqual(a,destinoEscola(alvo));
  }
  assert.equal(destinoEscola('roland/../../',''),null);
});
