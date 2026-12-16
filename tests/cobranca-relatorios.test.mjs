import test from 'node:test';
import assert from 'node:assert/strict';
import { analisarCarteira } from '../src/lib/calc/analiseCarteira.js';
import {
  RELATORIOS, clientesRelatorio, gerarPdfCobranca,
} from '../src/components/cobranca/pdfCobranca.js';

const agora = new Date('2026-12-17T01:05:00.000Z');
const atualizadoEm = '2026-12-16T23:10:00.000Z';
const mensagemPrivada = 'Registro reservado';
const tipos = ['executivo', 'vencidos', 'faturar', 'vendedor', 'cliente', 'plano', 'analise'];

function exemplo() {
  const comum = {
    cnpj: '123.456.789-00', id: 'BANCO-NAO-IMPRIMIR', dias: 14, observacao: mensagemPrivada,
    telefone: '(00) 90000-0000', vendedor: 'Equipe A', vendedores: ['Equipe A'], clienteChave: 'doc-1',
    cliente: 'Loja Zeta', silk: { pontos: 70, faixa: 'alta', acao: 'Conferir a promessa.', whatsapp: mensagemPrivada },
  };
  const titulos = [
    { ...comum, nf: '789', os: '5041', vencimento: '2026-12-02', valor: 121.12, valorTitulo: 221.12, pago: 100 },
    { ...comum, cliente: 'Estúdio Alfa', clienteChave: 'doc-2', nf: '456', os: '5038-5039', vencimento: '2026-12-01',
      vendedores: ['Equipe A', 'Equipe B'], vendedor: 'Equipe A, Equipe B', valor: 100.11, dias: 15 },
  ];
  const faturar = [{ ...comum, numero: '5051', valor: 250, faturado: 100.11, saldo: 149.89, recebido: 100.11,
    sinalPago: 100.11, entregueEm: '2026-12-02', silk: { pontos: 51, faixa: 'atencao', acao: 'Conferir faturamento.' } }];
  const carteira = titulos.map(t => ({ ...t, titulos: [t], qtd: 1, maiorAtraso: t.dias, diarioDisponivel: true,
    semChamado: false, promessaVencida: true, desfecho: { situacao: 'prometeu', promessa: '2026-12-10', resumo: mensagemPrivada } }));
  const kpis = { dinheiroParado: 371.12, vencido: 221.23, faturar: 149.89, clientes: 2, acima90: 0,
    semContato: 0, promessas: 2, recuperado: 44.41, titulos: 2, entregas: 1, parcial: false };
  const filtros = { de: '2026-12-01', ate: '2026-12-16', ordem: 'silk', busca: '123.456.789-00' };
  const cobertura = { faturamento: true, recuperacao: true, vendas: true, vendedores: true, avisos: [] };
  const visao = {
    titulos, carteira, faturar, kpis, cobertura, filtros, revisao: [], atualizadoEm, ordensEm: atualizadoEm, pagosEm: atualizadoEm,
    hoje: '2026-12-16', simulacao: true, rotuloFiltros: 'Busca 123.456.789-00 · 01/12/2026 a 16/12/2026',
  };
  const analise = {
    porVendedor: [
      { nome: 'Equipe A', chave: 'Equipe A', vencido: 121.12, faturar: 149.89, recuperado: 44.41, titulos: 1, clientes: 1, entregas: 1 },
      { nome: 'Carteira compartilhada', chave: '__compartilhado__', vencido: 100.11, faturar: 0, recuperado: 0, titulos: 1, clientes: 1, entregas: 0 },
    ],
    mensal: [{ mes: '2026-12', vencido: 221.23, faturar: 149.89, recuperado: 44.41, titulos: 2, entregas: 1 }],
    comparacao: { rotulo: 'Dezembro', anteriorRotulo: 'Novembro', atual: { ...kpis, de: '2026-12-01', ate: '2026-12-16' },
      anterior: { vencido: 70.25, faturar: 12.99, recuperado: null, de: '2026-11-01', ate: '2026-11-16' } },
    avisos: [],
  };
  return { visao, analise, hoje: visao.hoje, agora, periodo: 'mes' };
}

