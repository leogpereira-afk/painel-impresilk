import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {transformSync} from 'esbuild';
import {alertasDocumentosLegados,calcDocumentos} from '../src/lib/calc/documentos.js';
import {conferirCRLV,indicadoresCRLV} from '../src/lib/calc/crlv.js';
test('Home conserva prazo documental legado sem contar físicos sem data como documentos',()=>{
 const bens=[{id:'carro',tipo:'veiculo',nome:'Carro fictício',documentoLegado:true,validade:'2026-10-05'}, {id:'maquina',tipo:'maquina',nome:'Máquina fictícia'}, {id:'fora',tipo:'veiculo',documentoLegado:true,validade:'2026-10-06',disponivel:false}, {id:'errado',documentoLegado:true,validade:'2026-02-30'}];
 const alertas=alertasDocumentosLegados(bens,'2026-10-11');
 assert.equal(alertas.length,1);assert.equal(alertas[0].bemId,'carro');assert.equal(alertas[0].sit.nivel,'vencido');
 assert.equal(calcDocumentos(bens,'2026-10-11').kpis.total,0);
 assert.deepEqual(alertasDocumentosLegados([{id:'a',documentoLegado:true,validade:'2027-01-01'}],'2026-10-11'),[]);
});

// Executa os componentes reais com efeitos controlados, para conferir a tela
// antes da limpeza dos efeitos e resolver consultas antigas fora de ordem.
function tela(caminho,extras={}) {
 const hooks=[],pendentes=[],pedidos=[],campanhas=[];let cursor=0,sessao;
 const iguais=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
 const useState=inicial=>{
  const indice=cursor++;if(!hooks[indice])hooks[indice]={valor:typeof inicial==='function'?inicial():inicial};
  return [hooks[indice].valor,valor=>{hooks[indice].valor=typeof valor==='function'?valor(hooks[indice].valor):valor;}];
 };
 const useRef=inicial=>{const indice=cursor++;return hooks[indice]??(hooks[indice]={current:inicial});};
 const useCallback=(fn,deps)=>{const indice=cursor++;if(!iguais(hooks[indice]?.deps,deps))hooks[indice]={deps,fn};return hooks[indice].fn;};
 const useEffect=(fn,deps)=>{
  const indice=cursor++,anterior=hooks[indice];
  if(!iguais(anterior?.deps,deps)){hooks[indice]={deps,limpar:anterior?.limpar};pendentes.push(()=>{hooks[indice].limpar?.();hooks[indice].limpar=fn();});}
 };
 const listarDocumentos=()=>new Promise((resolve,reject)=>pedidos.push({resolve,reject}));
 const podeAbrir=(modulo,atual=sessao)=>!!atual&&(atual.master||atual.permissoes?.includes('*')||atual.permissoes?.includes(modulo));
 const componente=nome=>Object.defineProperty(()=>null,'name',{value:nome});
 const jsx=(type,props,key)=>({type:typeof type==='function'?type.name:type,props,key});
 const fonte=readFileSync(new URL(caminho,import.meta.url),'utf8').replace(/^import .*;\s*$/gm,'');
 const js=transformSync(fonte,{loader:'jsx',format:'cjs',jsx:'automatic',target:'es2022'}).code;
 const contexto={module:{exports:{}},require:()=>({jsx,jsxs:jsx}),useState,useRef,useCallback,useEffect,
  useNavigate:()=>()=>{},getSessao:()=>sessao,podeAbrir,ehDirecao:atual=>(atual??sessao)?.master===true,
  listarDocumentos,api:{listarDocumentos},calcDocumentos,alertasDocumentosLegados,
  AbortController,conferirCRLV,indicadoresCRLV,hojeBrasilia:()=> '2026-12-17',
  ymdLocal:()=> '2026-10-11',statusBackup:async()=>null,lerCargaAlarme:async()=>null,
  meusSistemas:()=>[],sessionStorage:{getItem:()=>null,setItem:()=>{}},logoColor:'logo',logoWhite:'logo',
  lerCampanhas:async()=>{campanhas.push(1);return {};},lembretesDeCampanha:()=>extras.lembretes||[],dataCurta:(s)=>s};
 for(const nome of ['AlertTriangle','ChevronDown','ChevronRight','Megaphone','Card','MeusSistemas','MissaoValores','Silk','AvisoEmail','FileCheck2','Car','ShieldCheck','Wrench','PessoasRHProvider','CarregandoModulo','ErroModulo'])contexto[nome]=componente(nome);
 vm.runInNewContext(js,contexto);
 return {pedidos,campanhas,render(atual,{efeitos=true}={}){sessao=atual;cursor=0;const arvore=contexto.module.exports.default({sessao,...extras.props});if(efeitos)this.efeitos();return arvore;},efeitos(){for(const fn of pendentes.splice(0))fn();}};
}
const pessoal={usuario:'consulta',master:false,permissoes:['documentos','documentos-pessoais']};
const empresa={...pessoal,permissoes:['documentos']};
const nomePessoal='TITULO-PESSOAL-FICTICIO';
const nomeEmpresa='ALVARA-EMPRESA-FICTICIO';
const lista=nome=>({itens:[{id:nome,tipo:'documento',nome,estado:'ativo',validade:'2026-10-01'}],bens:[],titulares:[],pessoas:[],requisitos:[]});
const textoTela=arvore=>JSON.stringify(arvore);
const aguardar=async()=>{for(let i=0;i<5;i++)await Promise.resolve();};
function buscar(arvore,tipo){if(arvore?.type===tipo)return arvore;if(!arvore||typeof arvore!=='object')return;for(const valor of Object.values(arvore)){const encontrado=buscar(valor,tipo);if(encontrado)return encontrado;}}

