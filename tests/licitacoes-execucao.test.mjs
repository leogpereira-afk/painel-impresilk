import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compararMubi, compararPCP, indexarOrdens, resumirOrdens, resumirCarteira, valorDaOrdem,
} from '../src/lib/licitacoes-execucao.mjs';

const hoje = '2026-07-06';
const agora = Date.parse('2026-07-06T13:00:00.000Z');
const em = new Date(agora).toISOString();
const pedido = (patch = {}) => ({
  id:'ordem-a', numero:'p1', osNumero:'200', osId:'erp-1', solicitado:1000, executado:900,
  faturado:600, recebido:200, custoReal:450, vencimentoEm:'2026-07-05', notaFiscal:'NF1',
  entregueEm:'2026-07-01', faturadaEm:'2026-07-02', recebidaEm:'2026-07-03', ...patch,
});
const ficha = (id, ordem, c) => ({ id, comando:{ ordens:[ordem], processo:'licitacao-ficticia', ...c } });
const calcular = (...ordens) => resumirOrdens({ordens}, hoje);

test('vazio não é zero, a ata sozinha não gera pedido ou receita', () => {
  const vazio = resumirOrdens({ valorAta:999, valorVencedor:800, tipoContrato:'ata' }, hoje);
  for (const k of ['solicitado','executado','faturado','recebido','custoReal','aFaturar','aReceber','vencido','parado','margem'])
    assert.equal(vazio[k],null,k);
  assert.equal(calcular(pedido({ recebido:undefined })).vencido,null);
  assert.equal(calcular(pedido({ recebido:undefined })).parado,null);
  assert.equal(calcular(pedido({ recebido:0 })).aReceber,600);
  assert.equal(calcular(pedido({ custoReal:null })).margem,null);
  assert.equal(calcular(pedido({ custoReal:0 })).margem,100);
});

test('vencido não inclui hoje e nem se soma de novo ao faturado', () => {
  const a = calcular(pedido());
  assert.deepEqual([a.parado,a.aFaturar,a.aReceber,a.vencido,a.margem],[700,300,400,400,50]);
  const b = calcular(pedido({vencimentoEm:hoje}));
  assert.deepEqual([b.parado,b.vencido,b.aReceber],[300,0,400]);
  const c = calcular(pedido({vencimentoEm:''}));
  assert.equal(c.vencido,null);
  assert.equal(c.parado,null);
  assert.ok(c.parcial);
  assert.ok(c.pendencias.some(m => m.includes('vencimento')));
});

test('sinal maior que a nota abate a execução da mesma ordem, jamais a de outra', () => {
  const a = calcular(pedido({recebido:750}));
  assert.deepEqual([a.aFaturar,a.aReceber,a.vencido,a.parado],[150,0,0,150]);
  const b = calcular(pedido({recebido:1000}),pedido({id:'b',numero:'p2',osNumero:'201',osId:'erp-2'}));
  assert.equal(b.parado,700);
  assert.equal(b.recebido,1200);
});

test('centavos, precisão de quantidade e entrada pt-BR sem arredondar valor inválido', () => {
  assert.equal(valorDaOrdem('1.234,56'),1234.56);
  assert.equal(valorDaOrdem('0,0025',4),0.0025);
  assert.equal(valorDaOrdem('0'),0);
  assert.equal(valorDaOrdem('  '),null);
  for (const v of ['-1','0,123','12.34','1e2','1,0,0','0,','Infinity']) assert.ok(Number.isNaN(valorDaOrdem(v)),v);
  assert.equal(calcular(pedido({ executado:1, faturado:0.3, recebido:0.1 })).aReceber,0.2);
  assert.equal(calcular(pedido({ recebido:1.111 })).recebido,null);
});