function ler(tipo, dados = exemplo(), selecao = {}) {
  const arquivo = gerarPdfCobranca({ ...dados, tipo, ...selecao });
  assert.ok(arquivo instanceof Uint8Array);
  const s = Buffer.from(arquivo).toString('latin1');
  const inicio = Number(s.match(/startxref\n(\d+)\n%%EOF$/)?.[1]);
  assert.equal(s.slice(inicio, inicio + 4), 'xref');
  assert.match(s, /^%PDF-1.4/);
  assert.match(s, /MediaBox \[0 0 595 842\]/);
  assert.doesNotMatch(s, /undefined|NaN|null|BANCO-NAO-IMPRIMIR|doc-1|Registro reservado|123.456.789-00|90000-0000/);
  return s.replace(/\s+/g, ' ');
}

test('os sete relatórios mantêm marca, filtros, atualização e emissão em Brasília', () => {
  const dados = exemplo();
  const antes = structuredClone(dados);
  assert.deepEqual(Object.keys(RELATORIOS), tipos);
  for (const tipo of tipos) {
    const s = ler(tipo, dados);
    assert.match(s, /Impresilk/i);
    assert.match(s, /DADOS FICTÍCIOS/);
    assert.match(s, /16\/12\/2026 às 20:10/);
    assert.match(s, /16\/12\/2026 às 22:05/);
    assert.match(s, /01\/12\/2026/);
    assert.match(s, /Ordem[^)]*Silk/);
  }
  assert.deepEqual(dados, antes);
  assert.throws(() => ler('inexistente'), /relatório/i);
});

test('centavos, pagamentos parciais e compartilhamento permanecem iguais ao recorte', () => {
  const s = ler('executivo');
  assert.match(s, /R\$ 371,12/);
  assert.match(s, /R\$ 221,23/);
  assert.match(s, /R\$ 149,89/);
  const f = ler('faturar');
  assert.match(f, /R\$ 250,00/);
  assert.match(f, /R\$ 100,11/);
  assert.match(f, /R\$ 149,89/);
  assert.doesNotMatch(f, /49,78|Estúdio Alfa/);
  assert.match(ler('vencidos'), /R\$ 121,12/);
  for (const tipo of ['vencidos', 'plano']) {
    const r = ler(tipo);
    assert.ok(r.indexOf('Loja Zeta') >= 0 && r.indexOf('Loja Zeta') < r.indexOf('Estúdio Alfa'));
  }
});

test('recorte de vendedor usa o grupo exato e não mostra outras carteiras', () => {
  const dados = exemplo();
  const s = ler('vendedor', dados, { vendedor: 'Equipe A' });
  assert.match(s, /R\$ 121,12/);
  assert.doesNotMatch(s, /R\$ 371,12|Carteira compartilhada|Estúdio Alfa|Equipe B/);
  assert.match(ler('vendedor', dados, { vendedor: '__compartilhado__' }), /R\$ 100,11/);
  assert.throws(() => ler('vendedor', dados, { vendedor: 'Equipe B' }), /vendedor/i);
});

test('a ficha por cliente usa a chave do recorte, inclusive para homônimos e para quem só tem saldo a faturar', () => {
  const dados = exemplo();
  const r = ler('cliente', dados, { cliente: 'doc-1' });
  assert.match(r, /Loja Zeta/);
  assert.match(r, /R\$ 271,01/);
  assert.match(r, /5041/);
  assert.match(r, /5051/);
  assert.doesNotMatch(r, /Estúdio Alfa|5038|R\$ 371,12/);
  dados.visao.faturar[0].clienteChave = 'doc-3';
  assert.equal(clientesRelatorio(dados.visao).length, 3);
  assert.doesNotMatch(ler('cliente', dados, { cliente: 'doc-3' }), /5041|Estúdio Alfa/);
  assert.throws(() => ler('cliente', dados, { cliente: 'sem-acesso' }), /cliente/i);
});

test('as fontes ausentes são identificadas e o relatório evita falsas conclusões', () => {
  const dados = exemplo();
  const { visao } = dados;
  visao.cobertura = { faturamento: false, recuperacao: false, vendedores: false, parcial: true, avisos: [] };
  visao.kpis = { ...visao.kpis, dinheiroParado: null, faturar: null, entregas: null, recuperado: null, semContato: null, parcial: true };
  visao.faturar = [];
  visao.atualizadoEm = '2026-12-10T18:00:00Z';
  const parcial = ler('executivo', dados);
  assert.match(parcial, /indisponível/i);
  assert.match(parcial, /desatualiz/i);
  assert.match(parcial, /R\$ 221,23/);
  assert.match(parcial, /Atualize os dados/);
  assert.doesNotMatch(parcial, /Conferir a promessa/);
  assert.doesNotMatch(parcial, /R\$ 371,12/);
  assert.throws(() => ler('faturar', dados), /disponível|faturamento/i);
  assert.throws(() => ler('vendedor', dados), /disponível|vendedor/i);
});

