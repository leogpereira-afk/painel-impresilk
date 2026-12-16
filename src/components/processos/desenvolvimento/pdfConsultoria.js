import { encodePDF, escapePDF, measure, wrap } from '../../../lib/pdf-texto-a4.mjs';
import { CRITERIOS, CRITERIOS_SERVICO } from '../../../../supabase/functions/_shared/consultoria-desenvolvimento.mjs';
import { formatarHoras, indicadoresConsultoria } from '../../../lib/calc/consultoria-indicadores.js';

export const TITULOS = {
  executivo: 'Resumo executivo',
  individual: 'Desenvolvimento individual',
  evolucao: 'Evolução de competências',
  comprometimento: 'Comprometimento',
  ferramentas: 'Ferramentas e respostas',
  servico: 'Desempenho da consultoria',
  final: 'Balanço final',
};

// Os registros vêm da projeção feita pelo servidor. Reaplicamos o recorte também
// ao exportar, para que nem um atalho antigo possa escolher uma pessoa de outra ficha.
export function escopoRelatorios(item, indicadores) {
  const permissao = item?.permissoesDesenvolvimento;
  const vazio = { tipos: [], pessoas: [], gerir: false };
  if (item?.tipo !== 'consultoria' || !permissao || !indicadores) return vazio;
  const gerir = !item.convidado && permissao.gerir === true;
  const consultor = !!item.convidado && permissao.avaliar === true && permissao.gerir === false;
  const proprio = !item.convidado && permissao.responder && permissao.meuRhId;
  if (!gerir && !consultor && !proprio) return vazio;
  const ids = new Set((item.envolvidos || []).map(p => p.rhId));
  const pessoas = indicadores.pessoas.filter(p => p.rhId && ids.has(p.rhId)
    && (gerir || consultor || p.rhId === proprio));
  const tipos = gerir ? Object.keys(TITULOS) : pessoas.length ? ['individual', 'ferramentas'] : [];
  return { tipos, pessoas, gerir, consultor };
}

const presente = Number.isFinite;
const fmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const real = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const fuso = 'America/Sao_Paulo';
const calendario = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso });
const relogio = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, hour: '2-digit', minute: '2-digit' });
const numero = (n, unidade = '') => presente(n) ? fmt.format(n) + unidade : 'Sem dados';
const variacao = n => presente(n) ? (n > 0 ? '+' : '') + numero(n, ' pts') : 'Sem comparação';
const dinheiro = v => presente(v) ? real.format(v) : 'Não informado';
const tempo = v => presente(v) ? formatarHoras(v) : 'Sem medição';
const data = valor => {
  if (!valor) return 'Sem data';
  if (/^\d{4}-\d\d-\d\d$/.test(valor)) return valor.split('-').reverse().join('/');
  const t = new Date(valor);
  return presente(t.getTime()) ? calendario.format(t) : 'Sem data';
};
const momento = valor => valor && presente(Date.parse(valor))
  ? data(valor) + ' às ' + relogio.format(new Date(valor)) : 'Sem registro';
const dataHoraCurta = s => momento(s).replace(/\/(\d{2})(\d{2}) às /, '/$2 ');
const nomeMes = mes => String(mes || '').split('-').reverse().join('/');
const nota = n => presente(n) ? numero(n, '/100') : 'Sem avaliação';
const lista = valores => valores.filter(Boolean).join('  ·  ');

const MARINHO = '0.07 0.15 0.29', TINTA = '0.13 0.19 0.29', SUAVE = '0.29 0.35 0.45';
const ROXO = '0.27 0.22 0.77', VERDE = '0.01 0.45 0.40', AZUL = '0.08 0.36 0.70';
const LINHA = '0.86 0.89 0.94', FUNDO = '0.96 0.97 0.99', BRANCO = '1 1 1';
const ESQ = 36, DIR = 559, L = DIR - ESQ, LIMITE = 784;