test('ordens compartilhadas ficam fora dos totais de ambos os itens inclusive sob filtro', () => {
  const a = ficha('a',pedido());
  for (const patch of [{id:'ordem-a'},{osId:'ERP-1'},{osNumero:'00200'},{numero:' P1 '}]) {
    const b = ficha('b',pedido({id:'outra',numero:'outro',osId:'erp-2',osNumero:'201',...patch}));
    const indice = indexarOrdens([a,b]);
    assert.equal(resumirOrdens(a.comando,hoje,indice).parado,null);
    const filtrada = resumirCarteira([a,b],[b],hoje);
    assert.equal(filtrada.excluidas,1);
    assert.equal(filtrada.recebido,null);
    assert.equal(filtrada.linhas[0].acao,'Resolver rateio');
  }
  const b = ficha('b',pedido({id:'outro',osId:'outro',osNumero:'201'}), {processo:'distinto'});
  assert.equal(resumirCarteira([a,b],[b],hoje).parado,700);
  const c = ficha('c',pedido({id:'c',numero:'terceira',osNumero:'203',osId:'terceira',pcpId:'pcp-x'}));
  const d = ficha('d',pedido({id:'d',numero:'quarta',osNumero:'204',osId:'quarta',pcpId:'pcp-x'}));
  const r = resumirCarteira([a,b,c,d],[a,c,d],hoje);
  assert.equal(r.excluidas,2);
  assert.equal(r.parado,700);
});

test('a versão em edição substitui a salva e uma data futura não comprova uma baixa', () => {
  const a = ficha('a',pedido()), b = ficha('b',pedido({id:'b',numero:'p2',osId:'2',osNumero:'201'}));
  assert.equal(indexarOrdens([a,b]).size,0);
  const r = resumirCarteira([ficha('a',pedido({osNumero:'201'})),b],[b],hoje);
  assert.equal(r.excluidas,1);
  assert.equal(calcular(pedido({recebidaEm:'2026-07-07'})).recebido,null);
});

function fontes() {
  const ordem = {id:'erp-1',numero:'200',cliente:'Empresa de teste',tipo:'Normal',data:'2026-06-20',
    valor:1000,sinalPago:200,valorConfirmado:true,valorBruto:1100,desconto:100};
  const t = {id:'parcela-1',os:'200',cliente:ordem.cliente,valor:150,valorTitulo:200,pago:50,
    emissao:'2026-06-30',vencimento:'2026-07-05',situacao:'Aberto'};
  const e = {numero:'200',statusOS:'Entregue',statusFinanceiro:'Pagamento sinal',
    entregueEm:'2026-06-30',conferidaEm:em};
  return {ordens:[ordem],atualizadoEm:em,ordensEm:em,hoje,corte:'2026-01-01',recebiveis:[t],
    resposta:{consultadas:['200'],abertos:[{...t}],pagosPorOS:{200:[100,0,0]},temPagos:true,permutaDaOS:{},
      desdeDados:'2026-01-01',atualizadoEm:em,ordensEm:em,pagosEm:em,
      cobranca:{entregasPorId:{'erp-1':e},atualizadaEm:em,completaEm:em}}};
}

test('Mubi compara o saldo líquido da O.S. sem somar sinal e baixas, sem gravar na ficha', () => {
  const f = fontes(), o = pedido(), antes = structuredClone([f,o]);
  const [r] = compararMubi([o],f,agora);
  assert.deepEqual([r.aFaturar,r.vencido,r.parado],[650,150,800]);
  assert.deepEqual([f,o],antes);
  assert.equal(calcular(o).parado,700);
  assert.equal(r.quantidade,1);
  f.corte = hoje;
  assert.equal(compararMubi([o],f,agora)[0].parado,650);
});

test('Mubi exige par unívoco e não usa o primeiro de números ou IDs repetidos', () => {
  const f = fontes();
  const [semId] = compararMubi([pedido({osId:''})],f,agora);
  assert.equal(semId.candidato,'erp-1');
  assert.equal(semId.parado,undefined);
  assert.ok(compararMubi([pedido({osId:'outra'})],f,agora)[0].motivo);
  f.ordens.push({...f.ordens[0],id:'erp-2'});
  assert.ok(compararMubi([pedido()],f,agora)[0].motivo);
  assert.ok(!compararMubi([pedido({osId:''})],f,agora)[0].candidato);
});

