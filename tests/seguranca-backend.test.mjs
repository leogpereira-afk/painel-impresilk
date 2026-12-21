import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';

async function funcao(nome,{revogada=false,erroBanco=false,linhas=[],unico=null,env={}}={}) {
 let handler;const operacoes=[];
 const banco={storage:{from:bucket=>({upload:async(caminho)=>{operacoes.push({storage:'upload',bucket,caminho});return {error:null};},remove:async(caminhos)=>{operacoes.push({storage:'remove',bucket,caminhos});return {error:null};}})},rpc:async (nome,args)=>{operacoes.push({nome,args});return erroBanco?{data:null,error:{message:'falha de gravação simulada'}}:{data:{gravou:2,contas:0,verificado:true},error:null};},from:tabela=>{let q; q=new Proxy({}, {get(_,key){if(key==='then')return(resolve,reject)=>Promise.resolve(erroBanco?{data:null,error:{message:'falha de gravação simulada'}}:{data:tabela==='painel_cache'?[{chave:'comercial_catalogo',valor:{vendedores:[{id:'1',nome:'Vendedora teste'}]}},{chave:'orcamentos',valor:[{id:'ficticio',vendedorNome:'Vendedora teste'}]}]:(globalThis.__testeLinhas??[]),error:null}).then(resolve,reject);if(key==='maybeSingle')return async()=>({data:globalThis.__testeUnico??null,error:null});return()=>q;}});operacoes.push({tabela});return q;}};
 globalThis.__testeBanco=banco;globalThis.__testeRevogada=revogada;globalThis.__testeLinhas=linhas;globalThis.__testeUnico=unico;
 globalThis.Deno={env:{get:chave=>env[chave]??'teste',toObject:()=>({})},serve:fn=>handler=fn};
 let s=await readFile(new URL(`../supabase/functions/${nome}/index.ts`,import.meta.url),'utf8');
 s=s.replace(/import \{ createClient \} from [^;]+;/,'const createClient=()=>globalThis.__testeBanco;')
 .replace(/import \{ verificarJwt, crachaRevogado \} from [^;]+;/,`const verificarJwt=async token=>token==='direcao'?{master:true,sub:'direcao'}:token==='glossario'?{sub:'pessoa',perms:['glossario']}:token==='vendas'?{sub:'vendas',vend:'Vendedora teste',perms:['orcamentos']}:token==='cobranca'?{sub:'cobranca',perms:['contas-atrasadas']}:token==='documentos'?{sub:'documentos',perms:['documentos']}:token==='manutencao'?{sub:'manutencao',perms:['manutencoes']}:token==='planilheiro'?{sub:'planilheiro',perms:['planilhas']}:token==='curinga'?{sub:'curinga',perms:['*']}:null;const crachaRevogado=async()=>globalThis.__testeRevogada;`);
 s='const console={...globalThis.console,error:()=>{}};\n'+s;
 const bundle=await build({stdin:{contents:s,loader:'ts',resolveDir:fileURLToPath(new URL('../supabase/functions/'+nome+'/',import.meta.url))},bundle:true,format:'esm',platform:'neutral',write:false});const code=bundle.outputFiles[0].text;await import('data:text/javascript;base64,'+Buffer.from(code+'\n//'+Math.random()).toString('base64'));
 return {operacoes,chamar:async (token,body)=>{const r=await handler(new Request('https://teste.invalid',{method:'POST',headers:{authorization:`Bearer ${token}`},body:JSON.stringify(body)}));return {status:r.status,body:await r.json()};}};
}
test('restauração não informa sucesso quando o banco recusa a gravação',async()=>{
 const f=await funcao('painel-backup',{erroBanco:true});
 const r=await f.chamar('direcao',{action:'restaurar',backup:{versao:2,sistema:'painel',painel:{config:{parametros:{teste:1}}}}});
 assert.equal(r.status,500);assert.notEqual(r.body.ok,true);
});
test('todas as operações privilegiadas de backup recusam sessão revogada',async()=>{
 const f=await funcao('painel-backup',{revogada:true});
 for(const action of ['status','restaurar','registrarManual','exportar','backupAgora']) {
  const r=await f.chamar('direcao',{action,backup:{versao:2,sistema:'painel',painel:{}}});
  assert.equal(r.status,401,action);assert.equal(r.body.semSessao,true,action);
 }
 assert.equal(f.operacoes.length,0,'sessão revogada não chega aos dados');
});
test('perfil de Glossário não lê nem escreve marcações comerciais e financeiras',async()=>{
 const f=await funcao('painel-config');
 for(const chave of ['ov_rec','ov_orc'])for(const action of ['get','merge']){
  const r=await f.chamar('glossario',{action,chave,patch:{exemplo:{motivo:'fictício'}}});assert.equal(r.status,403,`${action} ${chave}`);
 }
});
test('perfil autorizado mantém acesso às próprias marcações de orçamentos',async()=>{
 const f=await funcao('painel-config');const r=await f.chamar('vendas',{action:'get',chave:'ov_orc'});assert.equal(r.status,200);
});

