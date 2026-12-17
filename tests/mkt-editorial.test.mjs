import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pecasPiloto, respostasPiloto, novaPeca, roteirosDoMes } from '../src/components/marketing/estudio/editorial-piloto.js';
import { validarEditorial, prazoResposta, pendencias, linkPublico } from '../supabase/functions/_shared/mkt-editorial.mjs';
import { validarAlteracao, visaoPermitida } from '../supabase/functions/_shared/mkt-estudio.mjs';

const pecas=pecasPiloto('2027-01'), respostas=respostasPiloto(pecas);
const ctx={pecas,editar:true,gestao:true,quem:'Revisão',agora:'2027-01-08T16:00:00Z'};
const alterar=(a,patch,extra={})=>validarEditorial('pecas',[{...a,...patch}],[a],{...ctx,...extra})[0];
const entrega=(p,c,status,extra={})=>alterar(p,{[c]:{...p[c],status,...extra}});
const confirmar=(p,c)=>entrega(p,c,'Confirmada',{remoto:'demo-2',url:'https://www.'+c+'.com/p/teste?id=33&utm_source=ig',publicadoEm:'2027-01-08T12:00'});
const alterarResposta=(a,patch,extra={})=>validarEditorial('respostas',[{...a,...patch}],[a],{...ctx,...extra})[0];

test('Janelas do piloto são separadas e cada semana tem dois Reels, carrossel e foto',()=>{
  assert.equal(pecas.length,16);
  assert.equal(pecasPiloto('2028-01').length,0);
  assert.equal(new Set(pecas.map(p=>p.id)).size,16);
  for(let i=0;i<16;i+=4) assert.deepEqual(pecas.slice(i,i+4).map(p=>p.formato),['Reel','Carrossel','Reel','Foto']);
  assert.equal(pecas[0].titulo,'Quanto custa o metro de fachada?');
  assert.match(pecas[0].roteiro,/25 a 30 s/);
  assert.notEqual(pecas[0].instagram.legenda,pecas[0].facebook.legenda);
  assert.equal(pecas[0].status,'Publicada');
  assert.equal(respostas.length,2);
  assert.equal(respostas[0].pecaId,pecas[0].id);
});

test('Importação voluntária não cria entregas, não leva o piloto e ignora pauta repetida mesmo após edição',()=>{
  const janeiro=roteirosDoMes('2027-01');
  assert.deepEqual(janeiro.map(p=>p.data.slice(8)),['04','05','07','08','11','12','14','15','18','19','21','22','25','26','28','29']);
  assert.ok(janeiro.every(p=>!p.existe&&!p.instagram.conta&&!p.facebook.conta&&!p.arquivo&&!p.autorizacao&&!p.responsavel&&p.status==='Ideia'));
  assert.doesNotMatch(JSON.stringify(janeiro),/demo-|Simulação|1000000001/);
  const lote=validarEditorial('pecas',janeiro,[],ctx);
  assert.ok(lote.every(p=>!p.revisoes.length&&!p.facebook.remoto&&p.instagram.status==='A preparar'));
  const alterada=alterar(lote[0],{titulo:'Título editado',data:'2027-02-01'});
  assert.ok(roteirosDoMes('2027-01',[alterada,...lote.slice(1)]).every(p=>p.existe));
  assert.ok(roteirosDoMes('2027-01',pecas).every(p=>p.existe));
  for(let m=1;m<=12;m++) {
    const mes='2027-'+String(m).padStart(2,'0');
    const copiar=roteirosDoMes(mes,[],[mes+'-04']);
    assert.equal(copiar.length,16);
    assert.equal(new Set(copiar.map(p=>p.data)).size,16);
    assert.ok(copiar.every(p=>p.data.startsWith(mes)&&!p.data.endsWith('-04')&&![0,6].includes(new Date(p.data).getUTCDay())));
  }
});

