import test from 'node:test';
import assert from 'node:assert/strict';
import { emailDoCliente } from './ContatoCliente.js';

const ficha = (email, autorizado = true) => ({ autorizado, cliente: { id: 17, email } });

test('destinatário único na carteira autorizada, sem assunto, corpo ou cópias automáticas', () => {
  const email = 'vendas.exemplo+projeto@loja-teste.example.org';
  assert.deepEqual(emailDoCliente(ficha('  ' + email + '  '), '17'), {
    endereco: email
  });
});

test('sem consulta autorizada e atual da ficha não há endereço nem link', () => {
  const email = 'teste@example.org';
  for (const consulta of [null, {}, { cliente: { id: 17, email } }, ficha(email, false), ficha(email, 'true')]) {
    assert.equal(emailDoCliente(consulta, 17), null);
  }
  assert.equal(emailDoCliente(ficha(email), 18), null);
  assert.equal(emailDoCliente(ficha(email)), null);
});

test('bloqueia dados inválidos, mais de um destino e tentativas de incluir cópias', () => {
  for (const email of [
    null, undefined, 42, [], '', 'nome', 'teste@', '@exemplo.com', 'teste@localhost',
    'a..b@exemplo.com', 'a@-exemplo.com', 'a@exemplo-.com', 'a@exemplo..com', 'a b@exemplo.com',
    'a@example.org,b@example.org', 'a@example.org;b@example.org', 'mailto:a@example.org',
    'a@example.org?bcc=b@example.org', 'a\r\nb@example.org', 'a@example.org\n',
    'a%0d%0aBcc@example.org', 'a'.repeat(65) + '@example.org', 'a@' + 'b'.repeat(64) + '.org'
  ]) assert.equal(emailDoCliente(ficha(email), 17), null);
});
