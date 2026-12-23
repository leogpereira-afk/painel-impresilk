import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {fotosPcp,contarFotosPcp} from '../supabase/functions/painel-pcp-comercial/fotos.mjs';

const db=new PGlite();
const linha=async (sql,args=[]) => (await db.query(sql,args)).rows[0];
const sb={async rpc(nome,p){
  try{
    const {dados}=await (nome==='painel_pcp_comercial_fotos_contar'
      ?linha('select painel_pcp_comercial_fotos_contar($1) dados',[p.p_chaves])
      :linha('select painel_pcp_comercial_fotos_os($1,$2,$3) dados',[p.p_chave,p.p_foto,p.p_anexo]));
    return {data:dados};
  }catch(error){return {error};}
}};
const agora='2026-12-23T14:10:00Z';
const acesso={usuario:'operador',autor:'Equipe teste'};
const chave='pcp:'+'a'.repeat(64);
const outra='pcp:'+'b'.repeat(64);
const o={id:chave,podeAnotar:true,etapa:'designer',versao:'carimbo|4|designer'};
const exigir=(ok,status,msg)=>{if(!ok)throw Object.assign(Error(msg),{status});};
const executar=(b,ordem=o,a=acesso)=>fotosPcp(sb,a,{id:ordem?.id,...b},ordem,agora,exigir);
const imagem='data:image/jpeg;base64,'+Buffer.from('ffd8ffe000104a46494600010100000100010000ffc0000b080001000101011100ffda0008010100003f0055ffd9','hex').toString('base64');
const anexo=()=>({action:'anexar',fotoId:randomUUID(),versao:o.versao,observacao:' Vista da fachada ',imagem});
before(async()=>{
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create function painel_pcp_comercial_fila(p_id text,p_desde date)
    returns jsonb language sql as $$
      select jsonb_build_object('ordens',jsonb_build_array(jsonb_build_object('chave',p_id,'carimbo','carimbo','rev',4,
        'pcpId','origem','abertaMubisys',true)))
    $$;`);
  await db.exec(readFileSync('supabase/migrations/20261223104500_pcp_comercial_fotos.sql','utf8'));
  await db.exec('set role service_role');
});
after(async()=>db.close());

test('fotos privadas exigem autorização e vínculo para a O.S. exata',async()=>{
  for(const b of [{action:'fotos'},{action:'foto',fotoId:randomUUID()},anexo()]){
    await assert.rejects(executar(b,null),{status:404});
    await assert.rejects(executar({...b,id:outra}),{status:404});
    await assert.rejects(executar(b,{...o,podeAnotar:false}),{status:409});
  }
  await assert.rejects(executar({...anexo(),versao:'anterior'}),{status:409});
  await assert.rejects(executar(anexo(),{...o,etapa:'finalizado'}),{status:409});
});
test('imagens são validadas antes de qualquer gravação',async()=>{
  for(const valores of [{imagem:'data:image/svg+xml;base64,AAAA'},{imagem:'data:image/jpeg;base64,eHl6'},
    {imagem:'data:image/jpeg;base64,'+'A'.repeat(1000002)},{fotoId:'x'},{observacao:'a'.repeat(501)},{observacao:{}}]){
    await assert.rejects(executar({...anexo(),...valores}),{status:400});
  }
  assert.deepEqual(await executar({action:'fotos'}),{fotos:[]});
});
test('reenvio não duplica, imagem só vem por ID e continua acessível após a baixa',async()=>{
  const b={...anexo(),etapa:'pronto',autor:'Outro usuário',usuario:'outra',em:'1999-01-01'};
  const antes=await executar(b);
  assert.deepEqual(antes,{ok:true,id:b.fotoId});
  assert.deepEqual(await executar(b),antes);
  await assert.rejects(executar({...b,observacao:'Outro dado'}),{status:409});
  await assert.rejects(executar(b,o,{...acesso,usuario:'outro'}),{status:409});
  const {fotos}=await executar({action:'fotos'});
  assert.equal(fotos.length,1);
  const [meta]=fotos;
  assert.deepEqual(Object.keys(meta).sort(),['autor','em','etapa','id','observacao']);
  assert.equal(meta.autor,acesso.autor);
  assert.equal(meta.etapa,'designer');
  assert.equal(meta.observacao,'Vista da fachada');
  assert.equal(Date.parse(meta.em),Date.parse(agora));
  const ler={action:'foto',fotoId:b.fotoId};
  const {foto}=await executar(ler,{...o,etapa:'finalizado'});
  assert.deepEqual(foto,{...meta,imagem});
  await assert.rejects(executar(ler,{...o,id:outra}),{status:404});
  assert.deepEqual(await executar({action:'fotos'},{...o,id:outra}),{fotos:[]});
  await executar(anexo());
  const ordens=[{...o},{...o,id:outra}];
  await contarFotosPcp(sb,ordens);
  assert.deepEqual(ordens.map(ord=>ord.totalFotos),[2,0]);
});
test('não associa a foto a uma versão da O.S. que já mudou no banco',async()=>{
  const versao='carimbo|3|designer';
  await assert.rejects(executar({...anexo(),versao},{...o,versao}),{status:409});
});
test('sem acesso direto pelo navegador e sem atualização ou exclusão pelo serviço',async()=>{
  const r=await linha(`select
    has_table_privilege('authenticated','painel_pcp_comercial_fotos','select') ler,
    has_table_privilege('service_role','painel_pcp_comercial_fotos','update') alterar,
    has_table_privilege('service_role','painel_pcp_comercial_fotos','delete') excluir,
    has_function_privilege('anon','painel_pcp_comercial_fotos_os(text,uuid,jsonb)','execute') consultar,
    has_function_privilege('authenticated','painel_pcp_comercial_fotos_contar(text[])','execute') contar`);
  assert.deepEqual(r,{ler:false,alterar:false,excluir:false,consultar:false,contar:false});
});