test('Privado requer gestão e só guarda a classificação, sem conteúdo, nome ou valor',()=>{
  const r={...respostas[0],tipo:'Mensagem privada',mensagem:'não armazenar',nome:'não armazenar',valor:120};
  assert.throws(()=>validarEditorial('respostas',[r],[],{...ctx,gestao:false}),/restrito/);
  const [registrado]=validarEditorial('respostas',[r],[],ctx);
  assert.ok(['mensagem','nome','valor'].every(k=>!(k in registrado)));
  assert.throws(()=>alterarResposta(registrado,{status:'Em atendimento'},{gestao:false}),/restrito/);
  const dados={pecas,respostas:[registrado,respostas[1]],oportunidades:[{id:'restrita'}],planos:{'2027-01':{verba:123}}};
  const equipe={...ctx,gestao:false,comercial:false};
  const visao=visaoPermitida(dados,equipe);
  assert.equal(visao.respostas.length,1);
  assert.equal(visao.planos['2027-01'].verba,null);
  assert.equal(visao.oportunidades,undefined);
  const salvas=validarAlteracao({respostas:[{...visao.respostas[0],status:'Em atendimento'}]},dados,equipe);
  assert.deepEqual(salvas.respostas.find(x=>x.id===registrado.id),registrado);
  assert.equal(visaoPermitida(salvas,equipe).respostas.length,1);
});

test('Criar, duplicar sem direitos ou comprovantes, preservar a relação e o mês',()=>{
  const nova=novaPeca('2027-02',null,pecas[0]);
  const [salva]=validarEditorial('pecas',[nova],[],ctx);
  assert.equal(salva.projeto,pecas[0].id);
  assert.equal(salva.mes,'2027-02');
  assert.equal(salva.status,'Ideia');
  assert.equal(salva.instagram.remoto,undefined);
  assert.equal(salva.autorizacao,'');
  assert.equal(salva.instagram.conta,'');
  assert.equal(salva.versao,1);
  assert.equal(salva.revisoes.length,0);
  assert.throws(()=>alterar(alterar(salva,{status:'Produção'}),{status:'Aprovação'}),/Complete/);
});

test('Aprovação da gestão congela texto, arquivo e conta certos; edição posterior invalida a programação',()=>{
  const original=pecas[2];
  assert.equal(pendencias(original).length,0);
  assert.throws(()=>alterar(original,{status:'Aprovada'},{gestao:false}),/gestão/);
  assert.throws(()=>alterar(original,{status:'Produção'}),/Justifique/);
  assert.equal(alterar(original,{status:'Produção',motivo:'Ajustar enquadramento'}).motivo,'Ajustar enquadramento');
  const aprovada=alterar(original,{status:'Aprovada', revisoes:[{versao:555}],historico:[]});
  assert.equal(aprovada.revisoes.length,1);
  assert.equal(aprovada.revisoes[0].quem,ctx.quem);
  const programada=alterar(aprovada,{status:'Programada'});
  for(const patch of [
    {arquivo:'novo-arquivo'},{revisaoArquivo:'2'},{segmento:'Novo público'},
    {instagram:{...programada.instagram,legenda:'Nova legenda'}},
    {facebook:{...programada.facebook,conta:'5678'}},
    {facebook:{...programada.facebook,horario:'2027-01-12T10:00'}},
  ]){
    const r=alterar(programada,patch);
    assert.equal(r.versao,2);
    assert.equal(r.status,'Produção');
    assert.equal(r.instagram.chave,undefined);
    assert.equal(r.facebook.status,'A preparar');
    assert.deepEqual(r.revisoes,programada.revisoes);
    assert.throws(()=>alterar(r,{status:'Programada'}),/permitida/);
  }
  assert.throws(()=>alterar(original,{versao:0}),/versão/);
});

test('Conta ambígua impede revisão, rejeita horário incoerente e preserva histórico de toda a lista',()=>{
  const x=pecas[1];
  assert.throws(()=>alterar(alterar(x,{facebook:{...x.facebook,conta:x.instagram.conta}}),{status:'Aprovação'}),/distintas/);
  assert.throws(()=>alterar(x,{data:'2027-02-31'}),/data/);
  assert.throws(()=>validarEditorial('pecas',pecas.slice(1),pecas,ctx),/histórico/);
  assert.throws(()=>validarAlteracao({pecas}, {pecas}, {...ctx,editar:false}),/permissão/);
});

