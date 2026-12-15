import test from 'node:test';
import assert from 'node:assert/strict';
import {acompanharAvisoEmail} from './avisoEmail.js';

const aguardar=()=>new Promise(resolve=>setImmediate(resolve));

function montar(oculta=false) {
  const janela=new EventTarget(), pagina=new EventTarget();
  const pedidos=[],avisos=[];
  let intervalo, agora=1_000_000;
  pagina.hidden=oculta;
  janela.setInterval=(fn,ms)=>{assert.equal(ms,120000);intervalo=fn;return 7;};
  janela.clearInterval=id=>{assert.equal(id,7);intervalo=null;};
  const consultar=signal=>new Promise((resolve,reject)=>pedidos.push({signal,resolve,reject}));
  const parar=acompanharAvisoEmail(consultar,v=>avisos.push(v),janela,pagina,()=>agora);
  return {pedidos,avisos,parar,
    foco:(ms=30000)=>{agora+=ms;janela.dispatchEvent(new Event('focus'));},
    visivel:(valor,ms=30000)=>{agora+=ms;pagina.hidden=!valor;pagina.dispatchEvent(new Event('visibilitychange'));},
    passar:()=>{agora+=120000;return intervalo?.();},
    resposta:async(naoLidas,ultimaNaoLida)=>{
      pedidos.at(-1).resolve({naoLidas,ultimaNaoLida,assunto:'ignorar',texto:'ignorar'});
      await aguardar();
    }
  };
}

test('a tela inicial diferencia a chegada de e-mail da simples mudança de leitura e só expõe o total',async()=>{
  const a=montar();
  await a.resposta(3,'99:80');
  assert.deepEqual(a.avisos.at(-1),{naoLidas:3,nova:false});
  a.passar();await a.resposta(3,'99:81');
  assert.deepEqual(a.avisos.at(-1),{naoLidas:3,nova:true});
  a.foco();await a.resposta(2,'99:79');
  assert.deepEqual(a.avisos.at(-1),{naoLidas:2,nova:false});
  a.foco();await a.resposta(3,'99:81');
  assert.equal(a.avisos.at(-1).nova,false);
  a.passar();await a.resposta(2,'100:93');
  assert.equal(a.avisos.at(-1).nova,false);
  a.passar();await a.resposta(0,null);
  assert.deepEqual(a.avisos.at(-1),{naoLidas:0,nova:false});
  a.passar();await a.resposta(1,'100:94');
  assert.deepEqual(a.avisos.at(-1),{naoLidas:1,nova:true});
  a.parar();
});

test('a consulta pausa em segundo plano, não se sobrepõe e encerra com a sessão',async()=>{
  const a=montar(true);
  a.foco();a.passar();assert.equal(a.pedidos.length,0);
  a.visivel(true);a.foco();a.passar();
  assert.equal(a.pedidos.length,1);
  await a.resposta(0,null);
  a.visivel(false);a.passar();a.foco();
  assert.equal(a.pedidos.length,1);
  a.visivel(true);assert.equal(a.pedidos.length,2);
  a.parar();
  assert.equal(a.pedidos[1].signal.aborted,true);
  await a.resposta(9,'1:99');
  a.foco();a.passar();a.visivel(true);
  assert.equal(a.pedidos.length,2);
  assert.deepEqual(a.avisos,[{naoLidas:0,nova:false}]);
});

test('sem acesso, erro de rede e total inválido retiram o aviso sem indicar leitura',async()=>{
  const a=montar();
  await a.resposta(4,'1:23');
  a.passar();a.pedidos.at(-1).reject(Object.assign(Error(),{codigo:'sem_vinculo'}));
  await aguardar();assert.equal(a.avisos.at(-1),null);
  a.passar();await a.resposta('2','1:24');
  assert.equal(a.avisos.at(-1),null);
  a.passar();await a.resposta(2,null);
  assert.deepEqual(a.avisos.at(-1),{naoLidas:2,nova:false});
  a.foco();a.pedidos.at(-1).reject(Error('Sem rede'));
  await aguardar();assert.equal(a.avisos.at(-1),null);
  a.parar();
});


test('voltar à aba logo após sucesso não repete a consulta, mas falha permite nova tentativa',async()=>{
  const a=montar();
  try {
    await a.resposta(3,'7:9');
    a.visivel(false,400);a.visivel(true,400);a.foco(400);
    assert.equal(a.pedidos.length,1);
    a.foco(11000);
    assert.equal(a.pedidos.length,2);
    a.pedidos[1].reject(Error('rede'));
    await aguardar();
    a.foco(50);
    assert.equal(a.pedidos.length,3);
  } finally {a.parar();}
});
