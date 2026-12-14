import test from 'node:test';
import assert from 'node:assert/strict';
import {htmlTexto,linkValido,pareceFaltarAnexo,partes,soma,tipoPreview} from './editorEmail.js';

test('links de Drive exigem endereço HTTPS de compartilhamento em domínio oficial',()=>{
  for(const link of ['https://drive.google.com/file/d/abc_123/view','https://drive.google.com/drive/folders/abc-123',
    'https://drive.google.com/open?id=abc','https://docs.google.com/document/d/abc/edit']){
    assert.equal(linkValido(link,true),link);
  }
  for(const link of ['http://drive.google.com/open?id=abc','https://drive.google.com.invalid/open?id=abc',
    'https://drive.google.com@outro.example/open?id=abc','https://docs.google.com/url?url=https://outro.example',
    'https://drive.google.com/open','https://usuario@drive.google.com/file/d/abc','javascript:alert(0)']){
    assert.equal(linkValido(link,true),'');
  }
  assert.equal(linkValido('https://loja.example/pedido',false),'https://loja.example/pedido');
});
test('lembrete só quando há menção sem arquivo ou link para o Drive',()=>{
  assert.ok(pareceFaltarAnexo({texto:'Os arquivos foram anexados.'}));
  assert.ok(pareceFaltarAnexo({texto:'Segue em anexo.'}));
  assert.ok(!pareceFaltarAnexo({texto:'Segue em anexo.',anexos:[{}]}));
  assert.ok(!pareceFaltarAnexo({texto:'Segue em anexo.',html:'<a href="https://drive.google.com/open?id=abc">Arquivo</a>'}));
  assert.ok(!pareceFaltarAnexo({texto:'Tenho uma dúvida.'}));
});
test('prévia de anexos exige extensão e conteúdo compatíveis',()=>{
  const pdf={nome:'pedido.pdf',base64:btoa('%PDF-1.7\n%')};
  assert.equal(tipoPreview(pdf),'application/pdf');
  assert.equal(tipoPreview({...pdf,nome:'pedido.txt'}),'');
  assert.equal(tipoPreview({...pdf,base64:btoa('<html>')}),'');
  assert.equal(tipoPreview({...pdf,nome:'../pedido.pdf'}),'');
  assert.equal(soma([pdf,{base64:btoa('abcde')}]),atob(pdf.base64).length+5);
});
test('texto literal não vira código HTML e as listas de destinatários são normalizadas',()=>{
  assert.equal(htmlTexto('Olá & <imagem>\nLocal'), 'Olá &amp; &lt;imagem&gt;<br>Local');
  assert.deepEqual(partes('um@example.org; dois@example.org, tres@example.org'),['um@example.org','dois@example.org','tres@example.org']);
});
