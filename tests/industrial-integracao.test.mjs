import test from 'node:test';
import assert from 'node:assert/strict';
import { previaIndustrial } from '../src/review/passaportes.mjs';
import { integrarRH, simular, vigente, SERVICOS } from '../src/lib/passaporte-industrial.mjs';
import { modeloValido, reservasValidas, vinculosValidos } from '../supabase/functions/painel-industrias/modelo.mjs';

const hoje='2026-12-16';
const {rh,dados}=previaIndustrial(hoje);
const ctx={...dados,hoje,pessoas:integrarRH(dados.pessoas,rh)};
const mesmoDia={...dados.equipes[0],id:'dia',inicio:hoje,fim:hoje,unidadeId:'demo-0',extras:['NR-35','PEMT'],pessoaIds:['rh-0','rh-3'],equipamentoIds:['eq-0']};
test('reserva simulada e carteira versionada concordam por unidade, período, equipamento e serviço',()=>{
  const ativos=new Set(rh.filter(p=>p.ativo).map(p=>p.id));
  for(const u of dados.unidades)for(const servico of Object.keys(SERVICOS))for(const fim of [hoje,'2026-12-18','2027-01-30']){
    for (const equipamentoIds of [['eq-0'],[],['eq-2']]) {
      const plano={...mesmoDia,unidadeId:u.id,servico,fim,equipamentoIds};
      const copia={...dados,equipes:[...dados.equipes,plano]};
      assert.ok(modeloValido(copia));
      assert.ok(vinculosValidos(copia,dados,ativos));
      assert.equal(simular(ctx,plano).completo,reservasValidas(copia,dados,hoje),JSON.stringify(plano));
    }
  }
  assert.equal(simular(ctx,mesmoDia).completo,true);
  assert.equal(simular(ctx,{...mesmoDia,equipamentoIds:[]}).completo,false);
  const comReserva={...ctx,equipes:[...dados.equipes,mesmoDia]};
  assert.equal(simular(comReserva,{...mesmoDia,id:'outra'}).completo,false);
});
test('ASO aceita apenas conferência com datas, sem referência a dados clínicos ou validade indeterminada',()=>{
  const t={nome:'ASO',comprovante:'Conferido',emissao:hoje,validade:'2027-01-01'};
  assert.ok(vigente(t,hoje));
  assert.equal(vigente({...t,comprovante:'Arquivo'},hoje),false);
  assert.equal(vigente({...t,semVencimento:true,validade:''},hoje),false);
});
test('um novo vínculo de RH não copia o cadastro e não aprova o colaborador',()=>{
  const pessoa={id:'rh-8',competencias:[],habilitacoes:[],treinamentos:[]};
  const copia={...dados,pessoas:[...dados.pessoas,pessoa]};
  assert.ok(modeloValido(copia));
  const pessoas=integrarRH(copia.pessoas,rh);
  const r=simular({...ctx,pessoas},mesmoDia);
  assert.equal(r.todos.find(a=>a.p.id===pessoa.id).status,'semCadastro');
  assert.ok(!r.disponiveis.some(a=>a.p.id===pessoa.id));
  assert.equal(modeloValido({...copia,pessoas}),false);
});

test('na primeira abertura todos os ativos do RH aparecem, sem gravar cópias ou conceder acesso',()=>{
  const lista=integrarRH([],rh).filter(p=>p.ativo);
  assert.deepEqual(lista.map(p=>p.id),rh.filter(p=>p.ativo).map(p=>p.id));
  assert.ok(lista.every(p=>!p.treinamentos.length&&!p.habilitacoes.length));
  assert.equal(simular({...ctx,pessoas:lista},mesmoDia).disponiveis.length,0);
  const comFichas=integrarRH(dados.pessoas,rh);
  assert.equal(new Set(comFichas.map(p=>p.id)).size,lista.length);
  assert.equal(comFichas.length,lista.length);
});

test('primeira gravação preserva o ID e os registros industriais, sem copiar perfil ou foto do RH',async()=>{
  const {atualizarPassaporte}=await import('../src/lib/passaporte-industrial.mjs');
  const ficha={...rh[8],foto:'retrato',habilitacoes:[],treinamentos:dados.pessoas[0].treinamentos};
  const nova=atualizarPassaporte(dados.pessoas,ficha.id,ficha);
  assert.equal(nova.length,dados.pessoas.length+1);
  const p=nova.at(-1);
  assert.deepEqual(p,{id:ficha.id,competencias:[],treinamentos:ficha.treinamentos,habilitacoes:[]});
  const atual=atualizarPassaporte(nova,p.id,{habilitacoes:dados.pessoas[0].habilitacoes});
  assert.equal(atual.length,nova.length);
  assert.deepEqual(atual.at(-1).treinamentos,p.treinamentos);
  assert.equal(modeloValido({...dados,pessoas:atual}),true);
  assert.equal(vinculosValidos({...dados,pessoas:atual},dados,new Set(rh.filter(p=>p.ativo).map(p=>p.id))),true);
  const atualRH=rh.map(a=>a.id===p.id?{...a,nome:'Nome novo',foto:'retrato novo'}:a);
  const r=integrarRH(atual,atualRH).find(a=>a.id===p.id);
  assert.equal(r.nome,'Nome novo');
  assert.equal(r.foto,'retrato novo');
  assert.equal(r.habilitacoes.length,p.habilitacoes.length+dados.pessoas[0].habilitacoes.length);
});