test('comparação por mês, semestre e ano imprime o período, sem substituir lacunas por zero', () => {
  for (const [periodo, escala] of [['mes', 'mensal'], ['semestre', 'semestral'], ['ano', 'anual']]) {
    const s = ler('analise', exemplo(), { periodo });
    assert.ok(s.includes(escala));
    assert.match(s, /01\/11\/2026/);
    assert.match(s, /R\$ 70,25/);
    assert.match(s, /R\$ 371,12/);
    assert.match(s, /indisponível/i);
  }
});

test('listas extensas repetem o cabeçalho e preservam a última linha e a ordem', () => {
  const dados = exemplo();
  const { visao } = dados;
  visao.titulos = Array.from({ length: 140 }, (_, i) => ({
    ...visao.titulos[0], cliente: 'Cliente de teste ' + i, clienteChave: 'grupo-' + i, valor: 1.01, id: 'chave-' + i,
  }));
  visao.kpis.vencido = 141.40;
  visao.kpis.titulos = 140;
  const s = ler('vencidos', dados);
  const n = Number(s.match(/\/Count (\d+)/)[1]);
  assert.ok(n > 1);
  assert.equal((s.match(/\(Vencimento\)/g) || []).length, n);
  assert.match(s, /Cliente de teste 139/);
  assert.ok(s.includes('(' + n + ' / ' + n + ')'));
});

test('o plano não sugere uma promessa nem uma ausência de contato quando o diário está indisponível', () => {
  const dados = exemplo();
  dados.visao.carteira.forEach(c => {
    c.diarioDisponivel = false;
    c.promessaVencida = null;
    c.semChamado = null;
    c.silk = { pontos: null, faixa: 'indisponivel', acao: 'Aguardar histórico.' };
  });
  dados.visao.kpis.promessas = null;
  dados.visao.kpis.semContato = null;
  const r = ler('plano', dados);
  assert.match(r, /indisponível/i);
  assert.doesNotMatch(r, /10\/12\/2026|Conferir a promessa/);
});

test('nenhum texto livre do financeiro ou contato vai para o cabeçalho, linhas ou metadados', () => {
  const dados = exemplo();
  const reservado = '(00) 90000-0000 contato@example.invalid 123.456.789-00';
  dados.visao.titulos[0].cliente = 'Demonstração ' + reservado;
  dados.visao.titulos[0].nf = reservado;
  dados.visao.titulos[0].os = 'O.S. 7890 / ' + mensagemPrivada + ' ' + reservado;
  dados.visao.titulos[0].motivoNome = mensagemPrivada;
  dados.visao.filtros.busca = reservado;
  dados.visao.rotuloFiltros = 'Pesquisa ' + reservado;
  const r = ler('vencidos', dados);
  assert.match(r, /Demonstração/);
  assert.doesNotMatch(r, /@example\.invalid/);
});

test('revisão e dados de outras fontes ficam fora do saldo confirmado', () => {
  const dados = exemplo();
  dados.visao.revisao = [{ cliente: 'Linha ambígua', valor: 88888.88, motivo: 'A revisar' }];
  dados.visao.vendas = [{ cliente: 'Quitada', valor: 99999.99, vendedor: 'Teste' }];
  for (const tipo of tipos) {
    assert.doesNotMatch(ler(tipo, dados), /Linha ambígua|88\.888,88|99\.999,99|Quitada/);
  }
});

test('uma entrega de hoje entra no gráfico e no saldo conhecido, sem descontar o sinal duas vezes', () => {
  const d = exemplo();
  Object.assign(d.visao.faturar[0], { dias: 0, entregueEm: d.hoje });
  const s = ler('faturar', d);
  assert.match(s, /0 a 15 dias/);
  assert.equal(s.match(/R\$ 149,89/g)?.length, 3);
});

test('o relatório geral por vendedor usa o consolidado mesmo quando uma carteira tem cobertura parcial', () => {
  const d = exemplo();
  Object.assign(d.analise.porVendedor[1], { faturar: null, parcial: true });
  d.analise.periodoCreditos = '03/01/2026 a 16/12/2026';
  const s = ler('vendedor', d);
  assert.match(s, /R\$ 371,12/);
  assert.match(s, /03\/01\/2026 a 16\/12\/2026/);
  assert.match(s, /cobertura parcial/i);
  assert.doesNotMatch(ler('vendedor', d, { vendedor: '__compartilhado__' }), /R\$ 371,12/);
});

