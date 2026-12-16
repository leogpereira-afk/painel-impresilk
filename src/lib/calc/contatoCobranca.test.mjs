import test from 'node:test';import assert from 'node:assert/strict';import {contatosFinanceiros,titulosPorDocumento,proximaConferencia} from './contatoCobranca.js';
test('cobrança prefere financeiro ativo, nunca mistura contatos pelo nome',()=>{assert.deepEqual(contatosFinanceiros({contatos:[{id:1,financeiro:true,status:'Inativo',email:'antigo'},{id:2,financeiro:true,status:'Ativo',email:'financeiro'},{id:3,email:'geral'}]}).map(x=>x.id),[2]);assert.equal(contatosFinanceiros({telefone:'123'})[0].celular,'123');assert.deepEqual(contatosFinanceiros({}),[]);});
test('contatos são consultados uma vez por documento válido, mesmo em homônimos',()=>{assert.deepEqual(titulosPorDocumento([{id:1,cnpj:'12.345.678/0001-99'},{id:2,cnpj:'12345678000199'},{id:3,cnpj:'99999999999'},{id:4,cnpj:''}]).map(x=>x.id),[1,3]);});
test('promessa vira conferência no dia seguinte, incluindo virada de mês e ano',()=>{assert.equal(proximaConferencia('2026-12-31','2026-09-05'),'2027-01-01');assert.equal(proximaConferencia('2026-09-04','2026-09-05'),'2026-09-05');assert.equal(proximaConferencia(null,'2026-09-05'),'2026-09-05');});

test('inativos e contatos sem dados não recebem rascunho', () => {
  const contatos = [false, ' Inativo ', ' INATIVA ', ' false ', 2].map((status, id) =>
    ({ id, status, email: 'exemplo@teste.invalid', financeiro: true }));
  contatos.push({ id: 'vazio', celular: '   ' }, { id: 'valido', email: 'ativo@teste.invalid' });
  assert.deepEqual(contatosFinanceiros({ contatos }).map(t => t.id), ['valido']);
});

test('datas impossíveis não avançam para o mês seguinte', () => {
  const hoje = '2026-12-15';
  assert.equal(proximaConferencia('2027-02-31', hoje), hoje);
  assert.equal(proximaConferencia('2028-02-29', hoje), '2028-03-01');
});

test('cadastro malformado e vínculo incerto não revelam outro contato', () => {
  for (const contatos of [null, [null], {}, [{}]]) assert.deepEqual(contatosFinanceiros({ contatos }), []);
  const casos = [{ id: 1, ambiguo: true }, { id: 2, bloqueio: 'vínculo' }];
  assert.deepEqual(titulosPorDocumento(casos.map(t => ({ ...t, cnpj: '11111111111111' }))), []);
});

test('identificador ausente ou incompatível com a consulta não reserva o documento', () => {
  const cnpj = '11111111111111';
  const titulos = [{ id: 'malformado', cnpj }, { id: '11', cnpj }];
  assert.deepEqual(titulosPorDocumento(titulos), [titulos[1]]);
});
