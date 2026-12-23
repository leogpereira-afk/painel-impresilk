import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { transformSync } from 'esbuild';
import { leituraComPrazo } from '../src/services/leituraComPrazo.js';

const fonte = readFileSync(new URL('../src/services/pcp-comercial.js', import.meta.url), 'utf8');
const { code } = transformSync(fonte.replace(/^import .*;$/gm, ''), { format:'cjs', target:'es2022' });
function servico(resposta, getToken=()=>'teste') {
  const chamadas = [], modulo = { exports:{} };
  vm.runInNewContext(code, {
    module:modulo, API:'https://teste.invalid', mensagemDoStatus:status=>'Falha '+status,
    leituraComPrazo, getToken, comCracha:async (url, opcoes)=>{
      chamadas.push({url, opcoes});
      return resposta;
    },
  });
  return { chamadas, consultar:modulo.exports.consultarPcpComercial };
}
const lista = { ordens:[], geral:false, podeAnotar:true, podeMover:false };
const detalhe = { ordem:{id:'op-14'}, observacoes:[], movimentacoes:[] };
const ok = dados=>({ok:true, status:200, json:async()=>dados});

test('fotos e aprovação respeitam a sessão e a confirmação específica de cada comando',async()=>{
  for(const [action,dados] of [['fotos',{fotos:[]}],['foto',{foto:{id:'f',imagem:'data:image/jpeg;base64,QA=='}}],
    ['anexar',{ok:true,id:'f'}],['aprovacao',detalhe]]){
    const corpo={action,id:'op-14',fotoId:'f'};
    const s=servico(ok(dados));
    assert.deepEqual(await s.consultar(corpo),dados);
    assert.equal(s.chamadas.length,1);
    await assert.rejects(servico(ok({})).consultar(corpo),{status:502});
  }
});

test('tempos e pessoas exigem respostas completas e a correção tem uma única tentativa de escrita',async()=>{
  for(const [action,dados] of [
    ['pessoas',{pessoas:[{id:'f1',nome:'Equipe A'}]}],
    ['metricas',{ordens:[{id:'a',etapa:'producao',passagens:[]}],consultadoEm:'2026-12-23T10:00:00Z'}],
  ]){
    assert.deepEqual(await servico(ok(dados)).consultar({action}),dados);
    await assert.rejects(servico(ok({})).consultar({action}),{status:502});
  }
  const {consultar,chamadas}=servico(ok(detalhe));
  assert.deepEqual(await consultar({action:'atribuir',id:'op-14'}),detalhe);
  assert.equal(chamadas.length,1);
});

test('o painel de retrabalho é uma leitura cancelável e rejeita respostas incompletas',async()=>{
  const corpo={ocorrencias:[{id:'op-14',emRetrabalho:true}],consultadoEm:'2026-12-23T03:00:00Z'};
  const pedido={action:'retrabalhos'};
  assert.deepEqual(await servico(ok(corpo)).consultar(pedido),corpo);
  for(const dados of [lista,{ocorrencias:[null]},{ocorrencias:[]}]){
    await assert.rejects(servico(ok(dados)).consultar(pedido),{status:502});
  }
  const controle=new AbortController();
  controle.abort();
  const {consultar,chamadas}=servico(ok(corpo));
  await assert.rejects(consultar(pedido,controle.signal),{name:'AbortError'});
  assert.equal(chamadas.length,0);
});

test('PCP usa o crachá do Painel, ignora cache e envia cada comando uma única vez', async()=>{
  const pedidos = [
    {action:'listar',periodo:30},
    {action:'detalhe',id:'op-14'},
    {action:'observar',id:'op-14',texto:'Retirada combinada',chave:'uuid'},
    {action:'mover',id:'op-14',etapa:'pronto',versao:1,chave:'uuid'},
  ];
  for(const pedido of pedidos){
    const dados=pedido.action==='listar'?lista:detalhe;
    const {consultar,chamadas}=servico(ok(dados));
    const {signal}=new AbortController();
    assert.deepEqual(await consultar(pedido, signal),dados);
    assert.equal(chamadas.length,1);
    const [{url,opcoes}]=chamadas;
    assert.equal(url,'https://teste.invalid/painel-pcp-comercial');
    assert.equal(opcoes.method,'POST');
    assert.equal(opcoes.cache,'no-store');
    assert.equal(opcoes.headers['Content-Type'],'application/json');
    assert.deepEqual(JSON.parse(opcoes.body),pedido);
    assert.equal(opcoes.signal.aborted,false);
  }
});

test('PCP preserva recusas de acesso, conflito de versão e indisponibilidade',async()=>{
  for(const status of [401,403,409,503]){
    const {consultar,chamadas}=servico({ok:false,status,json:async()=>({erro:'Recusa de teste'})});
    await assert.rejects(consultar({action:'mover',id:'op-14'}),{status,message:'Recusa de teste'});
    assert.equal(chamadas.length,1);
  }
});

test('PCP rejeita respostas incompletas em vez de apagar a fila ou confirmar uma gravação',async()=>{
  for(const [action,corpo] of [['listar',{}],['listar',{ordens:null}],['listar',{ordens:[null]}],
    ['detalhe',{...detalhe,ordem:{id:'outra-os'}}],['observar',{}],['mover',null]]){
    await assert.rejects(servico(ok(corpo)).consultar({action,id:'op-14'}),{status:502});
  }
});

test('nenhum outro comando é enviado ao PCP',async()=>{
  const {consultar,chamadas}=servico(ok(detalhe));
  await assert.rejects(consultar({action:'finalizar',id:'op-14'}),{status:400});
  assert.equal(chamadas.length,0);
});

test('PCP descarta a fila e a confirmação de gravação se o crachá mudar',async()=>{
  for (const action of ['listar','observar']) {
    let token='inicial';
    const {consultar,chamadas}=servico(ok(action==='listar'?lista:detalhe),()=>token);
    const resposta=consultar({action,id:'op-14'});
    token='novo';
    await assert.rejects(resposta,{status:401});
    assert.equal(chamadas.length,1);
  }
});

test('cancelar leitura interrompe a fonte e preserva a indicação de cancelamento',async()=>{
  const pendente=new Promise(()=>{});
  const {consultar,chamadas}=servico(pendente);
  const controle=new AbortController();
  const p=consultar({action:'listar'},controle.signal);
  controle.abort();
  await assert.rejects(p,{name:'AbortError'});
  await assert.rejects(consultar({action:'detalhe',id:'op-14'},controle.signal),{name:'AbortError'});
  assert.equal(chamadas.length,1);
  assert.equal(chamadas[0].opcoes.signal.aborted,true);
});
