import test from 'node:test';
import assert from 'node:assert/strict';
import {
  integrarRH, requisitos, unidadeOk, vigente, avaliar, avaliarTodos, simular, alertasIndustriais,
} from '../src/lib/passaporte-industrial.mjs';

const hoje = '2026-01-01';
const fim = '2026-01-08';
const validade = '2026-12-31';
const comprovante = 'evidência de teste';
const unidade = { id:'u1', nome:'Indústria de teste', unidade:'Unidade A', status:'homologado', protocolo:'exemplo',
  dataHomologacao:hoje, validade, requisitos:['NR-06'] };
const acesso = { unidadeId:unidade.id, status:'aprovado', comprovante, integracao:hoje, validade, servicos:['Sinalização'] };
const curso = nome => ({ nome, emissao:hoje, validade, comprovante });
const pessoa = { id:'a', ativo:true, nome:'Pessoa A', treinamentos:[curso('NR-06')], habilitacoes:[acesso] };
const outra = { ...pessoa, id:'b', nome:'Pessoa B' };
const equipamento = { id:'m', nome:'Plataforma', codigo:'P1', validade, comprovante, unidades:[unidade.id] };
const base = { hoje, pessoas:[pessoa,outra], unidades:[unidade], equipamentos:[equipamento] };
const plano = { id:'e1', unidadeId:unidade.id, quantidade:1, inicio:hoje, fim, servico:'Sinalização', extras:[],
  equipamentoIds:[], pessoaIds:['a'] };

test('integra RH por ID, sem adivinhar vínculos por nome, copiar campos privados ou modificar o cadastro', () => {
  const rh = [{ id:'a', nome:'Pessoa atualizada', ativo:true, cargo:'Técnico', foto:'foto', competencias:['Operação'], dadoPrivado:'oculto' },
    { id:'x', nome:'Pessoa B', ativo:true }];
  const copia = structuredClone(rh);
  const [a,b] = integrarRH([{...pessoa,competencias:['Operação','Montagem']},outra],rh);
  assert.equal(a.nome,'Pessoa atualizada');
  assert.equal(a.cargo,'Técnico');
  assert.equal(a.foto,'foto');
  assert.deepEqual(a.competencias,['Operação','Montagem']);
  assert.equal(a.dadoPrivado,undefined);
  assert.equal(b.ativo,false);
  assert.equal(avaliar(b,unidade,hoje).liberado,false);
  assert.deepEqual(rh,copia);
});

test('empresa precisa de status e evidência, com datas válidas até o fim inclusive', () => {
  assert.equal(unidadeOk({...unidade,validade:fim},hoje,fim),true);
  assert.equal(unidadeOk({...unidade,protocolo:'',comprovante},hoje,fim),true);
  for (const patch of [{status:'pendente'},{status:'inativo'},{validade:hoje},{validade:'2026-02-30'},
    {dataHomologacao:fim},{protocolo:' '}]) {
    const u = {...unidade,...patch};
    assert.equal(unidadeOk(u,hoje,fim),false);
    assert.equal(avaliar(pessoa,u,hoje,fim).liberado,false);
  }
});

test('anexos exigem emissão e evidência, distinguindo prazo ausente de prazo indeterminado explícito', () => {
  const baseCurso = curso('NR-06');
  assert.equal(vigente({...baseCurso,validade:fim},hoje,fim),true);
  assert.equal(vigente({...baseCurso,semVencimento:true,validade:''},hoje,fim),true);
  for (const patch of [{emissao:''},{emissao:fim},{validade:''},{validade:hoje},{comprovante:' '},{semVencimento:true}])
    assert.equal(vigente({...baseCurso,...patch},hoje,fim),false);
});

test('altura pede autorização separada, sem repetir o requisito nem perder a data mais próxima', () => {
  assert.deepEqual(requisitos(unidade,['NR-06','NR-35','NR-35']),['NR-06','NR-35','Altura']);
  const comCurso = {...pessoa,treinamentos:[...pessoa.treinamentos,curso('NR-35')]};
  const parcial = avaliar(comCurso,unidade,hoje,fim,['NR-35']);
  assert.equal(parcial.liberado,false);
  assert.deepEqual(parcial.faltantes,['Altura']);
  const comAutorizacao = {...pessoa,treinamentos:[...comCurso.treinamentos,{...curso('Altura'),validade:fim}]};
  const a = avaliar(comAutorizacao,unidade,hoje,fim,['NR-35']);
  assert.equal(a.liberado,true);
  assert.equal(a.status,'renovar');
  assert.equal(a.validade,fim);
  assert.equal(avaliar(comAutorizacao,unidade,hoje,'2026-01-09',['NR-35']).status,'bloqueado');
});

