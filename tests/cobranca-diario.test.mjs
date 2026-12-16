import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

async function teste(resposta, status=200) {
  const arquivo=await readFile(new URL('../src/services/cobrancas.js',import.meta.url),'utf8');
  const mod=arquivo.replace(/import .* from ".*sessao.js";/,`
    const mensagemDoStatus = status => 'erro '+status;
    const comCracha=async()=>Response.json(${JSON.stringify(resposta)},{status:${status}});
  `).replace(/import .* from ".*api.js";/,'const API="https://demo.invalid";');
  return import('data:text/javascript;base64,'+Buffer.from(mod).toString('base64'));
}
test('diário • um retorno HTTP 200 sem o mapa de clientes não quer dizer que ninguém foi chamado',async()=>{
  for(const r of [{},{valor:null},{ok:false,valor:{}},{valor:[]},{valor:'não disponível'},{valor:{a:null}},{valor:{a:{chamados:[]}}}]){
    await assert.rejects((await teste(r)).lerCobrancas(),/diário/);
  }
});
test('diário • identifica negativa de acesso para remover a leitura anterior',async()=>{
  for(const status of [401,403,503]){
    await assert.rejects((await teste({erro:'recusado'},status)).lerCobrancas(),e=>e.status===status);
  }
});
test('diário • permite mapa vazio confirmado e devolve o retorno do servidor após gravação',async()=>{
  assert.deepEqual(await (await teste({valor:{}})).lerCobrancas(),{});
  const valor={DEMO:{cliente:'Demo',chamados:{ch1:{data:'2026-01-02',canal:'Ligação'}}}};
  const s=await teste({ok:true,valor});
  assert.deepEqual(await s.lerCobrancas(),valor);
  assert.deepEqual(await s.salvarChamado('DEMO',{cliente:'Demo',chamadoId:'ch1',chamado:{}}),valor);
  assert.deepEqual(await s.salvarPrioridade('DEMO',{cliente:'Demo',prioridade:'alta'}),valor);
});
