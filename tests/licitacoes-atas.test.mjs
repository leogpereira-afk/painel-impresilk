import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adicionarAditivo, atasDoRadar, conferirPdfAta, documentosParaAta, documentosVinculados, filtrarAtas,
  novaAta, novoItemAta, participacaoAta, registrarAta, reunirAtas, saldoAta, situacaoAta, validarAta,
} from '../src/lib/licitacoes-atas.mjs';
import { exemplosAtas } from '../src/review/atas-licitacoes.mjs';

const hoje = '2026-12-14';
const agora = hoje + 'T13:00:00Z';
const exemplos = exemplosAtas(hoje);
const [aberta, incerta, formada, minha, interesse, oculta] = exemplos;
const situacao = a => situacaoAta(a, hoje, agora);
const linhas = exemplos.map(ata => ({ ata, situacao: situacao(ata) }));
const id = linha => linha.ata.id;
const radar = {
  id: 'pesquisa', estado: 'disponivel', oportunidades: [
    { id: 'a', orgao: 'Fundação de teste', processo: 'SRP 1', produto: 'Placas', municipiosAbrangidos: ['Cidade A'], prazo: hoje + 'T18:00:00-03:00', oficialUrl: 'https://example.org/edital', item: '1' },
    { id: 'b', processo: '2', produto: 'Ata de registro de preços assinada', oficialUrl: 'javascript:alert(1)' },
    { id: 'c', processo: '3', produto: 'Banners sem registro informado' },
  ],
};

test('visões independentes de oportunidades, participações e histórico', () => {
  const total = visao => linhas.filter(l => l.situacao.visao === visao).length;
  assert.deepEqual(['oportunidades', 'minhas', 'historico'].map(total), [3, 2, 1]);
  assert.equal(linhas.filter(l => l.situacao.visao === 'minhas' && l.situacao.prova.confirmada).length, 1);
  assert.equal(situacao(aberta).status, 'Disputa aberta');
  assert.equal(situacao(incerta).status, 'Ingresso a confirmar');
  assert.equal(situacao(formada).status, 'Ata formada');
  assert.equal(situacao(minha).restante, 14);
  assert.equal(situacao(minha).alerta, minha.obrigacao);
  assert.equal(situacao(interesse).visao, 'minhas');
  assert.equal(situacao(oculta).status, 'Descartada');
  assert.equal(situacao({ ...oculta, arquivo: '' }).visao, 'oportunidades');
  assert.deepEqual(reunirAtas([], null, null), []);
  assert.deepEqual(filtrarAtas([], { cidade: 'A' }), []);
});

test('busca ignora acentos e combina município, tipo, pendências e produtos', () => {
  assert.deepEqual(filtrarAtas(linhas, { busca: 'sinalizacao', cidade: 'Montes Claros', status: 'disputa', atencao: true }).map(id), [aberta.id]);
  assert.deepEqual(filtrarAtas(linhas, { busca: 'ACM', cidade: 'Salinas', status: 'disputa' }), []);
  assert.deepEqual(filtrarAtas(linhas, { busca: 'fachada identificacao', status: 'fornecimento' }).map(id), [minha.id]);
});

test('não confirma participação sem prova do papel, do mesmo CNPJ e dos itens precisos', () => {
  const confirmar = campos => participacaoAta({ ...minha, ...campos }, hoje).confirmada;
  assert.ok(confirmar({}));
  assert.ok(confirmar({ etapa: 'reserva', cnpjProva: 'DE.MO0.000/0001-62' }));
  for (const campos of [
    { etapa: 'interesse' }, { etapa: 'proposta' }, { etapa: 'resultado' }, { etapa: 'oportunidade' },
    { cnpjProva: 'DEMO0000000155' }, { dataProva: '2027-01-01' }, { itensProva: '1, 2' }, { itensProva: '01, 020' },
    { conferido: false }, { itens: [] }, { url: '' }, { url: 'http://example.org' },
    { cnpj: '00000000000000', cnpjProva: '00000000000000' }, { inicio: '2026-02-30' }, { entidade: '' },
  ]) assert.equal(confirmar(campos), false);
  const parcial = participacaoAta({ ...minha, itensProva: '02' }, hoje);
  assert.deepEqual(parcial.confirmados.map(i => i.codigo), ['02']);
  assert.equal(parcial.confirmada, false);
});

