import test from 'node:test';
import assert from 'node:assert/strict';
import {filtrarEmails,respostaEmail,codificarAnexo,validarAnexos} from './canaisComerciais.js';

test('busca sem acentos, por destinatário, assunto e leitura',()=>{
  const msgs=[{de:'Ateliê',assunto:'Preço',lida:false},{para:'João',assunto:'Lona',lida:true}];
  for(const termo of ['atelie','preco'])assert.deepEqual(filtrarEmails(msgs,termo,false),[msgs[0]]);
  assert.deepEqual(filtrarEmails(msgs,'joao',false),[msgs[1]]);
  assert.deepEqual(filtrarEmails(msgs,'',true),[msgs[0]]);
});

test('resposta preserva o vínculo e não reenvia anexos nem conteúdo anterior',()=>{
  const m={id:'123:45',assunto:'Re: Teste',responderPara:'ana@example.org',texto:'original',anexos:[{}]};
  assert.deepEqual(respostaEmail(m),{respostaId:m.id,para:m.responderPara,assunto:m.assunto,texto:'',anexos:[]});
});

test('arquivos aceitos, limites e tipos bloqueados',async()=>{
  const arq=new File(['Texto de teste'],'teste.txt');
  validarAnexos([arq]);
  assert.equal(atob((await codificarAnexo(arq)).base64),'Texto de teste');
  for(const name of ['a.exe','a.html','../arquivo.pdf','teste.pdf\u202e.txt'])assert.throws(()=>validarAnexos([{name,size:1}]));
  assert.throws(()=>validarAnexos(Array(6).fill(arq)));
  assert.throws(()=>validarAnexos([{name:'grande.pdf',size:4200000}]));
});
