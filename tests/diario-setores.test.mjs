import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {verDiario, alterarDiario} from '../supabase/functions/_shared/diario-bordo.mjs';
import {apresentarCiclo} from '../supabase/functions/_shared/virada.mjs';
import {agruparDiarios, buscarNoDiario, diaUtilAtual, documentoDiario} from '../src/lib/diario-rotinas.mjs';
import {gerarPdfDiario, nomePdfDiario} from '../src/lib/diario-pdf.mjs';

const compartilhada={setor:'Área A',blocos:[{frequencia:'Período de teste',resumo:'Resumo da equipe.',atividades:['Tarefa detalhada da equipe.']}]};
const rotina={pic:0,role:'Função',agenda:'Um compromisso.',system:'Uma anotação.',rows:
  ['08h00–09h00','09h00–10h00','10h00–11h00','11h00–12h00','13h00–14h00'].map((h,i)=>[h,Array.from({length:5},(_,d)=>'Atividade '+[1,1,2,3,4][i]+' do dia '+d)])};
const titular={id:randomUUID(),nome:'Pessoa de teste',rhId:'rh-1',rotina};
const colega={...titular,id:randomUUID(),rhId:'rh-2',nome:'Outra pessoa'};
const ciclo={id:randomUUID(),versao:2,participantes:[],missoes:[],mural:[],historico:[],diarioBordo:[titular,colega],diarioSetores:[compartilhada]};
const dir={direcao:true,rhId:null};
const areas=new Map([['rh-1','AREA A'],['rh-2','Área A'],['rh-3','Área A']]);

test('o titular recebe seu diário e a rotina comum do RH, inclusive quando ainda não tem diário próprio',()=>{
  const ler=rhId=>verDiario(ciclo,{direcao:false,rhId},areas);
  assert.deepEqual(ler('rh-1').pessoas.map(p=>p.id),[titular.id]);
  assert.deepEqual(ler('rh-3').pessoas,[]);
  assert.deepEqual(ler('rh-3').rotinasSetor,[compartilhada]);
  assert.deepEqual(ler('sem-vinculo').rotinasSetor,[]);
  assert.deepEqual(ler(null).rotinasSetor,[]);
  const {diarioSetores}=apresentarCiclo(ciclo,dir);
  assert.equal(diarioSetores,undefined);
  const grupos=agruparDiarios(ler('rh-1').pessoas,ler('rh-1').rotinasSetor);
  assert.equal(grupos.length,1);assert.equal(grupos[0].nome,'Área A');
});

test('classificação sugerida pela função organiza o menu, sem ampliar os dados disponíveis à pessoa',()=>{
  const financeiro={setor:'Financeiro',blocos:[]};
  const candidato={...titular,rotina:{...rotina,role:'Financeiro e contas a pagar'}};
  const comSetor={...ciclo,diarioBordo:[candidato],diarioSetores:[financeiro]};
  const ler=()=>verDiario(comSetor,{direcao:false,rhId:'rh-1'},new Map([['rh-1','Gestão']]));
  assert.equal(ler().pessoas[0].setor,'Financeiro');
  assert.deepEqual(ler().rotinasSetor,[]);
  assert.equal(verDiario(comSetor,dir).rotinasSetor.length,1);
});

test('a busca encontra setor e pessoa sem acento, dentro do diretório que a conta pode ler',()=>{
  const visivel=verDiario(ciclo,{direcao:false,rhId:'rh-1'},areas);
  const grupos=agruparDiarios(visivel.pessoas,visivel.rotinasSetor);
  assert.deepEqual(buscarNoDiario(grupos,'  AREA  A ').map(r=>r.id),['setor:area a',titular.id]);
  assert.deepEqual(buscarNoDiario(grupos,'teste').map(r=>r.id),[titular.id]);
  assert.deepEqual(buscarNoDiario(grupos,colega.nome),[]);
  assert.deepEqual(buscarNoDiario(grupos,'  '),[]);
});

test('edição preserva o setor com clientes antigos e permite definir ou limpar a substituição manual',()=>{
  const editar=(c,extra)=>alterarDiario(c,dir,{idCiclo:c.id,versao:c.versao,...titular,...extra},[]);
  const ajustado=editar(ciclo,{setor:'Área A'});
  const antigo=editar(ajustado,{nome:'Pessoa renomeada'});
  assert.equal(antigo.diarioBordo[0].setor,'Área A');
  assert.deepEqual(antigo.diarioSetores,[compartilhada]);
  assert.deepEqual(verDiario(antigo,{direcao:false,rhId:'rh-1'}).rotinasSetor,[compartilhada]);
  const limpo=editar(antigo,{setor:''});
  assert.equal(Object.hasOwn(limpo.diarioBordo[0],'setor'),false);
  assert.equal(verDiario(limpo,dir,areas).pessoas[0].setor,'AREA A');
  assert.throws(()=>editar(limpo,{versao:2}),e=>e.status===409);
});