// A4 vetorial com texto selecionável. O motor comum da Impresilk cuida das
// fontes, da codificação, do logotipo e dos offsets do documento.
function documento({ titulo, trabalho, periodo, emissao, logo, aviso, simulacao }) {
  const paginas = [];
  let folha, y;
  const cmd = s => folha.commands.push(s);
  const caixa = (x, top, w, h, cor) => {
    if (w > 0) cmd(cor + ' rg ' + [x, 842 - top - h, w, h].map(n => n.toFixed(2)).join(' ') + ' re f');
  };
  function desenhar(s, x, top, tam, cor = TINTA, forte = false) {
    cmd('BT /' + (forte ? 'FB' : 'FN') + ' ' + tam + ' Tf ' + cor + ' rg 1 0 0 1 ' +
      x.toFixed(2) + ' ' + (842 - top).toFixed(2) + ' Tm (' + escapePDF(s) + ') Tj ET');
  }
  function direita(s, x, top, tam, cor, forte = false) {
    desenhar(s, x - measure(s, tam, forte), top, tam, cor, forte);
  }
  function pagina() {
    folha = { commands: [], links: [] };
    paginas.push(folha);
    caixa(ESQ, 20, L - 90, 3, MARINHO);
    caixa(DIR - 90, 20, 35, 3, '0 0.68 0.94');
    caixa(DIR - 55, 20, 31, 3, '0.93 0 0.55');
    caixa(DIR - 24, 20, 24, 3, '1 0.8 0');
    desenhar('CONSULTORIAS    /    IMPRESILK', ESQ, 43, 8, ROXO, true);
    if (simulacao) desenhar('DEMONSTRAÇÃO  ·  DADOS FICTÍCIOS', ESQ + 163, 43, 8, ROXO, true);
    if (logo) {
      const h = 82 * logo.height / logo.width;
      cmd('q 82 0 0 ' + h + ' ' + (DIR - 82) + ' ' + (812 - h) + ' cm /Logo Do Q');
    }
    desenhar(titulo, ESQ, 68, 21, MARINHO, true);
    y = 78;
    for (const linha of wrap(trabalho, L, 11, true)) {
      desenhar(linha, ESQ, y + 10, 11, SUAVE, true);
      y += 14;
    }
    desenhar(periodo, ESQ, y + 11, 9, SUAVE);
    y += 24;
    caixa(ESQ, y, L, 0.7, LINHA);
    y += 12;
  }
  function reservar(h) {
    if (y + h > LIMITE) pagina();
  }
  function texto(s, tam = 10, cor = TINTA, forte = false) {
    const passo = tam + 4;
    for (const linha of wrap(s, L, tam, forte)) {
      reservar(passo);
      desenhar(linha, ESQ, y + tam, tam, cor, forte);
      y += passo;
    }
    y += 3;
  }
  function secao(s, proximo = 45) {
    reservar(34 + proximo);
    y += 9;
    caixa(ESQ, y + 2, 3, 12, ROXO);
    desenhar(s, ESQ + 10, y + 13, 13, MARINHO, true);
    y += 23;
  }
  function notaRodape(s) {
    texto(s, 8.7, SUAVE);
  }
  function dados(campos) {
    const w = (L - (campos.length - 1) * 6) / campos.length;
    reservar(57);
    campos.forEach(([k, v], i) => {
      const x = ESQ + i * (w + 6);
      const tam = Math.min(16, Math.floor((w - 18) / measure(v, 1, true) * 10) / 10);
      caixa(x, y, w, 49, i ? FUNDO : MARINHO);
      desenhar(k, x + 9, y + 15, 8.5, i ? SUAVE : BRANCO, true);
      desenhar(v, x + 9, y + 37, tam, i ? MARINHO : BRANCO, true);
    });
    y += 57;
  }
  function barra(rotulo, pontos, detalhe = '', cor = VERDE) {
    const linhas = wrap(rotulo, 183, 9.4, true);
    const valor = detalhe || nota(pontos);
    const altura = Math.max(1, linhas.length) * 12 + 7;
    reservar(altura);
    linhas.forEach((l, i) => desenhar(l, ESQ, y + 11 + i * 12, 9.4, TINTA, true));
    // Mesma escala em todas as linhas, mesmo que os rótulos tenham tamanhos diferentes.
    const x = ESQ + 189, w = L - 199 - 118;
    const tam = Math.min(9, 118 / measure(valor, 1, true));
    if (presente(pontos)) {
      caixa(x, y + 5, w, 6, LINHA);
      caixa(x, y + 5, w * Math.min(100, Math.max(0, pontos)) / 100, 6, cor);
    }
    direita(valor, DIR, y + 11, tam, presente(pontos) ? MARINHO : SUAVE, true);
    y += altura;
  }
  function serie(mensal) {
    const ultimos = mensal.slice(-6);
    if (ultimos.length < 2) return;
    reservar(68);
    desenhar('Evolução mensal', ESQ, y + 17, 11, MARINHO, true);
    desenhar('Última nota de cada mês.', ESQ, y + 30, 8.6, SUAVE);
    desenhar('Até 6 meses avaliados.', ESQ, y + 42, 8.6, SUAVE);
    if (ultimos.some(m => m.cobertura < 100)) desenhar('* Avaliação parcial', ESQ, y + 55, 8.6, SUAVE);
    const w = (L - 160) / ultimos.length;
    caixa(ESQ + 160, y + 44, L - 160, 1, LINHA);
    ultimos.forEach((m, indice) => {
      const centro = ESQ + 160 + w * (indice + 0.5);
      const h = 32 * (m.nota ?? 0) / 100;
      const valor = numero(m.nota) + (m.cobertura < 100 ? '*' : '');
      const mes = nomeMes(m.mes);
      caixa(centro - 15, y + 44 - h, 30, h, indice === ultimos.length - 1 ? VERDE : ROXO);
      desenhar(valor, centro - measure(valor, 9, true) / 2, y + 41 - h, 9, MARINHO, true);
      desenhar(mes, centro - measure(mes, 8.5) / 2, y + 56, 8.5, SUAVE);
    });
    y += 65;
  }
  function perfil(pessoa, foto) {
    const campos = [
      ...wrap(pessoa.nome, L - 70, 16, true).map(l => [l, 16, MARINHO, true]),
      ...wrap(lista([pessoa.cargo, pessoa.area, pessoa.gestor && 'Gestor · ' + pessoa.gestor]), L - 70, 10)
        .map(l => [l, 10, SUAVE, false]),
    ];
    const h = Math.max(56, campos.reduce((n, [, tam]) => n + tam + 4, 0));
    reservar(h + 70);
    if (foto) {
      // Miniatura JPEG já normalizada em canvas. Hexadecimal mantém a imagem
      // inline independente da marca e sem bytes interpretáveis como comandos.
      const hex = Array.from(foto, b => b.toString(16).padStart(2, '0')).join('');
      cmd('q 52 0 0 52 ' + ESQ + ' ' + (842 - y - 52) +
        ' cm BI /W 180 /H 180 /BPC 8 /CS /RGB /F [/AHx /DCT] ID\n' + hex + '>\nEI Q');
    } else {
      const iniciais = pessoa.nome.trim().split(/\s+/).slice(0, 2).map(n => n[0]).join('').toUpperCase();
      caixa(ESQ, y, 52, 52, FUNDO);
      desenhar(iniciais, ESQ + 26 - measure(iniciais, 16, true) / 2, y + 32, 16, ROXO, true);
    }
    let linha = y + 4;
    for (const [s, tam, cor, forte] of campos) {
      desenhar(s, ESQ + 65, linha + tam, tam, cor, forte);
      linha += tam + 4;
    }
    y += h + 7;
  }
  function quadro(cab, larguras, linhas) {
    if (!linhas.length) return notaRodape('Nenhum registro no período.');
    const colunas = larguras.map(n => n * L / 100);
    const inicio = colunas.map((_, i) => ESQ + colunas.slice(0, i).reduce((a, b) => a + b, 0));
    function faixa() {
      caixa(ESQ, y, L, 21, MARINHO);
      cab.forEach((k, i) => desenhar(k, inicio[i] + 6, y + 14, 8.5, BRANCO, true));
      y += 21;
    }
    const quebrar = linha => linha.map((s, i) => wrap(s, colunas[i] - 10, 9, i === 0));
    const tamanho = celulas => Math.max(...celulas.map(c => c.length), 1);
    const primeira = quebrar(linhas[0]);
    reservar(28 + Math.min(tamanho(primeira), 30) * 12);
    faixa();
    linhas.forEach((linha, indice) => {
      const celulas = indice === 0 ? primeira : quebrar(linha);
      const n = tamanho(celulas);
      if (y + Math.min(n, 30) * 12 + 7 > LIMITE) {
        pagina();
        faixa();
      }
      // Pintar o fundo do bloco inteiro antes das letras. Assim os descendentes
      // de uma linha ficam visíveis mesmo em células com várias linhas.
      let j = 0;
      while (j < n) {
        if (y + 19 > LIMITE) { pagina(); faixa(); }
        const quantas = Math.min(n - j, Math.floor((LIMITE - y - 7) / 12));
        const altura = quantas * 12 + 7;
        if (indice % 2 === 0) caixa(ESQ, y, L, altura, FUNDO);
        for (let l = 0; l < quantas; l++) {
          celulas.forEach((c, i) => {
            if (c[j + l]) desenhar(c[j + l], inicio[i] + 6, y + 13 + l * 12, 9, i ? SUAVE : MARINHO, i === 0);
          });
        }
        y += altura;
        j += quantas;
      }
      caixa(ESQ, y, L, 0.6, LINHA);
    });
    y += 7;
  }
  function finalizar() {
    paginas.forEach((p, i) => {
      folha = p;
      caixa(ESQ, 796, L, 0.7, LINHA);
      desenhar(aviso, ESQ, 811, 8, MARINHO, true);
      desenhar('Emitido em ' + emissao + ' (Brasília)', ESQ + 158, 811, 8, SUAVE);
      direita((i + 1) + ' / ' + paginas.length, DIR, 811, 8, SUAVE, true);
    });
    return encodePDF(paginas, 'Impresilk · ' + titulo, trabalho, logo);
  }
  pagina();
  return { texto, secao, notaRodape, dados, barra, serie, perfil, quadro, reservar, finalizar };
}

