import { encodePDF, escapePDF, measure, wrap } from '../../lib/pdf-texto-a4.mjs';
import {
  FILTROS_INICIAIS, ORDENS, NEGOCIACOES as situacoes, FAIXAS as faixas, filtrosAtivos, somar,
} from '../../lib/calc/resumoCarteira.js';
import { frescor } from '../../lib/frescor.js';
import { numerosDeOSComercial } from '../../../supabase/functions/_shared/vinculo-financeiro-os.mjs';

export const RELATORIOS = Object.freeze({
  executivo: 'Resumo executivo',
  vencidos: 'Títulos vencidos',
  faturar: 'Entregas não faturadas',
  vendedor: 'Por vendedor',
  cliente: 'Por cliente',
  plano: 'Plano de cobrança',
  analise: 'Análise por período',
});

const periodos = { mes: 'mensal', semestre: 'semestral', ano: 'anual' };
const disponivel = Number.isFinite;
const sem = 'Indisponível';
const fora = 'Fora do filtro';
const foraCreditos = v => v.exclusivo || ['diasMin', 'diasMax', 'faixa'].some(k => v.filtros?.[k] != null && v.filtros[k] !== '');
const formato = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const fuso = 'America/Sao_Paulo';
const calendario = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso });
const relogio = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, hour: '2-digit', minute: '2-digit' });
const dinheiro = v => disponivel(v) ? moeda.format(v) : sem;
const numero = (n, unidade = '') => disponivel(n) ? formato.format(n) + unidade : sem;
const dias = n => numero(n, n === 1 ? ' dia' : ' dias');
const data = d => /^\d{4}-\d\d-\d\d$/.test(d) ? d.split('-').reverse().join('/') : 'Sem data';
const mes = d => /^\d{4}-\d\d$/.test(d) ? d.slice(5) + '/' + d.slice(0, 4) : 'Sem mês';
const momento = t => t && disponivel(new Date(t).getTime())
  ? calendario.format(new Date(t)) + ' às ' + relogio.format(new Date(t)) : 'sem registro';
const unir = partes => partes.filter(Boolean).join('   ·   ');
const pontos = l => disponivel(l.silk?.pontos) ? numero(l.silk.pontos) : 'Sem nota';

// Os saldos já descontam sinais e pagamentos. A mesma soma em centavos do
// painel propaga valores indisponíveis sem converter ausência em zero.
const juntar = (a, b) => somar([{ valor: a }, { valor: b }]);

// Somente rótulos permitidos. Descrições financeiras, identificadores internos,
// contatos, notas livres e a busca digitada não entram no PDF ou nos metadados.
function publico(v) {
  return String(v ?? '').normalize('NFC')
    .replace(/https?:\/\/\S+|[^\s@]+@[^\s@]+/gi, '')
    .replace(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b|\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '')
    .replace(/(?:\+?55[\s.-]*)?(?:\(?\d{2}\)?[\s.-]*)?\b\d{4,5}[\s.-]?\d{4}\b/g, '')
    .replace(/\s+/g, ' ').trim();
}
const nome = l => publico(l.cliente) || 'Cliente sem nome';
const vendedor = (l, habilitado) => habilitado ? publico(l.vendedor || l.vendedores?.join(', ')) || 'Sem vendedor' : sem;
function documento(v) {
  if (/^\d{1,9}$/.test(v)) return String(v);
  return /^[\dA-Z./-]{1,24}$/i.test(v || '') ? publico(v) : '';
}
function referencia(t) {
  const nf = documento(t.nf);
  const os = numerosDeOSComercial(t.os).filter(n => n.length < 10).join(', ');
  return [nf && 'NF ' + nf, os && 'O.S. ' + os].filter(Boolean).join(' · ') || 'Sem referência';
}

export function clientesRelatorio(visao) {
  const grupos = new Map();
  function grupo(l) {
    const chave = l.clienteChave;
    if (!chave) return null;
    if (!grupos.has(chave)) grupos.set(chave, { chave, nome: nome(l), titulos: [], faturar: [] });
    return grupos.get(chave);
  }
  // Conservar a ordem dos cartões. Acrescentar na sequência quem só tem
  // entregas a faturar, sem jamais agrupar por grafia ou documento exibido.
  for (const c of visao.carteira) grupo(c);
  for (const t of visao.titulos) grupo(t)?.titulos.push(t);
  const possuiFaturamento = !visao.exclusivo && visao.cobertura.faturamento && disponivel(visao.kpis.faturar);
  if (possuiFaturamento) {
    for (const f of visao.faturar) grupo(f)?.faturar.push(f);
  }
  const contagens = new Map();
  const lista = [...grupos.values()].filter(c => c.titulos.length || c.faturar.length);
  for (const c of lista) contagens.set(c.nome, (contagens.get(c.nome) || 0) + 1);
  return lista.map((g, i) => {
    // Em fonte parcial, ausência de linhas do cliente não comprova saldo zero.
    const titulosParciais = visao.desatualizada || visao.cobertura.titulosParciais;
    const entregasParciais = visao.desatualizada || visao.cobertura.parcial;
    const vencido = titulosParciais && !g.titulos.length ? null : somar(g.titulos, 'valor');
    const faturar = !possuiFaturamento || (entregasParciais && !g.faturar.length) ? null : somar(g.faturar, 'saldo');
    const rotulo = contagens.get(g.nome) > 1 ? g.nome + ' · grupo ' + (i + 1) : g.nome;
    return { ...g, rotulo, vencido, saldoFaturar: faturar, total: juntar(vencido, faturar) };
  });
}

