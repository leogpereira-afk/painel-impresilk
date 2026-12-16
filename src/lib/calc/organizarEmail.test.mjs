import test from 'node:test';
import assert from 'node:assert/strict';
import {agrupar,chaveEmail,completarModelos,corpoPedido,destinoAutomatico,emailDe,indexarContatos,indicadores,prepararResposta,silkLocal} from './organizarEmail.js';
import {previaEmail} from '../../review/email-comercial.mjs';

const email='pedidos@oficina.example';
const remetente={id:'1:7',pasta:'entrada',de:'Equipe <'+email+'>',assunto:'Promoção da semana'};
const carteira=[{email,nome:'Amanda Maia'}];
test('a triagem automática distingue propaganda, alerta e conversa comercial',()=>{
  assert.equal(destinoAutomatico(remetente,{}),'promocoes');
  assert.equal(destinoAutomatico({...remetente,de:'no-reply@oficina.example',assunto:'Lembrete de visita'},{}),'notificacoes');
  assert.equal(destinoAutomatico({...remetente,assunto:'Lembrete de visita'},{}),'');
  for(const assunto of ['Pedido de orçamento · promoção','Re: Newsletter','Cupom para aprovação de arte','Informações sobre instalação']){
    assert.equal(destinoAutomatico({...remetente,assunto},{}),'');
  }
  for(const pasta of ['lixeira','enviados','arquivados','spam','rascunhos'])assert.equal(destinoAutomatico({...remetente,pasta},{}),'');
  assert.equal(destinoAutomatico(remetente,{},carteira),'');
  assert.equal(destinoAutomatico(remetente,{automatico:false}),'');
  assert.equal(destinoAutomatico({...remetente,estrela:true},{}),'');
  assert.equal(destinoAutomatico(remetente,{mantidas:[chaveEmail(remetente)]}),'');
});
test('regra de endereço exato prevalece e regras gerais protegem a carteira',()=>{
  const dominio={tipo:'dominio',valor:'@oficina.example',destino:'p-45'};
  const bloqueio={tipo:'email',valor:email,destino:'spam'};
  assert.equal(destinoAutomatico(remetente,{regras:[dominio]}),'p-45');
  assert.equal(destinoAutomatico(remetente,{regras:[dominio]},carteira),'');
  assert.equal(destinoAutomatico(remetente,{automatico:false,regras:[dominio,bloqueio]},carteira),'spam');
  assert.equal(destinoAutomatico(remetente,{regras:[{...bloqueio,destino:'entrada'},dominio]}),'');
  assert.equal(destinoAutomatico(remetente,{regras:[{tipo:'assunto',valor:'promocao',destino:'arquivados'}]}),'arquivados');
  assert.equal(emailDe('pedidos@oficina.example <outro@site.example>'),'outro@site.example');
});
test('conversas agrupam o mesmo contato, sem misturar rascunhos, mensagens de outro contato ou lixo',()=>{
  const lista=[remetente,{...remetente,id:'1:4',assunto:'Re: Promoção da semana'},
    {...remetente,id:'1:3',de:'outra@equipe.example'},{...remetente,pasta:'rascunhos',para:email},{...remetente,pasta:'lixeira'}];
  const grupos=agrupar(lista);
  assert.equal(grupos.length,4);assert.equal(grupos[0].grupo.length,2);
  assert.equal(lista[0].grupo,undefined);
});
test('responder a todos exclui cópias ocultas, duplicatas e a conta do vendedor',()=>{
  const meu='vendas@impresilk.example';
  const original={...remetente,para:meu,cc:'contato@cliente.example, '+email+'; contato@cliente.example',cco:'interno@teste.example',
    responderPara:email,texto:'Proposta',anexos:[{nome:'arquivo.txt',base64:'QQ=='}]};
  const resposta=prepararResposta(original,'todos',meu);
  assert.equal(resposta.cc,'contato@cliente.example');assert.equal(resposta.cco,'');
  assert.deepEqual(resposta.anexos,[]);assert.equal(corpoPedido(resposta).respostaId,remetente.id);
  const encaminhada=prepararResposta(original,'encaminhar',meu);
  assert.equal(encaminhada.para,'');assert.equal(encaminhada.cco,'');
  assert.equal(encaminhada.anexos.length,1);assert.ok(!encaminhada.texto.includes(original.cco));
});
test('modelos personalizados e revisão local preservam links e e-mails',()=>{
  const itens=completarModelos(undefined,carteira,email,'Ana');
  assert.equal(itens.length,9);assert.match(itens[0].texto,/Amanda/);assert.match(itens[0].texto,/Ana/);
  const texto='segue o orcamento em https://loja.example/orcamento e orcamento@oficina.example';
  const revisado=silkLocal('corrigir',texto);
  assert.equal(revisado,'Segue o orçamento em https://loja.example/orcamento e orcamento@oficina.example');
  assert.match(silkLocal('prazos','A visita é quinta às 9h.'),/quinta/);
});
test('caixa compartilhada e vários destinatários exigem saudação neutra',()=>{
  const contatos=[...carteira,{nome:'Bia',email:email.toUpperCase()}];
  const indice=indexarContatos(contatos);
  assert.equal(indice.size,1);
  assert.match(indice.get(email).busca,/amanda.*bia/);
  assert.equal(contatos[0].nome,'Amanda Maia');
  for(const [pessoas,para] of [[contatos,email],[indice,email],[carteira,email+'; outro@empresa.example']]){
    const [modelo]=completarModelos(undefined,pessoas,para,'Ana');
    assert.match(modelo.texto,/^Olá!/);
    assert.doesNotMatch(modelo.texto,/Amanda|Bia/);
  }
  assert.equal(destinoAutomatico(remetente,{},contatos),'');
  assert.equal(destinoAutomatico(remetente,{},indice),'');
  assert.deepEqual(indicadores([remetente],{},indice).clientes,[remetente]);
  assert.deepEqual(indicadores([remetente],{},contatos).clientes,[remetente]);
});
test('indicadores excluem respostas e a pendência é consultada além das últimas 20 mensagens',async()=>{
  const u='pendencia-teste';
  const criar=i=>previaEmail({action:'enviar',para:email,assunto:'Exemplo '+i,texto:'Solicitação de teste.'},u);
  for(let i=0;i<21;i++)await criar(i);
  const r=await previaEmail({action:'pendencias',chaves:['enviados/1:2','entrada/1:7','entrada/1:999'],pagina:1},u);
  assert.equal(r.parcial,true);assert.deepEqual(r.mensagens.map(chaveEmail),['enviados/1:2','entrada/1:7']);
  assert.equal(r.mensagens[1].lida,false);assert.ok(!('texto' in r.mensagens[1]));
  const entrada=[{...remetente,assunto:'Proposta'},{...remetente,assunto:'Orçamento',id:'1:8',respondida:true}];
  const kpis=indicadores(entrada,{pendentes:['entrada/1:8']},carteira);
  assert.equal(kpis.clientes.length,1);assert.equal(kpis.orcamentos.length,1);assert.equal(kpis.aguardando.length,1);
});