function desempenho(d, pessoas) {
  d.secao('Da primeira à última avaliação', 70);
  d.quadro(['Participante', 'Inicial', 'Atual', 'Cobertura atual', 'Variação'], [31, 14, 14, 16, 25],
    pessoas.map(p => [p.nome, numero(p.inicial), numero(p.nota), numero(p.cobertura, '%'), variacao(p.evolucao)]));
  d.notaRodape('A variação exige avaliações completas com os mesmos pesos. A cobertura informa quanto do peso total foi avaliado.');
}

function financeiro(d, retorno) {
  if (!presente(retorno.investimento) && !presente(retorno.beneficio)) return;
  d.secao('Investimento e resultado financeiro', 92);
  d.dados([
    ['Investimento', dinheiro(retorno.investimento)], ['Por pessoa', dinheiro(retorno.porPessoa)],
    ['Benefício comprovado', dinheiro(retorno.beneficio)], ['Retorno financeiro', numero(retorno.roi, '%')],
  ]);
  d.notaRodape('Retorno = (benefício comprovado - investimento) / investimento. Requer investimento positivo e benefício documentado.');
  if (retorno.evidencia) d.texto(retorno.evidencia);
}

function executivo(d, indicadores, final) {
  const { etapas, resumo: r, servico, retorno, pessoas, alertas } = indicadores;
  d.dados([['Nota da equipe', nota(r.media)], ['Avaliações completas', r.completos + ' de ' + r.total],
    ['Comprometimento', nota(r.comprometimento)], ['Nota do serviço', nota(servico.nota)]]);
  d.notaRodape('Nota da equipe só com avaliações completas. Parciais · ' + r.parciais + '     |     Sem avaliação · '
    + (r.total - r.avaliados) + '     |     Comprometimento · ' + r.comprometimentoAvaliados + ' de ' + r.total);
  if (presente(servico.nota) && servico.cobertura < 100) d.notaRodape('Avaliação parcial do serviço. Cobertura · ' + numero(servico.cobertura, '%'));
  const variacaoEquipe = lista(['Variação média da equipe · ' + variacao(r.evolucao),
    'Comparações com os mesmos pesos · ' + r.comparaveis + ' de ' + r.total]);
  if (!final && r.comparaveis) d.texto(variacaoEquipe, 9.5);
  if (final) desempenho(d, pessoas);
  d.secao('Execução do trabalho', 106);
  if (etapas.total) {
    d.barra('Progresso médio das etapas', etapas.progresso, numero(etapas.progresso, '%'), ROXO);
    d.barra('Etapas validadas', 100 * etapas.concluidas / etapas.total, etapas.concluidas + ' de ' + etapas.total);
  } else d.notaRodape('Etapas ainda não definidas.');
  if (r.acoes) d.barra('Ações implantadas', 100 * r.implantadas / r.acoes, r.implantadas + ' de ' + r.acoes);
  if (indicadores.ferramentas.length) {
    d.barra('Ferramentas respondidas', 100 * r.respondidas / indicadores.ferramentas.length,
      r.respondidas + ' de ' + indicadores.ferramentas.length, AZUL);
    d.texto(lista(['No prazo · ' + r.noPrazo, 'Fora do prazo · ' + r.foraPrazo, 'Pendentes · ' + r.pendentes,
      'Pendentes vencidas · ' + r.atrasadas]), 9.5);
    d.notaRodape('Tempo útil médio para responder · ' + tempo(r.mediaResposta) + '     |     Para dar a devolutiva · ' + tempo(r.mediaRetorno));
  } else d.notaRodape('Nenhuma ferramenta distribuída.');
  if (!final && etapas.total) {
    d.secao('Acompanhamento das etapas', 50);
    d.texto(lista(['Aguardando validação · ' + (etapas.prontas - etapas.concluidas), 'Em atraso · ' + etapas.atrasadas,
      'Qualidade · ' + numero(etapas.mediaQualidade, '/10') + ' em ' + etapas.avaliadas + ' de ' + etapas.total + ' etapas']));
    const proxima = etapas.linhas.filter(e => !e.pronta && e.prazo).sort((a, b) => a.prazo.localeCompare(b.prazo))[0];
    if (proxima) d.texto(lista([proxima.atraso > 0 ? 'Prazo vencido' : 'Próximo prazo', proxima.titulo, data(proxima.prazo), numero(proxima.progresso, '%')]), 10, ROXO, true);
  }
  if (final && etapas.total) {
    d.secao('Etapas e prazos', 65);
    d.quadro(['Etapa', 'Prazo', 'Progresso', 'Situação'], [42, 16, 14, 28], etapas.linhas.map(e => [
      e.titulo, data(e.prazo), numero(e.progresso, '%'),
      e.situacao === 'concluida' ? 'Validada' : e.pronta ? 'Aguardando validação' :
        e.situacao === 'bloqueada' ? 'Bloqueada' : e.atraso > 0 ? 'Em atraso' : 'Em aberto',
    ]));
    d.notaRodape('Qualidade das etapas · ' + numero(etapas.mediaQualidade, '/10') + ' em ' + etapas.avaliadas + ' de ' + etapas.total + ' etapas.');
  }
  if (final) historicoMensal(d, indicadores.mensal);
  if (final && r.comparaveis) d.texto(variacaoEquipe, 9.5);
  if (alertas.length) {
    d.secao('Pontos de atenção', 60);
    const mostrar = final ? alertas : alertas.slice(0, 4);
    d.quadro(['Sinal observado', 'Evidência', 'Próxima ação'], [30, 40, 30], mostrar.map(a => [a.titulo, a.texto, a.acao]));
    if (mostrar.length !== alertas.length)
      d.notaRodape('Primeiros ' + mostrar.length + ' de ' + alertas.length + ' registros. Confira os demais no Painel.');
  }
  financeiro(d, retorno);
}