test('Mubi deixa recebimentos agrupados, títulos repetidos e dados antigos indisponíveis', () => {
  for (const alterar of [
    f => {f.resposta.semRateio = ['200'];},
    f => {f.resposta.pagosPorOS['200'][1] = 1;},
    f => {f.resposta.pagosPorOS['200'][2] = 1;},
    f => {f.resposta.abertos[0].compartilhado = true;},
    f => {f.recebiveis.push({...f.recebiveis[0]});},
    f => {f.ordens[0].cancelada = true;},
    f => {f.resposta.permutaDaOS['erp-1'] = {};},
    f => {f.resposta.cobranca = null;},
    f => {f.resposta.atualizadoEm = '2026-07-05T08:00:00Z';},
    f => {f.atualizadoEm = null;},
  ]) {
    const f = fontes();
    alterar(f);
    const [r] = compararMubi([pedido()],f,agora);
    assert.ok(r.motivo,String(alterar));
    assert.equal(r.parado,undefined);
  }
  assert.ok(compararMubi([pedido()],fontes(),agora+4*3600000)[0].motivo);
});

test('PCP só mostra situação com ID explícito, ausência na agenda fica inconclusiva', () => {
  const a = {consultadoEm:em,os:[{id:'pcp-x',numero:'200',rotuloStatus:'Em produção',data:hoje}]};
  assert.equal(compararPCP(pedido(),a).candidato,'pcp-x');
  assert.equal(compararPCP(pedido(),a).status,undefined);
  assert.equal(compararPCP(pedido({pcpId:'pcp-x'}),a).status,'Em produção');
  assert.ok(compararPCP(pedido({pcpId:'pcp-x',osNumero:'201'}),a).motivo);
  assert.ok(compararPCP(pedido({pcpId:'pcp-x'}),{...a,os:[]}).motivo);
});

test('o número da solicitação é local ao órgão e instrumento, enquanto a O.S. é compartilhada pela empresa', () => {
  const a = {...ficha('a',pedido(),{contrato:'c-1'}),identificacao:'Cliente A'};
  const b = {...ficha('b',pedido({id:'b',osId:'x',osNumero:'300'}),{contrato:'c-1'}),identificacao:'Cliente B'};
  assert.equal(indexarOrdens([a,b]).size,0);
  b.identificacao = 'Cliente A';
  assert.equal(indexarOrdens([a,b]).size,2);
  b.identificacao = 'Cliente B';
  b.comando.ordens[0].osNumero = '200';
  assert.equal(indexarOrdens([a,b]).size,2);
});

test('comparação individual recusa duas referências iguais e identificadores sintéticos', () => {
  const f = fontes();
  assert.ok(compararMubi([pedido(),pedido({id:'outra',numero:'02'})],f,agora)
    .every(r => r.motivo && r.parado == null));
  f.ordens[0].id = 'os-200';
  f.resposta.cobranca.entregasPorId['os-200'] = f.resposta.cobranca.entregasPorId['erp-1'];
  assert.ok(compararMubi([pedido({osId:'os-200'})],f,agora)[0].motivo);
  assert.equal(compararMubi([pedido({osId:''})],f,agora)[0].candidato,undefined);
});

test('faturada com sinal e título em aberto não vira baixa automática', () => {
  const f = fontes();
  const meta = f.resposta.cobranca.entregasPorId['erp-1'];
  meta.statusFinanceiro = 'Faturada';
  f.ordens[0].data = '2026-06-20 08:00:00';
  f.resposta.pagosPorOS['200'] = [800,0,0];
  const [r] = compararMubi([pedido()],f,agora);
  assert.deepEqual([r.recebido,r.aberto,r.aFaturar,r.vencido,r.parado],[850,150,0,150,150]);
  meta.statusFinanceiro = 'Paga';
  assert.ok(compararMubi([pedido()],f,agora)[0].motivo);
});

test('se houver venda cancelada ou vínculo inválido não oferecer ID, nem expor a ficha comercial', () => {
  const f = fontes();
  const r = compararMubi([pedido({osId:''})],f,agora)[0];
  assert.deepEqual(Object.keys(r).sort(),['candidato','motivo']);
  f.ordens[0].cancelada = true;
  assert.deepEqual(Object.keys(compararMubi([pedido({osId:''})],f,agora)[0]),['motivo']);
});
