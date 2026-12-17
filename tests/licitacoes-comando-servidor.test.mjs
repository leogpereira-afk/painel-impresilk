import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statusComando, etapaInicial, validarComando } from '../supabase/functions/_shared/licitacoes-comando.mjs';
import { salvarLicitacaoDemo, listarLicitacoesDemo, agendaLicitacoesDemo } from '../src/review/licitacoes-agenda.mjs';
import { idAgendamentoLicitacao } from '../supabase/functions/_shared/licitacoes-agenda.mjs';

const base = { versao:1, etapa:'precificacao' };
const ctx = { status:'participar', statusAnterior:'avaliar', autor:'Fictício', em:'2030-09-20T15:10:00Z' };
const validar = (parcial, anterior) => validarComando({...base,...parcial}, anterior, ctx);
const rejeitar = (parcial, anterior) => assert.throws(() => validar(parcial, anterior), {status:422});
const pesos = {aderencia:12, margem:30, mercado:9.125, habilitacao:10, logistica:11.875, capacidade:11, historico:16};

test('correspondência preserva as etapas de disputa, credenciamento e execução',()=>{
  for(const [status, [primeira,...demais]] of Object.entries({
    avaliar:['analise','identificada','suspensa'], participar:['aprovada','precificacao','preparada','credenciada'],
    enviada:['enviada','disputa','resultado','classificada','adjudicada'],
    ganha:['ganha','homologada','assinatura','contratada','execucao','recebida'],
    perdida:['perdida'], fora:['desistencia','cancelada'],
  })){
    assert.equal(etapaInicial(status), primeira);
    for (const etapa of [primeira,...demais]) assert.equal(statusComando(etapa),status);
  }
  assert.equal(statusComando('__proto__'),'');
  assert.equal(etapaInicial('constructor'),'analise');
  assert.equal(validarComando(undefined,undefined,ctx),undefined);
  rejeitar({etapa:'homologada'});
  rejeitar({etapa:'__proto__'});
  rejeitar({historico:[{autor:'externo'}]});
  rejeitar({valorContratado:100});
  rejeitar({dadosERP:{}});
});

test('ficha por item preserva preço pequeno, zeros e pendências sem somar à ata ou à contratação',()=>{
  const ficha = {
    processo:'0008/2030',item:'024',lote:'01',codigoItem:'000777',produto:'Teste',natureza:'credenciamento',
    criterio:'unitario',loteCompleto:'sim',coberturaLote:'pendente',distribuicao:'A confirmar',
    quantidade:0.0001, totalPublicado:3.1001, propostaEm:'2032-02-29T00:00',sessaoEm:'2032-02-29T09:30',
    credenciamentoEm:'', dataBase:'2032-02-04',habilitacaoConfirmadaEm:'',convocacaoEm:'',conferidoEm:'',
    cadastroId:'cadastro-ficticio', atestado:'ok',instalacao:'sim',habilitacao:'pendente',
    preco:{unidade:'m²',lance:0,referencia:0.0001,maoObra:null,dias:12,cenarios:[{pecas:1,viagens:2,quantidade:0.005}]},
    avaliacao:{aderencia:10,habilitacao:null,historico:0,justificativa:'Teste'},pesos,
    tipoContrato:'ata', valorAta:100, situacaoResultado:'preliminar', cnpjVencedor:'ZZ.ZZZ.ZZZ/ZZZZ-62',
    portalUrl:'https://exemplo.invalid/portal?chave=1',driveUrl:'https://docs.google.com/',fontePreco:'',comprovanteUrl:'',
  };
  const {historico, ...resto} = validar(ficha);
  assert.deepEqual(resto,{...base,...ficha});
  assert.deepEqual(historico,[{em:ctx.em,autor:ctx.autor,de:'analise',para:'precificacao'}]);
});

test('precisão, datas de Brasília, limites, campos permitidos e pesos falham sem truncamento',()=>{
  for(const dados of [
    {totalPublicado:0.00001},{distanciaKm:-1},{quantidade:Infinity},{colocacao:1.1},{diasEntrega:0.3},
    {valorVencedor:1.234},{valorAta:'2'},{preco:{dias:2.7}},{preco:{tributos:100.01}},
    {preco:{cenarios:[{viagens:1.5}]}},{preco:{cenarios:[{},{},{},{}]}},{preco:{frete:'2,00'}},
    {avaliacao:{habilitacao:101}},{pesos:{...pesos,margem:29.9999}},{pesos:{...pesos,historico:null}},
    {resultadoEm:'2030-02-29'},{convocacaoEm:'2030-12-01T13:59Z'},{propostaEm:'2032-02-29T24:00'},
    {habilitacaoConfirmadaEm:'2030-02-30'},{loteCompleto:'talvez'},{justificativaPreco:'x'.repeat(2001)},
    {cnpjVencedor:'000.000.000-00'},{cnpjVencedor:'ZZZZZZZZZZZZ61'},{cnpjVencedor:'ZZZ..ZZZ/ZZZZZZ-62'},
  ]) rejeitar(dados);
});