function historicoMensal(d, mensal) {
  if (!mensal.length) return;
  d.secao('Evolução mensal', 52);
  d.notaRodape('Última avaliação de cada pessoa no mês. A média considera apenas as notas completas. O grupo pode variar a cada mês.');
  for (const m of mensal) d.barra(nomeMes(m.mes), m.nota, nota(m.nota) + '   ·   ' + m.completos + ' de ' + m.avaliados, ROXO);
}

function individual(d, p, imagem, escopo) {
  const avaliacoes = p.avaliacoes.filter(a => !escopo.consultor || a.origem === 'consultor');
  const ultima = avaliacoes.at(-1);
  d.perfil(escopo.consultor ? { ...p, gestor: '' } : p, escopo.gerir ? imagem : null);
  d.dados([['Nota atual', nota(p.nota)], ['Cobertura', numero(p.cobertura, '%')], ['Nota inicial', nota(p.inicial)], ['Variação', variacao(p.evolucao)]]);
  if (presente(p.nota)) {
    d.texto(p.cobertura === 100 ? p.classificacao : 'Resultado parcial', 11, ROXO, true);
    d.notaRodape('A cobertura soma os pesos avaliados. A variação compara avaliações completas com pesos iguais.');
    d.serie(p.mensal);
    d.secao('Competências na última avaliação', 65);
    for (const [id, rotulo] of Object.entries(CRITERIOS)) {
      const peso = ultima?.pesos?.[id];
      d.barra(rotulo, p.notas[id], nota(p.notas[id]) + (presente(peso) ? '   ·   Peso ' + numero(peso, '%') : ''));
    }
  } else d.texto('Ainda não há nota individual neste recorte.');
  d.secao('Participação nas ferramentas', 30);
  d.texto(p.ferramentas.length ? lista(['Atribuídas · ' + p.ferramentas.length, 'No prazo · ' + p.noPrazo, 'Após o prazo · ' + p.foraPrazo,
    'Vencidas · ' + p.atrasadas, 'Tempo médio de resposta · ' + tempo(p.mediaResposta)]) : 'Nenhuma ferramenta atribuída.');
  if (p.pdis.length && !escopo.consultor) {
    d.secao('Plano de desenvolvimento individual', 65);
    d.quadro(['Meta', 'Ação', 'Responsável', 'Prazo', 'Situação'], [23, 28, 17, 15, 17], p.pdis.map(m =>
      [m.meta, m.acao, m.responsavel, data(m.prazo), { planejado: 'Planejado', andamento: 'Em andamento', concluido: 'Concluído' }[m.situacao]]));
  }
  if (!ultima) return;
  d.secao('Última avaliação', 86);
  const papel = ultima.origem === 'consultor' ? 'Consultor' : 'Gestor';
  d.texto(lista([data(ultima.data || ultima.em), papel, ultima.autor]), 10, MARINHO, true);
  const feedback = escopo.gerir || ultima.origem === 'consultor' ? ultima.feedback : '';
  for (const [titulo, texto] of [['Evidência', ultima.evidencia], ['Pontos fortes', ultima.fortes],
    ['A desenvolver', ultima.melhorar], ['Devolutiva', feedback]]) {
    if (texto) d.texto(titulo + ' · ' + texto, 9.5);
  }
}

