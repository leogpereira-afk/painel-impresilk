import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { buildSync, transformSync } from 'esbuild';
import { fileURLToPath } from 'node:url';

// Handlers e recorte reais. Apenas o login e as tabelas são simulados.
const bundle = buildSync({
  entryPoints:[fileURLToPath(new URL('../supabase/functions/_shared/cobranca-acesso.ts',import.meta.url))],
  bundle:true,format:'esm',platform:'neutral',target:'es2022',write:false,
});
const {acessoAItensCobranca} = await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const codigo = {};
for (const nome of ['painel-config', 'painel-crm']) {
  const fonte = readFileSync(new URL('../supabase/functions/' + nome + '/index.ts',import.meta.url),'utf8');
  codigo[nome] = transformSync(fonte.replace(/^import .*;\s*$/gm,''),{loader:'ts',target:'es2022'}).code;
}
function ambiente(nome='painel-config', perfil='individual') {
  const sessao = {sub:perfil,perms:perfil.startsWith('curinga')?['*']:['contas-atrasadas'],master:perfil==='direcao'};
  const chamadas = [], consultas = [];
  const linhas = {
    ov_rec: ['10','20','conferencia-baixa:44','conferencia-baixa:55'].map(id=>({id,registro:{cobrado:true}})),
    cobrancas: ['CLIENTE A','CLIENTE B','COMPARTILHADO'].map(id=>({id,registro:{cliente:id}})),
    registro_lixeira: [['cobrancas','CLIENTE B'],['ov_rec','20'],['marketing','m']].map(([colecao,id])=>({id:colecao+':'+id,registro:{colecao,id,registro:{nome:id}}})),
  };
  const ordens = [
    {id:'1',numero:'44',tipo:'Normal',cliente:'Cliente Á',vendedor:'Pessoa A'},
    {id:'2',numero:'55',tipo:'Normal',cliente:'Cliente B',vendedor:'Pessoa B'},
    {id:'3',numero:'66',tipo:'Normal',cliente:'Compartilhado',vendedor:'Pessoa A'},
    {id:'4',numero:'77',tipo:'Normal',cliente:'Compartilhado',vendedor:'Pessoa B'},
  ];
  const recebiveis=[{id:'10',os:'44',cliente:'Cliente Á'},{id:'20',os:'55',cliente:'Cliente B'}];
  const sb = {
    from(tabela) {
      const filtro = {};
      return {
        select(){return this;},eq(k,v){filtro[k]=v;return this;},order(){return this;},
        range(a,b){return {data:linhas[filtro.colecao].slice(a,b+1)};},
        in(chave,ids) {
          assert.equal(tabela,'painel_cache');
          return {data:ids.map(chave=>({chave,valor:{ordens,recebiveis}[chave]}))};
        },
        maybeSingle(){
          if (tabela==='acesso_conta') {
            consultas.push(filtro.usuario);
            assert.equal(filtro.usuario,perfil);
            return {data:{id:perfil,ativo:true}};
          }
          if (tabela==='painel_contas') return {data:{vendedor_id:perfil==='semVinculo'?null:'1',permissoes:sessao.perms}};
          if (tabela==='painel_cache') return perfil.toLowerCase().endsWith('indisponivel')?{error:{}}:
            {data:{valor:{completo:true,vendedores:[{id:'1',nome:'Pessoa A'},{id:'2',nome:'Pessoa B'}]}}};
          if (filtro.colecao==='cobranca_supervisao') return {data:{registro:{contaId:'autorizada'}}};
          if (filtro.colecao==='comercial_config') return {data:null};
          return {data:linhas[filtro.colecao].find(r=>r.id===filtro.id)};
        },
      };
    },
    async rpc(funcao,args){chamadas.push({funcao,args});return {data:{estado:'ok'}};},
  };
  let handler;
  vm.runInNewContext(codigo[nome], {
    Deno:{env:{get:()=> 'teste'},serve:fn=>{handler=fn;}},
    acessoAItensCobranca,createClient:()=>sb,verificarJwt:async()=>sessao,crachaRevogado:async()=>false,
    Request,Response,console:{error(){}},
  });
  async function enviar(body) {
    const r = await handler(new Request('https://teste.invalid',{method:'POST',headers:{authorization:'Bearer teste'},body:JSON.stringify(body)}));
    return {status:r.status,body:await r.json()};
  }
  return {chamadas,consultas,enviar};
}
for (const perfil of ['individual','curinga']) {
  test(perfil+' recebe apenas marcações e diários do próprio escopo, inclusive depois da escrita',async()=>{
    const {enviar,consultas,chamadas}=ambiente('painel-config',perfil);
    for (const [chave,patch,ids] of [
      ['ov_rec',{'10':{cobrado:true}},['10','conferencia-baixa:44']],
      ['cobrancas',{'CLIENTE A':{cliente:'Cliente Á',prioridade:'alta'}},['CLIENTE A']],
    ]) {
      for (const action of ['get','merge']) {
        const r=await enviar({action,chave,patch});
        assert.equal(r.status,200);assert.deepEqual(Object.keys(r.body.valor),ids);
      }
    }
    assert.equal(consultas.length,4);
    assert.deepEqual(chamadas.map(x=>x.funcao),['painel_registro_gravar','cobranca_priorizar']);
  });
  test(perfil+' não acessa, edita ou exclui itens alheios nem notas de carteira compartilhada',async()=>{
    const {enviar,chamadas}=ambiente('painel-config',perfil);
    for (const [chave,id,proprio] of [
      ['ov_rec','20','10'],['ov_rec','conferencia-baixa:55','10'],
      ['cobrancas','CLIENTE B','CLIENTE A'],['cobrancas','COMPARTILHADO','CLIENTE A'],
    ]) {
      const patch={[proprio]:{cliente:proprio,prioridade:'alta'},[id]:{cliente:id,chamadoId:'abc',chamado:null}};
      assert.equal((await enviar({action:'merge',chave,patch})).status,403);
      assert.equal((await enviar({action:'removerId',chave,id})).status,403);
    }
    const patch={'CLIENTE A':{cliente:'Cliente B',chamadoId:'abc',chamado:{resumo:'Teste'}}};
    assert.equal((await enviar({action:'merge',chave:'cobrancas',patch})).status,403);
    assert.equal(chamadas.length,0);
    assert.equal((await enviar({action:'removerId',chave:'ov_rec',id:'10'})).status,200);
    assert.equal(chamadas[0].funcao,'painel_registro_retirar');
  });
  test(perfil+' só consulta o contato de um título próprio',async()=>{
    const {enviar,chamadas}=ambiente('painel-crm',perfil);
    for (const [tituloId,status] of [['20',403],['10',200]]) assert.equal((await enviar({action:'contatoCobranca',tituloId})).status,status);
    assert.deepEqual(chamadas.map(c=>c.args.p_titulo),['10']);
  });
}
test('a permissão geral no relatório não depende de permissão curinga',async()=>{
  for (const perfil of ['direcao','autorizada']) {
    const {enviar}=ambiente('painel-config',perfil);
    assert.equal(Object.keys((await enviar({action:'get',chave:'cobrancas'})).body.valor).length,3);
    assert.equal(Object.keys((await enviar({action:'get',chave:'ov_rec'})).body.valor).length,4);
    const crm=ambiente('painel-crm',perfil);
    assert.equal((await crm.enviar({action:'contatoCobranca',tituloId:'20'})).status,200);
  }
});
test('a lixeira não revela nem restaura cobranças de terceiros e preserva outros módulos',async()=>{
  const {enviar,chamadas}=ambiente('painel-config','curinga');
  const lista=await enviar({action:'lixeiraRegistros'});
  assert.deepEqual(lista.body.itens.map(x=>x.id),['marketing:m']);
  for (const id of ['cobrancas:CLIENTE B','ov_rec:20']) assert.equal((await enviar({action:'recuperarRegistro',id})).status,403);
  assert.equal((await enviar({action:'recuperarRegistro',id:'marketing:m'})).status,200);
  assert.deepEqual(chamadas.map(c=>c.args.p_lixeira_id),['marketing:m']);
  const semFonte=ambiente('painel-config','curingaIndisponivel');
  const outras=await semFonte.enviar({action:'lixeiraRegistros'});
  assert.deepEqual(outras.body.itens.map(x=>x.id),['marketing:m']);
  assert.equal((await semFonte.enviar({action:'recuperarRegistro',id:'marketing:m'})).status,200);
});
test('cache bruto continua exclusivo do serviço, inclusive para curinga',async()=>{
  const {enviar,consultas}=ambiente('painel-config','curinga');
  for (const chave of ['cache_recebiveis','cache_ordens']) assert.equal((await enviar({action:'get',chave})).status,401);
  assert.equal(consultas.length,0);
});
test('sem vínculo ou com falha na consulta, o CRM e os registros ficam protegidos',async()=>{
  for (const [perfil,status] of [['semVinculo',403],['indisponivel',503]]) {
    const config=ambiente('painel-config',perfil);
    for (const chave of ['ov_rec','cobrancas']) {
      for (const action of ['get','merge','removerId']) assert.equal((await config.enviar({action,chave,patch:{10:{}},id:'10'})).status,status);
    }
    assert.equal(config.chamadas.length,0);
    const crm=ambiente('painel-crm',perfil);
    assert.equal((await crm.enviar({action:'contatoCobranca',tituloId:'10'})).status,status);
    assert.equal(crm.chamadas.length,0);
  }
});