test('uma seleção inválida nunca retorna todas as carteiras', () => {
  const d = exemplo();
  assert.throws(() => ler('executivo', d, { cliente: 'doc-1' }), /cliente/i);
  assert.throws(() => ler('cliente', d, { vendedor: 'Equipe A' }), /vendedor/i);
  d.analise.vendedoresDisponiveis = false;
  assert.throws(() => ler('vendedor', d), /vendedor/i);
  d.visao.cobertura.vendedores = false;
  assert.doesNotMatch(ler('vencidos', d), /Equipe [AB]/);
});

test('o cabeçalho distingue ordem, filtros, busca e carteira individual sem repetir o vendedor externo', () => {
  const d = exemplo();
  d.visao.filtros = { ...d.visao.filtros, min: '0.2', diasMin: '0', faixa: 'indisponivel', ordem: 'antigas',
    vendedores: ['Equipe A','Equipe Externa','__compartilhado__'] };
  const s = ler('vencidos', d);
  assert.match(s, /Equipe Externa/);
  assert.match(s, /Compartilhados/);
  assert.match(s, /R\$ 0,20/);
  assert.match(s, /Mais antigas/);
  assert.match(s, /Sem pontuação/);
  assert.doesNotMatch(ler('vendedor', d, { vendedor: 'Equipe A' }), /Equipe Externa/);
});

test('a última consulta não mascara uma falha recente ou créditos parciais', () => {
  const d = exemplo();
  d.visao.desatualizada = true;
  d.visao.kpis.recuperadoParcial = true;
  d.visao.kpis.diariosAusentes = 2;
  d.visao.cobertura.recuperacoesEm = '2026-12-16T18:15:00Z';
  const s = ler('executivo', d);
  assert.match(s, /desatualiz/i);
  assert.match(s, /Créditos recuperados[^)]*parcial/i);
  assert.match(s, /15:15/);
  assert.match(s, /histórico identificável/i);
});

test('a carteira individual detalha cliente, vencimento e créditos somente do vendedor selecionado', () => {
  const d = exemplo();
  const linha = { chave: 'Equipe A', cliente: 'Loja Zeta', os: ['6241'], tipo: 'vencido',
    data: '2026-12-02', dias: 14, valor: 121.12, id: 'BANCO-NAO-IMPRIMIR' };
  d.analise.porVendedor[0].linhas = [
    linha,
    { ...linha, tipo: 'recuperado', valor: 44.41, data: '2026-12-12', dias: 10 },
    { ...linha, chave: 'Equipe B', cliente: 'Fora da carteira', os: ['5001'] },
  ];
  const r = ler('vendedor', d, { vendedor: 'Equipe A' });
  assert.match(r, /6241/);
  assert.match(r, /Loja Zeta/);
  assert.match(r, /12\/12\/2026/);
  assert.doesNotMatch(r, /5001|Fora da carteira|BANCO-NAO-IMPRIMIR/);
});

test('o plano em leitura antiga orienta a atualizar antes de iniciar um contato', () => {
  const d = exemplo();
  d.visao.desatualizada = true;
  d.visao.cobertura.completaEm = '2026-12-15T16:19:00Z';
  for (const tipo of ['plano', 'executivo']) {
    const s = ler(tipo, d);
    assert.match(s, /15\/12\/2026 às 13:19/);
    assert.match(s, /Atualize os dados/);
    assert.doesNotMatch(s, /Conferir a promessa/);
  }
});

test('o comparativo exportado usa as janelas da análise e mostra períodos equivalentes', () => {
  const d = exemplo();
  d.visao.filtros = { ordem: 'maior' };
  for (const [periodo, inicio, fimAnterior] of [
    ['mes', '01/12/2026', '16/11/2026'],
    ['semestre', '01/07/2026', '16/06/2026'],
    ['ano', '01/01/2026', '16/12/2025'],
  ]) {
    const analise = analisarCarteira({ visao: d.visao, periodo });
    const s = ler('analise', d, { analise, periodo });
    assert.ok(s.includes(inicio + ' a 16/12/2026'));
    assert.ok(s.includes(' a ' + fimAnterior));
  }
});

