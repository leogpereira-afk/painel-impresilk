import test from 'node:test';
import assert from 'node:assert/strict';
import {diferencasDiario,revisarDiario} from '../src/lib/diario-revisao.mjs';
import {alterarDiario,verDiario} from '../supabase/functions/_shared/diario-bordo.mjs';

const dir={direcao:true},cadastros=[{id:'p'}];
const inicial={id:crypto.randomUUID(),versao:1,diarioBordo:[]};
const pedido={id:null,rhId:'p',nome:'Teste',setor:'',rotina:{
  role:' Financeiro ',agenda:'Agenda',system:'Registro',pic:0,rows:[['07h30–08h00',['Editar','Ler','Atualizar','Examinar',' ']]]
}};
const gravar=(base,dados)=>alterarDiario(base,dir,{...dados,idCiclo:base.id,versao:base.versao},cadastros);
const base=gravar(inicial,pedido);
const atual=verDiario(base,dir);
const edicao={...pedido,id:atual.pessoas[0].id};

test('Diário reconhece o cadastro já salvo após perder a resposta, mesmo com normalização e setor inferido',()=>{
  const r=revisarDiario(verDiario(inicial,dir),atual,pedido);
  assert.equal(r.alvo.id,edicao.id);
  assert.equal(r.persistido,true);
  assert.deepEqual(diferencasDiario(pedido,r.alvo),[]);
});
test('Diário compara a atividade por dia e horário antes de resolver o conflito e mantém a versão do servidor',()=>{
  const outro=structuredClone(edicao);
  outro.rotina.rows[0][1][3]='Conferir';
  const novo=gravar(base,outro);
  const r=revisarDiario(atual,verDiario(novo,dir),edicao);
  assert.equal(r.persistido,false);
  assert.equal(r.conflito,true);
  assert.deepEqual(diferencasDiario(edicao,r.alvo),[{campo:'Quinta · 07h30–08h00',local:'Examinar',salvo:'Conferir'}]);
  assert.throws(()=>alterarDiario(novo,dir,{...edicao,idCiclo:base.id,versao:base.versao},cadastros),e=>e.status===409);
});
test('Diário recusa troca de titular, ciclo, remoção, falta de direção, leitura incompleta ou versões anteriores',()=>{
  for(const dados of [{...atual,direcao:false},{...atual,idCiclo:crypto.randomUUID()},{...atual,pessoas:[]},
    {...atual,pessoas:[{...atual.pessoas[0],rhId:'x'}]},{...atual,versao:1},{...atual,versao:undefined}]){
    assert.ok(revisarDiario(atual,dados,edicao).bloqueio);
  }
  assert.ok(revisarDiario(atual,atual,pedido).bloqueio);
});
test('Diário não reutiliza uma nova pessoa ambígua, nem cria outra por cima de um cadastro diferente',()=>{
  const duplicado={...atual,pessoas:[...atual.pessoas,{...atual.pessoas[0],id:crypto.randomUUID()}]};
  const antes=verDiario(inicial,dir);
  assert.ok(revisarDiario(antes,duplicado,pedido).bloqueio);
  assert.ok(revisarDiario(antes,atual,{...pedido,nome:'Outro nome'}).bloqueio);
  const pendente=revisarDiario(antes,antes,pedido);
  assert.equal(pendente.persistido,false);
  assert.equal(pendente.bloqueio,undefined);
});