export function vendedoresRelatorio(v, analise) {
  if (!v.cobertura.vendedores || analise?.vendedoresDisponiveis === false) return [];
  const lista = analise?.porVendedor || [];
  return v.exclusivo ? lista.filter(p => p.titulos > 0) : lista;
}

function recorte(v, restrito) {
  const f = { ...FILTROS_INICIAIS, ...v.filtros };
  const rotulos = filtrosAtivos(f)
    .filter(([chave]) => chave !== 'vendedores' || (!restrito && v.cobertura.vendedores))
    .map(([, texto]) => publico(texto));
  if (restrito && f.vendedores?.length) rotulos.push('Filtro de vendedor ativo');
  if (!f.de && !f.ate && v.corte) rotulos.push('Títulos desde ' + data(v.corte));
  return unir([unir(rotulos) || 'Toda a carteira ativa', 'Ordem · ' + (ORDENS[f.ordem] || ORDENS.silk)]);
}

export function bloqueioRelatorio(tipo, v, analise) {
  if (!Object.hasOwn(RELATORIOS, tipo)) return 'Escolha um relatório disponível.';
  if (v?.erro) return v.erro;
  if (!v?.kpis || !disponivel(v.kpis.vencido)) return 'A consulta de recebíveis está indisponível.';
  if (tipo === 'faturar' && v.exclusivo) return 'O saldo a faturar está fora do filtro de títulos.';
  if (tipo === 'faturar' && (!v.cobertura.faturamento || !disponivel(v.kpis.faturar))) return 'Faturamento indisponível neste recorte.';
  if (tipo === 'vendedor' && (!v.cobertura.vendedores || analise?.vendedoresDisponiveis === false || !Array.isArray(analise?.porVendedor))) return 'Dados de vendedor indisponíveis.';
  if (tipo === 'analise' && !analise?.comparacao) return 'Análise indisponível neste recorte.';
  return '';
}

const cor = {
  marinho: '0.07 0.16 0.26', tinta: '0.12 0.19 0.29', fraca: '0.29 0.36 0.46', clara: '0.95 0.97 0.995',
  linha: '0.83 0.87 0.92', azul: '0.23 0.23 0.78', verde: '0.02 0.44 0.35', ouro: '0.65 0.30 0.04',
  vermelho: '0.67 0.14 0.20', branco: '1 1 1',
};
const E = 34, D = 561, L = D - E, FIM = 782;