test('substituição integral antiga é recusada sem apagar registros',async()=>{
 const f=await funcao('painel-config');
 for(const chave of ['config','ov_rec','ov_orc','compromissos','patrimonio'])assert.equal((await f.chamar('direcao',{action:'set',chave,valor:{}})).status,403);
 assert.equal(f.operacoes.length,0);
});

test('matriz de permissões confirma direção, vendas, cobrança e Glossário',async()=>{
 for(const perfil of ['direcao','vendas','cobranca','glossario']){
  const f=await funcao('painel-config');
  for(const chave of ['ov_rec','ov_orc'])for(const action of ['get','merge']){
   // O perfil cobrança sem vínculo não ganha acesso a todas as marcações.
   // Os casos com carteira vinculada ficam em escopo-cobranca-auxiliares.
   const permitido=perfil==='direcao'||(perfil==='vendas'&&chave==='ov_orc');
   const r=await f.chamar(perfil,{action,chave,patch:{ficticio:{motivo:'exemplo'}}});
   assert.equal(r.status,permitido?200:403,`${perfil}: ${action} ${chave}`);
  }
 }
});

/* DOCUMENTOS E ATIVOS — a tela nao tinha modulo nenhum ate 14/09/2026.
   A rota abria sem `Restrito`, o item entrava no menu fora do filtro, e o
   `MODULO_DO_TIPO` do painel-ativos so cobria marketing/licitacao/predial:
   documento, veiculo, maquina e seguro caiam no `if (!mod) return true`.
   Uma conta com um unico modulo de consulta lia E APAGAVA as certidoes da
   empresa, o contrato social, as apolices com a importancia segurada e a
   ficha dos carros. Esconder o item no menu nao resolvia nada: o corte que
   vale e este aqui, na porta de dados.

   `vendas` abaixo e exatamente o cenario do relatorio: a direcao criou a
   conta e marcou so "Orcamentos". */
const ABERTOS = ['documento', 'veiculo', 'maquina', 'seguro'];

test('conta com um módulo só não GRAVA documento, veículo, máquina nem seguro', async () => {
 const f = await funcao('painel-ativos');
 for (const tipo of ABERTOS) {
  const r = await f.chamar('vendas', {action:'salvar', item:{tipo, nome:'Certidão fictícia'}});
  assert.equal(r.status, 403, `salvar ${tipo} devia ser recusado`);
 }
 assert.equal(f.operacoes.filter(o=>o.nome).length, 0, 'recusa não chega a gravar');
});

test('conta com um módulo só não LISTA documento, veículo, máquina nem seguro', async () => {
 const f = await funcao('painel-ativos', {linhas: [
  ...ABERTOS.map(tipo => ({registro:{id:`${tipo}-1`, tipo, nome:`${tipo} da casa`}})),
  // tipo que o mapa nao conhece: tem de cair fora tambem (recusa por padrao).
  {registro:{id:'x-1', tipo:'inventado', nome:'tipo sem dono'}},
 ]});
 const r = await f.chamar('vendas', {action:'listar'});
 assert.equal(r.status, 200);
 assert.deepEqual(r.body.itens, [], 'nada desses tipos pode atravessar a listagem');
});

test('Documentos preserva os bens; documento legado sem titular exige autorização pessoal para leitura', async () => {
 const f = await funcao('painel-ativos', {linhas: ABERTOS.map(tipo => ({registro:{id:`${tipo}-1`, tipo, nome:'x'}}))});
 for (const tipo of ABERTOS) {
  const r = await f.chamar('documentos', {action:'salvar', item:{tipo, nome:'Alvará'}});
  assert.notEqual(r.status, 403, `${tipo} devia passar para quem tem o módulo`);
 }
 const l = await f.chamar('documentos', {action:'listar'});
 // Sem titular confirmado, documento/apólice não são presumidos empresariais.
 // O corte vale na resposta do servidor; veículo e máquina permanecem visíveis.
 assert.deepEqual(l.body.itens.map(i=>i.tipo).sort(), ['maquina','veiculo']);
});