function competencias(d, { pessoas, mensal }) {
  d.secao('Competências da equipe');
  d.notaRodape('Cada barra usa o último registro de cada participante. Critérios sem nota ficam fora da média.');
  for (const [id, rotulo] of Object.entries(CRITERIOS)) {
    const notas = pessoas.map(p => p.notas[id]).filter(presente);
    const media = notas.length ? notas.reduce((a, b) => a + b, 0) / notas.length : null;
    d.barra(rotulo, media, nota(media) + '   ·   ' + notas.length + ' de ' + pessoas.length);
  }
  desempenho(d, pessoas);
  historicoMensal(d, mensal);
}

function comprometimento(d, { pessoas, resumo }) {
  const comNota = resumo.comprometimentoAvaliados;
  d.dados([['Comprometimento', nota(resumo.comprometimento)], ['Com nota', comNota + ' de ' + pessoas.length],
    ['Sem nota', String(pessoas.length - comNota)]]);
  d.secao('Comprometimento por pessoa');
  d.notaRodape('Critério da última avaliação. O prazo e a resposta são indicadores separados.');
  for (const p of pessoas) d.barra(p.nome, p.comprometimento);
  d.secao('Nível de entrega por pessoa');
  d.notaRodape('Qualidade das entregas na última avaliação de cada participante, na escala de 0 a 100.');
  for (const p of pessoas) d.barra(p.nome, p.notas.qualidade, nota(p.notas.qualidade), ROXO);
  d.secao('Entregas observadas', 65);
  d.quadro(['Pessoa', 'No prazo', 'Após o prazo', 'Vencidas¹', 'Tempo médio', 'Avaliação'], [27, 11, 14, 12, 18, 18],
    pessoas.map(p => [p.nome, String(p.noPrazo), String(p.foraPrazo), String(p.atrasadas), tempo(p.mediaResposta), data(p.avaliacoes.at(-1)?.data)]));
  d.notaRodape('¹ Ferramentas com prazo vencido e ainda sem resposta. Tempo médio em horas úteis. A data é a da última avaliação.');
}