// Desenho vetorial A4. A mesma biblioteca local dos relatórios de Consultorias
// codifica as fontes, a marca e o texto selecionável, inclusive em várias páginas.
function folhaCobranca({ titulo, filtros, visao: v, hoje, agora, logo, restrito }) {
  const paginas = [];
  let folha, y;
  const comando = s => folha.commands.push(s);
  const ret = (x, top, w, h, c) => {
    if (w > 0 && h > 0) comando(c + ' rg ' + [x, 842 - top - h, w, h].map(n => n.toFixed(2)).join(' ') + ' re f');
  };
  function t(s, x, topo, tam = 10, c = cor.tinta, negrito = false, direita = false) {
    const onde = direita ? x - measure(s, tam, negrito) : x;
    comando('BT /' + (negrito ? 'FB' : 'FN') + ' ' + tam.toFixed(2) + ' Tf ' + c + ' rg 1 0 0 1 '
      + onde.toFixed(2) + ' ' + (842 - topo).toFixed(2) + ' Tm (' + escapePDF(s) + ') Tj ET');
  }
  const fontes = [['Recebíveis', v.atualizadoEm], ['O.S.', v.ordensEm], ['Baixas', v.pagosEm]];
  if (v.cobertura.recuperacao && v.cobertura.recuperacoesEm && v.cobertura.recuperacoesEm !== v.pagosEm) {
    fontes.push(['Créditos', v.cobertura.recuperacoesEm]);
  }
  const antigas = v.simulacao && v.desatualizada === false ? []
    : fontes.filter(([, dt]) => frescor(dt, +agora)?.parado).map(([rotulo]) => rotulo);
  const desatualizada = Boolean(v.desatualizada || antigas.length);
  const fonte = unir(fontes.map(([rotulo, dt]) => rotulo + ' ' + momento(dt)));
  const diaria = v.cobertura.faturamento && v.cobertura.completaEm;
  const carga = diaria ? 'Carga completa das entregas ' + momento(diaria) : '';
  const cab = wrap('Posição em ' + data(hoje) + '   |   ' + filtros, L, 9.4, true);
  const extenso = cab.length > 3;
  function pagina() {
    folha = { commands: [], links: [] };
    paginas.push(folha);
    ret(E, 22, L - 90, 3, cor.marinho);
    ret(D - 90, 22, 35, 3, '0 0.68 0.94');
    ret(D - 55, 22, 30, 3, '0.93 0 0.55');
    ret(D - 25, 22, 25, 3, '1 0.8 0');
    t('IMPRESILK   /   CENTRAL COMERCIAL', E, 45, 8, cor.azul, true);
    if (v.simulacao) t('DEMONSTRAÇÃO  ·  DADOS FICTÍCIOS', 235, 45, 8, cor.ouro, true);
    if (logo) {
      const h = 82 * logo.height / logo.width;
      comando('q 82 0 0 ' + h + ' ' + (D - 82) + ' ' + (812 - h) + ' cm /Logo Do Q');
    } else t('Impresilk', D, 58, 17, cor.marinho, true, true);
    t(titulo, E, 70, 21, cor.marinho, true);
    y = 90;
    for (const l of extenso ? ['Posição em ' + data(hoje) + '   |   Filtros na primeira página'] : cab) {
      t(l, E, y, 9.4, cor.fraca, true);
      y += 14;
    }
    for (const l of wrap(fonte, L, 8.8)) { t(l, E, y, 8.8, cor.fraca); y += 12; }
    if (carga) { t(carga, E, y, 8.8, cor.fraca); y += 12; }
    if (desatualizada) {
      t(unir(['Dados possivelmente desatualizados', antigas.join(', ')]), E, y, 9, cor.vermelho, true);
      y += 13;
    }
    if (v.kpis.parcial || v.cobertura.parcial) {
      t('Cobertura parcial · Apenas os saldos apurados aparecem no recorte.', E, y, 9, cor.ouro, true);
      y += 13;
    }
    ret(E, y, L, 0.8, cor.linha);
    y += 12;
  }
  function reservar(h) {
    if (y + h > FIM) pagina();
  }
  function texto(s, tamanho = 9, tinta = cor.fraca, forte = false) {
    if (!s) return;
    for (const linha of wrap(s, L, tamanho, forte)) {
      reservar(tamanho + 4);
      t(linha, E, y + tamanho, tamanho, tinta, forte);
      y += tamanho + 4;
    }
    y += 3;
  }
  function secao(s, proximo = 48) {
    reservar(proximo + 32);
    ret(E, y + 10, 3, 12, cor.azul);
    t(s, E + 10, y + 21, 13, cor.marinho, true);
    y += 31;
  }
  function indicadores(campos) {
    const w = (L - (campos.length - 1) * 7) / campos.length;
    const h = campos.some(c => c[2]) ? 70 : 54;
    reservar(h + 8);
    campos.forEach(([rotulo, valor, detalhe], i) => {
      const x = E + i * (w + 7);
      const tam = (s, max, forte) => Math.min(max, (w - 23) / measure(s, 1, forte));
      ret(x, y, w, h, i ? cor.clara : cor.marinho);
      t(rotulo, x + 11, y + 17, tam(rotulo, 9, true), i ? cor.fraca : cor.branco, true);
      t(valor, x + 11, y + 41, tam(valor, 18, true), i ? cor.marinho : cor.branco, true);
      if (detalhe) t(detalhe, x + 11, y + 58, tam(detalhe, 9), i ? cor.fraca : cor.branco);
    });
    y += h + 8;
  }
  function composicao(vencido, faturar) {
    const total = juntar(vencido, faturar);
    if (!disponivel(total)) {
      const subtotal = disponivel(vencido) ? 'Vencido conhecido · ' + dinheiro(vencido)
        : disponivel(faturar) ? 'A faturar conhecido · ' + dinheiro(faturar) : '';
      texto(unir(['Total consolidado indisponível', subtotal]), 9.5, cor.ouro, true);
    } else if (total > 0) {
      reservar(33);
      const p = vencido / total, parte = Math.round(100 * p);
      ret(E, y + 3, L * p, 8, cor.azul);
      ret(E + L * p, y + 3, L * (1 - p), 8, cor.verde);
      t(parte + '% vencido', E, y + 25, 9, cor.azul, true);
      t((100 - parte) + '% a faturar', D, y + 25, 9, cor.verde, true, true);
      y += 33;
    }
  }
  function barras(linhas) {
    const escala = Math.max(0, ...linhas.map(l => l[1] || 0));
    for (const [rotulo, valor, tinta = cor.azul] of linhas) {
      const partes = wrap(rotulo, 166, 9, true);
      const h = Math.max(1, partes.length) * 12 + 7;
      reservar(h);
      partes.forEach((s, i) => t(s, E, y + 11 + 12 * i, 9, cor.tinta, true));
      if (disponivel(valor)) {
        ret(E + 173, y + 5, L - 301, 6, cor.linha);
        if (escala > 0) ret(E + 173, y + 5, (L - 301) * valor / escala, 6, tinta);
      }
      t(dinheiro(valor), D, y + 11, 9, cor.marinho, true, true);
      y += h;
    }
  }
  function serie(mensal) {
    if (!mensal.length) return;
    const pontos = mensal.slice(-12);
    const max = Math.max(0, ...pontos.map(m => Math.max(juntar(m.vencido ?? 0, m.faturar ?? 0), m.recuperado ?? 0)));
    const h = v => max === 0 ? 0 : 76 * (v || 0) / max;
    const inicio = E + (max ? measure(dinheiro(max), 8) + 12 : 0);
    const w = (D - inicio) / pontos.length;
    reservar(143);
    const legendas = [['Vencido', cor.azul]];
    if (!v.exclusivo) legendas.push(['A faturar', cor.ouro]);
    if (!foraCreditos(v)) legendas.push(['Créditos recuperados', cor.verde]);
    legendas.forEach(([nome, tinta], i) => {
      ret(E + i * 134, y + 7, 9, 9, tinta);
      t(nome, E + 15 + i * 134, y + 15, 9, cor.fraca, true);
    });
    const base = y + 113;
    ret(inicio, base, D - inicio, 1, cor.linha);
    if (max > 0) {
      const meio = Math.round(max * 50) / 100;
      const niveis = meio > 0 && meio < max ? [max, meio, 0] : [max, 0];
      for (const valor of niveis) {
        const altura = base - h(valor);
        if (valor > 0) ret(inicio, altura, D - inicio, 0.4, cor.linha);
        t(dinheiro(valor), inicio - 8, altura + 3, 8, cor.fraca, false, true);
      }
    }
    pontos.forEach((m, i) => {
      const x = inicio + (i + 0.5) * w;
      const a = h(m.vencido), b = h(m.faturar), c = h(m.recuperado);
      ret(x - 12, base - a, 11, a, cor.azul);
      ret(x - 12, base - a - b, 11, b, cor.ouro);
      ret(x + 2, base - c, 11, c, cor.verde);
      if ((!v.exclusivo && !disponivel(m.faturar)) || !disponivel(m.vencido)) t('*', x - 8, base - a - b - 3, 10, cor.fraca, true);
      if (!foraCreditos(v) && !disponivel(m.recuperado)) t('*', x + 5, base - 3, 10, cor.fraca, true);
      const rotulo = mes(m.mes).replace('/20', '/');
      t(rotulo, x - measure(rotulo, 8.5, true) / 2, base + 15, 8.5, cor.fraca, true);
    });
    y += 138;
  }
  // As larguras negativas alinham valores à direita. O título e as colunas
  // acompanham a tabela nas páginas seguintes, inclusive com nomes compridos.
  function tabela(tituloTabela, nomes, tamanhos, linhas) {
    if (!linhas.length) {
      secao(tituloTabela, 20);
      texto('Nenhum registro neste recorte.');
      return;
    }
    let pos = E;
    const col = tamanhos.map(n => {
      const w = Math.abs(n) * L / 100, dir = n < 0;
      const x = dir ? pos + w - 6 : pos + 6;
      pos += w;
      return { w: w - 11, x, dir };
    });
    function cabecalho() {
      secao(tituloTabela, 43);
      ret(E, y, L, 21, cor.marinho);
      nomes.forEach((s, i) => {
        const { x, w, dir } = col[i];
        t(s, x, y + 14, Math.min(8.5, w / measure(s, 1, true)), cor.branco, true, dir);
      });
      y += 21;
    }
    linhas.forEach((linha, indice) => {
      const celulas = linha.map((s, i) => {
        const { w, dir } = col[i];
        const tam = dir ? Math.min(9, (w - 4) / measure(s, 1)) : 9;
        return { tam, partes: wrap(s, w, tam, i === 0) };
      });
      const n = Math.max(...celulas.map(c => c.partes.length), 1);
      if (indice === 0 || y + Math.min(30, n) * 12 + 8 > FIM) {
        if (indice) pagina();
        else reservar(60 + Math.min(30, n) * 12);
        cabecalho();
      }
      let j = 0;
      while (j < n) {
        if (y + 20 > FIM) { pagina(); cabecalho(); }
        const quantas = Math.min(n - j, Math.floor((FIM - y - 8) / 12));
        const altura = quantas * 12 + 8;
        if (indice % 2 === 0) ret(E, y, L, altura, cor.clara);
        for (let k = 0; k < quantas; k++) {
          celulas.forEach(({ tam, partes }, i) => {
            if (partes[j + k]) t(partes[j + k], col[i].x, y + 13 + k * 12, tam, i ? cor.fraca : cor.marinho, i === 0, col[i].dir);
          });
        }
        j += quantas;
        y += altura;
      }
      ret(E, y, L, 0.6, cor.linha);
    });
    y += 7;
  }
  function finalizar() {
    paginas.forEach((p, i) => {
      folha = p;
      ret(E, 794, L, 0.8, cor.linha);
      t('Uso interno da gestão', E, 811, 8.5, cor.marinho, true);
      t('Emitido em ' + momento(agora) + ' (Brasília)', E + 158, 811, 8.5, cor.fraca);
      t(i + 1 + ' / ' + paginas.length, D, 811, 8.5, cor.marinho, true, true);
    });
    return encodePDF(paginas, 'Impresilk · ' + titulo, 'Central Comercial · Cobrança', logo);
  }
  pagina();
  if (extenso) texto(filtros);
  if (v.exclusivo) texto('Este filtro considera apenas títulos vencidos. Entregas, vendas e créditos ficam de fora.');
  else if (foraCreditos(v)) texto('Os filtros de dias em aberto e prioridade Silk excluem os créditos recebidos.');
  if (!restrito && !v.exclusivo && v.cobertura.semMetadados) {
    texto('O.S. sem informação suficiente para confirmar faturamento · ' + numero(v.cobertura.semMetadados), 9, cor.ouro);
  }
  return { texto, secao, indicadores, composicao, barras, serie, tabela, finalizar,
    exclusivo: v.exclusivo, desatualizada: v.desatualizada ?? desatualizada };
}

