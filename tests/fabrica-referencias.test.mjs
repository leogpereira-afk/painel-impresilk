import { test } from 'node:test';
import assert from 'node:assert/strict';
import { referenciasDaFabrica, referenciaPermitida, selecionarFoto } from '../src/lib/fabrica-referencias.mjs';

const empacotar = dados => '<meta name="referencias-fabrica" content="'+btoa(JSON.stringify(dados))+'">';
const demo = { cod:'ABC-111', id:'teste_1', ref:'a-01', tipo:'maquina', foto:'foto1' };
const dir = 'https://api.test/storage/v1/object/sign/painel-arquivos/patrimonio/teste_1/';
const imagem = dir+'foto.jpg?token=exemplo';
const api = 'https://api.test/functions/v1';
test('Referências da fábrica vêm exclusivamente do pacote autenticado', () => {
  assert.equal(referenciasDaFabrica('').size,0);
  const itens = referenciasDaFabrica(empacotar([demo]));
  assert.equal(itens.size,1);
  const ref = referenciaPermitida(itens,{cod:demo.cod,bem:demo.id,ref:'ignorar',foto:'outra'});
  assert.deepEqual(ref,demo);
  assert.equal(Object.isFrozen(ref),true);
  assert.equal(referenciaPermitida(itens,{cod:demo.cod,bem:'outro'}),null);
  assert.equal(referenciaPermitida(itens,{cod:'sem-codigo',bem:demo.id}),null);
  assert.equal(referenciaPermitida(itens,{}),null);
});
test('Lista malformada ou ambígua não permite consulta', () => {
  for (const conteudo of [null, 1, {}, [demo,demo], [{...demo, id:'a/b'}], [{...demo,tipo:'Outro'}],
    [{...demo,foto:'foto/../id'}], [demo,{...demo,cod:'XYZ'}], Array(101).fill(demo)]) {
    assert.equal(referenciasDaFabrica(empacotar(conteudo)).size,0);
  }
});
test('Só a imagem selecionada no mesmo bem e na origem do Painel é exibida', () => {
  const foto = url=>selecionarFoto(demo,[{id:'foto1',url}],api);
  assert.equal(foto(imagem),imagem);
  assert.equal(selecionarFoto(demo,[{id:'foto2',url:imagem}],api),'');
  assert.equal(selecionarFoto({...demo,foto:null},[],api),'');
  for(const u of ['relative',imagem.replace('https:','http:'), imagem.replace('api.test','outro.test'),
     imagem.replace('teste_1','teste_2'),imagem.replace('teste_1/','teste_1/../outro/'),
     imagem.replace('api.test','nome@api.test'), dir+'foto.jpg', 'data:image/png,foto']) assert.equal(foto(u),'');
});
