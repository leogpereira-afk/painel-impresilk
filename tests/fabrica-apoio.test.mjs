import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pedidoDeMapa,rotaMaps,sede,mapaPino,mapaSede} from '../src/lib/fabrica-mapa.mjs';
import {resumirFicha,consultarPerfil} from '../supabase/functions/painel-fabrica-3d/perfil.mjs';
import {atenderFabrica} from '../supabase/functions/painel-fabrica-3d/consulta.mjs';
import {canalDaEquipe} from '../src/lib/fabrica-equipe.mjs';

test('O mapa só recebe destinos públicos conhecidos e monta os parâmetros sem dados da O.S.',()=>{
  for(const id of [21,23,24,25,28,29,38,17,34]){
    const opt=pedidoDeMapa(String(id));
    assert.equal(opt.tipo,'rota');
    assert.match(opt.alvo,/Montes Claros, MG$/);
  }
  for(const i of ['../a','constructor','__proto__',null,{},'http://invalid','pop-abc-01?a'])assert.equal(pedidoDeMapa(i),null);
  assert.equal(pedidoDeMapa('pop-mont-02').tipo,'escola');
  assert.equal(new URL(mapaPino).searchParams.get('query'),'-16.7126121,-43.8594299');
  assert.equal(new URL(mapaSede).searchParams.get('q'),sede);
  const alvo='Rua X & destination=abc # /?',via='Rua Y, 20';
  const a=new URL(rotaMaps('ida',alvo,via,'driving'));
  assert.equal(a.hostname,'www.google.com');
  assert.deepEqual(Object.fromEntries(a.searchParams),{api:'1',origin:sede,destination:alvo,waypoints:via,travelmode:'driving'});
  const b=new URL(rotaMaps('volta',alvo,via,'walking'));
  assert.deepEqual(Object.fromEntries(b.searchParams),{api:'1',origin:alvo,destination:sede,travelmode:'walking'});
  assert.equal(new URL(rotaMaps('chegar',alvo,via,'driving')).searchParams.has('origin'),false);
  assert.equal(rotaMaps('ida',' ','','driving'),null);
  assert.equal(rotaMaps('ida','A','','xx'),null);
});
test('Idade no calendário civil, vencimento hoje e em 60 dias, ausência e renovação coexistem',()=>{
  const pessoa={nascimento:'1990-01-02',nome:'nunca retornar',documento:'oculto'};
  const lista=['2025-12-31','2026-01-01','2026-03-02','2026-03-03',null,'2026-02-30']
    .map(fim=>({categoria:'ASO',fim,arquivo:'não retornar',agenda:'2026-01-05'}));
  lista.push({categoria:'Outro',fim:'2026-01-01'});
  const res=resumirFicha(pessoa,lista,'2026-01-01');
  assert.equal(res.idade,35);
  assert.equal(resumirFicha(pessoa,[],'2026-01-02').idade,36);
  assert.equal(resumirFicha({nascimento:'2026-02-30'},[],'2026-03-01').idade,null);
  assert.equal(resumirFicha({nascimento:'2031-07-15'},[],'2026-01-01').idade,null);
  assert.deepEqual(res.exames,[
    {categoria:'ASO',vencido:1,proximo:2,valido:1,indefinido:2,agendado:true},
    {categoria:'Exame Periódico',vencido:0,proximo:0,valido:0,indefinido:0,agendado:false},
  ]);
  assert.deepEqual(resumirFicha({...pessoa,direcao:'true'},lista,'2026-01-01').exames,[]);
  assert.doesNotMatch(JSON.stringify(res),/nascimento|arquivo|nome|agenda"|documento|1990/);
});
test('O canal só reconhece fichas do último quadro confirmado com administração do RH',async()=>{
  const quadro={pessoas:[{id:'abc',nome:'Pessoa Demonstração'}],organograma:{documento:{setores:[{id:'k'}],pessoas:[{id:'abc',setorId:'k'}],fora:[]}}};
  const porta={postMessage:q=>{porta.informe=q;},close(){}};
  const ponte=canalDaEquipe(async()=>Response.json(quadro));
  await ponte.atender(porta);
  const chave=porta.informe.pessoas[0].chave;
  assert.equal(ponte.perfil(chave),undefined);
  quadro.podeGerirRH=true;await ponte.atender(porta);
  assert.equal(ponte.perfil(chave).nome,'Pessoa');
  assert.equal(ponte.perfil('abc'),undefined);
  assert.doesNotMatch(JSON.stringify(porta.informe),/idade|nascimento|exames|cpf/i);
  quadro.organograma.documento.fora=['abc'];await ponte.atender(porta);
  assert.equal(ponte.perfil(chave),undefined);
  ponte.fechar();
});
test('A leitura individual exige a conta titular e outro acesso de ADMIN_RH, sem baixar a maquete',async()=>{
  let consultou=0;
  const autorizado={sub:'gestao',exp:Date.now()/1000+60};
  const chave='0'.repeat(24);
  const pedido=(op={})=>atenderFabrica(new Request('https://empresa.test/servico',{headers:{'x-ficha-rh':chave,...op.headers}}),{
    autenticar:()=>autorizado,autorizado:()=>true,obter(){throw Error('Não carregar pacote');},
    perfil(){consultou++;return {idade:null,exames:[]};},...op,
  });
  assert.equal((await pedido({autenticar:()=>null})).status,401);
  assert.equal((await pedido({headers:{Origin:'https://outro.test'}})).status,403);
  assert.equal((await pedido({headers:{'x-ficha-rh':'123'}})).status,403);
  assert.equal((await pedido({autorizado:()=>false})).status,403);
  assert.equal(consultou,0);
  assert.equal((await pedido({perfil:()=>null})).status,403);
  let n=0;
  assert.equal((await pedido({autorizado:()=>++n===1})).status,403);
  const resp=await pedido();
  assert.equal(resp.status,200);
  assert.match(resp.headers.get('cache-control'),/no-store/);
  assert.deepEqual(await resp.json(),{idade:null,exames:[]});
  const tabelas=[];
  const sb={from(n){tabelas.push(n);return this;},select(){return this;},eq(){return this;},
    maybeSingle:()=>({data:{colaborador_id:'a'}}),limit:()=>({data:[]})};
  assert.equal(await consultarPerfil(sb,'gestao',chave),null);
  assert.deepEqual(tabelas,['acesso_conta','perfis']);
});
test('A ficha é lida por ID e revalidada ao final, sem dados clínicos nem funcionários fora do quadro',async()=>{
  const id='pessoa-exemplo';
  const chave=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('fabrica/perfil/'+id))).slice(0,12),b=>b.toString(16).padStart(2,'0')).join('');
  const estado={fora:[],ativa:true,status:'ativo',permissoes:0};
  const sb={from(t){
    let coluna;
    const q={select(c){assert.doesNotMatch(c,/cpf|nome|arquivo|clinica|telefone|salario/i);coluna=c;return q;},
      eq(){return q;},or(){return q;},order(){return q;},limit(){
        if(t==='perfis')return {data:[{colaborador_id:(++estado.permissoes%2===0&&!estado.ativa)?'outro':'admin'}]};
        if(t==='registros')return {data:[{id}]};
        return q;
      },maybeSingle(){
        if(t==='acesso_conta')return {data:{colaborador_id:'admin'}};
        if(t==='painel_organograma_versoes')return {data:{fora:estado.fora}};
        assert.match(coluna,/dataNascimento/);
        return {data:{status:estado.status,nascimento:'1997-02-28',empresa:'Impresilk'}};
      },in(){return {data:[{fim:'1999-01-02',categoria:'ASO'}]};}};
    return q;
  }};
  const a=await consultarPerfil(sb,'gestao',chave);
  assert.equal(a.exames[0].vencido,1);assert.equal(estado.permissoes,2);
  estado.ativa=false;
  assert.equal(await consultarPerfil(sb,'gestao',chave),null);
  estado.ativa=true;estado.fora=[id];
  assert.equal(await consultarPerfil(sb,'gestao',chave),null);
  estado.fora=[];estado.status='inativo';
  assert.equal(await consultarPerfil(sb,'gestao',chave),null);
});
