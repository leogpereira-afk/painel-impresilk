import test from 'node:test';
import assert from 'node:assert/strict';
import { projetarDesenvolvimento } from '../supabase/functions/_shared/consultoria-acesso.mjs';
import { CRITERIOS, PESOS_PADRAO } from '../supabase/functions/_shared/consultoria-desenvolvimento.mjs';
import { indicadoresConsultoria } from '../src/lib/calc/consultoria-indicadores.js';
import {
  escopoRelatorios, gerarPdfConsultoria, TITULOS,
} from '../src/components/processos/desenvolvimento/pdfConsultoria.js';

const agora = new Date('2026-09-30T02:01:00Z');
const alias = '6c9614b8-be09-4bc6-ba3f-789007e2e612';
const notas = valor => Object.fromEntries(Object.keys(CRITERIOS).map(c => [c, valor]));
const gestor = { pesos: PESOS_PADRAO, origem: 'gestor', autor: 'Gestão', rhId: 'teste-a', em: '2026-09-09T12:00:00Z' };
const consultor = { pesos: PESOS_PADRAO, origem: 'consultor', autor: 'Consultor', consultorId: 'c1', rhId: 'teste-a', em: '2026-08-09T12:00:00Z' };
const convite = { externo: true, consultorId: 'c1', nivel: 'colaborador' };
const ferramenta = {
  ...consultor, titulo: 'Diário', disponivelEm: '2026-09-28T12:00:00Z', prazo: 1, prazoRetorno: 1,
  unidade: 'dias', respostaEm: '2026-09-28T14:00:00Z', link: 'https://example.invalid/privado',
};
function exemplo() {
  return {
    tipo: 'consultoria', titulo: 'Formação (exemplo)', situacao: 'execucao', prazo: '2026-10-20',
    envolvidos: [{ rhId: 'teste-a', nome: 'Pessoa A' }, { rhId: 'teste-b', nome: 'Pessoa B' }],
    consultores: [{ id: 'c1', nome: 'Consultor' }], registros: [], etapas: [],
    desenvolvimento: {
      compartilhados: ['teste-a'], aliases: [{ rhId: 'teste-a', id: alias }],
      financeiro: { investimento: 300, beneficio: 360, evidencia: 'Documento financeiro' },
      avaliacoes: [
        { ...consultor, notas: notas(0), feedback: 'Retorno externo' },
        { ...gestor, notas: notas(78), evidencia: 'Evidência interna', feedback: 'Retorno reservado' },
        { ...gestor, rhId: 'teste-b', notas: { prazos: 0 }, evidencia: 'Evidência B' },
      ],
      ferramentas: [ferramenta, { ...ferramenta, consultorId: 'c2', titulo: 'Outra consultoria' },
        { ...ferramenta, rhId: 'teste-b', titulo: 'Atividade B' }],
      pdis: [{ ...gestor, meta: 'Meta pessoal', situacao: 'andamento' }],
    },
  };
}
function projetar(s = { rhId: 'teste-a' }, gerir = true) {
  const r = exemplo();
  return {
    tipo: r.tipo, titulo: r.titulo, envolvidos: r.envolvidos, etapas: [], registros: [],
    ...(s.externo ? { convidado: { nivel: s.nivel } } : {}),
    ...projetarDesenvolvimento(r, s, gerir),
  };
}
function pdf(item, tipo, rhId = 'teste-a', extras = {}) {
  const bytes = gerarPdfConsultoria({ item, tipo, rhId, agora, ...extras });
  assert.ok(bytes instanceof Uint8Array);
  const arquivo = Buffer.from(bytes).toString('latin1');
  assert.match(arquivo, /^%PDF-1\.4/);
  const offset = Number(arquivo.match(/startxref\n(\d+)\n%%EOF$/)?.[1]);
  assert.equal(arquivo.slice(offset, offset + 4), 'xref');
  assert.match(arquivo, /\/MediaBox \[0 0 595 842\]/);
  assert.match(arquivo, /Emitido em 29\/09\/2026 às 23:01/);
  assert.ok(arquivo.includes(TITULOS[tipo]));
  assert.doesNotMatch(arquivo, /NaN|undefined|null|https:|teste-a|teste-b/);
  return arquivo;
}

test('os sete recortes geram documentos reais, com gráfico, conteúdo textual e período de Brasília', () => {
  const item = projetar();
  const copia = structuredClone(item);
  const permitidos = escopoRelatorios(item, indicadoresConsultoria(item, agora)).tipos;
  assert.deepEqual(permitidos, ['executivo','individual','evolucao','comprometimento','ferramentas','servico','final']);
  const arquivos = Object.fromEntries(permitidos.map(tipo => [tipo, pdf(item, tipo)]));
  assert.match(arquivos.individual, /Evolução mensal/);
  assert.match(arquivos.individual, /\+78 pts/);
  assert.match(arquivos.individual, /Retorno reservado/);
  assert.match(arquivos.individual, /Meta pessoal/);
  assert.doesNotMatch(arquivos.individual, /Pessoa B|Documento financeiro/);
  assert.match(arquivos.executivo, /Documento financeiro/);
  assert.match(arquivos.executivo, /\(20%\)/);
  assert.match(arquivos.ferramentas, /28\/09\/26 09:00/);
  assert.match(arquivos.ferramentas, /\(2h\)/);
  assert.match(arquivos.servico, /Nenhuma avaliação do serviço/);
  assert.deepEqual(item, copia);
});