test('resumos por turno, horários completos e anotações respeitam o dia e a semana selecionados',()=>{
  const setor={nome:'Área A'}, dia=documentoDiario(setor,titular,'1',false);
  assert.equal(dia.secoes[0].titulo,'Terça-feira');
  assert.deepEqual(dia.secoes[0].linhas.map(l=>l.hora),['Manhã','','Tarde']);
  assert.equal(dia.secoes[0].ocultas,1);
  const completo=documentoDiario(setor,titular,'semana',true);
  assert.equal(completo.secoes.length,6);
  assert.equal(completo.secoes[4].linhas.length,5);
  assert.equal(completo.secoes[4].linhas[4].texto,'Atividade 4 do dia 4');
  assert.equal(completo.secoes[5].linhas[1].texto,rotina.system);
  assert.equal(diaUtilAtual(new Date(2026,11,6)),0);
  assert.equal(diaUtilAtual(new Date(2026,11,11)),4);
});

test('o PDF inclui apenas os documentos escolhidos e a versão indicada na tela',async()=>{
  const setor={nome:'Área A',rotina:compartilhada};
  const ler=async (docs,expandido)=>Buffer.from(await gerarPdfDiario(docs,expandido).arrayBuffer()).toString('latin1');
  const resumo=await ler([documentoDiario(setor,null,'semana',false)],false);
  assert.match(resumo,/^%PDF-1\.4/);assert.match(resumo,/\/MediaBox \[0 0 595 842\]/);
  assert.match(resumo,/Resumo da equipe/);assert.doesNotMatch(resumo,/detalhada|Pessoa de teste/);
  const detalhado=await ler([documentoDiario(setor,null,'semana',true),documentoDiario(setor,titular,'semana',true)],true);
  assert.match(detalhado,/detalhada da equipe/);assert.match(detalhado,/Pessoa de teste/);assert.doesNotMatch(detalhado,/Outra pessoa/);
  assert.ok((detalhado.match(/\/Type \/Page\b/g)||[]).length>1);
  assert.equal(nomePdfDiario('Área A',true,'Terça-feira'),'Diario-Area-A-expandido-Terca-feira.pdf');
});

test('quadro do setor conserva cada coluna no resumo, nos detalhes e nas páginas do PDF',async()=>{
  const linhas=Array.from({length:26},(_,i)=>({
    quando:'Etapa '+i,
    resumo:['Resumo A'+i,'Resumo B'+i],
    atividades:['Detalhe A'+i+' com um parágrafo que ocupa mais de uma linha.','Detalhe B'+i],
  }));
  const bloco={frequencia:'Planejamento',colunas:['Período','Área A','Área B'],linhas,nota:'Observação final.'};
  const setor={nome:'Equipe exemplo',rotina:{subtitulo:'Calendário de exemplo',blocos:[bloco]}};
  const resumido=documentoDiario(setor,null,'semana',false),expandido=documentoDiario(setor,null,'semana',true);
  assert.equal(resumido.subtitulo,'Calendário de exemplo');
  assert.deepEqual(resumido.secoes[0].linhas[0].celulas,['Etapa 0','Resumo A0','Resumo B0']);
  assert.deepEqual(expandido.secoes[0].linhas.at(-1).celulas,['Etapa 25',...linhas.at(-1).atividades]);
  const pdf=Buffer.from(await gerarPdfDiario([expandido],true).arrayBuffer()).toString('latin1');
  assert.ok((pdf.match(/\/Type \/Page\b/g)||[]).length>1);
  assert.ok((pdf.match(/\(Área A\) Tj/g)||[]).length>1);
  assert.match(pdf,/Detalhe A0/);assert.match(pdf,/Detalhe B25/);assert.match(pdf,/Observação final/);
  assert.doesNotMatch(pdf,/Resumo A/);
});

test('etapas mantêm sua ordem e o texto escolhido no PDF, e quadros com mais colunas continuam tabelas',async()=>{
  const etapas={frequencia:'Sequência',formato:'etapas',colunas:['Momento','Ação'],linhas:[
    {quando:'Abertura',resumo:['Revisar itens.'],atividades:['Revisar itens e registrar diferenças.']},
    {quando:'Encerramento',resumo:['Anotar retorno.'],atividades:['Anotar retorno e combinar o próximo passo.']},
  ]};
  const quadro={...etapas,colunas:['Dia','Equipe A','Equipe B'],linhas:[]};
  const setor={nome:'Área exemplo',rotina:{blocos:[etapas,quadro]}};
  for (const expandido of [false,true]) {
    const doc=documentoDiario(setor,null,'semana',expandido);
    assert.equal(doc.secoes[0].formato,'etapas');
    assert.equal(doc.secoes[1].formato,'tabela');
    assert.deepEqual(doc.secoes[0].linhas.map(l=>l.celulas),etapas.linhas.map(l=>[l.quando,...(expandido?l.atividades:l.resumo)]));
    const pdf=Buffer.from(await gerarPdfDiario([doc],expandido).arrayBuffer()).toString('latin1');
    assert.match(pdf,/Abertura[\s\S]+Encerramento/);
    assert.doesNotMatch(pdf,/\(Momento\) Tj/);
    if (expandido) assert.match(pdf,/registrar diferenças/);
    else assert.doesNotMatch(pdf,/registrar diferenças/);
  }
});
