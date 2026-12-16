import test from 'node:test';
import assert from 'node:assert/strict';
import { resumirDocumentosLicitacoes } from '../src/lib/calc/documentos-licitacoes.js';
import {
  alertaPrazo, arquivoDrive, CATEGORIAS_KIT, FILTROS_KIT, painelDocumentos, situacaoAcervo,
} from '../src/lib/painel-documentos-licitacoes.mjs';

const hoje = '2026-12-01';
const base = {
  id: 'doc', nome: 'CND Federal', titularTipo: 'empresa', tipo: 'documento', usoLicitacoes: true,
  emissao: '2026-10-01', validade: '2027-01-01', estado: 'ativo', temArquivo: true,
};
const linha = (campos, pessoas) => painelDocumentos([{ ...base, ...campos }], hoje, pessoas).find(i => i.documento);

test('alertas distinguem vencido, hoje, amanhã e os limites inclusivos de 7, 15 e 30 dias', () => {
  const limites = [
    [-1, 'Vencido'], [0, 'Hoje'], [1, 'Amanhã'], [2, 'Até 7 dias'], [7, 'Até 7 dias'],
    [8, 'Até 15 dias'], [15, 'Até 15 dias'], [16, 'Até 30 dias'], [30, 'Até 30 dias'],
    [31, null], [null, null], [undefined, null], [NaN, null], [Infinity, null],
  ];
  for (const [dias, esperado] of limites) assert.equal(alertaPrazo(dias), esperado, String(dias));
});

test('o limite visual do painel é de 30 dias mesmo com outro prazo de alerta no cadastro', () => {
  for (const [validade, status, alerta] of [
    ['2026-11-30', 'vencido', 'Vencido'], [hoje, 'atencao', 'Hoje'],
    ['2026-12-02', 'atencao', 'Amanhã'], ['2026-12-31', 'atencao', 'Até 30 dias'],
    ['2027-01-01', 'regular', null],
  ]) {
    const item = linha({ validade, alertaDias: 2 });
    assert.deepEqual([item.statusKit, item.alerta], [status, alerta], validade);
    assert.equal(FILTROS_KIT[status](item), true);
  }
  const semPrazo = linha({ validade: '', semVencimento: true });
  assert.equal(semPrazo.statusKit, 'semPrazo');
  assert.equal(semPrazo.alerta, null);
  assert.equal(FILTROS_KIT.regular(semPrazo), true);
  assert.equal(FILTROS_KIT.atencao(semPrazo), false);
});

test('datas incompletas, futuras, inválidas ou incompatíveis não ficam em dia', () => {
  for (const campos of [
    { emissao: '' }, { validade: '' }, { emissao: '2026-02-29' }, { validade: '2026-11-31' },
    { emissao: '2026-12-02' }, { semVencimento: true }, { validade: hoje, emissao: '2026-12-02' },
    { emissao: hoje, validade: '2026-11-30' },
  ]) {
    const item = linha(campos);
    assert.equal(item.statusKit, 'pendente', JSON.stringify(campos));
    assert.equal(item.rotulo, 'Conferir datas');
    assert.equal(FILTROS_KIT.regular(item), false);
  }
});

test('pendências de renovação, arquivo parcial e assinatura prevalecem sobre prazo futuro', () => {
  for (const [campos, rotulo] of [
    [{ estado: 'renovacao' }, 'Em renovação'], [{ observacao: 'Aguardando assinatura da diretoria' }, 'Falta assinatura'],
    [{ observacao: 'Para assinatura' }, 'Falta assinatura'], [{ observacao: 'Falta assinatura do responsável' }, 'Falta assinatura'],
    [{ observacao: 'Parcial, falta a segunda folha' }, 'Incompleto'], [{ observacao: 'Não arquivado no kit' }, 'Pendente'],
    [{ observacao: 'Irregular até atualização' }, 'Pendente'], [{ observacao: 'Pendente de análise' }, 'Pendente'],
  ]) {
    const item = linha(campos);
    assert.deepEqual([item.statusKit, item.rotulo], ['pendente', rotulo]);
  }
});

test('os filtros por prazo, pendência e falta de arquivo não se anulam', () => {
  const vencido = linha({ temArquivo: false, validade: '2026-11-30' });
  const semArquivo = linha({ temArquivo: false, validade: '2026-12-31' });
  const pendente = linha({ temArquivo: false, validade: hoje, observacao: 'Pendente' });
  const itens = [vencido, semArquivo, pendente, linha({})];
  assert.equal(semArquivo.statusKit, 'semArquivo');
  assert.deepEqual(itens.filter(FILTROS_KIT.todos), itens);
  assert.deepEqual(itens.filter(FILTROS_KIT.semArquivo), [vencido, semArquivo, pendente]);
  assert.deepEqual(itens.filter(FILTROS_KIT.atencao), [semArquivo, pendente]);
  assert.deepEqual(itens.filter(FILTROS_KIT.vencido), [vencido]);
  assert.deepEqual(itens.filter(FILTROS_KIT.pendente), [pendente]);
  assert.deepEqual(itens.filter(FILTROS_KIT.regular), [itens[3]]);
});

