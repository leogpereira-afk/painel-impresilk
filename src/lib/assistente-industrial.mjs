import { dataValida } from './calc/documentos.js';
import { textoBuscaDocumento } from './calc/documentos-licitacoes.js';
import { dataBR } from './licitacoes-industrias.mjs';
import { NORMAS, SERVICOS } from './passaporte-industrial.mjs';

const norm = valor => textoBuscaDocumento(valor).replace(/[^a-z0-9]+/g, ' ').trim();
const reais = n => n.toLocaleString('pt-BR', { style:'currency', currency:'BRL' });
const somar = (data, dias) => new Date(Date.parse(data) + dias * 86400000).toISOString().slice(0,10);
const unidadeNome = u => [u.nome, u.unidade].filter(Boolean).join(' · ');
const nr = /\bNRs?[\s.\-‐‑–—]*([0-9]{1,2})\b/giu;
const codigo = n => 'NR-' + n.padStart(2,'0');
const codigos = texto => [...new Set(Array.from(String(texto).matchAll(nr), m => codigo(m[1])))];
const aceitas = new Set(Object.keys(NORMAS).filter(n => n.startsWith('NR-')));
const temas = [
  ['NR-35', /\baltura\b/], ['NR-10', /\beletric(?:a|o|idade)\b/], ['NR-33', /\bconfinado/],
  ['NR-20', /\binflamave/], ['NR-12', /\bmaquinas\b/],
];
const quantidades = ['zero','um','dois','tres','quatro','cinco','seis','sete','oito','nove','dez'];
const periodoImpreciso = /\b(segunda|terca|quarta|quinta|sexta|sabado|domingo|semana|proximo mes)\b/;

function consultarData(q, hoje) {
  const iso = q.match(/\b(\d{4}) (\d{2}) (\d{2})\b/);
  if (iso) return iso.slice(1).join('-');
  const data = q.match(/\b(\d{1,2}) (\d{1,2}) (\d{4})\b/);
  if (data) return [data[3], data[2].padStart(2,'0'), data[1].padStart(2,'0')].join('-');
  const futuro = q.match(/\b(?:daqui a|em) (\d{1,4}) dias?\b/);
  if (futuro) return somar(hoje, Number(futuro[1]));
  if (q.includes('depois de amanha')) return somar(hoje, 2);
  if (q.includes('amanha')) return somar(hoje, 1);
  if (periodoImpreciso.test(q)) return '';
  return hoje;
}

function consultarUnidades(q, unidades, unidadeId) {
  const contem = nome => nome && (' ' + q + ' ').includes(' ' + norm(nome) + ' ');
  const citadas = unidades.filter(u => contem(u.nome));
  if (citadas.length) {
    const maior = Math.max(...citadas.map(u => norm(u.nome).length));
    const iguais = citadas.filter(u => norm(u.nome).length === maior);
    const exata = iguais.filter(u => contem(u.unidade));
    if (exata.length) return exata;
    if (iguais.some(u => u.id === unidadeId)) return iguais.filter(u => u.id === unidadeId);
    return iguais;
  }
  const locais = unidades.filter(u => contem(u.unidade));
  if (locais.length) return locais;
  // Evita responder sobre outra empresa quando um nome no texto não foi reconhecido.
  if (!periodoImpreciso.test(q) && /\b(?:na|no|para a|para o) (?!altura\b|nr\b|trabalho\b|servico\b|unidade selecionada\b|cliente selecionado\b)/.test(q)) return [];
  return unidades.filter(u => !unidadeId || u.id === unidadeId);
}