test('Home oculta título PF na perda parcial de permissão antes de rodar efeitos',async()=>{
 const home=tela('../src/pages/Home.jsx');home.render(pessoal);home.pedidos[0].resolve(lista(nomePessoal));await aguardar();
 assert.match(textoTela(home.render(pessoal)),new RegExp(nomePessoal));
 assert.doesNotMatch(textoTela(home.render(empresa,{efeitos:false})),new RegExp(nomePessoal));
 home.efeitos();assert.equal(home.pedidos.length,2);
 home.pedidos[1].resolve(lista(nomeEmpresa));await aguardar();
 assert.match(textoTela(home.render(empresa)),new RegExp(nomeEmpresa));
});
test('Home descarta resposta PF atrasada após consultar com a nova permissão',async()=>{
 const home=tela('../src/pages/Home.jsx');home.render(pessoal);home.render(empresa);
 assert.equal(home.pedidos.length,2);
 home.pedidos[1].resolve(lista(nomeEmpresa));await aguardar();
 home.pedidos[0].resolve(lista(nomePessoal));await aguardar();
 const texto=textoTela(home.render(empresa));assert.match(texto,new RegExp(nomeEmpresa));assert.doesNotMatch(texto,new RegExp(nomePessoal));
});
test('Home não transforma resposta incompleta em ausência de vencimentos',async()=>{
 const home=tela('../src/pages/Home.jsx');home.render(empresa);home.pedidos[0].resolve({ok:true});await aguardar();
 assert.match(textoTela(home.render(empresa)),/Não consegui conferir os vencimentos/);
});
test('Documentos oculta lista PF na perda parcial de permissão e remonta o conteúdo',async()=>{
 const documentos=tela('../src/pages/Ativos.jsx');documentos.render(pessoal);documentos.pedidos[0].resolve(lista(nomePessoal));await aguardar();
 const antes=documentos.render(pessoal),conteudoAntes=buscar(antes,'DocumentosConteudo');assert.ok(conteudoAntes);assert.match(textoTela(antes),new RegExp(nomePessoal));
 assert.doesNotMatch(textoTela(documentos.render(empresa,{efeitos:false})),new RegExp(nomePessoal));
 documentos.efeitos();assert.equal(documentos.pedidos.length,2);documentos.pedidos[1].resolve(lista(nomeEmpresa));await aguardar();
 const depois=documentos.render(empresa),conteudoDepois=buscar(depois,'DocumentosConteudo');assert.ok(conteudoDepois);assert.notEqual(conteudoAntes.key,conteudoDepois.key);assert.match(textoTela(depois),new RegExp(nomeEmpresa));
 // Um formulário desmontado também não pode recolocar a resposta antiga.
 conteudoAntes.props.setDados(()=>lista(nomePessoal));await conteudoAntes.props.carregar();
 assert.equal(documentos.pedidos.length,2);assert.doesNotMatch(textoTela(documentos.render(empresa)),new RegExp(nomePessoal));
});
test('Documentos descarta resposta PF atrasada depois da nova consulta',async()=>{
 const documentos=tela('../src/pages/Ativos.jsx');documentos.render(pessoal);documentos.render(empresa);assert.equal(documentos.pedidos.length,2);
 documentos.pedidos[1].resolve(lista(nomeEmpresa));await aguardar();documentos.pedidos[0].resolve(lista(nomePessoal));await aguardar();
 const texto=textoTela(documentos.render(empresa));assert.match(texto,new RegExp(nomeEmpresa));assert.doesNotMatch(texto,new RegExp(nomePessoal));
});
test('resposta anterior é recusada também antes da limpeza do efeito',async()=>{
 for(const caminho of ['Home','Ativos']){
  const pagina=tela(`../src/pages/${caminho}.jsx`);pagina.render(pessoal);pagina.render(empresa,{efeitos:false});
  pagina.pedidos[0].resolve(lista(nomePessoal));await aguardar();
  assert.doesNotMatch(textoTela(pagina.render(empresa,{efeitos:false})),new RegExp(nomePessoal));
  pagina.efeitos();pagina.pedidos[1].resolve(lista(nomeEmpresa));await aguardar();
  assert.match(textoTela(pagina.render(empresa)),new RegExp(nomeEmpresa));
 }
});
test('perda de acesso total ou de Documentos invalida títulos e não consulta sem acesso',async()=>{
 for(const caminho of ['Home','Ativos'])for(const inicial of [{...pessoal,master:true,permissoes:[]},{...pessoal,permissoes:['*']}]){
  const pagina=tela(`../src/pages/${caminho}.jsx`);pagina.render(inicial);pagina.pedidos[0].resolve(lista(nomePessoal));await aguardar();
  assert.doesNotMatch(textoTela(pagina.render(empresa,{efeitos:false})),new RegExp(nomePessoal));
  pagina.efeitos();assert.equal(pagina.pedidos.length,2);pagina.pedidos[1].resolve(lista(nomeEmpresa));await aguardar();
  assert.doesNotMatch(textoTela(pagina.render({...empresa,permissoes:[]})),new RegExp(`${nomePessoal}|${nomeEmpresa}`));
  assert.equal(pagina.pedidos.length,2);
 }
});
test('Documentos mostra falha quando a consulta completa vem truncada',async()=>{
 const documentos=tela('../src/pages/Ativos.jsx');documentos.render(empresa);documentos.pedidos[0].resolve({itens:[],bens:[]});await aguardar();
 const arvore=documentos.render(empresa);assert.equal(arvore.type,'ErroModulo');assert.match(arvore.props.mensagem,/lista completa/);
});
test('troca de usuário invalida dados mesmo conservando todas as permissões',async()=>{
 for(const caminho of ['Home','Ativos']){
  const pagina=tela(`../src/pages/${caminho}.jsx`);pagina.render(pessoal);pagina.pedidos[0].resolve(lista(nomePessoal));await aguardar();
  assert.doesNotMatch(textoTela(pagina.render({...pessoal,usuario:'outra-consulta'},{efeitos:false})),new RegExp(nomePessoal));
 }
});

