import test from 'node:test';
import assert from 'node:assert/strict';
import {copiaDoRascunho,mesmaEdicao} from '../src/lib/calc/revisaoRascunho.js';
import {validarPedidoEmail} from '../supabase/functions/_shared/pedido-email.mjs';

const email='conta@exemplo.invalid';
const enviado=validarPedidoEmail({action:'rascunho',assunto:'Amostra',para:'a@x.example',cc:'b@x.example',
  cco:'c@x.example',texto:'Um\nDois',html:'<b>Um</b><br>Dois',respostaId:'3:5',respostaPasta:'entrada',
  anexos:[{nome:'teste.txt',base64:'YQ=='}]});
const recebido={...enviado,pasta:'rascunhos',id:'2:3',texto:'Um\r\nDois\r\n',de:'Equipe <'+email+'>'};

test('Rascunho só pode ser retomado na própria caixa e com UID confirmado na pasta correta',()=>{
  assert.equal(copiaDoRascunho(enviado,recebido,'2:3',email),true);
  for(const [identificador,caixa,m] of [['2:4',email,{}],['2:3','outra@x.example',{}],['2:3',email,{pasta:'entrada'}],
    ['2:3',email,{de:''}],['2:3',email,{texto:undefined}],['2:3',email,{anexos:undefined}]]){
    assert.equal(copiaDoRascunho(enviado,{...recebido,...m},identificador,caixa),false);
  }
});
test('Assunto igual não é confirmação. Diferenças em corpo, HTML, participantes, resposta ou arquivos bloqueiam a substituição',()=>{
  for(const campo of ['texto','html','para','cc','cco','assunto','respostaId','respostaPasta']){
    assert.equal(copiaDoRascunho(enviado,{...recebido,[campo]:'outra informação'},'2:3',email),false);
  }
  for(const anexos of [[],[{nome:'outro.txt',base64:'YQ=='}],[{nome:'teste.txt',base64:'Yg=='}]]){
    assert.equal(copiaDoRascunho(enviado,{...recebido,anexos},'2:3',email),false);
  }
});
test('Edição posterior à perda da confirmação continua pendente, inclusive quando há apenas uma linha nova',()=>{
  assert.equal(mesmaEdicao(enviado,{...enviado}),true);
  assert.equal(mesmaEdicao(enviado,{...enviado,texto:enviado.texto+'\n'}),false);
  assert.equal(mesmaEdicao(enviado,{...enviado,assunto:'Revisão'}),false);
});