function porCurso(linhas, custos) {
  // Uma formação em falta para vários contratos representa um custo por pessoa.
  const cursos = new Map();
  for (const a of linhas) {
    if (['semCadastro','na'].includes(a.status)) continue;
    const reqs = codigos((a.faltantes || []).join(' '));
    for (const id of reqs) {
      if (!cursos.has(id)) cursos.set(id, { id, pessoas:new Set(), unidades:new Set() });
      const curso = cursos.get(id);
      curso.pessoas.add(a.pessoaId);
      curso.unidades.add(a.unidadeId);
    }
  }
  return Array.from(cursos.values(), c => ({
    id:c.id, pessoas:c.pessoas.size, unidades:c.unidades.size,
    valor:Number.isFinite(custos[c.id]) && custos[c.id] >= 0 ? c.pessoas.size * custos[c.id] : null,
  })).sort((a,b) => b.pessoas - a.pessoas || b.unidades - a.unidades || a.id.localeCompare(b.id));
}

// Esta consulta apenas apresenta os resultados do motor de homologação.
// Nunca estima aptidão por nome de cargo, competências declaradas ou texto livre.
export function responderIndustrial(pergunta, {
  hoje, pessoas = [], unidades = [], avaliacoes = [], custos = {}, unidadeId = '', avaliarAte,
}) {
  const q = norm(pergunta);
  const responder = (titulo, fonte, linhas = [], nota = '') => ({ titulo, fonte, linhas, nota });
  if (!dataValida(hoje)) return responder('Atualize a data do painel.', 'Data de referência indisponível');
  const selecionadas = consultarUnidades(q, unidades, unidadeId);
  const ids = new Set(selecionadas.map(u => u.id));
  const escopo = selecionadas.length === 1 ? unidadeNome(selecionadas[0]) : selecionadas.length + ' unidades';
  const ativos = new Map(pessoas.filter(p => p.ativo === true).map(p => [p.id, p]));
  const filtrar = valores => valores.filter(a => ids.has(a.unidadeId) && ativos.has(a.pessoaId));
  const atuais = filtrar(avaliacoes);
  const origem = 'Matriz de homologações · ' + escopo + ' · ' + dataBR(hoje);
  const explicitas = codigos(pergunta);
  const extras = [...new Set([...explicitas, ...temas.filter(([,r]) => r.test(q)).map(([id]) => id)])];

  if (/venc|expir|renova/.test(q)) {
    const dias = Number(q.match(/\b(\d{1,4}) dias?\b/)?.[1] || 60);
    const fim = somar(hoje, dias);
    const pessoasDaUnidade = new Set(atuais.filter(a => !['na','semCadastro'].includes(a.status)).map(a => a.pessoaId));
    const cursos = [];
    const global = !unidadeId && selecionadas.length === unidades.length;
    for (const p of ativos.values()) {
      if (!global && !pessoasDaUnidade.has(p.id)) continue;
      for (const t of p.treinamentos || []) {
        if (extras.length && !codigos(t.nome).some(c => extras.includes(c))) continue;
        if (!dataValida(t.validade) || t.semVencimento) continue;
        if (/vencid|expirad/.test(q) ? t.validade < hoje : t.validade >= hoje && t.validade <= fim)
          cursos.push({ nome:p.nome, curso:t.nome, validade:t.validade });
      }
    }
    cursos.sort((a,b) => a.validade.localeCompare(b.validade));
    return responder(cursos.length + (/vencid|expirad/.test(q) ? ' vencidos' : ' com vencimento até ' + dataBR(fim)),
      'Treinamentos · ' + (global ? 'Pessoas ativas' : escopo) + ' · ' + dataBR(hoje),
      cursos.map(c => dataBR(c.validade) + ' · ' + c.nome + ' · ' + c.curso),
      'Só entram registros com validade informada. Confira os comprovantes no passaporte.');
  }

  if (!selecionadas.length) return responder('Selecione uma unidade cadastrada.', 'Carteira industrial');
  const riscosCliente = /perdendo|deixando|sem equipe|sem pessoal|sem pessoas|sem liberad/.test(q);
  if (!riscosCliente && /cust|invest|gast|treinamento|treinar|capacita|prioriz|curso|liberaria/.test(q)) {
    const cursos = porCurso(atuais, custos).filter(c => !extras.length || extras.includes(c.id));
    if (!cursos.length) return responder('Sem pendências de NR identificadas.', origem, [], 'Confirme a cobertura da matriz antes de planejar treinamentos.');
    const precos = cursos.filter(c => c.valor !== null);
    const estimativa = precos.length ? reais(precos.reduce((v,c) => v + c.valor,0)) : 'Sem preços informados';
    const custo = /cust|invest|gast|orcamento|valor/.test(q);
    return responder(custo ? estimativa + (precos.length && precos.length < cursos.length ? ' · parcial' : '')
      : cursos[0].id + ' é prioridade pelo número de pendências', origem,
      cursos.map(c => [c.id, c.pessoas + (c.pessoas === 1 ? ' pessoa' : ' pessoas'), c.unidades + (c.unidades === 1 ? ' unidade' : ' unidades'), c.valor === null ? 'Custo a cotar' : reais(c.valor)].join(' · ')),
      'Estimativa por pessoa e NR, sem repetir entre unidades. Confira se falta treinamento ou só o comprovante. Outros impedimentos podem permanecer.');
  }
  if (/cliente|perdendo|deixando|oportunidade|industria|unidades/.test(q) &&
      (riscosCliente || !/quem|equipe|pessoas|homologad|liberad/.test(q))) {
    const riscos = [];
    let semDados = 0;
    for (const u of selecionadas) {
      const vinculos = atuais.filter(a => a.unidadeId === u.id && !['na','semCadastro'].includes(a.status));
      if (!vinculos.length) { semDados++; continue; }
      if (vinculos.some(a => a.liberado)) continue;
      const nrs = porCurso(vinculos, custos);
      riscos.push(unidadeNome(u) + ' · ' + (nrs.length ? nrs.map(c => c.id).join(', ') : 'Verificar pendências na matriz'));
    }
    return responder(riscos.length + (riscos.length === 1 ? ' unidade sem equipe liberada' : ' unidades sem equipe liberada'), origem, riscos,
      'A ausência de liberação indica risco de atendimento. Não comprova perda de venda.' + (semDados ? ' Sem vínculos avaliáveis em ' + semDados + ' unidade(s).' : ''));
  }

  if (!/equipe|pessoas|com quem|quantos|quem|liberad|autorizad|homologad|apto|aptos|funcionarios|colaboradores/.test(q))
    return responder('Qual é a sua dúvida sobre a equipe?', 'Use uma das perguntas sugeridas ou informe uma unidade, quantidade e data.');
  if (extras.some(c => !aceitas.has(c))) return responder('Esta NR exige análise manual.', origem, [], 'Consulte os requisitos da unidade.');
  if (Object.keys(SERVICOS).some(s => q.includes(norm(s))) || /\b(plataforma|pemt|trabalho a quente)\b/.test(q))
    return responder('Confira o serviço no simulador de equipes.', origem, [], 'Lá você pode cruzar a autorização para o serviço com a escala e os equipamentos.');
  const data = consultarData(q, hoje);
  if (!dataValida(data) || data < hoje) return responder('Informe uma data futura ou hoje.', 'Use o formato DD/MM/AAAA.');
  const tamanho = q.match(/\b(\w+) (?:pessoas|colaboradores|funcionarios|instaladores|profissionais)\b/);
  const quantidade = tamanho ? Number(tamanho[1]) || quantidades.indexOf(tamanho[1]) : 0;
  if (selecionadas.length > 1 && (quantidade > 0 || /equipe|\b(na|no|para a|para o)\b/.test(q)))
    return responder('Escolha uma unidade para a consulta.', 'As liberações variam por local. Filtre a unidade acima ou escreva o nome completo.');
  if ((data !== hoje || extras.length) && !avaliarAte)
    return responder('Consulte o simulador da equipe.', 'A projeção para esse serviço não está disponível aqui.');
  const projecao = data !== hoje || extras.length ? filtrar(avaliarAte(data, extras)) : atuais;
  const nomes = new Map(selecionadas.map(u => [u.id, unidadeNome(u)]));
  if (/\bnao\b|bloquead|sem acesso|pendente|falta/.test(q)) {
    const pendencias = projecao.filter(a => !a.liberado && !['na','semCadastro'].includes(a.status));
    return responder(pendencias.length + (pendencias.length === 1 ? ' vínculo com pendência' : ' vínculos com pendência'),
      'Matriz · ' + escopo + ' · Até ' + dataBR(data),
      pendencias.map(a => [ativos.get(a.pessoaId).nome, nomes.get(a.unidadeId), ...a.motivos].join(' · ')),
      'Apenas vínculos cadastrados e aplicáveis. Confira as pendências no passaporte.');
  }
  const comLiberacao = new Map();
  for (const a of projecao) {
    if (a.liberado !== true || !['liberado','renovar'].includes(a.status)) continue;
    if (!comLiberacao.has(a.pessoaId)) comLiberacao.set(a.pessoaId, new Set());
    comLiberacao.get(a.pessoaId).add(nomes.get(a.unidadeId));
  }
  const total = comLiberacao.size;
  const titulo = quantidade > 0 ? Math.min(total, quantidade) + ' de ' + quantidade + ' com liberação documental' +
    (total > quantidade ? ' · mais ' + (total - quantidade) + ' com documentação liberada' : '') :
    total + (total === 1 ? ' pessoa com liberação documental' : ' pessoas com liberação documental');
  const altura = extras.includes('NR-35') || selecionadas.some(u => u.requisitos?.includes('NR-35'));
  const nota = (altura ? 'Para altura, confira NR-35, autorização formal e aptidão específica com a equipe de segurança. ' : '') +
    'Valide escala, equipamentos e autorização para o serviço no simulador.';
  return responder(projecao.length ? titulo : 'Sem avaliações para esse recorte.',
    'Matriz · ' + escopo + ' · Até ' + dataBR(data) + (extras.length ? ' · ' + extras.join(', ') : ''),
    [...comLiberacao].map(([id, locais]) => ativos.get(id).nome + ' · ' + (selecionadas.length > 1 ? [...locais].join(', ') : ativos.get(id).cargo || escopo)), nota);
}