test('saldo requer dados confiáveis, com zero explícito distinto de campo em branco', () => {
  const [item, incompleto] = minha.itens;
  assert.deepEqual(saldoAta(item, hoje, minha.inicio), { disponivel: 75, aEntregar: 5 });
  assert.equal(saldoAta(incompleto, hoje, minha.inicio), null);
  assert.deepEqual(saldoAta({ ...item, pedidos: '0', entregas: 0 }, hoje), { disponivel: 120, aEntregar: 0 });
  assert.deepEqual(saldoAta({ ...item, quantidade: 0.3, pedidos: 0.1, entregas: 0 }, hoje), { disponivel: 0.2, aEntregar: 0.1 });
  for (const campos of [{ pedidos: '' }, { entregas: '' }, { pedidos: -1 }, { conferencia: '' },
    { conferencia: '2026-12-15' }, { conferencia: '2025-01-01' }, { pedidos: 121 }, { entregas: 46 }]) {
    assert.equal(saldoAta({ ...item, ...campos }, hoje, minha.inicio), null);
  }
});

test('vencimentos inclusivos, com hora real ou data sem relógio, e histórico por encerramento', () => {
  assert.equal(situacao({ ...aberta, prazo: hoje + 'T09:59:59-03:00' }).visao, 'historico');
  assert.equal(situacao({ ...aberta, prazo: hoje }).visao, 'oportunidades');
  assert.equal(situacao({ ...aberta, prazo: '' }).status, 'Ingresso a confirmar');
  assert.equal(situacao({ ...aberta, prazo: '2026-02-30' }).data, '');
  assert.equal(situacao({ ...minha, fim: hoje }).restante, 0);
  assert.equal(situacao({ ...minha, fim: hoje }).visao, 'minhas');
  assert.equal(situacao({ ...minha, fim: '2026-12-13' }).status, 'Encerrada');
  assert.equal(situacao({ ...minha, arquivo: 'cancelada' }).status, 'Cancelada');
  assert.equal(situacao({ ...minha, fim: '2027-01-13' }).venceLogo, true);
  assert.equal(situacao({ ...minha, fim: '2027-01-14' }).venceLogo, false);
});

test('radar seleciona apenas indícios de SRP, liga por IDs, oculta os descartados e preserva decisões locais', () => {
  const [primeira, outra] = atasDoRadar(radar, [{ id: 'edital', origemPesquisa: { relatorioId: 'pesquisa', itemId: 'a' } }]);
  assert.equal(primeira.licitacaoId, 'edital');
  assert.equal(primeira.portal, 'example.org');
  assert.equal(primeira.municipio, 'Cidade A');
  assert.equal(primeira.condicao, 'incerta');
  assert.equal(outra.condicao, 'formada');
  assert.equal(outra.url, null);
  assert.deepEqual(atasDoRadar({ ...radar, estado: 'sem_relatorio' }), []);
  assert.deepEqual(reunirAtas([{ ...primeira, arquivo: 'oculta' }], radar).map(a => situacao(a).visao), ['historico', 'oportunidades']);
  const novaPesquisa = { ...radar, id: 'pesquisa-2' };
  assert.equal(reunirAtas([{ ...primeira, arquivo: 'oculta' }], novaPesquisa).length, 2);
  assert.equal(reunirAtas([{ ...primeira, itemRadar: '2' }], novaPesquisa).length, 3);
});

