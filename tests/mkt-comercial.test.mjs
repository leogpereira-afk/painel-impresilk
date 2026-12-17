import test from 'node:test';
import assert from 'node:assert/strict';
import { indicadores, validarOportunidades } from '../supabase/functions/_shared/mkt-comercial.mjs';
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { hojeSP, somarDias } from '../supabase/functions/_shared/marketing.mjs';

// A mesma projeção da Edge Function, em memória, também no Node 20.
const {outputFiles} = buildSync({
  entryPoints:[fileURLToPath(new URL('../supabase/functions/_shared/mkt-comercial-base.ts',import.meta.url))],
  write:false, bundle:true, platform:'node', format:'esm',
});
const {lerBaseComercial} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));

const projeto = (i, extra = {}) => ({
  id:'pr'+i, projeto:'Loja exemplo '+i, produto:'ACM', cidade:'Cidade A', contato:'crm-'+i, entrada:'2027-01-02',
  dimensoes:'Vistoria', escopo:'Fachada', prazo:'Março', responsavel:'Equipe A', proximoPasso:'Agendar visita',
  tipoEntrada:'formulario', canalEntrada:'site', canal:'google_ads', origem:'rastreada', evidencia:'form-'+i,
  aceiteEm:'2027-01-04', envioPor:'Equipe A', envioConfirmadoEm:'2027-01-05',
  orcamentoIds:['q'+i], ordemIds:i===1 ? ['s1'] : [], assistencias:['instagram'], ...extra,
});
const base = () => ({
  hoje:'2027-02-28', cobertura:true,
  gastos:[{data:'2027-01-02',canal:'google_ads',valor:100,cliques:10,impressoes:200},
    {data:'2027-01-02',canal:'ga4',valor:100}],
  orcamentos:[1,2,3,4].map(i => ({id:'q'+i,clienteId:'c1',numero:'Q'+i,valor:1000,situacao:i===1?'ganho':'aberto',
    negociacaoId:i===4?'neg1':'neg'+i, dataCadastro:'2027-01-04', dataEnvio:'2027-01-04'})),
  ordens:[{id:'s1',clienteId:'c1',valor:1000,data:'2027-01-15'}, {id:'s2',clienteId:'c1',valor:800,data:'2027-01-16'}],
});
test('Google Ads, revisão explícita, três projetos do mesmo cliente, cobertura e retorno por origem', () => {
  const b = base();
  const ps = validarOportunidades([projeto(1,{orcamentoIds:['q1','q4','q1']}),projeto(2),projeto(3)],[],b);
  const r = indicadores(ps,b,'2027-01');
  assert.equal(r.qualificados,3);
  assert.equal(r.comOrigem,3);
  assert.deepEqual(r.funil,[3,3,3,1]);
  assert.equal(r.gasto,100);
  assert.equal(r.custo,33.33);
  assert.equal(r.roas,10);
  assert.equal(r.total,1800);
  assert.equal(r.valor,1000);
  assert.equal(r.semOrigem,800);
  assert.equal(r.cobertura,50);
  assert.equal(r.linhas.find(l => l.canal === 'google_ads').cpc,10);
  assert.equal(r.linhas.find(l => l.canal === 'google_ads').ctr,5);
  assert.equal(r.semanas.reduce((s,x) => s + x.identificado,0),1000);
  assert.equal(indicadores(ps,b,'2027-01',{canal:'google_ads'}).cobertura,50);
  assert.equal(indicadores(ps,b,'2027-01',{produto:'ACM'}).custo,null);
});
test('clique não é contato e atendimento sem informações não vira pedido', () => {
  const b = base();
  for (const extra of [{tipoEntrada:'interesse'},{tipoEntrada:'ligacao_nao_atendida'},{tipoEntrada:'reacao'},
    {contato:''},{dimensoes:''},{prazo:''},{proximoPasso:''},{origem:'confirmada',evidencia:''}]) {
    assert.throws(() => validarOportunidades([projeto(1,extra)],[],b));
  }
  const ps = validarOportunidades([projeto(2,{tipoEntrada:'interesse',orcamentoIds:[],envioConfirmadoEm:'',aceiteEm:''})],[],b);
  assert.deepEqual(indicadores(ps,b,'2027-01').funil,[0,0,0,0]);
});
test('cadastro no ERP não é envio. Exigir prova explícita, autoria e sequência', () => {
  const b = base();
  const ps = validarOportunidades([projeto(2,{envioConfirmadoEm:''})],[],b);
  const r = indicadores(ps,b,'2027-01');
  assert.equal(r.qualificados,0);
  assert.equal(r.custo,null);
  assert.equal(r.pendentes,1);
  b.orcamentos[1].envioConfirmadoEm = '2027-01-15T13:00:00-03:00';
  assert.equal(indicadores(ps,b,'2027-01').qualificados,1);
  for (const extra of [{envioPor:''},{envioConfirmadoEm:'2027-01-01'},{envioConfirmadoEm:'2027-02-29'},
    {envioConfirmadoEm:'2027-03-02'},{orcamentoIds:[]},{aceiteEm:'2027-01-01',envioConfirmadoEm:'2027-01-01'}]) {
    assert.throws(() => validarOportunidades([projeto(2,extra)],[],b));
  }
});
test('um negócio com duas O.S. conta uma conversão e duas aprovações, mesmo após a virada do mês', () => {
  const b = base();
  b.ordens[1].data = '2027-02-01';
  const ps = validarOportunidades([projeto(1,{ordemIds:['s1','s2','s2']})],[],b);
  const jan = indicadores(ps,b,'2027-01'), fev = indicadores(ps,b,'2027-02');
  assert.equal(jan.negociacoesConvertidas,1);
  assert.equal(jan.valorCoorte,1800);
  assert.equal(jan.roas,18);
  assert.equal(jan.valor,1000);
  assert.equal(fev.valor,800);
  assert.equal(fev.conversas,0);
  assert.equal(fev.qualificados,0);
  b.ordens[1].cancelada = true;
  assert.equal(indicadores(ps,b,'2027-02').valor,0);
  assert.equal(indicadores(ps,b,'2027-01').roas,10);
  assert.doesNotThrow(() => validarOportunidades(ps,ps,b));
  assert.throws(() => validarOportunidades(ps,[],b));
});
test('entrada, primeira proposta e aprovação usam três datas próprias', () => {
  const b = base();
  b.ordens[0].data = '2027-02-10';
  const ps = [projeto(1,{envioConfirmadoEm:'2027-02-01'})];
  const jan = indicadores(ps,b,'2027-01'), fev = indicadores(ps,b,'2027-02');
  assert.equal(jan.qualificados,0);
  assert.equal(jan.qualificadosCoorte,1);
  assert.equal(jan.custo,100);
  assert.equal(jan.valor,0);
  assert.equal(jan.roas,10);
  assert.equal(fev.qualificados,1);
  assert.equal(fev.valor,1000);
  assert.equal(fev.custo,null);
});
test('duas obras, conflitos de origem e O.S. ambígua nunca duplicam valor', () => {
  const b = base();
  const ambigua = [projeto(1),projeto(2,{ordemIds:['s1']})];
  assert.throws(() => validarOportunidades(ambigua,[],b));
  for (const ps of [ambigua, [projeto(1,{origem:'conflitante'})], [projeto(1,{origem:'desconhecida'})]]) {
    const r = indicadores(ps,b,'2027-01');
    assert.equal(r.valor,0);
    assert.equal(r.semOrigem,1800);
    assert.equal(r.totalVendas,2);
  }
  assert.throws(() => validarOportunidades([projeto(1),projeto(4)],[],b));
  assert.throws(() => validarOportunidades([projeto(1,{orcamentoIds:['q1','q3']})],[],b));
  assert.throws(() => validarOportunidades([projeto(1,{respostaId:'r1'}),projeto(2,{respostaId:'r1'})],[],b));
  assert.equal(indicadores([projeto(1),projeto(4)],b,'2027-01').qualificados,1);
});
test('preserva vínculos antigos na carga parcial sem aprovar um ID novo fora da base', () => {
  const b = base();
  const ps = validarOportunidades([projeto(1)],[],b);
  b.ordens = [];
  b.orcamentos = [];
  b.cobertura = false;
  const atuais = validarOportunidades([{...ps[0],proximoPasso:'Conferir',valor:999999}],ps,b);
  assert.equal(atuais[0].valor,undefined);
  assert.equal(atuais[0].ordemIds[0],'s1');
  assert.throws(() => validarOportunidades(atuais,[],b));
  const r = indicadores(atuais,b,'2027-01');
  assert.equal(r.total,null);
  assert.equal(r.cobertura,null);
  assert.equal(r.roas,null);
  assert.equal(r.vendas,null);
  assert.equal(r.parcial,true);
});
test('trava de ação, empresa, cliente e IDs posicionais do cache legado', () => {
  const b = base();
  b.orcamentos[0].acaoId='a';
  assert.throws(() => validarOportunidades([projeto(1,{acaoId:'b'})],[],b));
  b.orcamentos[0].empresa='impresilk';
  b.ordens[0].empresa='universo';
  assert.throws(() => validarOportunidades([projeto(1)],[],b));
  b.ordens[0].empresa='impresilk';
  b.ordens[0].clienteId='c2';
  assert.throws(() => validarOportunidades([projeto(1)],[],b));
  b.ordens[0].id='os-123';
  b.ordens[0].clienteId='c1';
  assert.throws(() => validarOportunidades([projeto(1,{ordemIds:['os-123']})],[],b));
});
test('falta de mídia, recorte curto e denominador vazio não viram desempenho zero', () => {
  const b = base();
  b.ordens = [];
  b.gastos = [];
  const r = indicadores([projeto(2)],b,'2027-01');
  assert.equal(r.cobertura,null);
  assert.equal(r.gasto,null);
  assert.equal(r.custo,null);
  assert.equal(r.roas,null);
  b.gastos = base().gastos;
  b.periodoAds = {inicio:'2027-01-01',fim:'2027-01-25',valido:true};
  assert.equal(indicadores([projeto(2)],b,'2027-01').custo,null);
});
test('campanha do Ads usa gastos diários próprios e não incorpora o evento de mesmo número', () => {
  const b = base();
  b.gastosCampanhas = [{data:'2027-01-03',campanhaAdsId:'1',canal:'google_ads',valor:40}];
  const r = indicadores([projeto(1,{campanhaAdsId:'1'}),projeto(2,{campanhaId:'1'})],b,'2027-01',{campanhaAdsId:'1'});
  assert.equal(r.qualificados,1);
  assert.equal(r.custo,40);
  assert.equal(r.roas,25);
});