function saldos(d, k) {
  if (d.exclusivo) {
    d.indicadores([['Saldo vencido', dinheiro(k.vencido)], ['Títulos', numero(k.titulos)], ['A faturar', fora]]);
    return;
  }
  d.indicadores([
    ['Dinheiro parado', dinheiro(k.dinheiroParado), 'Vencido e a faturar'],
    ['Vencido', dinheiro(k.vencido), 'Títulos · ' + numero(k.titulos)],
    ['A faturar', dinheiro(k.faturar), 'Entregas · ' + numero(k.entregas)],
  ]);
  d.composicao(k.vencido, k.faturar);
}

function contatos(d, { carteira }, resumido = false) {
  const lista = resumido ? carteira.slice(0, 4) : carteira;
  const titulo = 'Próximos contatos' + (lista.length < carteira.length ? ' · ' + lista.length + ' de ' + carteira.length : '');
  const linhas = lista.map(c => {
    const promessa = c.diarioDisponivel && c.desfecho?.situacao === 'prometeu' && c.desfecho.promessa;
    const situacao = !c.diarioDisponivel ? 'Histórico indisponível' : promessa
      ? (c.promessaVencida ? 'Promessa vencida' : 'Promessa') + ' · ' + data(promessa)
      : c.semChamado ? 'Sem contato' : situacoes[c.desfecho?.situacao] || 'Sem desfecho';
    const acao = d.desatualizada ? 'Atualize os dados antes de prosseguir.'
      : publico(c.silk?.acao) || 'Revisar a cobrança.';
    return [nome(c), pontos(c), resumido ? acao : situacao + '\n' + acao, dinheiro(c.valor)];
  });
  d.tabela(titulo, ['Cliente', 'Silk', resumido ? 'Próxima ação' : 'Situação e próxima ação', 'Saldo vencido'],
    [26, 11, 43, -20], linhas);
}

