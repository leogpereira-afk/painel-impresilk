import { normalizar, formatar } from './organograma-motor.mjs';

// Classificador de intenções local por vizinho mais próximo em espaço TF-IDF.
// O classificador escolhe o relatório. Só fatos calculados entram na resposta.
export const exemplos = {
  risco: [
    'quais setores tem problema hoje',
    'onde esta o gargalo',
    'o que esta vermelho ou amarelo',
    'o que precisa de atencao',
    'maior risco atraso os atrasadas prioridade',
    'como estamos quais os indicadores',
    'por que esta critico',
  ],
  demanda: [
    'precisa de mais gente',
    'carga alta sobrecarga por pessoa',
    'onde falta gente contratar',
    'vagas em aberto quantas pessoas faltam',
    'capacidade da equipe',
  ],
  cobertura: [
    'quem substitui quem',
    'quem pode cobrir',
    'onde falta substituto',
    'postos sem cobertura',
    'se alguem faltar quem assume',
  ],
  skills: [
    'quais competencias faltam',
    'skills habilidades da equipe',
    'qual treinamento priorizar',
    'quem sabe fazer',
    'quem tem competencia',
  ],
  dados: [
    'sem dados informacao indicadores sem dado',
    'o que falta integrar',
    'integracao sincronizacao fontes',
  ],
};
const palavras = (q) =>
  normalizar(q)
    .split(/[^a-z0-9]+/)
    .filter(
      (p) =>
        p.length > 2 &&
        ![
          'que',
          'qual',
          'quais',
          'com',
          'para',
          'uma',
          'setor',
          'tem',
          'hoje',
          'este',
          'esta',
          'sao',
          'quem',
        ].includes(p)
    )
    .map((p) => p.replace(/s$/, ''));
export function classificarPergunta(q, treino = []) {
  const textos = Object.entries(exemplos).flatMap(([id, frases]) =>
    frases.map((f) => [id, new Set(palavras(f))])
  );
  for (const { id, frase } of treino)
    if (Object.hasOwn(exemplos, id)) textos.unshift([id, new Set(palavras(frase))]);
  const freq = new Map();
  for (const [, set] of textos) for (const t of set) freq.set(t, (freq.get(t) || 0) + 1);
  const peso = (t) => (1 + Math.log((1 + textos.length) / (1 + (freq.get(t) || 0)))) ** 2;
  const soma = (v) => [...v].reduce((n, t) => n + peso(t), 0);
  const x = new Set(palavras(q));
  let melhor = 0,
    intencao = null;
  for (const [id, v] of textos) {
    const score = soma([...x].filter((t) => v.has(t))) / Math.sqrt(soma(x) * soma(v));
    if (score > melhor) {
      melhor = score;
      intencao = id;
    }
  }
  return intencao;
}

const chave = (t) =>
  normalizar(t)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const aliases = (s) => [s.nome, s.nome.split(/ de /i).at(-1), ...s.nome.split(/ e /i)];

function indicadorPedido(texto) {
  if (/\bvend(as?|eu)\b/.test(texto)) return 'vendas';
  if (/\bmetas?\b/.test(texto)) return 'meta';
  if (/\bdescontos?\b/.test(texto)) return 'desconto';
  if (/\borcamentos?\b/.test(texto)) return /\bvencidos?\b/.test(texto) ? 'orcVencidos' : 'abertos';
  if (/\bcarga\b/.test(texto)) return 'carga';
  return '';
}

function medidas(metricas, indicador) {
  const lista = metricas.filter((m) => !indicador || (indicador === 'carga' ? m.carga : m.id === indicador));
  return (
    lista
      .filter((m) => indicador || Number.isFinite(m.valor))
      .map((m) => m.nome + ' · ' + (m.velha ? 'Dados desatualizados' : formatar(m.valor, m.unidade)))
      .join(', ') || 'Sem dado'
  );
}

// Consome expressões completas primeiro. Um nome composto não identifica
// automaticamente outra pessoa ou um setor que compartilha parte do nome.
function citacoes(texto, opcoes, minimo = 3) {
  const candidatos = [...new Set(opcoes.map(chave))]
    .filter((t) => t.length >= minimo && texto.includes(' ' + t + ' '))
    .sort((a, b) => b.length - a.length);
  const termos = new Set();
  for (const termo of candidatos) {
    const trecho = ' ' + termo + ' ';
    if (!texto.includes(trecho)) continue;
    termos.add(termo);
    texto = texto.replaceAll(trecho, ' | ');
  }
  return { termos, resto: texto };
}