test('a referência fiscal de nove dígitos mantém os zeros à esquerda e o aviso de cobertura repete na continuação', () => {
  const d = exemplo();
  d.visao.faturar[0].numero = '260000123';
  assert.match(ler('faturar', d), /260000123/);
  d.visao.titulos[0].nf = '000012345';
  d.visao.titulos[0].cliente = 'Exemplo '.repeat(370);
  d.visao.kpis.parcial = true;
  const s = ler('vencidos', d);
  const paginas = Number(s.match(/\/Count (\d+)/)[1]);
  assert.ok(paginas > 1);
  assert.match(s, /NF 000012345/);
  assert.equal((s.match(/Cobertura parcial/g) || []).length, paginas);
});

test('marcação de pendentes ou reincidentes limita os documentos à cobrança, sem vendas nem carteiras alheias', () => {
  for (const marcacao of ['pendentes', 'reincidentes']) {
    const d = exemplo();
    const v = d.visao;
    v.exclusivo = true;
    v.filtros.marcacao = marcacao;
    v.faturar = [];
    Object.assign(v.kpis, { faturar: null, dinheiroParado: null, recuperado: null, entregas: null, parcial: true });
    Object.assign(v.cobertura, { faturamento: false, recuperacao: false });
    d.analise.porVendedor.push({ chave: 'venda', nome: 'Apenas vendas', titulos: 0, vendido: 98765.43 });
    d.analise.porVendedor[0].vendido = 98765.43;
    for (const tipo of tipos.filter(t => t !== 'faturar')) {
      const s = ler(tipo, d);
      assert.match(s, marcacao === 'pendentes' ? /Pendentes de cobrança/ : /Reincidentes/);
      assert.doesNotMatch(s, /filtro de negociação|Apenas vendas|Vendas da base|98\.765,43|R\$ 149,89|R\$ 44,41/);
    }
    assert.match(ler('executivo', d), /Fora do filtro/);
    assert.throws(() => ler('faturar', d), /fora do filtro/i);
    assert.throws(() => ler('vendedor', d, { vendedor: 'venda' }), /vendedor/i);
  }
});

test('o mês atual fora do período e o mês encerrado no dia 13 têm rótulos diferentes', () => {
  const d = exemplo();
  d.visao.filtros = { de: '2026-11-01', ate: '2026-11-13' };
  d.visao.kpis.recuperadoParcial = true;
  d.visao.kpis.recuperado = null;
  d.analise = analisarCarteira({ visao: d.visao });
  assert.match(ler('executivo', d), /Fora do filtro/);
  assert.doesNotMatch(ler('executivo', d), /Créditos recuperados[^)]*parcial/i);
  const mes = ler('analise', d);
  assert.match(mes, /Mês com recorte[^)]*01\/11\/2026 a 13\/11\/2026/);
  assert.match(mes, /Fora do filtro/);
  assert.match(mes, /\/Count 1\b/);
  d.visao.filtros = { de: '2026-10-12', ate: '2026-11-13' };
  d.analise = analisarCarteira({ visao: d.visao });
  assert.match(ler('analise', d), /12\/10\/2026 a 31\/10\/2026/);
  d.visao.filtros = { diasMin: '1' };
  d.analise = analisarCarteira({ visao: d.visao });
  assert.match(ler('executivo', d), /Fora do filtro/);
  assert.match(ler('analise', d), /Mês em andamento/);
});

test('uma carteira parcial não transforma a ausência de títulos ou entregas do cliente em zero', () => {
  const d = exemplo();
  d.visao.desatualizada = true;
  d.visao.faturar[0].clienteChave = 'doc-3';
  const lista = clientesRelatorio(d.visao);
  assert.equal(lista.find(c => c.chave === 'doc-3').vencido, null);
  assert.equal(lista.find(c => c.chave === 'doc-1').saldoFaturar, null);
  for (const cliente of ['doc-1', 'doc-3']) {
    const s = ler('cliente', d, { cliente });
    assert.match(s, /Total consolidado indisponível/);
    assert.doesNotMatch(s, /R\$ 0,00/);
  }
});

test('uma atualização anterior dos créditos mantém a orientação da carteira quando a consulta principal está atual', () => {
  const d = exemplo();
  d.visao.desatualizada = false;
  d.visao.simulacao = false;
  d.visao.cobertura.recuperacoesEm = '2026-12-16T08:00:00Z';
  assert.match(ler('plano', d), /Conferir a promessa/);
  d.visao.erro = 'A data inicial deve ser anterior ou igual à final.';
  for (const tipo of tipos) assert.throws(() => ler(tipo, d), /data inicial/i);
});
