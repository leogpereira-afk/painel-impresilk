import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {alterarDiario,verDiario} from '../supabase/functions/_shared/diario-bordo.mjs';
import {apresentarCiclo} from '../supabase/functions/_shared/virada.mjs';
const ciclo={id:randomUUID(),versao:4,participantes:[],missoes:[],mural:[],historico:[]};
const rotina={pic:1,role:'Produção',agenda:'Agendar retorno.',system:'Atualizar ordem.',rows:[['07h30–08h00',Array(5).fill('Revisar a sequência.')]]};
const cadastros=[{id:'rh-a'}],dir={direcao:true,rhId:'rh-direcao'},colab={direcao:false,rhId:'rh-a'};
function pedido(c,extra){return {idCiclo:c.id,versao:c.versao,nome:'Pessoa de teste',rhId:'rh-a',rotina,...extra};}
test('titular e direção consultam, rascunho fica exclusivo da direção',()=>{
 const c=alterarDiario(ciclo,dir,pedido(ciclo),cadastros);
 const d=alterarDiario(c,dir,pedido(c,{rhId:null}),[]);
 assert.equal(verDiario(d,dir).pessoas.length,2);assert.equal(verDiario(d,colab).pessoas.length,1);
 assert.equal(verDiario(d,{rhId:null}).pessoas.length,0);assert.equal(verDiario(d,{rhId:'rh-b'}).pessoas.length,0);
 assert.equal(apresentarCiclo(d,dir).diarioBordo,undefined);
});
test('salvamento valida autorização, titular, horários e versão',()=>{
 const c=alterarDiario(ciclo,dir,pedido(ciclo),cadastros),id=c.diarioBordo[0].id;
 const mod=alterarDiario(c,dir,pedido(c,{id,rotina:{...rotina,role:'Estoque'}}),[]);
 assert.equal(mod.diarioBordo[0].rotina.role,'Estoque');assert.equal(c.diarioBordo[0].rotina.role,'Produção');
 assert.throws(()=>alterarDiario(c,colab,pedido(c,{id}),[]),e=>e.status===403);
 assert.throws(()=>alterarDiario(mod,dir,pedido(c,{id}),[]),e=>e.status===409);
 assert.throws(()=>alterarDiario(c,dir,pedido(c),cadastros),e=>e.status===409);
 assert.throws(()=>alterarDiario(c,dir,pedido(c,{id,rhId:null}),[]));
 assert.throws(()=>alterarDiario(c,dir,pedido(c,{id,rotina:{...rotina,rows:[...rotina.rows,...rotina.rows]}}),[]));
});