test('somente um anexo ou link de arquivo Drive reconhecido conta como arquivo', () => {
  const id = 'arquivo_ficticio-123';
  for (const url of ['https://drive.google.com/file/d/' + id, 'https://drive.google.com/file/d/' + id + '/view?usp=sharing']) {
    const item = linha({ linkOficial: url, temArquivo: false });
    assert.equal(arquivoDrive(url), id);
    assert.deepEqual([item.driveId, item.temArquivo, item.statusKit], [id, true, 'regular']);
  }
  for (const url of [
    '', 'javascript:alert(1)', 'http://drive.google.com/file/d/exemplo',
    'https://drive.google.com/drive/folders/exemplo', 'https://drive.google.com/open?id=exemplo',
    'https://docs.google.com/document/d/exemplo/edit', 'https://consulta.example.org/file/d/exemplo',
    'https://drive.google.com.example.org/file/d/exemplo', 'https://user@drive.google.com/file/d/exemplo',
    'https://drive.google.com/file/d/exemplo.pdf/view',
  ]) {
    assert.equal(arquivoDrive(url), '', url);
    const item = linha({ linkOficial: url, temArquivo: false });
    assert.deepEqual([item.temArquivo, item.statusKit], [false, 'semArquivo'], url);
  }
  assert.equal(linha({ linkOficial: 'https://consulta.example.org/' }).temArquivo, true);
});

test('catálogo por tipo inclui novas NRs, documentos da empresa e atestados sem duplicar a conta', () => {
  const itens = painelDocumentos([], hoje);
  const categorias = new Map(itens.map(i => [i.id, i.categoria]));
  assert.deepEqual(Object.values(CATEGORIAS_KIT), [
    'Todos', 'Certidões e CNDs', 'Segurança do Trabalho', 'Atestados e Declarações', 'Documentos da Empresa',
  ]);
  assert.equal(categorias.size, itens.length);
  assert.equal(categorias.has('dados-bancarios'), false);
  assert.ok(itens.every(i => !i.documento && FILTROS_KIT.semArquivo(i)));
  for (const [categoria, ids] of Object.entries({
    certidoes: ['cnd-federal', 'cnd-estadual', 'cnd-municipal', 'crf-fgts', 'cndt', 'falencia'],
    seguranca: ['ltcat', 'ficha-epi', 'nr-06', 'nr-10', 'nr-12', 'nr-18', 'nr-33', 'nr-35'],
    atestados: ['atestado-empominas', 'declaracoes', 'fornecimento', 'documentos-edital'],
    empresa: ['alvara', 'contrato-social', 'balanco-dre', 'procuracoes'],
  })) {
    for (const id of ids) assert.equal(categorias.get(id), categoria, id);
  }
});

test('um local no nome não transforma alvará ou certidão em atestado da prefeitura', () => {
  for (const [nome, id] of [
    ['Alvará de funcionamento de Montes Claros', 'alvara'], ['CND Federal Empresa Montes Claros', 'cnd-federal'],
    ['CRF FGTS Prefeitura Montes Claros', 'crf-fgts'],
    ['Atestado da Prefeitura de Montes Claros', 'atestado-montes-claros'],
  ]) assert.equal(linha({ nome }).id, id, nome);
});

test('vínculo explícito vence a semelhança de nome e arquivos extras continuam visíveis uma única vez', () => {
  const documentos = [
    { ...base, id: 'a' }, { ...base, id: 'b', kitItemId: 'cnd-federal', nome: 'Regularidade União' },
    { ...base, id: 'c', nome: 'Formação NR-20' }, { ...base, id: 'd', nome: 'Atestado do contratante' },
    { ...base, id: 'e', nome: 'Licença urbanística' },
  ];
  const itens = painelDocumentos(documentos, hoje).filter(i => i.documento);
  assert.equal(itens.length, documentos.length);
  assert.equal(itens.find(i => i.id === 'cnd-federal').documento.id, 'b');
  assert.equal(itens.find(i => i.id === 'nr-20').documento.id, 'c');
  assert.deepEqual(Object.fromEntries(itens.filter(i => i.extra).map(i => [i.documento.id, i.categoria])), {
    a: 'certidoes', d: 'atestados', e: 'empresa',
  });
});

test('busca normaliza acentos e usa nome do responsável, aliases e metadados do acervo', () => {
  const item = linha({ kitItemId: 'cnd-federal', nome: 'Regularidade fiscal', responsavelId: 'resp', responsavel: 'Antigo',
    orgaoEmissor: 'União', titularNome: 'Empresa Água', observacao: 'Referência anual' }, [{ id: 'resp', nome: 'Célia' }]);
  assert.equal(item.nomeResponsavel, 'Célia');
  for (const termo of ['celia', 'cnd federal', 'pgfn', 'uniao', 'agua', 'referencia', 'em dia', 'certidoes']) {
    assert.ok(item.termo.includes(termo), termo);
  }
});