function servidor() {
  const hoje = hojeSP(), ontem = somarDias(hoje,-1), mes = ontem.slice(0,7);
  const parte = {estado:'ok',coletado_em:hoje+'T09:00:00.000Z'};
  const cadastro = {id:'proposta',empresaNome:'Impresilk',clienteId:'exemplo',cliente:'Comprador fictício',
    dataCadastro:ontem,dataEnvio:ontem,valor:1000,situacao:'aberto',telefone:'PRIVADO'};
  const pedido = (id,extra = {}) => ({id,numero:id,data:'2020-01-01',bruto:1200,desconto:200,valor:1000,
    comercial:{tipo:'Normal',clienteId:'exemplo',valorConfirmado:true,empresaNome:'Impresilk',dataAprovacao:ontem,...extra},
    atualizado_em:hoje+'T09:00:00.000Z', email:'PRIVADO'});
  const db = {
    painel_cache:[
      {chave:'comercial_catalogo',valor:{completo:true,vendedores:[],produtos:[]}},
      {chave:'comercial_carga_status',valor:{janelas:{ordens_aprovacao:[{desde:mes+'-01',ate:hoje,concluidaEm:hoje}]}}},
      {chave:'ordens',valor:[{...pedido('cancelada'),cancelada:false,atualizado_em:ontem+'T09:00:00.000Z'}]},
      {chave:'orcamentos',valor:[cadastro,{...cadastro,id:'externa',empresaNome:'Externa'},{...cadastro,id:'orc-7'}]},
      {chave:'mkt_fonte_google_ads',conta:parte,campanhas:parte,resumo:parte,moeda:'BRL',teste:false,confere:true,
        periodo:{inicio:mes+'-01',fim:ontem},fuso:'America/Sao_Paulo',dias:[{data:ontem,gasto:100,cliques:30}],
        lista:[{id:'999', dias:[{data:ontem,gasto:50}]}], restrito:'PRIVADO'},
    ],
    painel_registros:[],painel_mkt_orcamento_vinculo:[{orcamento_id:'proposta',acao_id:'a'}],
    painel_ordens:[pedido('valida'),pedido('cancelada',{cancelada:true}),pedido('sem-aprovacao',{dataAprovacao:null}),
      pedido('amostra',{tipo:'Amostra'}),pedido('externa',{empresaNome:'Externa'})],
  };
  const consultas = [];
  const sb = { from(tabela) {
    let rows = db[tabela];
    const q = {
      select(campos){ consultas.push({tabela,campos}); return q; },
      eq(k,v){ rows = rows.filter(x => x[k] === v); return q; },
      in(k,v){ rows = rows.filter(x => v.includes(x[k])); return q; },
      order(){ return q; },
      range(a,b){ return Promise.resolve({data:structuredClone(rows.slice(a,b+1))}); },
      maybeSingle(){ return Promise.resolve({data:structuredClone(rows[0] || null)}); },
      then(fn){ return Promise.resolve({data:structuredClone(rows)}).then(fn); },
    };
    return q;
  }};
  return {db,mes,sb,consultas,hoje,ontem};
}
test('segurança antes de ler qualquer tabela, inclusive para gestão editorial',async () => {
  const {sb,mes,consultas} = servidor();
  for (const sessao of [null, {perms:['marketing','campanhas','orcamentos'],papel:'gestao'}]) {
    await assert.rejects(lerBaseComercial(sb,sessao,mes),{status:403});
  }
  await assert.rejects(lerBaseComercial(sb,{master:true},'2027-13'),{status:400});
  assert.equal(consultas.length,0);
});
test('projeção do Comercial por aprovação, cancelamento mais recente, sem contatos privados ou falso envio',async () => {
  const {sb,mes,consultas,ontem} = servidor();
  const b = await lerBaseComercial(sb,{master:true},mes);
  assert.equal(b.cobertura,true);
  assert.deepEqual(b.ordens.map(x => x.id).sort(),['cancelada','valida']);
  assert.equal(b.ordens.find(x => x.id === 'cancelada').cancelada,true);
  assert.equal(b.ordens.find(x => x.id === 'valida').data,ontem);
  assert.equal(b.orcamentos.length,1);
  assert.equal(b.orcamentos[0].envioConfirmadoEm,'');
  assert.equal(b.orcamentos[0].acaoId,'a');
  assert.equal(indicadores([],b,mes).total,1000);
  assert.equal(b.gastos[0].valor,100);
  assert.equal(b.gastosCampanhas[0].valor,50);
  assert.doesNotMatch(JSON.stringify(b),/PRIVADO/);
  assert.ok(consultas.some(x => x.campos.includes('valor->dados->resumo->dias')));
  assert.ok(consultas.every(x => !/restrito|recebiveis|crm_clientes/.test(x.campos)));
});
test('a janela de cadastro não certifica aprovação. Conta divergente ou parte antiga não entra no gasto',async () => {
  const {sb,mes,db} = servidor();
  db.painel_cache[1].valor.janelas = {ordens:db.painel_cache[1].valor.janelas.ordens_aprovacao};
  for (const erro of [{confere:false},{moeda:'USD'},{teste:true},{fuso:'UTC'},{resumo:{estado:'erro'}}]) {
    const ads = db.painel_cache.at(-1);
    db.painel_cache[4] = {...ads,...erro};
    const b = await lerBaseComercial(sb,{perms:['*']},mes);
    assert.equal(b.cobertura,false);
    assert.equal(b.gastos.length,0);
    assert.equal(indicadores([],b,mes).cobertura,null);
    db.painel_cache[4] = ads;
  }
});
test('a projeção anual só traz o histórico mais antigo quando há vínculo salvo', async () => {
  const {db,sb,mes} = servidor();
  const x = db.painel_ordens[0];
  db.painel_ordens.push({...x,id:'antiga',comercial:{...x.comercial,dataAprovacao:'2020-01-07'}});
  const os = async ps => (await lerBaseComercial(sb,{master:true},mes,ps)).ordens.map(o => o.id);
  assert.equal((await os([])).includes('antiga'),false);
  assert.equal((await os([{ordemIds:['antiga']}])).includes('antiga'),true);
});
test('consulta paginada, carteira incompleta e falha de leitura não fabricam base vazia',async () => {
  const {sb,mes,db} = servidor();
  const modelo = db.painel_ordens[0];
  db.painel_ordens = Array.from({length:1001},(_,i) => ({...modelo,id:'v'+i}));
  db.painel_cache[2].valor = [];
  const b = await lerBaseComercial(sb,{master:true},mes);
  assert.equal(b.ordens.length,1001);
  db.painel_cache[0].valor.completo = false;
  await assert.rejects(lerBaseComercial(sb,{master:true},mes),{status:503});
});