export function responder(q, setores, treino = []) {
  const texto = ' ' + chave(q) + ' ';
  const equipe = setores.flatMap((s) => s.equipe);
  const intencao = classificarPergunta(q, treino);
  const indicador = indicadorPedido(texto);
  const individual = intencao === 'cobertura' || !!indicador || /\bindicadores?\b/.test(texto);
  const nomes = citacoes(
    texto,
    equipe.flatMap((p) => {
      const primeiro = chave(p.nome).split(' ')[0];
      return individual && !['pessoa', 'equipe'].includes(primeiro) ? [p.nome, primeiro] : [p.nome];
    })
  );
  // Em "quem sabe pintura na Arte?", Pintura é a habilidade pedida e
  // Arte delimita o setor, mesmo quando os dois nomes também são habilidades.
  const pedido = intencao === 'skills' ? nomes.resto.split(/ quem (?:sabe|tem competencia em) /)[1] : '';
  const habilidade = (pedido || '')
    .replace(/^fazer /, '')
    .split(/\b(?:na|no|nas|nos|da equipe|do setor) /)[0]
    .trim();
  const especifica = !!habilidade;
  const escopo = especifica ? nomes.resto.replace(pedido, pedido.replace(habilidade, ' | ')) : nomes.resto;
  const areas = citacoes(escopo, setores.flatMap(aliases), 2);
  const habilidades = especifica
    ? new Set([habilidade])
    : intencao === 'skills'
      ? citacoes(
          areas.resto,
          equipe.flatMap((p) => p.skills),
          2
        ).termos
      : new Set();
  const identificados = nomes.termos.size > 0 || areas.termos.size > 0;
  const id = intencao || (identificados || indicador ? 'risco' : null);
  const semResposta = (vazio) => ({ id, resultados: [], vazio });
  const recorte = areas.termos.size ? [] : setores;
  for (const termo of areas.termos) {
    const opcoes = setores.filter((s) => aliases(s).some((a) => chave(a) === termo));
    const exatos = opcoes.filter((s) => chave(s.nome) === termo);
    const candidatos = exatos.length ? exatos : opcoes;
    if (candidatos.length > 1)
      return semResposta('Encontrei mais de um setor. Informe o nome completo do setor.');
    if (!recorte.includes(candidatos[0])) recorte.push(candidatos[0]);
  }
  const citadas = new Set();
  for (const nome of nomes.termos) {
    const pessoas = recorte.flatMap((s) => s.equipe);
    const exatas = pessoas.filter((p) => chave(p.nome) === nome);
    const candidatas = exatas.length ? exatas : pessoas.filter((p) => chave(p.nome).startsWith(nome + ' '));
    if (candidatas.length !== 1)
      return semResposta(
        candidatas.length
          ? 'Encontrei mais de uma pessoa. Informe o nome completo e o setor.'
          : 'Não encontrei essa pessoa no setor indicado.'
      );
    citadas.add(candidatas[0].id);
  }
  const alvoDesconhecido =
    /\bquem (?:substitui|pode cobrir) (?!quem\b)\w/.test(texto) ||
    (indicador && /\b(?:da|do|na|no) (?!(?:mes|dia|ano|semana|equipe|empresa|setor)\b)\w/.test(texto));
  if (!identificados && alvoDesconhecido) {
    return semResposta('Não identifiquei a pessoa ou o setor. Informe o nome completo.');
  }
  const pessoaCitada = (p) => !citadas.size || citadas.has(p.id);
  const grupo = recorte.filter((s) => !citadas.size || s.equipe.some(pessoaCitada));
  const vagas = id === 'demanda' && /\bvagas?\b/.test(texto);
  const capacidade = /\b(?:capacidade|sobrecarga)\b/.test(texto);
  const lacunas = id === 'skills' && /\bfalt(?:a|am)\b/.test(texto) && !citadas.size && !habilidades.size;
  const semSubstituto = /\b(?:sem|falta)\s+(?:substitut[oa]s?|cobertura)\b/.test(texto);
  const resultados = [];
  for (const s of grupo) {
    let detalhe;
    if (vagas) {
      const total = s.vagas.reduce((n, v) => n + v.quantidade, 0);
      if (total)
        detalhe =
          (total === 1 ? 'Vaga aberta para 1 pessoa.' : 'Vagas abertas para ' + total + ' pessoas.') +
          ' ' +
          s.vagas
            .filter((v) => v.cargo)
            .map((v) => v.quantidade + ' × ' + v.cargo)
            .join(', ');
      else if (identificados) detalhe = 'Nenhuma vaga aberta neste setor.';
    } else if (citadas.size && (id === 'risco' || id === 'demanda')) {
      detalhe = s.equipe
        .filter(pessoaCitada)
        .map((p) => p.nome + ' · ' + medidas(p.metricas, indicador))
        .join(' / ');
    } else if (indicador && (id === 'risco' || id === 'demanda')) {
      if (identificados || s.metricas.some((m) => (indicador === 'carga' ? m.carga : m.id === indicador)))
        detalhe = medidas(s.metricas, indicador);
    } else if (id === 'risco' && (identificados || ['vermelho', 'amarelo'].includes(s.cor))) {
      detalhe = s.principal?.velha
        ? 'Dados desatualizados. Confira a última sincronização.'
        : s.resumo + (['vermelho', 'amarelo'].includes(s.cor) ? '. ' + s.acao : '');
    } else if (
      id === 'demanda' &&
      (s.cap.sugerir || s.faltam || s.vagas.length || ((identificados || capacidade) && s.media !== null))
    )
      detalhe = [
        s.faltam ? 'Faltam ' + s.faltam + ' no quadro previsto.' : '',
        s.vagas.length
          ? 'Vagas abertas para ' + s.vagas.reduce((n, v) => n + v.quantidade, 0) + ' pessoas.'
          : '',
        s.media !== null ? formatar(s.media) + ' itens por pessoa.' : '',
        s.cap.motivo || (!s.cap.media ? 'Histórico insuficiente para recomendar contratação.' : ''),
      ]
        .filter(Boolean)
        .join(' ');
    if (id === 'cobertura') {
      const linhas = s.equipe
        .filter((p) => pessoaCitada(p) && (!semSubstituto || !p.backups.some((b) => !b.ausente)))
        .map(
          (p) =>
            p.nome +
            ' · ' +
            (p.backups
              .filter((b) => !b.ausente)
              .map((b) => b.nome)
              .join(', ') || 'sem substituto disponível')
        );
      if (linhas.length) detalhe = linhas.join(' / ');
    }
    if (id === 'dados') {
      detalhe = s.metricas
        .filter((m) => m.valor == null || m.velha)
        .map((m) => m.nome + ' · ' + (m.velha ? 'Dados desatualizados' : m.nota || 'Sem dado'))
        .join(' / ');
    }
    if (id === 'skills') {
      if (lacunas && !s.necessarias.length) continue;
      const linhas = [];
      if (!habilidades.size && !nomes.termos.size && s.necessarias.length) {
        linhas.push('Sem cobertura disponível para ' + s.necessarias.join(', ') + '.');
      }
      for (const p of s.equipe.filter(pessoaCitada)) {
        const skills = habilidades.size ? p.skills.filter((k) => habilidades.has(chave(k))) : p.skills;
        if (skills.length) linhas.push(p.nome + (p.ausente ? ' (ausente)' : '') + ' · ' + skills.join(', '));
      }
      if (linhas.length) detalhe = linhas.join(' / ');
    }
    if (detalhe) resultados.push({ setor: s.id, nome: s.nome, detalhe });
  }
  const vazio = vagas
    ? 'Nenhuma vaga aberta neste recorte.'
    : !id
      ? 'Não reconheci a pergunta. Tente uma das sugestões.'
      : id === 'skills' && habilidades.size
        ? 'Não encontrei essa competência registrada para uma pessoa neste recorte.'
        : id === 'skills'
          ? 'Registre as competências do setor e de cada pessoa para conferir a cobertura.'
          : id === 'risco'
            ? 'Nenhum sinal de atenção confirmado nas fontes disponíveis.'
            : 'Não há registros suficientes para responder neste recorte.';
  return { id, resultados, vazio };
}