function executivo(d, v, hoje) {
  const k = v.kpis;
  saldos(d, k);
  const inicio = hoje.slice(0, 7) + '-01';
  const foraDoMes = foraCreditos(v) || v.filtros?.de > hoje || (v.filtros?.ate && v.filtros.ate < inicio);
  const parcial = k.recuperadoParcial && disponivel(k.recuperado);
  d.tabela('Pendências e recuperações', ['Indicador', 'Resultado'], [70, -30], [
    ['Vencido há mais de 90 dias', dinheiro(k.acima90)],
    ['Clientes sem contato', numero(k.semContato)],
    ['Clientes com promessa vencida', numero(k.promessas)],
    ['Créditos recuperados · ' + mes(hoje.slice(0, 7)) + (parcial ? ' · parcial' : ''), foraDoMes ? fora : dinheiro(k.recuperado)],
  ]);
  if (k.diariosAusentes) d.texto('Contato e promessa consideram apenas clientes com histórico identificável.');
  contatos(d, v, true);
  if (!v.exclusivo && disponivel(k.faturar)) {
    const linhas = v.faturar.slice(0, 4);
    const titulo = 'Entregas a faturar' + (linhas.length < v.faturar.length ? ' · 4 de ' + v.faturar.length : '');
    d.tabela(titulo, ['Cliente', 'O.S.', 'Entrega', 'Saldo a faturar'], [39, 16, 20, -25],
      linhas.map(f => [nome(f), documento(f.numero), data(f.entregueEm), dinheiro(f.saldo)]));
    d.texto('O saldo a faturar exclui os valores já cobertos por sinais, pagamentos e títulos.');
  }
}