test('exclui dados pessoais, incêndio, itens fora de licitações e registros cancelados ou encerrados', () => {
  const excluidos = [
    { titularTipo: 'pessoa' }, { origem: 'incendio' }, { tipo: 'garantia' }, { tipo: 'seguro' },
    { usoLicitacoes: false }, { estado: 'cancelado' }, { estado: 'encerrado' },
  ].map((campos, i) => ({ ...base, ...campos, id: 'd' + i }));
  const itens = painelDocumentos(excluidos, hoje);
  assert.ok(itens.every(i => !i.documento));
  assert.ok(linha({ usoLicitacoes: undefined, kitItemId: 'cnd-federal' }));
});

test('acervo e painel concordam sobre pasta externa, pendência e arquivo individual', () => {
  const pasta = { ...base, linkOficial: 'https://drive.google.com/drive/folders/exemplo', temArquivo: false };
  assert.equal(situacaoAcervo(pasta, hoje).grupo, 'conferir');
  assert.equal(situacaoAcervo({ ...pasta, linkOficial: 'https://drive.google.com/file/d/teste/view' }, hoje).grupo, 'ok');
  assert.equal(situacaoAcervo({ ...base, observacao: 'Para assinatura' }, hoje).grupo, 'conferir');
  assert.equal(situacaoAcervo({ ...base, estado: 'cancelado' }, hoje).grupo, 'encerrado');
  assert.equal(linha({ emissao: hoje, validade: '2026-11-02' }).alerta, null);
});

test('SST mantém PGR, PCMSO e ASO em linhas únicas e identifica cinco prioridades e seis alertas', () => {
  const docs = ['Programa de Gerenciamento de Riscos', 'Programa de Controle Médico de Saúde Ocupacional',
    'Relação de ASOs', 'NR06', 'Trabalho em altura'].map((nome, id) => ({ ...base, id: String(id), nome }));
  const itens = painelDocumentos(docs, hoje);
  const principais = itens.filter(i => i.prioridade);
  assert.deepEqual(principais.map(i => i.id).sort(), ['aso', 'nr-06', 'nr-35', 'pcmso', 'pgr']);
  assert.ok(principais.every(i => docs.includes(i.documento) && i.categoria === 'seguranca' && !i.servico));
  assert.ok(principais.find(i => i.id === 'pgr').termo.includes('nr-01'));
  assert.equal(principais.filter(i => i.termo.includes('nr-07')).length, 2);
  const alertas = itens.filter(i => i.servico);
  assert.deepEqual(alertas.map(i => i.id).sort(), ['nr-10', 'nr-11', 'nr-12', 'nr-18', 'nr-20', 'nr-33']);
  assert.ok(alertas.every(i => !i.documento && i.categoria === 'seguranca'));
});

test('alertas do acervo preservam os anexos e as datas sem inflar pendências gerais', () => {
  const docs = ['NR10', 'NR_11', 'NR 12', 'Certificado NR-18', 'Declaração NR-20', 'NR‑33', 'NR-10'].map((nome, id) =>
    ({ ...base, id: String(id), nome, validade: '2026-11-15' }));
  docs.push({ ...base, id: 'zz', kitItemId: 'nr-10', nome: 'Registro específico' });
  const antes = structuredClone(docs);
  const itens = painelDocumentos(docs, hoje).filter(i => i.documento);
  assert.equal(itens.length, docs.length);
  assert.ok(itens.every(i => i.servico && i.temArquivo && i.categoria === 'seguranca'));
  assert.equal(itens.find(i => i.id === 'nr-10').documento.id, 'zz');
  assert.equal(itens.filter(i => i.alerta === 'Vencido').length, 7);
  const { contagens } = resumirDocumentosLicitacoes(docs, hoje, situacaoAcervo);
  assert.equal(contagens.servico, 8);
  assert.equal(contagens.vencido, 0);
  assert.equal(situacaoAcervo({ ...docs[0], estado: 'cancelado' }, hoje).grupo, 'encerrado');
  assert.deepEqual(docs, antes);
});

test('referências ambíguas ou indiretas não dispensam documento prioritário', () => {
  for (const campos of [
    { nome: 'NR-100' }, { nome: 'NR-10 e NR-35' }, { nome: 'PGR e NR-10' },
    { nome: 'NR-10', kitItemId: 'pgr' }, { observacao: 'Consultar NR-12' },
  ]) {
    assert.equal(linha(campos).servico, undefined);
    assert.notEqual(situacaoAcervo({ ...base, ...campos }, hoje).grupo, 'servico');
  }
});