/* O LEMBRETE DA CAMPANHA no Início (24/10/2026): só quem abre Campanhas
   consulta e vê; o cartão de verdade é renderizado com o texto do lembrete. */
test('Home consulta campanhas só com o módulo e renderiza o cartão do lembrete',async()=>{
 const lembrete={id:'x',nome:'Evento fictício',anoNovo:'2026',anoAnterior:'2025',primeiraVendaAnterior:'2025-11-20',procurarAte:'2026-10-21',diasAteProcurar:6,atrasado:false};
 const comModulo={...pessoal,permissoes:['campanhas']};
 const home=tela('../src/pages/Home.jsx',{lembretes:[lembrete]});home.render(comModulo);await aguardar();await aguardar();
 assert.equal(home.campanhas.length,1);
 const texto=textoTela(home.render(comModulo));
 // O JSX divide o texto em pedaços; confere cada pedaço.
 for(const trecho of [/Evento fictício/,/hora de criar a edição de /,/"2026"/,/faltam 6 dias/,/Megaphone/])assert.match(texto,trecho);
 const semModulo=tela('../src/pages/Home.jsx',{lembretes:[lembrete]});semModulo.render({...pessoal,permissoes:[]});await aguardar();
 assert.equal(semModulo.campanhas.length,0);assert.doesNotMatch(textoTela(semModulo.render({...pessoal,permissoes:[]})),/hora de criar/);
 const quatro=tela('../src/pages/Home.jsx',{lembretes:[1,2,3,4].map(n=>({...lembrete,id:'x'+n}))});quatro.render(comModulo);await aguardar();await aguardar();
 const textoQuatro=textoTela(quatro.render(comModulo));assert.match(textoQuatro,/"e mais ",1," ","campanha espera"/);assert.equal((textoQuatro.match(/Megaphone/g)||[]).length,3,'só três cartões');
});

