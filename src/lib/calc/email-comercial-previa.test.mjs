import test from 'node:test';
import assert from 'node:assert/strict';
import {previaEmail} from '../../review/email-comercial.mjs';

const listar = (usuario,pasta = 'entrada',pagina = 1) => previaEmail({action:'listar',pasta,pagina},usuario);
const ler = async (usuario,id,pasta = 'entrada') => (await previaEmail({action:'ler',pasta,id},usuario)).mensagem;
const exemplo = {action:'enviar',para:'marina@estudioarco.example',assunto:'Re: Medidas da fachada',texto:'Podemos medir na quinta.'};

test('prévia mostra apenas resumos da caixa e campos próprios de leitura',async () => {
  const {email,mensagens,mais} = await listar('ana-exemplo');
  assert.equal(email,'ana@impresilk.example');
  assert.equal(mensagens.length,7);
  assert.equal(mais,false);
  assert.equal(mensagens[0].assunto,'Medidas da fachada');
  assert.match(mensagens[0].de,/^Marina Costa </);
  assert.equal(mensagens[0].anexos,true);
  assert.equal(mensagens[1].assunto,'Aprovação da arte');
  assert.match(mensagens[1].de,/^Rafael Nunes </);
  assert.ok(mensagens.every(item=>item.para === email && !('texto' in item) && Number.isFinite(Date.parse(item.data))));
  const item = await ler('ana-exemplo',mensagens[0].id);
  assert.equal(item.responderPara,exemplo.para);
  assert.equal(item.anexos[0].nome,'medidas.txt');
  assert.match(atob(item.anexos[0].base64),/5,80 m/);
});

test('a leitura e alterações em objetos devolvidos não afetam a caixa de outro vendedor',async () => {
  const u = 'leitura-a';
  const {mensagens} = await listar(u);
  const {id} = mensagens[0];
  const item = await ler(u,id);
  item.anexos[0].nome='alterado.txt';
  mensagens[0].assunto='alterado';
  assert.equal((await ler(u,id)).anexos[0].nome,'medidas.txt');
  const {email,mensagens:depois} = await listar(u);
  assert.equal(depois[0].lida,true);
  assert.equal(depois[0].assunto,'Medidas da fachada');
  const outro = await listar('leitura-b');
  assert.notEqual(email,outro.email);
  assert.equal(outro.mensagens[0].lida,false);
});

test('resposta simulada copia anexos, usa a conta autenticada e só entra nos próprios enviados',async () => {
  const u = 'beatriz-exemplo';
  const {email,mensagens} = await listar(u);
  const anexos = [{nome:'visita.txt',base64:btoa('quinta')}];
  const pedido = {...exemplo,anexos,respostaId:mensagens[0].id};
  await assert.rejects(previaEmail({...pedido,de:'outro@example.org'},u));
  assert.deepEqual(await previaEmail(pedido,u),{enviado:true,copiaSalva:true});
  anexos[0].base64='modificado';
  const {mensagens:saida} = await listar(u,'enviados');
  assert.equal(saida[0].de,email);
  assert.equal(saida[0].para,exemplo.para);
  const enviada = await ler(u,saida[0].id,'enviados');
  assert.equal(enviada.texto,exemplo.texto);
  assert.equal(atob(enviada.anexos[0].base64),'quinta');
  assert.equal((await listar('ana-exemplo','enviados')).mensagens.some(m=>m.assunto===exemplo.assunto),false);
});

test('paginação e falhas simuladas não modificam a lista',async () => {
  const u = 'paginacao';
  for(let i=0;i<19;i++) await previaEmail(exemplo,u);
  const antes = await listar(u,'enviados');
  assert.equal(antes.mais,true);
  const fim = await listar(u,'enviados',2);
  assert.equal(fim.mais,false);
  assert.equal(fim.mensagens.length,1);
  await assert.rejects(listar(u,'outra'));
  await assert.rejects(listar(u,'entrada',0));
  await assert.rejects(ler(u,'1:9999'));
  await assert.rejects(previaEmail({...exemplo,respostaId:'1:9999'},u));
  await assert.rejects(previaEmail({...exemplo,para:''},u));
  await assert.rejects(previaEmail({action:'inexistente'},u));
  assert.deepEqual(await listar(u,'enviados'),antes);
});