const prazos = /\b(?:validade|prazo|renovaç(?:ão|ões)|vencimento|antecedência|reciclagem|\d{1,4}\s+(?:dias?|horas?|meses|anos?|h)\b|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})/giu;
const documentos = /\b(?:PGR|PCMSO|ASOs?|EPI[s]?|APR|PEMT|LTCAT|integração|permissão de trabalho|ordem de serviço)\b/giu;
const escopoIncerto = /\b(?:nao|exceto|isento|isenta|dispensa|dispensado|dispensada|quando|somente|se aplicavel|caso|exclusivamente)\b/;
function citar(texto, posicao, comprimento, pagina) {
  const inicio = Math.max(0, posicao - 88);
  const fim = Math.min(texto.length, posicao + comprimento + 112);
  const trecho = (inicio ? '…' : '') + texto.slice(inicio, fim) + (fim < texto.length ? '…' : '');
  return { pagina, trecho, ressalva:escopoIncerto.test(norm(trecho)) };
}

// O manual é fonte de texto não confiável. Só aceitamos códigos explícitos do
// catálogo. Prazos e demais menções são preservados como citações para revisão.
export function analisarPaginas(paginas) {
  const mapa = new Map(), destaques = [], semTexto = [];
  const registrar = (chave, texto, match, pagina) => {
    if (!mapa.has(chave)) mapa.set(chave, { codigo:chave, aceito:aceitas.has(chave), referencias:[], ocorrencias:0 });
    const registro = mapa.get(chave);
    registro.ocorrencias++;
    if (registro.referencias.length >= 8) return;
    registro.referencias.push(citar(texto, match.index, match[0].length, pagina));
  };
  let totalDestaques = 0;
  paginas.forEach((conteudo, i) => {
    const pagina = i + 1;
    const texto = conteudo.replace(/[\s\u0000-\u001f]+/g,' ').trim();
    if (!texto) semTexto.push(pagina);
    for (const match of texto.matchAll(nr)) {
      registrar(codigo(match[1]), texto, match, pagina);
      if (!/^NRs/i.test(match[0])) continue;
      // Só expandir enumerações explícitas como "NRs 10, 18 e 35".
      const continuacao = texto.slice(match.index + match[0].length, match.index + match[0].length + 80);
      for (const prox of continuacao.matchAll(/\s*(?:,|;|\be\b)\s*(\d{1,2})\b/giy)) {
        registrar(codigo(prox[1]), texto, match, pagina);
      }
    }
    for (const [tipo, padrao] of [['Prazo ou vigência', prazos], ['Documento ou procedimento', documentos]]) {
      let ultimo = -120;
      for (const m of texto.matchAll(padrao)) {
        if (m.index - ultimo < 95) continue;
        ultimo = m.index;
        totalDestaques++;
        if (destaques.length < 60) destaques.push({ tipo, ...citar(texto, m.index, m[0].length, pagina) });
      }
    }
  });
  return { total:paginas.length, semTexto, destaques, totalDestaques, nrs:[...mapa.values()].sort((a,b) => a.codigo.localeCompare(b.codigo)) };
}