test('zero é nota válida e parcial não altera a média da equipe', () => {
  const item = projetar();
  const parcial = pdf(item, 'individual', 'teste-b');
  assert.match(parcial, /\(0\/100\)/);
  assert.match(parcial, /Resultado parcial/);
  assert.match(parcial, /\(15%\)/);
  const executivo = pdf(item, 'executivo');
  assert.match(executivo, /\(78\/100\)/);
  assert.match(executivo, /\(1 de 2\)/);
  assert.match(executivo, /Comprometimento · 1 de 2/);
  delete item.desenvolvimento;
  const semDados = pdf(item, 'individual');
  assert.match(semDados, /Ainda não há nota/);
  assert.doesNotMatch(semDados, /\(0\/100\)/);
  for (const tipo of Object.keys(TITULOS)) pdf(item, tipo);
});

test('participante exporta apenas o próprio recorte sem feedback da gestão nem foto', () => {
  const item = projetar({ rhId: 'teste-a' }, false);
  const dadosAntigos = indicadoresConsultoria(projetar(), agora);
  const individual = pdf(item, 'individual', 'teste-a', { indicadores: dadosAntigos, foto: new Uint8Array([1]) });
  assert.match(individual, /Meta pessoal/);
  assert.match(individual, /Evidência interna/);
  assert.doesNotMatch(individual, /Retorno reservado|Evidência B|Pessoa B|Documento financeiro| BI /);
  assert.doesNotMatch(pdf(item, 'ferramentas'), /Atividade B|Pessoa B/);
  assert.throws(() => pdf(item, 'individual', 'teste-b'), /autorizada/);
  assert.throws(() => pdf(item, 'executivo'), /acesso/);
});

test('consultor usa apenas o alias liberado e os próprios instrumentos', () => {
  const item = projetar(convite, false);
  assert.deepEqual(escopoRelatorios(item, indicadoresConsultoria(item, agora)).tipos, ['individual', 'ferramentas']);
  const pessoa = pdf(item, 'individual', alias, { foto: new Uint8Array([1]) });
  assert.match(pessoa, /Retorno externo/);
  assert.match(pessoa, /\(0\/100\)/);
  assert.doesNotMatch(pessoa, /Gestão|Documento financeiro|Evidência interna|Meta pessoal|Pessoa B| BI /);
  assert.ok(!pessoa.includes(alias));
  const ferramentas = pdf(item, 'ferramentas');
  assert.match(ferramentas, /Diário/);
  assert.doesNotMatch(ferramentas, /Outra consultoria|Atividade B|Pessoa B/);
  for (const tipo of ['executivo', 'servico', 'evolucao', 'final', 'comprometimento']) {
    assert.throws(() => pdf(item, tipo, alias), /acesso/);
  }
  assert.throws(() => pdf(item, 'individual', 'teste-a'), /autorizada/);
  assert.throws(() => pdf(projetar({ ...convite, nivel: 'leitura' }, false), 'individual', alias), /acesso/);
  assert.throws(() => pdf({ ...item, envolvidos: [] }, 'ferramentas'), /acesso/);
});

test('o relatório repete títulos e cabeçalhos ao paginar e escapa texto livre', () => {
  const item = projetar();
  item.desenvolvimento.ferramentas = Array.from({ length: 100 }, (_, i) => ({
    ...ferramenta, titulo: 'Oficina teste ' + i,
  }));
  const arquivo = pdf(item, 'ferramentas');
  const paginas = Number(arquivo.match(/\/Count (\d+)/)[1]);
  assert.ok(paginas > 1);
  assert.equal(arquivo.match(/Ferramenta e pessoa/g).length, paginas);
  assert.equal(arquivo.match(/Formação \\\(exemplo\\\)/g).length, paginas + 1);
  assert.match(arquivo, /Oficina teste 99/);
  assert.ok(arquivo.includes('(' + paginas + ' / ' + paginas + ')'));
});

test('devolutivas anteriores aparecem no histórico sem duplicar a quantidade de ferramentas', () => {
  const item = projetar();
  item.desenvolvimento.ferramentas = [{
    ...ferramenta, historico: [{ ...ferramenta, correcao: true, nota: 42, devolutivaEm: '2026-09-28T18:00:00Z' }],
    disponivelEm: '2026-09-28T18:00:00Z', respostaEm: null,
  }];
  const arquivo = pdf(item, 'ferramentas');
  assert.match(arquivo, /Tentativas anteriores/);
  assert.match(arquivo, /42\/100/);
  assert.match(arquivo, /\(0 de 1\)/);
  assert.doesNotMatch(arquivo, /Qualidade das entregas/);
});

test('a nota do consultor tem gráfico independente da nota do serviço', () => {
  const item = projetar();
  item.consultores = [{ id: 'c1', nome: 'Consultoria Exemplo' }];
  const registro = { em: '2026-09-09T10:00:00Z', comentario: 'Comentário do serviço' };
  item.desenvolvimento.servicos = [
    { ...registro, notas: { resultados: 91 } },
    { ...registro, consultorId: 'c1', notas: { clareza: 70 } },
  ];
  const arquivo = pdf(item, 'servico');
  assert.match(arquivo, /Última avaliação de cada consultor/);
  assert.match(arquivo, /Consultoria Exemplo/);
  assert.match(arquivo, /91\/100/);
  assert.match(arquivo, /70\/100/);
  const executivo = pdf(item, 'executivo');
  assert.match(executivo, /91\/100/);
  assert.doesNotMatch(executivo, /70\/100/);
});