const carro = { id: 'carro-ficticio', tipo: 'veiculo', especificacao: { placa: 'EXE1A23' } };
const respostaCRLV = { bens: [carro], itens: [{
  id: 'crlv-ficticio', tipo: 'documento', categoria: 'CRLV / licenciamento', estado: 'ativo',
  nome: 'CRLV 2026', identificacao: 'EXE1A23', ativoIds: [carro.id], temArquivo: true,
  observacao: 'Consulta de 17/12/2026. CRLV 2026 conferido na Senatran.',
}] };
const carros = (tipo = 'veiculo') => tela('../src/hooks/useCRLVPatrimonio.js', { props: { tipo, ativos: [carro] } });

test('Patrimônio só consulta CRLV na aba Carros e com Documentos autorizado', async () => {
  const maquinas = carros('maquina');
  maquinas.render(pessoal);
  assert.equal(maquinas.pedidos.length, 0);
  const pagina = carros();
  const semAcesso = { ...empresa, permissoes: ['patrimonio'] };
  assert.match(pagina.render(semAcesso)(carro).motivo, /Sem acesso a Documentos/);
  assert.equal(pagina.pedidos.length, 0);
  pagina.render(pessoal);
  assert.equal(pagina.pedidos.length, 1);
  pagina.pedidos[0].resolve(respostaCRLV);
  await aguardar();
  assert.equal(pagina.render(pessoal)(carro).nivel, 'conferido');
  assert.equal(pagina.render(semAcesso, { efeitos: false })(carro).documentoId, undefined);
  pagina.efeitos();
  assert.equal(pagina.pedidos.length, 1);
});

test('Patrimônio descarta resposta atrasada de CRLV e não expõe mensagens privadas na falha', async () => {
  const pagina = carros();
  pagina.render(pessoal);
  pagina.render(empresa);
  assert.equal(pagina.pedidos.length, 2);
  pagina.pedidos[1].reject(new Error('Mensagem privada'));
  await aguardar();
  pagina.pedidos[0].resolve(respostaCRLV);
  await aguardar();
  const sinal = pagina.render(empresa)(carro);
  assert.match(sinal.motivo, /Falha ao consultar/);
  assert.doesNotMatch(sinal.motivo, /privada/);
  assert.equal(sinal.nivel, 'conferir');
  assert.equal(sinal.documentoId, undefined);
});
