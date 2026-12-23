import test from 'node:test';
import assert from 'node:assert/strict';
import {ABAS_PCP,ETAPAS_PCP,MOVIVEIS,contatoPcp,momentoPcp,permiteAnotar,permiteMover,recortePcp} from '../src/lib/pcp-comercial.js';

const exemplo = (numero,etapa,campos={})=>({
  id:'os-'+numero,numero:String(numero),cliente:'Cliente Exemplo '+numero,
  vendedor:'Equipe A',telefone:'',etapa,versao:1,...campos,
});
const ordens = [
  exemplo(7,'aguardando',{cliente:'Loja Ipê',telefone:'(38) 90000-0101'}),
  exemplo(25,'instalacao',{vendedor:'Equipe B'}),
  exemplo(26,'designer',{vendedor:'Equipe C',aguardaAprovacao:true}),
  exemplo(21,'producao'),
  exemplo(11,'conferir',{vendedor:null}),
  exemplo(18,'pronto'),
  exemplo(20,'retrabalho'),
  exemplo(23,'finalizado',{concluidaEm:'2026-05-02'}),
  exemplo(9,'finalizado',{concluidaEm:'2026-05-05'}),
  exemplo(27,'cancelada'),
];
const recorte=(f={},n=8)=>recortePcp(ordens,f,n);
const numeros=r=>r.linhas.map(o=>o.numero);

test('sete etapas começam em Comercial, Designer e Produção sem renomear o identificador original',()=>{
  assert.deepEqual(ABAS_PCP,['aguardando','designer','producao','instalacao','pronto','retrabalho','finalizado']);
  assert.deepEqual(MOVIVEIS,['aguardando','designer','producao','instalacao','pronto','retrabalho']);
  assert.deepEqual(ABAS_PCP.map(k=>ETAPAS_PCP[k]),['Comercial','Designer','Produção','Em instalação',
    'Pronto aguardando cliente','Retrabalho','Finalizado']);
});

test('a aprovação pertence à etapa Designer e não cria outra ordem nem altera a carteira do vendedor',()=>{
  const f={aba:'designer',vendedor:'Equipe C'};
  const r=recorte(f);
  assert.deepEqual(numeros(r),['26']);
  assert.equal(r.carteira.abertas,1);
  assert.equal(r.carteira.designer,1);
  assert.equal(r.linhas[0].aguardaAprovacao,true);
  assert.equal(permiteMover({podeMover:true,geral:false},r.linhas[0]),true);
  assert.equal(recorte({...f,vendedor:'Equipe A'}).total,0);
  assert.equal(recorte({...f,aba:'producao'}).carteira.designer,1);
});

test('a busca aceita o prefixo da O.S. e telefone com DDI sem perder o filtro de vendedor',()=>{
  for(const busca of ['O.S. #25','os 25','#25'])assert.deepEqual(numeros(recorte({busca})),['25']);
  assert.deepEqual(numeros(recorte({busca:'+55 (38) 90000-0101'})),['7']);
  assert.equal(recorte({vendedor:'Equipe A',busca:'O.S. 25'}).total,0);
});

test('busca e conferência de baixa preservam os totais da carteira por etapa',()=>{
  const lista=[exemplo(41,'producao',{baixaLocal:true}),exemplo(42,'aguardando'),exemplo(43,'producao',{vendedor:'Equipe B'})];
  const r=recortePcp(lista,{aba:'aguardando',busca:'41',vendedor:'Equipe A'},15);
  assert.equal(r.carteira.abertas,2);
  assert.equal(r.carteira.aguardando,1);
  assert.equal(r.totais.producao,1);
  assert.equal(r.total,0);
  const b=recortePcp(lista,{somenteBaixa:true},15);
  assert.equal(b.carteira.abertas,3);
  assert.equal(b.baixas,1);
  assert.deepEqual(numeros(b),['41']);
});

test('o PCP mantém O.S. sem vínculo em abertas e separa finais e canceladas',()=>{
  const r=recorte();
  assert.deepEqual(numeros(r),['26','25','21','20','18','11','7']);
  assert.deepEqual(r.totais,{abertas:7,aguardando:1,designer:1,producao:1,pronto:1,instalacao:1,retrabalho:1,finalizado:2});
  assert.deepEqual(numeros(recorte({aba:'finalizado'})),['9','23']);
  for(const aba of MOVIVEIS){
    assert.equal(recorte({aba}).total,1);
    assert.equal(recorte({aba}).linhas[0].etapa,aba);
  }
});