function idades(d, linhas, chave) {
  if (!linhas.length) return;
  d.secao('Distribuição do saldo por tempo de espera', 105);
  const faixasDias = [[chave === 'saldo' ? 0 : 1, 15], [16, 30], [31, 60], [61, 90], [91, Infinity]];
  d.barras(faixasDias.map(([a, b]) => [
    b === Infinity ? 'Mais de 90 dias' : a + ' a ' + b + ' dias',
    somar(linhas.filter(l => l.dias >= a && l.dias <= b), chave),
    a > 90 ? cor.vermelho : a > 30 ? cor.ouro : cor.azul,
  ]));
}

function vencidos(d, titulos, vendedores, apenasTabela = false) {
  if (!apenasTabela) {
    d.indicadores([['Saldo vencido', dinheiro(somar(titulos, 'valor'))], ['Títulos', numero(titulos.length)],
      ['Maior atraso', titulos.length ? dias(Math.max(...titulos.map(t => t.dias))) : 'Sem títulos']]);
    idades(d, titulos, 'valor');
    d.texto('Os saldos já consideram as baixas parciais. Um título compartilhado aparece uma única vez.');
  }
  d.tabela('Títulos no recorte', ['Cliente e referência', 'Vendedor', 'Vencimento', 'Silk', 'Saldo vencido'],
    [32, 19, 17, 11, -21], titulos.map(t => [
      nome(t) + '\n' + referencia(t) + (t.pago > 0 ? '\nPago · ' + dinheiro(t.pago) : ''),
      vendedor(t, vendedores), data(t.vencimento) + '\n' + dias(t.dias), pontos(t), dinheiro(t.valor),
    ]));
}

function naoFaturadas(d, entregas, vendedores, apenasTabela = false) {
  if (!apenasTabela) {
    d.indicadores([['Saldo a faturar', dinheiro(somar(entregas, 'saldo'))], ['Entregas', numero(entregas.length)],
      ['Maior espera', entregas.length ? dias(Math.max(...entregas.map(f => f.dias))) : 'Sem entregas']]);
    idades(d, entregas, 'saldo');
  }
  d.texto('Somente entregas confirmadas. O valor coberto considera sinais, pagamentos e títulos uma única vez. A consulta inclui parcelas a vencer em até 90 dias. Confira prazos maiores antes de emitir.');
  d.tabela('Entregas com saldo a faturar', ['Cliente e O.S.', 'Entrega', 'Venda líquida', 'Já coberto', 'A faturar'],
    [28, 15, -19, -19, -19], entregas.map(f => [
      nome(f) + '\nO.S. ' + documento(f.numero) + ' · ' + vendedor(f, vendedores), data(f.entregueEm) + '\n' + dias(f.dias),
      dinheiro(f.valor), dinheiro(f.faturado), dinheiro(f.saldo),
    ]));
}

function tempoETaxa(d, linhas, excluirCreditos) {
  d.tabela('Tempo e taxa de atraso', ['Vendedor', 'Atraso médio', 'Até o crédito', 'Vendas da base', 'Vencido da base', 'Taxa'],
    [21, -14, -14, -19, -19, -13], linhas.map(p => [
      publico(p.nome), dias(p.mediaDias), excluirCreditos ? fora : dias(p.tempoResolucao), dinheiro(p.vendido), dinheiro(p.vencidoVendas), numero(p.taxa, '%'),
    ]));
  d.texto('Taxa = saldo vencido das O.S. elegíveis dividido pelas vendas aprovadas da mesma base. O tempo até o crédito considera recebimentos parciais.');
  const base = [...new Set(linhas.map(p => publico(p.baseVendas)).filter(Boolean))];
  if (base.length) d.texto('Aprovações · ' + base.join(' · '));
  const motivos = [...new Set(linhas.map(p => publico(p.taxaMotivo)).filter(Boolean))];
  if (motivos.length) d.texto('Taxas indisponíveis · ' + motivos.join(' '));
}