function ferramentas(d, listaFerramentas, resumo) {
  const { respondidas, noPrazo, retornosAtrasados, devolvidas } = resumo;
  d.dados([['Distribuídas', String(listaFerramentas.length)], ['Respondidas', String(respondidas)],
    ['Respostas no prazo', String(noPrazo)], ['Devolutivas vencidas', String(retornosAtrasados)]]);
  if (listaFerramentas.length) {
    d.barra('Respostas recebidas', 100 * respondidas / listaFerramentas.length, respondidas + ' de ' + listaFerramentas.length);
  }
  if (respondidas) d.barra('Devolutivas entregues', 100 * devolvidas / respondidas, devolvidas + ' de ' + respondidas, ROXO);
  d.texto(lista(['Média para responder · ' + tempo(resumo.mediaResposta), 'Para dar a devolutiva · ' + tempo(resumo.mediaRetorno),
    'Respostas após o prazo · ' + resumo.foraPrazo]), 9.5);
  if (resumo.qualidadeAvaliadas) d.texto(lista(['Qualidade das entregas · ' + nota(resumo.qualidade),
    'Ferramentas avaliadas · ' + resumo.qualidadeAvaliadas, 'Devolutivas após o prazo · ' + resumo.foraPrazoRetorno]), 9.5);
  d.notaRodape('Horário de Brasília. Horas úteis de segunda a sexta, das 9h às 17h, exceto pausas registradas.');
  d.secao('Resposta da pessoa e retorno do consultor', 80);
  d.quadro(['Ferramenta e pessoa', 'Disponível e prazo', 'Resposta', 'Devolutiva', 'Situação'], [25, 21, 18, 18, 18],
    listaFerramentas.map(f => [f.titulo + '\n' + f.nome,
      dataHoraCurta(f.disponivelEm) + '\nAté ' + dataHoraCurta(f.prazoEm),
      f.respostaEm ? dataHoraCurta(f.respostaEm) + '\n' + tempo(f.horasResposta) + (f.noPrazo === false ? ' · Em atraso' : '') : 'Sem resposta',
      f.devolutivaEm ? dataHoraCurta(f.devolutivaEm) + '\n' + tempo(f.horasRetorno) + (f.retornoNoPrazo === false ? ' · Em atraso' : '')
        : f.limiteRetorno ? 'Até ' + dataHoraCurta(f.limiteRetorno) : 'Aguardando resposta',
      f.status + (presente(f.nota) ? '\n' + nota(f.nota) : '')]));
  const historico = listaFerramentas.flatMap(f => f.historico.map((h, i) => [
    f.titulo + '\n' + f.nome, String(i + 1), dataHoraCurta(h.respostaEm) + '\n' + tempo(h.horasResposta),
    dataHoraCurta(h.devolutivaEm) + '\n' + tempo(h.horasRetorno), nota(h.nota),
  ]));
  if (historico.length) {
    d.secao('Tentativas anteriores', 85);
    d.notaRodape('Cada ferramenta conta uma vez nos indicadores acima. As tentativas anteriores ficam apenas neste histórico.');
    d.quadro(['Ferramenta e pessoa', 'Tentativa', 'Resposta', 'Devolutiva', 'Nota'], [30, 11, 21, 21, 17], historico);
  }
}