test('Facebook espera o original. Só a falha é retomada e a réplica nativa não aciona outro envio',()=>{
  const x=pecas[3];
  assert.throws(()=>confirmar(x,'facebook'),/primeiro/);
  const insta=confirmar(x,'instagram');
  assert.equal(insta.status,'Programada');
  assert.equal(insta.instagram.url,'https://www.instagram.com/p/teste?id=33');
  assert.throws(()=>entrega(insta,'facebook','Processando'),/outro envio/);
  const pendente=entrega(insta,'facebook','A conferir',{motivo:'Sem retorno'});
  assert.throws(()=>entrega(pendente,'facebook','Agendada'),/inválida/);
  assert.throws(()=>alterar(pendente,{titulo:'Editor'}),/conferência/);
  const falha=entrega(pendente,'facebook','Falhou',{motivo:'Ausência verificada no canal'});
  const publicada=confirmar(entrega(falha,'facebook','Agendada'),'facebook');
  assert.equal(publicada.status,'Publicada');
  assert.deepEqual(publicada.instagram,insta.instagram);
  assert.throws(()=>entrega(publicada,'facebook','Agendada'),/inválida/);
  assert.deepEqual(validarEditorial('pecas',[publicada],[publicada],ctx),[publicada]);
  assert.throws(()=>validarEditorial('pecas',[publicada,{...publicada,id:'p2'}],[publicada,{...publicada,id:'p2'}],ctx),/registrado/);
});

test('Links conferem rede, host, credenciais e protocolo antes de associar um comprovante',()=>{
  for(const url of ['javascript:void(0)','https://instagram.com.example.com/p/teste','https://me@instagram.com/p/teste','https://facebook.com/p/teste','https://instagram.com/direct/abc','http://instagram.com/p/teste']){
    assert.equal(linkPublico(url,'instagram'),'');
  }
  assert.throws(()=>entrega(pecas[3],'instagram','Confirmada',{remoto:'demo',url:'https://facebook.com/p/teste'}),/Instagram/);
});

test('Contato é deduplicado por conta e ID. Só metadados são guardados; uma nova pergunta reabre a fila',()=>{
  const x=respostas[0];
  assert.equal(prazoResposta(x),Date.parse('2027-01-05T14:00Z'));
  assert.throws(()=>validarEditorial('respostas',[x,{...x,id:'copia'}],[x],ctx),/registrado/);
  const respondida=alterarResposta(x,{status:'Em atendimento',respondidaEm:'2027-01-04T11:12',mensagem:'remover',cliente:'remover'});
  assert.equal(respondida.primeiraResposta,'2027-01-04T11:12');
  assert.equal(respondida.mensagem,undefined);
  assert.equal(respondida.cliente,undefined);
  assert.equal(prazoResposta(respondida),null);
  const fim=alterarResposta(respondida,{status:'Resolvido'});
  const novo=alterarResposta(fim,{evento:'evt-2',entrada:'2027-01-05T12:00',status:'Novo',respondidaEm:''});
  assert.equal(novo.primeiraResposta,respondida.primeiraResposta);
  assert.equal(novo.eventos.length,2);
  assert.throws(()=>alterarResposta(novo,{evento:x.evento}),/novo ID/);
  assert.throws(()=>alterarResposta(novo,{evento:'evt-3',entrada:x.entrada}),/posterior/);
});

test('Apenas assuntos comerciais aceitos pelo perfil competente entram como aceitos',()=>{
  const encaminhado=alterarResposta(respostas[0],{status:'Encaminhado'});
  assert.throws(()=>alterarResposta(encaminhado,{status:'Aceito pelo Comercial'}),/Comercial/);
  assert.equal(alterarResposta(encaminhado,{status:'Aceito pelo Comercial'},{comercial:true}).status,'Aceito pelo Comercial');
  const rh=alterarResposta(respostas[0],{status:'Encaminhado',intencao:'Candidatura'});
  assert.throws(()=>alterarResposta(rh,{status:'Aceito pelo Comercial'},{comercial:true}),/inválida/);
});