test('quem cuida de Manutenções continua cadastrando veículo e máquina — e só isso', async () => {
 const f = await funcao('painel-ativos');
 // O mesmo carro tem duas telas: a validade do IPVA em Documentos e o gasto
 // em Manutencoes. Exigir so `documentos` trancaria a manutencao fora do
 // proprio cadastro dela.
 for (const tipo of ['veiculo','maquina','predial']) {
  const r = await f.chamar('manutencao', {action:'salvar', item:{tipo, nome:'Van'}});
  assert.notEqual(r.status, 403, `${tipo} devia passar para Manutenções`);
 }
 for (const tipo of ['documento','seguro']) {
  const r = await f.chamar('manutencao', {action:'salvar', item:{tipo, nome:'CND'}});
  assert.equal(r.status, 403, `${tipo} não é de Manutenções`);
 }
});

test('sem crachá nenhum a porta de ativos não responde', async () => {
 const f = await funcao('painel-ativos');
 for (const action of ['listar','salvar','remover','lixeira','restaurar','guardarArquivo','lerArquivo']) {
  const r = await f.chamar('nenhum', {action, id:'documento-1', item:{tipo:'documento',nome:'x'}, base64:'AA'});
  assert.equal(r.status, 401, action);
 }
});

/* SETOR: MANUTENÇÕES LÊ, PATRIMÔNIO MANDA.
 *
 * Até 15/09/2026 a chave `setores` valia só para `patrimonio`, e `barraChave`
 * respondia a mesma coisa para ler e para gravar. Quem tinha Manutenções e não
 * tinha Patrimônio levava 403 ao LER a lista de setores; o `Promise.all` de
 * src/pages/Manutencoes.jsx caía inteiro, `itens` ficava null, e a tela virava
 * a página de erro dizendo "Você não tem acesso a este módulo" — sobre um
 * módulo que a pessoa TEM. Eram 2 das 10 contas.
 *
 * O conserto abre a LEITURA e mantém a escrita fechada: setor apagado desmancha
 * a etiqueta de todo bem que estava nele, e isso continua sendo do Patrimônio.
 * O teste do caso ruim vem primeiro de propósito — é ele que falha se alguém
 * "simplificar" o LEITORES_EXTRA para valer nos dois sentidos.
 */
test('quem tem Manutenções LÊ os setores mas não os altera', async () => {
 const f = await funcao('painel-config');
 // O caso ruim: a leitura liberada não pode ter levado a escrita junto.
 for (const [action, corpo] of [
   ['merge', { patch: { qualquer: { sigla: 'XXX', nome: 'Inventado' } } }],
   ['removerId', { id: 'qualquer' }],
 ]) {
  const r = await f.chamar('manutencao', { action, chave: 'setores', ...corpo });
  assert.equal(r.status, 403, `${action} em setores tinha de ser recusado`);
 }
 // E o que o conserto existe para permitir.
 assert.equal((await f.chamar('manutencao', { action: 'get', chave: 'setores' })).status, 200,
   'ler setores com o módulo Manutenções é o motivo deste conserto');
});

test('o leitor extra de setores não vale para quem não tem nenhum dos dois módulos', async () => {
 const f = await funcao('painel-config');
 for (const action of ['get', 'merge'])
  assert.equal((await f.chamar('glossario', { action, chave: 'setores', patch: {} })).status, 403,
    `${action} em setores sem Patrimônio nem Manutenções`);
});

test('a leitura afrouxada não contaminou as outras chaves', async () => {
 const f = await funcao('painel-config');
 // `manutencoes` é leitor extra de `setores` e de mais nada. Se um dia alguém
 // trocar `LEITORES_EXTRA[chave]` por uma lista global, estas três caem.
 for (const chave of ['ov_orc', 'ov_rec', 'bancos'])
  assert.equal((await f.chamar('manutencao', { action: 'get', chave })).status, 403, `get ${chave}`);
});

