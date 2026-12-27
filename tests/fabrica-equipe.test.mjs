import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canalDaEquipe,equipeDaFabrica} from '../src/lib/fabrica-equipe.mjs';

function base() {
  return {pessoas:[
    {id:'um', nome:'Amostra Fictícia',salario:'fora',fotoDataUrl:'data:image/jpeg;base64,QUJD',cargo:'Coordenação'},
    {id:'dois',nome:'Pessoa Reserva',fotoDataUrl:'data:image/svg+xml;base64,QUJD'},
    {id:'tres',nome:'Fora do quadro'},
    {id:'quatro',nome:'Outro quadro',empresa:'Outra empresa'},
  ],organograma:{versao:2,documento:{setores:[{id:'s',nome:'Setor 1',dono:'um'}],pessoas:[{id:'um',setorId:'s'}],fora:['tres']}}};
}
test('RH da Fábrica filtra por organização e atividade no organograma, sem expor a ficha original',async()=>{
  const q=await equipeDaFabrica(base());
  assert.equal(q.pessoas.length,2);
  assert.equal(q.reservados,2);
  const [a,b]=q.pessoas;
  assert.equal(a.nome,'Amostra');
  assert.equal(a.setor,'Setor 1');
  assert.equal(a.lider,true);
  assert.equal(a.foto,'data:image/jpeg;base64,QUJD');
  assert.match(a.chave,/^[a-f0-9]{24}$/);
  assert.equal(b.foto,'');
  assert.equal(b.grupo,'');
  assert.deepEqual(Object.keys(a).sort(),['cargo','chave','foto','grupo','inicial','lider','nome','origem','setor']);
});
test('Movimento no organograma e alteração da foto preservam a pessoa sem usar nome para cruzar fichas',async()=>{
  const q=base();
  const a=await equipeDaFabrica(q);
  q.pessoas[0].nome=q.pessoas[1].nome;
  q.pessoas[0].fotoDataUrl=null;
  q.organograma.documento.setores[0].ativo=false;
  const b=await equipeDaFabrica(q);
  assert.equal(a.pessoas[0].chave,b.pessoas[0].chave);
  assert.notEqual(b.pessoas[0].chave,b.pessoas[1].chave);
  assert.equal(b.pessoas[0].grupo,'');
  assert.equal(b.pessoas[0].foto,'');
  q.pessoas[0].id=q.pessoas[1].id;
  await assert.rejects(equipeDaFabrica(q));
  await assert.rejects(equipeDaFabrica({pessoas:q.pessoas}));
});
test('Uma consulta ao RH só pode pedir o quadro em leitura e usa canal isolado',async()=>{
  const recebido=[];
  const ch=canalDaEquipe(async op=>{
    assert.equal(op.cache,'no-store');
    assert.deepEqual(JSON.parse(op.body),{action:'consultar'});
    return Response.json(base());
  });
  await ch.atender({postMessage:d=>recebido.push(d),close:()=>recebido.push('fim')});
  assert.equal(recebido[0].pessoas.length,2);
  assert.equal(recebido[1],'fim');
});
test('Sessão expirada, pedido concorrente e saída da tela não entregam dados antigos',async()=>{
  const erros=[];
  const porta={postMessage:r=>erros.push(r),close(){}};
  await canalDaEquipe(async()=>new Response('',{status:403})).atender(porta);
  let responder;
  const ch=canalDaEquipe(()=>new Promise(resolve=>{responder=resolve;}));
  const leitura=ch.atender(porta);
  await ch.atender(porta);
  ch.fechar();
  responder(Response.json(base()));
  await leitura;
  assert.deepEqual(erros,[{erro:'indisponivel'},{erro:'ocupado'}]);
});
