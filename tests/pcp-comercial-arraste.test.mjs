import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {buildSync} from 'esbuild';
import {ABAS_PCP} from '../src/lib/pcp-comercial.js';

// O hook e seus listeners são reais. Só o DOM, as coordenadas e a gravação são simulados.
const codigo=buildSync({
  entryPoints:['src/pages/useArrastePcp.js'],bundle:true,write:false,format:'cjs',
  external:['react'],loader:{'.css':'empty'},
}).outputFiles[0].text;
const ordem={id:'exemplo',numero:'567',etapa:'aguardando',versao:'a',podeMover:true};

function ambiente(origem=ordem){
  const efeitos=[],refs=[],envios=[];
  let indice=0,alvo=null,flutuante;
  const react={useRef:v=>refs[indice++]??={current:v},useLayoutEffect:fn=>efeitos.push(fn())};
  const elemento=()=>Object.assign(new EventTarget(),{
    style:{},dataset:{},classList:{add(){},remove(){}},isConnected:true,
    setPointerCapture(){this.capturou=true;},hasPointerCapture(){return this.capturou;},
    releasePointerCapture(){this.capturou=false;},remove(){this.isConnected=false;},
    setAttribute(){},removeAttribute(){},offsetWidth:160,offsetHeight:50,
  });
  const window=Object.assign(elemento(),{innerWidth:900,innerHeight:740});
  const document=Object.assign(elemento(),{elementFromPoint:()=>alvo,createElement:elemento,
    body:{append:n=>{flutuante=n;}}});
  const tr=elemento();
  const abas=ABAS_PCP.map(etapa=>({...elemento(),dataset:{etapa},closest(){return this;}}));
  const raiz={current:{...elemento(),contains:el=>el===tr||abas.includes(el),querySelectorAll:()=>abas,querySelector:()=>null}};
  const pacote={exports:{}};
  runInNewContext(codigo,{window,document,AbortController,module:pacote,require:()=>react});
  const render=(ordens=[origem],desabilitado=false)=>{
    indice=0;
    return pacote.exports.useArrastePcp({raiz,ordens,desabilitado,mover:(o,k)=>envios.push([o.id,k])});
  };
  const props=render().linha(origem);
  const ponteiro={pointerId:5,clientX:120,clientY:350,button:0,buttons:1,pointerType:'mouse'};
  const enviar=(tipo,extra={},onde=window)=>onde.dispatchEvent(Object.assign(new Event(tipo),ponteiro,extra));
  return {envios,render,tr,
    pressionar(extra={},origem='td'){
      props.onPointerDown({...ponteiro,...extra,currentTarget:tr,preventDefault(){},
        target:{closest:seletor=>seletor.includes(origem)?tr:null}});
    },
    andar(extra={}){enviar('pointermove',{clientY:100,...extra});},
    soltar(k='producao',extra={}){
      alvo=abas.find(a=>a.dataset.etapa===k);
      enviar('pointerup',{clientY:80,buttons:0,...extra});
    },
    enviar,desmontar(){for(const fn of efeitos)fn?.();},
    limpo(){assert.ok(!flutuante?.isConnected&&!tr.capturou);},
  };
}

test('a soltura em outra etapa é a única ação que envia a ordem',()=>{
  for(const destino of [...ABAS_PCP,'fora']){
    const a=ambiente();
    a.pressionar();a.andar();assert.deepEqual(a.envios,[]);
    a.soltar(destino);a.soltar(destino);
    const valido=['designer','producao','instalacao','pronto','retrabalho'].includes(destino);
    assert.deepEqual(a.envios,valido?[[ordem.id,destino]]:[],destino);
    a.limpo();
  }
});
test('Designer aceita retornos de produção e saída para qualquer outra etapa ativa, inclusive pelo toque',()=>{
  for(const [de,para] of [['producao','designer'],['retrabalho','designer'],['aguardando','designer'],
    ...['aguardando','producao','instalacao','pronto','retrabalho'].map(destino=>['designer',destino])]){
    const a=ambiente({...ordem,etapa:de});
    a.pressionar({pointerType:'touch'},'.pc-grip');a.andar();a.soltar(para);
    assert.deepEqual(a.envios,[[ordem.id,para]]);
    a.limpo();
  }
});
test('cliques, pequenos deslocamentos, controles interativos e rolagem por toque não movem',()=>{
  for(const origem of ['button','select','a','input','textarea','td']){
    const a=ambiente();
    a.pressionar({pointerType:origem==='td'?'touch':'mouse'},origem);
    a.andar();a.soltar();assert.deepEqual(a.envios,[]);a.limpo();
  }
  const a=ambiente();
  a.pressionar();a.andar({clientY:348});a.soltar();
  assert.deepEqual(a.envios,[]);
  a.pressionar({pointerType:'touch'},'.pc-grip');a.andar();a.soltar();
  assert.deepEqual(a.envios,[[ordem.id,'producao']]);a.limpo();
});
test('cancelamento, perda da janela ou de captura e segundo dedo encerram o gesto',()=>{
  for(const cancelar of [
    a=>a.enviar('keydown',{key:'Escape'}),a=>a.enviar('blur'),
    a=>a.enviar('pointercancel'),a=>a.enviar('lostpointercapture',{},a.tr),
    a=>a.enviar('pointerdown',{pointerId:9}),a=>a.andar({buttons:0}),a=>a.desmontar(),
  ]){
    const a=ambiente();
    a.pressionar();a.andar();cancelar(a);a.soltar();
    assert.deepEqual(a.envios,[],String(cancelar));a.limpo();
  }
});
test('revalida versão, permissão, etapa e existência da ordem durante o gesto',()=>{
  for(const [ordens,bloqueio] of [
    [[],false],[[ordem],true],[[{...ordem,versao:'b'}],false],
    [[{...ordem,podeMover:false}],false],[[{...ordem,etapa:'pronto'}],false],
  ]){
    const a=ambiente();a.pressionar();a.andar();a.render(ordens,bloqueio);a.soltar();
    assert.deepEqual(a.envios,[]);a.limpo();
  }
});