function servico(d, item, s) {
  d.dados([['Nota do serviço', nota(s.nota)], ['Cobertura', numero(s.cobertura, '%')], ['Avaliações registradas', String(s.historico.length)]]);
  d.notaRodape('Avaliações do serviço completo e dos consultores são independentes das notas dos participantes.');
  const geral = s.historico.filter(a => !a.consultorId).at(-1);
  if (geral) {
    d.secao('Última avaliação do serviço completo');
    for (const [id, rotulo] of Object.entries(CRITERIOS_SERVICO)) d.barra(rotulo, geral.notas[id]);
  }
  const nomeConsultor = id => item.consultores?.find(c => c.id === id)?.nome || 'Consultor';
  const individuais = Object.values(s.porConsultor);
  if (individuais.length) {
    d.secao('Última avaliação de cada consultor');
    for (const a of individuais) d.barra(nomeConsultor(a.consultorId), a.nota, nota(a.nota) + '   ·   ' + data(a.em), ROXO);
  }
  d.secao('Histórico de avaliações', 64);
  if (!s.historico.length) d.notaRodape('Nenhuma avaliação do serviço registrada.');
  for (const a of [...s.historico].reverse()) {
    const alvo = a.consultorId ? nomeConsultor(a.consultorId) : 'Serviço completo';
    d.reservar(60);
    d.texto(lista([data(a.em), alvo, nota(a.nota), 'Cobertura ' + numero(a.cobertura, '%')]), 10, MARINHO, true);
    if (a.comentario) d.texto(a.comentario);
    if (a.evidencia) d.texto('Evidência · ' + a.evidencia, 9.5, SUAVE);
  }
}

