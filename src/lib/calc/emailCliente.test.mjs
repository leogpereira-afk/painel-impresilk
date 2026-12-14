import {test} from 'node:test';
import assert from 'node:assert/strict';
import {conferirFicha,contatosCarteira,emailContato,propostasDoCliente,resumoPDF} from '../../components/comercial/emailCliente.mjs';

const cliente={id:24,nome:'Loja da Vila',contato:'Ana',email:'contato@example.org'};
const orcamento={id:35,numero:'40',clienteId:24,trabalho:'Letreiro com iluminação',valor:4310,situacao:'aberto'};
const ficha={cliente,autorizado:true,orcamentos:[orcamento],nota:'Observação privada'};
const [contato]=contatosCarteira([cliente]);

test('identificação exige endereço único, não presume o contato pelo nome nem usa Reply-To',()=>{
  assert.equal(emailContato({de:'Ana <CONTATO@example.org>',responderPara:'outro@example.org'}),cliente.email);
  assert.equal(emailContato({de:'pessoa@example.org',para:'Ana <contato@example.org>',pasta:'enviados'}),cliente.email);
  for(const de of ['Ana','Ana <a@example.org>, Outro <b@example.org>','a@example.org\r\nCc:x@example.org','a@example.org,b@example.org']){
    assert.equal(emailContato({de}),'');
  }
});
test('o CRM não confia em coincidência de endereço sem comprovação de autorização e ID',()=>{
  assert.equal(contatosCarteira([{nome:'Outro'},cliente,{...cliente,id:25}]).length,2);
  for(const dados of [null,{...ficha,autorizado:false},{...ficha,cliente:{...cliente,id:31}},{...ficha,cliente:{...cliente,email:'outra@example.org'}}]){
    assert.equal(conferirFicha(dados,contato),false);
    assert.throws(()=>resumoPDF(dados,contato,35,true));
  }
});
test('resumo em PDF usa somente o orçamento aberto e campos públicos confirmados',()=>{
  for(const patch of [{valor:0},{valorConfirmado:false},{trabalho:''},{clienteId:'40'},{situacao:'perdido'}]){
    assert.deepEqual(propostasDoCliente({...ficha,orcamentos:[{...orcamento,...patch}]},contato),[]);
  }
  const anexo=resumoPDF(ficha,contato,35,true);
  assert.equal(anexo.nome,'Orcamento-40.pdf');
  const texto=atob(anexo.base64);
  assert.match(texto,/^%PDF-1\.4/);
  assert.match(texto,/Loja da Vila/);
  assert.match(texto,/4\.310,00/);
  assert.match(texto,/Demonstração sem valor comercial/);
  assert.doesNotMatch(texto,/Observação privada|contato@example.org/);
});