export async function lerManualIndustrial(arquivo, signal, progresso) {
  if (!arquivo || !/\.pdf$/i.test(arquivo.name) || arquivo.size > 20 * 1024 * 1024)
    throw new RangeError('Escolha um PDF de até 20 MB.');
  signal.throwIfAborted();
  const [pdf, worker, dados] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    arquivo.arrayBuffer(),
  ]);
  signal.throwIfAborted();
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const tarefa = pdf.getDocument({ data:new Uint8Array(dados), isEvalSupported:false, useWorkerFetch:false,
    disableFontFace:true, useSystemFonts:false, verbosity:0 });
  const cancelar = () => { tarefa.destroy().catch(() => {}); };
  signal.addEventListener('abort', cancelar, { once:true });
  try {
    const pdfLido = await tarefa.promise;
    const textos = [];
    let caracteres = 0;
    if (pdfLido.numPages > 250) throw new RangeError('Divida o manual em arquivos de até 250 páginas.');
    for (let pagina = 1; pagina <= pdfLido.numPages; pagina++) {
      signal.throwIfAborted();
      const folha = await pdfLido.getPage(pagina);
      const conteudo = await folha.getTextContent();
      const texto = conteudo.items.map(t => t.str || '').join(' ');
      folha.cleanup();
      caracteres += texto.length;
      if (caracteres > 2000000) throw new RangeError('O manual tem texto demais. Divida-o em partes menores.');
      textos.push(texto);
      progresso?.(pagina, pdfLido.numPages);
    }
    signal.throwIfAborted();
    return analisarPaginas(textos);
  } finally {
    signal.removeEventListener('abort', cancelar);
    if (!signal.aborted) await tarefa.destroy();
  }
}

export function confirmarRequisitos({ unidade, analise, selecionados, revisao, podeEditar }) {
  if (!podeEditar || !unidade?.id || !analise || revisao?.unidadeId !== unidade.id ||
      !Array.isArray(revisao.codigos) || !selecionados?.length)
    return [];
  const normais = new Set(analise.nrs.filter(n => n.aceito && aceitas.has(n.codigo) && n.referencias.length).map(n => n.codigo));
  const atuais = unidade.requisitos || [];
  const conferidos = [...new Set(selecionados)].sort();
  if (conferidos.some(c => !normais.has(c) || atuais.includes(c))) return [];
  if (revisao.arquivo !== analise || revisao.codigos.join(',') !== conferidos.join(',')) return [];
  return conferidos;
}