export function gerarPdfConsultoria({ item, tipo, rhId, agora = new Date(), logo, foto, simulacao = false }) {
  // Usa a projeção atual da ficha, sem confiar nos indicadores em cache da tela.
  const indicadores = indicadoresConsultoria(item, agora);
  const escopo = escopoRelatorios(item, indicadores);
  if (!escopo.tipos.includes(tipo)) throw Error('Este relatório não está disponível neste acesso.');
  const p = escopo.pessoas.find(pessoa => pessoa.rhId === rhId);
  if (tipo === 'individual' && !p) throw Error('Selecione uma pessoa autorizada desta consultoria.');
  const ids = new Set(escopo.pessoas.map(pessoa => pessoa.rhId));
  const ferramentasVisiveis = indicadores.ferramentas.filter(f => ids.has(f.rhId));
  const periodo = (item.criadoEm ? 'Ficha aberta em ' + data(item.criadoEm) + '     |     ' : '') + 'Dados até ' + data(agora) + '     |     Prazo da consultoria · ' + data(item.prazo);
  const aviso = escopo.gerir ? 'Uso interno da gestão' : escopo.consultor ? 'Portal do consultor' : 'Uso individual';
  const d = documento({
    titulo: TITULOS[tipo] + (tipo === 'final' && item.situacao !== 'concluida' ? ' · prévia' : ''),
    trabalho: item.titulo, periodo, emissao: momento(agora.toISOString()), logo, aviso, simulacao,
  });
  if (tipo === 'executivo' || tipo === 'final') executivo(d, indicadores, tipo === 'final');
  if (tipo === 'individual') individual(d, p, foto, escopo);
  if (tipo === 'evolucao') competencias(d, indicadores);
  if (tipo === 'comprometimento') comprometimento(d, indicadores);
  if (tipo === 'ferramentas') ferramentas(d, ferramentasVisiveis, indicadores.resumo);
  if (tipo === 'servico') servico(d, item, indicadores.servico);
  return d.finalizar();
}
