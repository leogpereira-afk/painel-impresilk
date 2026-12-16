import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {projetarInterno, projetarConvidado} from '../supabase/functions/_shared/processos.mjs';
import {PESOS_PADRAO} from '../supabase/functions/_shared/consultoria-desenvolvimento.mjs';
import {indicadoresConsultoria} from '../src/lib/calc/consultoria-indicadores.js';

const require = createRequire(import.meta.url);
const {build} = createRequire(require.resolve('vite'))('esbuild');
const pacote = await build({
  stdin: {
    contents: [
      "import React from 'react';",
      "import {renderToStaticMarkup as html} from 'react-dom/server.browser';",
      "import Ficha from './components/processos/FichaProcesso.jsx';",
      "import {ReuniaoConsultoria} from './components/processos/desenvolvimento/PainelConsultoria.jsx';",
      "export {mesmaFicha} from './components/processos/desenvolvimento/rascunhos.js';",
      'export const abrir=(item, opts={}) => html(<Ficha item={item} aoEditar={()=>{}} {...opts}/>);',
      'export const reuniao=(item, indicadores) => html(<ReuniaoConsultoria item={item} indicadores={indicadores}/>);',
    ].join('\n'),
    resolveDir: fileURLToPath(new URL('../src/', import.meta.url)), loader:'jsx',
  },
  bundle:true, write:false, format:'esm', platform:'neutral', jsx:'automatic',
  conditions:['browser','import','default'], mainFields:['module','main'],
  loader:{'.css':'empty','.png':'dataurl','.webp':'dataurl'},
  define:{'import.meta.env':'{"MODE":"test","BASE_URL":"/"}','process.env.NODE_ENV':'"production"'},
});
const {abrir,reuniao,mesmaFicha}=await import('data:text/javascript;base64,'+Buffer.from(pacote.outputFiles[0].text).toString('base64'));

const envolvido={rhId:'vinculo-a',nome:'Pessoa A',area:'Gestão',cargo:'Supervisão'};
const lider={sub:'gestor',master:true};
const participante={sub:'interno',rhId:envolvido.rhId};
const convite={id:'direto',consultorId:'consultor-a',nome:'Consultor A',nivel:'colaborador',semValidade:true,expiraEm:null};
const ficha={
  id:'curso-exemplo',tipo:'consultoria',titulo:'Jornada de exemplo',empresa:'Exemplo',especialidade:'Lideranças',
  situacao:'execucao',setor:'empresa',objetivo:'Objetivo de teste',responsavelRhId:'vinculo-b',
  prioridade:'normal',prazo:'2099-01-01',versao:1,historico:[],registros:[],etapas:[],anexos:[],
  convites:[convite],consultores:[{id:'consultor-a',nome:'Consultor A'}],
  envolvidos:[envolvido,{rhId:'vinculo-b',nome:'Pessoa B',area:'Gestão'}],
};
const notas=Object.fromEntries(Object.keys(PESOS_PADRAO).map(chave=>[chave,0]));
const avaliacao={
  rhId:'vinculo-a',notas,pesos:PESOS_PADRAO,data:'2026-03-02',em:'2026-03-02T15:00:00Z',
  origem:'gestor',feedback:'privacidade-direcao',evidencia:'registro-pratico',autor:'Coordenação',id:'av-a',
};
const completa={...ficha,desenvolvimento:{
  compartilhados:['vinculo-a'],aliases:[{rhId:'vinculo-a',id:'publico-1'}],
  pastas:[{tipo:'consultoria',url:'https://drive.google.com/drive/folders/PASTA_EXEMPLO'}],
  financeiro:{investimento:200,beneficio:300,evidencia:'planilha-interna'},
  avaliacoes:[avaliacao,{...avaliacao,id:'av-b',rhId:'vinculo-b',notas:{qualidade:87}}],
}};