test('links rejeitam credenciais, esquemas inválidos e imitações do Drive',()=>{
  for (const dados of [
    {fonteEdital:'https://localhost/'},{portalUrl:'https://127.0.0.1/'},{fonteResultado:'https://intranet.local/'},
    {driveUrl:'https://drive.google.com.exemplo.invalid/'},{driveUrl:'https://drive.google.com@exemplo.invalid/'},
    {fonteEdital:'javascript:void(0)'},{fontePreco:'http://exemplo.invalid'},{comprovanteUrl:'https://exemplo.invalid/#access_token=teste'},
    {portalUrl:'https://exemplo.invalid/?api_key=teste'},{fonteResultado:'https://nome:exemplo@exemplo.invalid/'},
  ]) rejeitar(dados);
});

test('ordens distinguem inclusão, edição, remoção e troca de identidade',()=>{
  const ordem = {id:crypto.randomUUID(),pcpMes:'2030-01',faturado:0,recebido:null,solicitado:100.99};
  const anterior = validar({ordens:[ordem]});
  for (const campo of [{id:'outro'},{id:crypto.randomUUID()},{pcpMes:'2030-13'},{recebido:1.122},{notaFiscal:12},{dadosComercial:{}}])
    rejeitar({ordens:[{...ordem,...campo}]},anterior);
  rejeitar({ordens:[{}]});
  rejeitar({ordens:[ordem,ordem]});
  assert.throws(()=>validar({},anterior), {status:409});
  assert.equal(validar({ordens:[{...ordem,recebido:11}]},anterior).ordens[0].recebido,11);
  assert.equal(validar({ordens:[]},anterior).ordens.length,0);
  assert.equal(anterior.ordens[0].recebido,null);
});

test('prévia salva só em memória, protege a pesquisa, exige permissões, mantém calendário sem custos',async()=>{
  const sessao={nome:'Conta de demonstração',perms:['licitacoes','calendario-empresa']};
  const origemPesquisa={orgao:'Órgão modelo',processo:'900/2030',item:'05',lote:'',relatorioId:'modelo',itemId:'item-05',pendente:true};
  const id=await idAgendamentoLicitacao(origemPesquisa);
  const ficha={tipo:'licitacao',nome:'Exemplo de agenda',status:'avaliar'};
  const salvar=(item,versao,usuario=sessao)=>salvarLicitacaoDemo({action:'salvar',item,versao},usuario);
  const criado=await salvar({...ficha,cadastroId:id,origemPesquisa,acompanhamento:{prazoAcao:'2030-04-15',checklist:[]}});
  assert.equal(criado.status,200);
  const versao=(await criado.json()).item.atualizadoEm;
  const atual={...ficha,id,status:'participar',comando:{...base,preco:{lance:3},observacoes:'reservado'}};
  assert.equal((await salvar(atual,versao,{perms:['licitacoes']})).status,403);
  assert.equal((await salvar({...atual,comando:{...base,historico:[]}},versao)).status,422);
  assert.equal((await salvar({...atual,acompanhamento:{prazoAcao:''}},versao)).status,422);
  const gravado=await salvar(atual,versao);
  assert.equal(gravado.status,200);
  const salvo=(await gravado.json()).item;
  assert.equal(salvo.comando.historico[0].autor,sessao.nome);
  assert.equal((await salvar(atual,versao)).status,409);
  assert.deepEqual(listarLicitacoesDemo({perms:['calendario-empresa']}),[]);
  const agenda=await agendaLicitacoesDemo('2030-04',sessao).json();
  assert.equal(agenda.eventos.length,1);
  assert.doesNotMatch(JSON.stringify(agenda),/reservado|comando|lance/);
  const alterado=await salvar({...ficha,id,status:'ganha'},salvo.atualizadoEm);
  assert.equal((await alterado.json()).item.comando.etapa,'ganha');
  assert.equal((await agendaLicitacoesDemo('2030-04',sessao).json()).eventos.length,0);
});
