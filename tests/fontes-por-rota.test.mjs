import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fontesDaRota} from '../src/lib/fontes-por-rota.js';
test('início, conta e central não dependem de cargas financeiras',()=>{
  for(const rota of ['/','/acessos','/minha-conta','/backups','/configuracoes']) assert.deepEqual(fontesDaRota(rota),[]);
});
test('cobrança carrega títulos e suas ordens; vendas compartilham somente orçamentos',()=>{
  assert.deepEqual(fontesDaRota('/comercial/cobrancas'),['recebiveis','ordens']);
  assert.deepEqual(fontesDaRota('/comercial/contas-atrasadas'),['recebiveis','ordens']);
  assert.deepEqual(fontesDaRota('/orcamentos/mesa'),['orcamentos']);
  assert.deepEqual(fontesDaRota('/marketing'),['orcamentos']);
});
test('atalhos e materiais dispensam a leitura intermediária do ERP',()=>{
  for(const rota of ['/contas-atrasadas','/orcamentos'])assert.deepEqual(fontesDaRota(rota),[]);
  for(const consulta of ['?v=materiais','?aba=materiais'])assert.deepEqual(fontesDaRota('/marketing/',consulta),[]);
  assert.equal(fontesDaRota('/comercial/contas-atrasadas'),fontesDaRota('/comercial/contas-atrasadas/'));
  assert.equal(fontesDaRota('/marketing'),fontesDaRota('/orcamentos/mesa'));
  assert.equal(fontesDaRota('/MARKETING/'),fontesDaRota('/orcamentos/mesa//'));
  assert.ok(Object.isFrozen(fontesDaRota('/marketing')));
});
