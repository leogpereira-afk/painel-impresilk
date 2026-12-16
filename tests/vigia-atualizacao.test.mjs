import test from 'node:test';
import assert from 'node:assert/strict';
import {situacaoFontes} from '../supabase/functions/_shared/frescor-painel.mjs';
import {verificarCarga} from '../scripts/lib/conferir-atualizacao.mjs';

const agora=Date.parse('2026-12-15T12:00:00Z');
const atual=(minutos=0)=>['recebiveis','pagar','bancos','orcamentos','ordens','recebidos_os']
  .map(chave=>({chave,atualizado_em:new Date(agora-minutos*60000).toISOString()}));

test('atualiza antes de 25 minutos apenas se houver fonte em risco',()=>{
  assert.equal(situacaoFontes(atual(14),agora).precisaAtualizar,false);
  const antes=situacaoFontes(atual(15),agora);
  assert.equal(antes.precisaAtualizar,true);
  assert.deepEqual(antes.fontes,[]);
  assert.equal(antes.ok,true);
  const fontes=atual(1);
  fontes[5]=atual(26)[5];
  const depois=situacaoFontes(fontes,agora);
  assert.equal(depois.ok,false);
  assert.deepEqual(depois.fontes,['recebidos_os']);
});

test('não considera fonte ausente, inválida ou no futuro em dia',()=>{
  const fontes=atual().slice(0,5);
  fontes[0].atualizado_em='inválida';
  fontes[3]=atual(-10)[3];
  assert.deepEqual(situacaoFontes(fontes,agora).fontes,['recebiveis','orcamentos','recebidos_os']);
});

test('a agenda não depende de autorização do GitHub no banco e confere a carga após a escrita',async()=>{
  const consultar=linhas=>async(url,opts)=>{
    assert.ok(url.endsWith('/painel-vigia'));
    assert.equal(opts.headers['x-token'],'simulado');
    assert.equal(opts.redirect,'error');
    return Response.json(situacaoFontes(linhas,agora));
  };
  assert.equal(await verificarCarga('simulado',false,consultar(atual(0))),false);
  assert.equal(await verificarCarga('simulado',false,consultar(atual(18))),true);
  assert.equal(await verificarCarga('simulado',true,consultar(atual(4))),false);
  await assert.rejects(verificarCarga('simulado',true,consultar(atual().slice(0,5))),/recebidos_os/);
  await assert.rejects(verificarCarga('simulado',true,async()=>Response.json({ok:true})),/incompleta/);
  await assert.rejects(verificarCarga('simulado',false,async()=>new Response(null,{status:401})),/401/);
});

test('verificação do GitHub não dispara o próprio fluxo pelo vigia',async()=>{
  let verificacoes=0;
  for(const depois of [false,true]){
    await verificarCarga('simulado',depois,async(url,opcoes)=>{
      verificacoes++;
      assert.equal(new URL(url).pathname,'/functions/v1/painel-vigia');
      assert.deepEqual(JSON.parse(opcoes.body),{action:'vigiar'});
      assert.equal(opcoes.redirect,'error');
      return Response.json(situacaoFontes(atual(1),agora));
    });
  }
  assert.equal(verificacoes,2);
});