function porVendedor(d, v, analise, chave) {
  const linhas = vendedoresRelatorio(v, analise).filter(p => !chave || p.chave === chave);
  if (chave && linhas.length !== 1) throw Error('Esse vendedor não está disponível no recorte atual.');
  if (chave) d.texto(publico(linhas[0].nome), 13, cor.marinho, true);
  const selecionado = linhas[0];
  saldos(d, chave ? { ...selecionado, dinheiroParado: juntar(selecionado.vencido, selecionado.faturar) } : v.kpis);
  d.texto('As carteiras seguem a ordem da análise. Títulos com mais de um vendedor ficam no grupo compartilhado.');
  if (!foraCreditos(v) && analise.periodoCreditos) d.texto('Créditos recuperados · ' + publico(analise.periodoCreditos));
  if (v.exclusivo) {
    d.tabela('Saldo por carteira', ['Vendedor', 'Clientes', 'Títulos', 'Atraso médio', 'Vencido'],
      [28, -12, -13, -22, -25], linhas.map(p => [
        publico(p.nome), numero(p.clientes), numero(p.titulos), dias(p.mediaDias), dinheiro(p.vencido),
      ]));
  } else {
    d.tabela('Saldo por carteira', ['Vendedor', 'Clientes', 'Vencido', 'A faturar', 'Recuperado'],
      [28, -12, -20, -20, -20], linhas.map(p => [
        publico(p.nome), numero(p.clientes), dinheiro(p.vencido), dinheiro(p.faturar), foraCreditos(v) ? fora : dinheiro(p.recuperado),
      ]));
  }
  d.texto('Clientes com títulos vencidos por carteira. Um mesmo cliente pode aparecer em mais de uma carteira.');
  if (!v.exclusivo) tempoETaxa(d, linhas, foraCreditos(v));
  if (linhas.some(p => p.parcial || p.parcialRecuperacao)) d.texto('Há carteiras com cobertura parcial.', 9, cor.ouro, true);
  if (chave && selecionado.linhas?.length) {
    const eventos = { vencido: 'Vencimento', faturar: 'Entrega', recuperado: 'Crédito' };
    const movimentos = selecionado.linhas.filter(l => l.chave === chave && Object.hasOwn(eventos, l.tipo)
      && (!v.exclusivo || l.tipo === 'vencido') && (!foraCreditos(v) || l.tipo !== 'recuperado'));
    d.tabela('Movimentos da carteira', ['Cliente', 'O.S.', 'Evento', 'Data', 'Prazo', 'Valor'],
      [24, 14, 13, 15, -13, -21], movimentos.map(l => [
        nome(l), l.os.map(documento).filter(Boolean).join(', ') || 'Sem O.S.',
        eventos[l.tipo], data(l.data), dias(l.dias), dinheiro(l.valor),
      ]));
    if (!v.exclusivo) d.texto('Prazo em dias desde o vencimento ou a entrega. Para créditos, conta do vencimento até o recebimento.');
  }
}

function porCliente(d, v, chave) {
  const lista = clientesRelatorio(v);
  if (chave) {
    const c = lista.find(l => l.chave === chave);
    if (!c) throw Error('Esse cliente não está disponível no recorte atual.');
    d.texto(c.rotulo, 13, cor.marinho, true);
    saldos(d, { dinheiroParado: c.total, vencido: c.vencido, faturar: c.saldoFaturar,
      titulos: disponivel(c.vencido) ? c.titulos.length : null, entregas: disponivel(c.saldoFaturar) ? c.faturar.length : null });
    if (c.titulos.length) vencidos(d, c.titulos, v.cobertura.vendedores, true);
    if (c.faturar.length) naoFaturadas(d, c.faturar, v.cobertura.vendedores, true);
    return;
  }
  saldos(d, v.kpis);
  if (v.exclusivo) {
    d.tabela('Clientes do recorte', ['Cliente', 'Títulos', 'Saldo vencido'], [49, -17, -34],
      lista.map(c => [c.rotulo, numero(c.titulos.length), dinheiro(c.vencido)]));
    return;
  }
  d.tabela('Clientes do recorte', ['Cliente', 'Títulos', 'O.S.', 'Vencido', 'A faturar', 'Total'],
    [27, -8, -8, -19, -19, -19], lista.map(c => [
      c.rotulo, disponivel(c.vencido) ? numero(c.titulos.length) : sem, disponivel(c.saldoFaturar) ? numero(c.faturar.length) : sem,
      dinheiro(c.vencido), dinheiro(c.saldoFaturar), dinheiro(c.total),
    ]));
}

function plano(d, v) {
  d.indicadores([['Saldo vencido', dinheiro(v.kpis.vencido)], ['Sem contato', numero(v.kpis.semContato)],
    ['Promessas vencidas', numero(v.kpis.promessas)]]);
  if (v.carteira.length) {
    d.secao('Saldo por prioridade Silk', 103);
    const grupos = Object.entries(faixas);
    d.barras(grupos.map(([faixa, rotulo]) => [
      rotulo, somar(v.carteira.filter(c => (c.silk?.faixa || 'indisponivel') === faixa), 'valor'),
      faixa === 'critico' ? cor.vermelho : faixa === 'alta' ? cor.ouro : cor.azul,
    ]));
  }
  d.texto('A pontuação vai até 100. O plano orienta o trabalho interno. Uma promessa só se confirma com a baixa.');
  if (v.kpis.diariosAusentes) d.texto('Contato e promessa consideram apenas clientes com histórico identificável.');
  contatos(d, v);
}

