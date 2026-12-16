import test from 'node:test';
import assert from 'node:assert/strict';
import {numeroWhatsApp, mensagemWhatsAppComercial} from './whatsAppComercial.js';

test('o contato prioriza o primeiro número válido sem concatenar campos ou duplicar DDI',()=>{
  assert.equal(numeroWhatsApp('(38) 99000-0000','(38) 3000-0000'),'5538990000000');
  assert.equal(numeroWhatsApp('ramal 200','(38) 3000-0000'),'553830000000');
  assert.equal(numeroWhatsApp('+55 (38) 99000-0000'),'5538990000000');
  assert.equal(numeroWhatsApp(5538990000000),'5538990000000');
  assert.equal(numeroWhatsApp('(55) 99000-0000'),'5555990000000');
  assert.equal(numeroWhatsApp('+1 (212) 555-0123'),'12125550123');
  for(const numero of [null,'','Ramal 200','00000000000','99000-0000','+55 99000-0000',
    '(38) 3000-0000 ramal 200','(38) 3000-0000 / (38) 99000-0000']){
    assert.equal(numeroWhatsApp(numero),'');
  }
});

test('a sugestão usa só nome e número público, sem notas ou identificadores do CRM',()=>{
  const dados={nome:'Cliente Teste',orcamento:'2026-001',descricao:'Ajustar margem',orcamentoId:7433};
  const texto=mensagemWhatsAppComercial(dados);
  assert.match(texto,/Cliente Teste/);
  assert.match(texto,/#2026-001/);
  assert.doesNotMatch(texto,/margem|7433/);
  assert.doesNotMatch(mensagemWhatsAppComercial({orcamento:'nota interna'}),/nota interna|#/);
  assert.match(mensagemWhatsAppComercial(),/^Olá! Aqui é da Impresilk/);
});