/* PLANILHAS: O MÓDULO ABRE A TELA, O SETOR ABRE A PLANILHA.
 *
 * O registro de uma planilha guarda o id do documento no Google — e quem tem o
 * id, abre. Então a poda não pode ser "esconder o link": a linha inteira não
 * pode existir para quem não tem aquele setor. O nome já conta o que a casa tem.
 *
 * O caso ruim vem primeiro em cada teste. São quatro coisas que só podem
 * falhar trancando, nunca abrindo, e a última é a que não depende de vigilância:
 * a tabela de CONCESSÃO fica fora de OVERLAYS, então os três verbos genéricos a
 * recusam por construção — não existe caminho para alguém se auto-conceder.
 */
const PLANILHAS = [
  { id: 'p1', registro: { nome: 'Caixinha', setor: 'set-fin', docId: 'AAA' } },
  { id: 'p2', registro: { nome: 'Projetos', setor: 'set-prj', docId: 'BBB' } },
];

test('sem o módulo Planilhas, a lista nem responde', async () => {
 const f = await funcao('painel-config', { linhas: PLANILHAS });
 assert.equal((await f.chamar('glossario', { action: 'get', chave: 'planilhas' })).status, 403);
});

test('com o módulo e NENHUM setor, a lista vem vazia — não vem inteira', async () => {
 const f = await funcao('painel-config', { linhas: PLANILHAS });   // unico:null = sem concessão
 const r = await f.chamar('planilheiro', { action: 'get', chave: 'planilhas' });
 assert.equal(r.status, 200);
 assert.deepEqual(r.body.valor, {}, 'módulo sem setor não pode ver planilha nenhuma');
 // A asserção que importa é sobre os BYTES: nenhum id do Google pode ter saído.
 const bytes = JSON.stringify(r.body);
 for (const doc of ['AAA', 'BBB']) assert.ok(!bytes.includes(doc), `vazou o id ${doc}`);
});

test('com um setor liberado, vem SÓ a planilha daquele setor', async () => {
 const f = await funcao('painel-config', {
   linhas: PLANILHAS,
   unico: { registro: { setores: ['set-fin'] } },
 });
 const r = await f.chamar('planilheiro', { action: 'get', chave: 'planilhas' });
 assert.equal(r.status, 200);
 assert.deepEqual(Object.keys(r.body.valor), ['p1']);
 const bytes = JSON.stringify(r.body);
 assert.ok(bytes.includes('AAA'), 'a planilha do setor liberado tem de vir inteira');
 assert.ok(!bytes.includes('BBB'), 'a planilha de OUTRO setor não pode aparecer');
});

test('"Acesso total" não pula a régua de setor — só o master vê tudo', async () => {
 const f = await funcao('painel-config', { linhas: PLANILHAS });
 // Decisão do dono (15/09/2026): o setor vale para todo mundo. `ehDirecao` deste
 // arquivo aceita perms:["*"], e a tela de Acessos NÃO chama essa pessoa de
 // direção — se a poda usasse ehDirecao, marcar "Acesso total" abriria tudo.
 const curinga = await f.chamar('curinga', { action: 'get', chave: 'planilhas' });
 assert.equal(curinga.status, 200);
 assert.deepEqual(curinga.body.valor, {}, 'curinga sem setor não vê planilha');
 const master = await f.chamar('direcao', { action: 'get', chave: 'planilhas' });
 assert.deepEqual(Object.keys(master.body.valor).sort(), ['p1', 'p2']);
});

test('cadastrar, editar e remover planilha é da direção', async () => {
 const f = await funcao('painel-config', { linhas: PLANILHAS });
 for (const cracha of ['planilheiro', 'curinga']) {
  for (const [action, corpo] of [
    ['merge', { patch: { nova: { nome: 'Minha', setor: 'set-fin', docId: 'CCC' } } }],
    ['removerId', { id: 'p1' }],
  ]) {
   const r = await f.chamar(cracha, { action, chave: 'planilhas', ...corpo });
   assert.equal(r.status, 403, `${cracha} ${action}`);
  }
 }
});

test('a tabela de concessão não tem porta genérica — ninguém se auto-concede', async () => {
 const f = await funcao('painel-config', { linhas: [] });
 // Fora de OVERLAYS: os três verbos a recusam por CONSTRUÇÃO, não por vigilância.
 for (const cracha of ['planilheiro', 'curinga', 'direcao']) {
  assert.equal((await f.chamar(cracha, { action: 'get', chave: 'planilhas_acesso' })).status, 400);
  assert.equal((await f.chamar(cracha, { action: 'merge', chave: 'planilhas_acesso', patch: {} })).status, 403);
  assert.equal((await f.chamar(cracha, { action: 'removerId', chave: 'planilhas_acesso', id: 'x' })).status, 403);
 }
 // E a porta de verdade é master-only.
 for (const acao of ['setoresDaPessoa', 'salvarSetoresDaPessoa'])
  for (const cracha of ['planilheiro', 'curinga'])
   assert.equal((await f.chamar(cracha, { action: acao, usuario: 'alguem', setores: ['set-fin'] })).status, 403,
     `${cracha} ${acao}`);
});