function analisePeriodo(d, a, v) {
  const c = a.comparacao;
  const excluirCreditos = foraCreditos(v);
  const meses = a.mensal.filter(m => !m.foraDoFiltro);
  // Evita repetir “Fora do filtro” em doze meses de uma coluna sem uso.
  const series = [['Vencido', 'vencido']];
  if (!v.exclusivo) series.push(['A faturar', 'faturar']);
  if (!excluirCreditos) series.push(['Recuperado', 'recuperado']);
  const cabecalho = series.map(([rotulo]) => rotulo);
  const valores = p => series.map(([, campo]) => p?.foraDoFiltro ? fora : dinheiro(p?.[campo]));
  const parcial = p => p?.parciais ? series.some(([, campo]) => p.parciais[campo])
    : p?.parcial || p?.parcialRecuperacao;
  const datas = [c.atual, c.anterior].map((p, i) => [
    p?.de && p.ate ? data(p.de) + ' a ' + data(p.ate) : publico(i ? c.anteriorRotulo : c.rotulo) || sem,
    ...valores(p),
  ]);
  d.tabela(c.parcial ? 'Comparação parcial' : 'Comparação de períodos', ['Período', ...cabecalho],
    v.exclusivo ? [60, -40] : excluirCreditos ? [46, -27, -27] : [36, -21, -21, -22], datas);
  if (!meses.length) {
    d.texto('O período solicitado está fora da janela disponível para a análise.');
    return;
  }
  d.secao('Valores por mês de origem', 179);
  d.texto(v.exclusivo ? 'Saldos em aberto hoje por mês de vencimento.'
    : 'Saldos em aberto hoje por mês de vencimento ou de entrega.' + (excluirCreditos ? ''
      : ' Créditos recebidos após o vencimento aparecem no mês do pagamento e não são descontados novamente.'));
  d.serie(meses.map(m => ({ ...m, faturar: v.exclusivo ? null : m.faturar, recuperado: excluirCreditos ? null : m.recuperado })));
  for (const m of meses) {
    if (m.recorteParcial) {
      d.texto('Mês com recorte · ' + data(m.inicioRecorte || m.de) + ' a ' + data(m.ate));
    } else if (m.emAndamento) d.texto('Mês em andamento · até ' + data(m.ate));
  }
  const lacunas = meses.some(m => series.some(([, campo]) => !disponivel(m[campo])));
  if (lacunas || meses.some(parcial)) {
    d.texto('* Cobertura parcial. O gráfico mostra apenas os valores disponíveis.');
  }
  const quantidades = v.exclusivo ? ['Títulos'] : ['Títulos', 'Entregas'];
  d.tabela('Detalhamento mensal', ['Mês', ...quantidades, ...cabecalho],
    v.exclusivo ? [36, -24, -40] : excluirCreditos ? [19, -13, -14, -27, -27] : [15, -10, -12, -21, -21, -21],
    meses.map(m => [
      mes(m.mes) + (parcial(m) ? ' *' : ''), numero(m.titulos), ...(v.exclusivo ? [] : [numero(m.entregas)]), ...valores(m),
    ]));
  if (!excluirCreditos && (lacunas || meses.some(parcial))) {
    d.texto((a.avisos || []).map(publico).join(' '), 8.5, cor.ouro);
  }
}

// A projeção recebida já respeita acesso, filtros e ordenação do painel.
// Não fazer nova consulta, reler o cache ou ampliar seleções antigas.
export function gerarPdfCobranca({
  visao, analise, hoje = visao.hoje, periodo = 'mes', tipo, vendedor = '', cliente = '', logo, agora = new Date(),
}) {
  const erro = bloqueioRelatorio(tipo, visao, analise);
  if (erro) throw Error(erro);
  if (cliente && tipo !== 'cliente') throw Error('O filtro de cliente exige o relatório por cliente.');
  if (vendedor && tipo !== 'vendedor') throw Error('O filtro de vendedor exige o relatório por vendedor.');
  const restrito = Boolean(vendedor || cliente);
  const titulo = tipo === 'analise' ? 'Análise ' + (periodos[periodo] || periodos.mes) : RELATORIOS[tipo];
  const d = folhaCobranca({ titulo, filtros: recorte(visao, restrito), visao, hoje, agora, logo, restrito });
  if (tipo === 'executivo') executivo(d, visao, hoje);
  if (tipo === 'vencidos') vencidos(d, visao.titulos, visao.cobertura.vendedores);
  if (tipo === 'faturar') naoFaturadas(d, visao.faturar, visao.cobertura.vendedores);
  if (tipo === 'vendedor') porVendedor(d, visao, analise, vendedor);
  if (tipo === 'cliente') porCliente(d, visao, cliente);
  if (tipo === 'plano') plano(d, visao);
  if (tipo === 'analise') analisePeriodo(d, analise, visao);
  return d.finalizar();
}