test('somente documentos de licitações do titular empresa acessível podem aparecer', () => {
  const empresa = { id: 'empresa', tipo: 'empresa' };
  const d = { id: 'aceito', titularId: empresa.id, tipo: 'documento', titularTipo: 'empresa', usoLicitacoes: true };
  const docs = [d, ...[{ titularId: 'outra' }, { usoLicitacoes: false }, { pessoalHistorico: true }, { origem: 'incendio' },
    { titularTipo: 'pessoa' }, { tipo: 'seguro' }, { _documentosRetirado: true }].map((p,i) => ({ ...d, id: i, ...p }))];
  assert.equal(documentosParaAta(null, [empresa], empresa.id), null);
  assert.equal(documentosParaAta(docs, null, empresa.id), null);
  assert.deepEqual(documentosParaAta(docs, [], empresa.id), []);
  const permitidos = documentosParaAta(docs, [empresa], empresa.id);
  assert.deepEqual(permitidos, [d]);
  assert.deepEqual(documentosVinculados({ documentosIds: ['aceito', 'privado'] }, permitidos), [d]);
});

test('PDF válido pode ser a única fonte, arquivo disfarçado, extensão incorreta ou excesso são recusados', async () => {
  const pdf = (dados, nome = 'exemplo.pdf', type = 'application/pdf') => new File([dados], nome, { type });
  const arquivo = await conferirPdfAta(pdf('%PDF-1.4'));
  const comPdf = { ...minha, pdf: arquivo, url: '' };
  assert.equal(validarAta(comPdf, [], hoje), comPdf);
  assert.equal(participacaoAta(comPdf, hoje).confirmada, true);
  for (const ruim of [pdf('<html>'), pdf('%PDF-', 'arquivo.pfx'), pdf('%PDF-', 'exemplo.pdf', 'text/html'),
    pdf(new Uint8Array(3 * 1024 * 1024 + 1))]) await assert.rejects(conferirPdfAta(ruim), /PDF/);
});

test('campos obrigatórios, duplicidades, documentos inválidos e quantidades incompatíveis são recusados', () => {
  assert.notEqual(novaAta().id, novaAta().id);
  assert.notEqual(novoItemAta().id, novoItemAta().id);
  assert.equal(validarAta(aberta, exemplos, hoje), aberta);
  for (const patch of [{ id: 'duplicada' }, { processo: ' ' }, { url: 'https://login:teste@example.org' },
    { url: '' }, { cnpj: 'invalido' }, { inicio: '2026-12-10', fim: '2026-12-01' }, { conferido: false },
    { itens: [minha.itens[0], minha.itens[0]] }, { itens: [{ ...minha.itens[0], pedidos: 200 }] }])
    assert.throws(() => validarAta({ ...aberta, ...patch }, exemplos, hoje));
});

test('aditivos preservam versões e datas anteriores com histórico imutável', () => {
  const inicial = registrarAta(minha, 'Revisão', hoje);
  const v1 = { numero: '1', data: hoje, url: 'https://example.org/1', fim: '2027-06-30' };
  const renovada = adicionarAditivo(inicial, v1, hoje);
  const final = adicionarAditivo(renovada, { ...v1, numero: '2', fim: '2027-12-31' }, hoje);
  assert.equal(minha.aditivos, undefined);
  assert.equal(inicial.historico.length, minha.historico.length + 1);
  assert.equal(final.historico.length, inicial.historico.length + 2);
  assert.deepEqual(final.aditivos.map(v => v.fimAnterior), [minha.fim, '2027-06-30']);
  assert.throws(() => adicionarAditivo(renovada, v1, hoje), /já foi registrado/);
  assert.throws(() => adicionarAditivo(renovada, { ...v1, numero: '2', fim: hoje }, hoje), /posterior/);
  assert.throws(() => adicionarAditivo(inicial, { ...v1, url: '' }, hoje), /comprovante/);
});