test('a lista ainda não contém uma ficha e pede os indicadores antes de mostrar ausência',()=>{
  const lista=projetarInterno(completa,lider,{listagem:true});
  const carregando=abrir({...lista,precisaDetalhe:true});
  assert.match(carregando,/Carregando a consultoria/);
  assert.doesNotMatch(carregando,/Nota da equipe|Montar plano|R\$|Sem avaliação/);
  const vazia=abrir(projetarInterno(ficha,lider));
  assert.match(vazia,/Montar plano/);
  assert.match(vazia,/Nenhuma resposta registrada/);
  assert.doesNotMatch(vazia,/0% de progresso informado|0 de 0|R\$\s*0,00/);
});

test('o resumo do gestor separa zero explícito de cobertura parcial e exibe ações e ROI',()=>{
  const inicio=abrir(projetarInterno(completa,lider));
  for(const esperado of ['Acesso do consultor','Abrir Drive','Reunião','Desenvolvimento','Comprometimento','1 de 2 com nota completa','50%','Seção']) {
    assert.ok(inicio.includes(esperado),esperado);
  }
  assert.match(inicio,/Nota da equipe[\s\S]{0,600}<strong>0<small> \/ 100/);
  assert.doesNotMatch(inicio,/privacidade-direcao|planilha-interna/);
  const rel=abrir(projetarInterno(completa,lider),{abaInicial:'relatorios'});
  assert.equal((rel.match(/aria-label="Baixar PDF de /g)||[]).length,7);
});

test('a reunião usa apenas totais e não revela nomes, histórico ou valores financeiros',()=>{
  const registro=projetarInterno(completa,lider);
  const tela=reuniao(registro,indicadoresConsultoria(registro));
  assert.match(tela,/Visão para reunião/);
  assert.match(tela,/1 de 2 com nota completa/);
  assert.doesNotMatch(tela,/Pessoa A|Pessoa B|privacidade-direcao|planilha-interna|drive\.google|R\$|50%|registro-pratico/);
});

test('participante e consultor só recebem relatórios permitidos e leitor não vê novas abas',()=>{
  const eu=projetarInterno(completa,participante);
  const portal=projetarConvidado(completa,convite);
  for (const [item,token] of [[eu,''],[portal,'simulado']]) {
    const rel=abrir(item,{abaInicial:'relatorios',convite:token});
    assert.equal((rel.match(/aria-label="Baixar PDF de /g)||[]).length,2);
    const individual=abrir(item,{abaInicial:'desenvolvimento',convite:token});
    assert.match(individual,/Pessoa A/);
    assert.doesNotMatch(individual,/privacidade-direcao|planilha-interna|PASTA_EXEMPLO|Acesso do consultor|Nova avaliação do serviço|Retorno financeiro/);
    if (token) assert.doesNotMatch(individual,/Pessoa B|vinculo-a|registro-pratico/);
    else {
      assert.doesNotMatch(individual,/Nova avaliação|Novo PDI/);
      assert.match(individual,/Nível de entrega/);
      assert.match(individual,/Comprometimento/);
      assert.match(individual,/Necessita de plano de ação/);
    }
  }
  const leitura=projetarConvidado(completa,{...convite,nivel:'leitura'});
  const tela=abrir(leitura,{abaInicial:'gestao',convite:'leitor'});
  assert.doesNotMatch(tela,/Desenvolvimento|Ferramentas|Acesso do consultor|Retorno financeiro|Baixar PDF/);
});

test('a troca de aba mantém o rascunho, a navegação para a lista ou outra ficha pede confirmação',()=>{
  for (const previa of [true,false]) {
    const url=rota=>new URL('https://painel.invalid/'+(previa?'previa.html#/':'')+rota);
    const atual=url('consultorias?processo=um&aba=desenvolvimento');
    assert.equal(mesmaFicha(atual,url('consultorias?aba=ferramentas&processo=um'),previa),true);
    for (const destino of ['consultorias','consultorias?processo=dois','demandas?processo=um'])
      assert.equal(mesmaFicha(atual,url(destino),previa),false);
  }
});