test('filtros por telefone, nome sem acento, O.S. e vendedor atualizam todos os contadores antes de paginar',()=>{
  assert.deepEqual(numeros(recorte({busca:' IPE '})),['7']);
  assert.deepEqual(numeros(recorte({busca:'38 900000101'})),['7']);
  assert.deepEqual(numeros(recorte({busca:'25'})),['25']);
  assert.deepEqual(numeros(recorte({vendedor:'Sem vendedor'})),['11']);
  const r=recorte({vendedor:'Equipe A',pagina:2},2);
  assert.equal(r.totais.abertas,4);
  assert.equal(r.totais.instalacao,0);
  assert.equal(r.totais.finalizado,2);
  assert.equal(r.paginas,2);
  assert.deepEqual(numeros(r),['18','7']);
  assert.equal(recorte({vendedor:'Equipe A',aba:'instalacao'}).total,0);
});

test('a última página encolhe com a baixa e a reabertura respeita o estado atual da origem',()=>{
  const abertas=[1,2,3].map(n=>exemplo(n,'producao'));
  const pagina=()=>recortePcp(abertas,{pagina:2},2);
  assert.deepEqual(numeros(pagina()),['1']);
  abertas[0]={...abertas[0],etapa:'finalizado',concluidaEm:'2026-05-03'};
  assert.equal(pagina().atual,1);
  assert.deepEqual(numeros(pagina()),['3','2']);
  assert.equal(pagina().totais.finalizado,1);
  abertas[0]={...abertas[0],etapa:'retrabalho',concluidaEm:null};
  assert.deepEqual(numeros(pagina()),['1']);
  assert.equal(pagina().totais.retrabalho,1);
  assert.equal(pagina().totais.finalizado,0);
});

test('quando a consulta de três dias perde uma conclusão, a última página e os totais encolhem sem reabrir a O.S.',()=>{
  const recentes=[
    exemplo(1,'finalizado',{concluidaEm:'2026-05-03T15:00:00Z'}),
    exemplo(2,'finalizado',{concluidaEm:'2026-05-04T15:00:00Z'}),
    exemplo(3,'finalizado',{concluidaEm:'2026-05-05T15:00:00Z'}),
    exemplo(4,'producao'),
  ];
  const filtro={aba:'finalizado',pagina:2};
  const anterior=recortePcp(recentes,filtro,2);
  assert.deepEqual(numeros(anterior),['1']);
  assert.equal(anterior.totais.finalizado,3);
  // Na próxima consulta o servidor já omite a O.S. que completou 72 horas.
  const atualizadas=recentes.slice(1);
  const atual=recortePcp(atualizadas,filtro,2);
  assert.equal(atual.atual,1);
  assert.deepEqual(numeros(atual),['3','2']);
  assert.equal(atual.totais.finalizado,2);
  assert.equal(atual.totais.abertas,1);
  assert.deepEqual(numeros(recortePcp(atualizadas,{},2)),['4']);
  assert.equal(recortePcp(atualizadas,{...filtro,busca:'1'},2).total,0);
});

test('movimentação manual exige autorização, versão e etapa válida',()=>{
  const permitido={podeMover:true},ordem=exemplo(1,'pronto');
  assert.equal(permiteMover(permitido,ordem),true);
  assert.equal(permiteMover(permitido,{...ordem,podeMover:false}),false);
  assert.equal(permiteMover({},ordem),false);
  assert.equal(permiteMover(permitido,{...ordem,versao:null}),false);
  for(const etapa of ['finalizado','conferir','cancelada','outra']){
    assert.ok(!MOVIVEIS.includes(etapa));
    assert.equal(permiteMover(permitido,{...ordem,etapa}),false);
  }
});

test('observações exigem acesso geral à ação e permissão da ordem, inclusive no histórico',()=>{
  const fonte={podeAnotar:true},ordem=exemplo(1,'finalizado');
  assert.equal(permiteAnotar(fonte,ordem),true);
  assert.equal(permiteAnotar(fonte,{...ordem,podeAnotar:false}),false);
  assert.equal(permiteAnotar(fonte,{...ordem,etapa:'conferir'}),false);
  assert.equal(permiteAnotar({},ordem),false);
});

test('WhatsApp só abre conversa com um telefone válido, sem mensagem automática',()=>{
  assert.deepEqual(contatoPcp('+55 (38) 90000-0101'),{texto:'(38) 90000-0101',url:'https://wa.me/5538900000101'});
  assert.equal(contatoPcp('38 90000-0101 / 90000-0102').url,'');
  assert.equal(contatoPcp('Ramal 123').url,'');
  assert.deepEqual(contatoPcp(null),{texto:'Sem telefone',url:''});
});

test('conclusão e histórico usam horário de Brasília sem deslocar datas sem horário',()=>{
  assert.equal(momentoPcp('2026-05-03'),'03/05/2026');
  assert.equal(momentoPcp('2026-05-03T01:45:00Z'),'02/05/2026 · 22:45');
  assert.equal(momentoPcp('2026-05-03T01:45:00Z',true),'22:45');
  assert.equal(momentoPcp(''),'—');
});