test('a aprovação é específica por unidade e serviço e exige documentação íntegra', () => {
  const matriz = avaliarTodos([pessoa,outra],[unidade,{...unidade,id:'u2'}],hoje);
  assert.deepEqual(matriz.map(a => a.status),['liberado','semCadastro','liberado','semCadastro']);
  assert.equal(avaliar(pessoa,unidade,hoje,fim,[],'Entrega').liberado,false);
  for (const [patch,status] of [[{status:'bloqueado'},'bloqueado'],[{status:'na'},'na'],[{status:'pendente'},'pendente'],
    [{comprovante:' '},'pendente'],[{integracao:fim},'pendente'],[{validade:hoje},'bloqueado'],[{servicos:[]},'pendente']]) {
    const a = avaliar({...pessoa,habilitacoes:[{...acesso,...patch}]},unidade,hoje,fim);
    assert.equal(a.status,status);
    assert.equal(a.liberado,false);
  }
  assert.equal(avaliar(pessoa,unidade,hoje,'2025-12-31').liberado,false);
});

test('a simulação respeita o plano e lista substitutos sem escalar ninguém automaticamente', () => {
  const antes = structuredClone(base);
  const r = simular(base,{...plano, quantidade:2});
  assert.equal(r.completo,false);
  assert.equal(r.faltam,1);
  assert.equal(r.cobertura,50);
  assert.deepEqual(r.substitutos.map(a => a.p.id),['b']);
  assert.equal(simular(base,{...plano,quantidade:2,pessoaIds:['a','b']}).completo,true);
  assert.equal(simular(base,{...plano,pessoaIds:['a','b']}).completo,false);
  assert.equal(simular(base,{...plano,pessoaIds:['a','desconhecida']}).completo,false);
  assert.equal(simular(base,{...plano,quantidade:2,pessoaIds:['a','a']}).completo,false);
  assert.deepEqual(base,antes);
});

test('combina requisitos de serviço e unidade e recusa plano inconsistente', () => {
  const r = simular(base,{...plano,servico:'Letreiro luminoso',extras:['NR-35']});
  assert.equal(r.completo,false);
  assert.deepEqual(r.todos[0].faltantes.sort(),['Altura','NR-10','NR-18','NR-35']);
  for (const patch of [{inicio:fim,fim:hoje},{inicio:'2025-12-31'},{fim:'2026-11-31'},{quantidade:0},
    {quantidade:1.5},{quantidade:501},{servico:'inexistente'},{unidadeId:'ausente'}])
    assert.ok(simular(base,{...plano,...patch}).erro);
});

test('verifica plataforma exigida pela unidade e evidência dos equipamentos selecionados até o fim', () => {
  const comPlataforma = {...base, pessoas:[{...pessoa, treinamentos:[...pessoa.treinamentos,curso('PEMT')]}],
    unidades:[{...unidade, requisitos:['NR-06','PEMT']}]};
  assert.equal(simular(comPlataforma,plano).completo,false);
  const reserva = {...plano,equipamentoIds:['m']};
  assert.equal(simular(comPlataforma,reserva).completo,true);
  for (const patch of [{unidades:[]},{validade:hoje},{comprovante:''},{nome:'Ferramenta'}])
    assert.equal(simular({...comPlataforma,equipamentos:[{...equipamento,...patch}]},reserva).completo,false);
  assert.equal(simular(base,{...plano,equipamentoIds:['ausente']}).completo,false);
});

test('evita dupla alocação de pessoa e equipamento até no último dia, ignorando o próprio plano', () => {
  const reserva = {...plano,equipamentoIds:['m']};
  const conflito = {...reserva,id:'e2',inicio:fim,fim:'2026-01-12'};
  const r = simular({...base,equipes:[conflito]},reserva);
  assert.equal(r.completo,false);
  assert.match(r.todos[0].motivos.join(' '),/alocado/);
  assert.match(r.impeditivos.join(' '),/outra equipe/);
  assert.equal(simular({...base,equipes:[reserva]},reserva).completo,true);
  assert.equal(simular({...base,equipes:[{...conflito,inicio:'2026-01-09'}]},reserva).completo,true);
});

test('alertas ordenam faixas até 60 dias, sem duplicação, inativos ou vínculos não aplicáveis', () => {
  const datas = ['2025-12-31',hoje,'2026-01-08','2026-01-16','2026-01-31','2026-03-02','2026-03-03',''];
  const treinamentos = datas.map((d,i) => ({...curso('Documento '+i),validade:d}));
  const alvo = {...pessoa,treinamentos:[...treinamentos,treinamentos[0]],
    habilitacoes:[{...acesso,status:'na',validade:hoje}]};
  const alertas = alertasIndustriais({...base,pessoas:[alvo,{...alvo,id:'x',ativo:false}]});
  assert.deepEqual(alertas.map(a => a.dias),[-1,0,7,15,30,60]);
  assert.deepEqual(alertas.map(a => a.faixa),['Vencido','Crítico','Crítico','Prioridade alta','Renovar','Planejar']);
  const outros = alertasIndustriais({...base,unidades:[{...unidade,validade:hoje}],equipamentos:[{...equipamento,validade:hoje}],
    pessoas:[{...pessoa,habilitacoes:[{...acesso,validade:hoje}]}]});
  assert.deepEqual(outros.map(a => a.tipo).sort(),['equipamento','pessoa','unidade']);
});