/* A LOGO DA CAMPANHA NO STORAGE (24/10/2026): a porta e a mesma do merge de
   campanhas, o conteudo tem de ser a imagem que o tipo diz, e nada sobe antes
   de a campanha existir; se o banco recusa, o arquivo que subiu desce. */
test('ação logo: sem o módulo 403 e nada sobe; SVG disfarçado 422; id torto 400; campanha inexistente 409; banco recusa 503 e apaga o que subiu',async()=>{
 const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>').toString('base64');
 const png=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]).toString('base64');
 const env={SUPABASE_URL:'https://projeto-teste.supabase.co'};
 const sem=await funcao('painel-config',{env});
 assert.equal((await sem.chamar('glossario',{action:'logo',id:'campanha-1',mime:'image/png',base64:png})).status,403);
 assert.equal((await sem.chamar('direcao',{action:'logo',id:'campanha-1',mime:'image/png',base64:png})).status,409,'campanha que não existe');
 assert.equal(sem.operacoes.filter(o=>o.storage).length,0,'nada sobe sem campanha');
 const com=await funcao('painel-config',{unico:{registro:{nome:'Fictícia',ano:'2026'}},env});
 assert.equal((await com.chamar('direcao',{action:'logo',id:'campanha-1',mime:'image/png',base64:svg})).status,422,'SVG declarado como PNG');
 assert.equal((await com.chamar('direcao',{action:'logo',id:'campanha-1',mime:'image/svg+xml',base64:png})).status,422,'tipo fora da lista');
 assert.equal((await com.chamar('direcao',{action:'logo',id:'../x',mime:'image/png',base64:png})).status,400,'id torto');
 assert.equal(com.operacoes.filter(o=>o.storage).length,0,'nada subiu nas recusas');
 const ok=await com.chamar('direcao',{action:'logo',id:'campanha-1',mime:'image/png',base64:png});
 assert.equal(ok.status,200);assert.equal(ok.body.ok,true);
 const subiu=com.operacoes.find(o=>o.storage==='upload');
 assert.equal(subiu.bucket,'painel-publico');assert.match(subiu.caminho,/^campanhas\/campanha-1\/[a-f0-9-]{36}\.png$/);
 const gravou=com.operacoes.find(o=>o.nome==='troca_mexer');
 assert.equal(gravou.args.p_campos.logo,'https://projeto-teste.supabase.co/storage/v1/object/public/painel-publico/'+subiu.caminho);
 assert.equal(gravou.args.p_criar,false);
 // o merge não aceita base64 nem URL de fora: a imagem entra só pela ação
 assert.equal((await com.chamar('direcao',{action:'merge',chave:'campanhas',patch:{'campanha-1':{logo:'data:image/png;base64,iVBORw0KGgo='}}})).status,400);
 assert.equal((await com.chamar('direcao',{action:'merge',chave:'campanhas',patch:{'campanha-1':{logo:'https://outro.supabase.co/storage/v1/object/public/painel-publico/campanhas/x/0f8fad5b-d9cb-469f-a165-70867728950e.png'}}})).status,400);
 // o banco recusa: 503 com o arquivo novo removido
 const falha=await funcao('painel-config',{unico:{registro:{nome:'Fictícia'}},erroBanco:true,env});
 const r=await falha.chamar('direcao',{action:'logo',id:'campanha-1',mime:'image/png',base64:png});
 assert.equal(r.status,503);
 const up=falha.operacoes.find(o=>o.storage==='upload'),rem=falha.operacoes.find(o=>o.storage==='remove');
 assert.ok(up&&rem);assert.deepEqual(rem.caminhos,[up.caminho]);
 // endereço do projeto fora do padrão (ambiente local): recusa ANTES de subir
 const local=await funcao('painel-config',{unico:{registro:{nome:'Fictícia'}},env:{SUPABASE_URL:'http://kong:8000'}});
 assert.equal((await local.chamar('direcao',{action:'logo',id:'campanha-1',mime:'image/png',base64:png})).status,503);
 assert.equal(local.operacoes.filter(o=>o.storage).length,0);
});
