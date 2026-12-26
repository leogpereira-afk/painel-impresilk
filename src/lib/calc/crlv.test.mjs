import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arquivoMultasNoDrive, indicadoresCRLV, situacaoCRLV } from './crlv.js';
import { hojeBrasilia } from './documentos-licitacoes.js';

const hoje = '2026-12-17';
const ficha = { id: 'ficha-teste', tipo: 'veiculo', nome: 'Veículo 2026', especificacao: { placa: 'exe-1a23', ano: '2026' } };
const crlv = {
  id: 'documento-teste', tipo: 'documento', categoria: 'CRLV / licenciamento', estado: 'ativo',
  ativoIds: [ficha.id], identificacao: 'EXE1A23', nome: '🟢 EXE1A23 · Veículo de teste · CRLV 2026',
  observacao: 'Consulta de 17/12/2026. CRLV 2026 conferido na Senatran.\nControle da frota — https://example.org/controle',
  linkOficial: 'https://drive.google.com/file/d/crlv-ficticio/view?usp=drivesdk',
};
const linkMultas = 'https://drive.google.com/file/d/multas-ficticias/view?usp=drivesdk';
const pendente = {
  ...crlv, nome: '🔴 EXE1A23 · Moto · CRLV 2025 · Multas pendentes',
  observacao: `Consulta de 17/12/2026. Licenciamento 2026 pendente. 1 multa exigível de R$ 100,00. IPVA e taxa pagos.\nMultas por placa no Drive — ${linkMultas}\nControle da frota — https://example.org/controle`,
};

test('CRLV atual exige confirmação da consulta e arquivo na mesma ficha, independentemente do emoji', () => {
  const anterior = { ...crlv, id: 'anterior', estado: 'encerrado' };
  const ipva = { ...crlv, id: 'ipva', categoria: 'IPVA', pagamentoSituacao: 'pendente' };
  const esperado = { nivel: 'conferido', ano: '2026', documentoId: crlv.id, motivo: 'Senatran · 17/12/2026' };
  assert.deepEqual(situacaoCRLV(ficha, [anterior, ipva, crlv], hoje), esperado);
  assert.deepEqual(situacaoCRLV(ficha, [{ ...crlv, nome: 'CRLV-e 2026', linkOficial: '', temArquivo: true,
    observacao: 'Consulta em 17/12/2026: CRLV-e 2026 verificado na SENATRAN' }], hoje), esperado);
});

test('pendência informa último CRLV e motivo, sem transformar IPVA ou taxa pagos em licenciamento', () => {
  for (const ano of ['2025', '2022']) {
    const item = { ...pendente, nome: pendente.nome.replace('2025', ano), pagamentoSituacao: 'pago' };
    assert.deepEqual(situacaoCRLV(ficha, [item], hoje), {
      nivel: 'pendente', ano, documentoId: crlv.id, motivo: 'Licenciamento 2026 · Multas pendentes',
    });
  }
  const semMultas = { ...pendente, nome: 'CRLV 2025', observacao: 'Consulta de 17/12/2026. Licenciamento 2026 pendente.' };
  assert.doesNotMatch(situacaoCRLV(ficha, [semMultas], hoje).motivo, /multa/i);
});

test('placa isolada, nome, cadastro sem ficha e vínculos ambíguos não associam documentos nem geram links', () => {
  for (const alteracao of [
    { ativoIds: [] }, { ativoIds: ['outra'] }, { ativoIds: [ficha.id, 'outra'] },
    { identificacao: '' }, { identificacao: 'EXE1B23' }, { categoria: 'IPVA' }, { tipo: 'seguro' },
    { estado: 'cancelado' }, { estado: 'encerrado' },
  ]) {
    const resultado = situacaoCRLV(ficha, [{ ...crlv, ...alteracao }], hoje);
    assert.equal(resultado.nivel, 'conferir');
    assert.equal(resultado.documentoId, undefined);
  }
  for (const alteracao of [{ somenteBem: true }, { disponivel: false }, { vinculo: 'conflito' }, { especificacao: {} }]) {
    assert.equal(situacaoCRLV({ ...ficha, ...alteracao }, [crlv], hoje).documentoId, undefined);
  }
  assert.equal(situacaoCRLV(ficha, [crlv, { ...pendente, id: 'outro' }], hoje).documentoId, undefined);
});

test('dados insuficientes ou conflitantes não liberam o indicador', () => {
  for (const alteracao of [
    { observacao: 'CRLV 2026' }, { observacao: '' }, { observacao: 'Consulta de 18/12/2026. CRLV 2026 conferido na Senatran.' },
    { observacao: 'Consulta de 17/12/2026. CRLV 2026 não conferido na Senatran.' },
    { observacao: 'Consulta de 17/12/2026. CRLV 2026 conferido na Senatran. Licenciamento 2026 pendente.' },
    { observacao: crlv.observacao + '\nLicenciamento 2026 pendente.' },
    { nome: '🟢 Veículo 2026' }, { nome: 'CRLV 2025' }, { nome: 'CRLV 2026 · CRLV 2025' }, { nome: 'CRLV 2027' },
    { estado: 'renovacao' }, { validade: '2026-12-01' }, { emissao: '2027-01-31' },
    { linkOficial: '' }, { linkOficial: 'https://drive.google.com.evil.example/file/d/falso/view' },
    { linkOficial: 'https://drive.google.com/drive/folders/ficticio' },
  ]) assert.equal(situacaoCRLV(ficha, [{ ...crlv, ...alteracao }], hoje).nivel, 'conferir', JSON.stringify(alteracao));
});

test('a virada do ano usa o horário de Brasília, sem presumir a situação do próximo exercício', () => {
  const antes = hojeBrasilia(new Date('2027-01-01T02:59:59Z'));
  const depois = hojeBrasilia(new Date('2027-01-01T03:00:00Z'));
  assert.equal(situacaoCRLV(ficha, [crlv], antes).nivel, 'conferido');
  assert.equal(situacaoCRLV(ficha, [crlv], depois).nivel, 'conferir');
  assert.equal(situacaoCRLV(ficha, [pendente], depois).nivel, 'conferir');
});

test('projeção de Patrimônio cruza somente fichas confirmadas e descarta dados estranhos ao indicador', () => {
  const itens = [{ ...pendente, titularNome: 'Titular privado' }];
  const dados = { itens, bens: [ficha] };
  const saida = indicadoresCRLV([ficha, { id: 'm', tipo: 'maquina' }], dados, hoje);
  assert.equal(saida.size, 1);
  assert.equal(saida.get(ficha.id).nivel, 'pendente');
  assert.doesNotMatch(JSON.stringify([...saida]), /Titular|https|R\$|EXE/);
  for (const bens of [[], [ficha, ficha], [{ ...ficha, especificacao: { placa: 'EXE0Z99' } }]]) {
    const resultado = indicadoresCRLV([ficha], { itens, bens }, hoje).get(ficha.id);
    assert.equal(resultado.nivel, 'conferir');
    assert.equal(resultado.documentoId, undefined);
  }
  assert.throws(() => indicadoresCRLV([ficha], { itens }, hoje), /incompleta/);
});

test('exibe atalho só para o arquivo de multas por placa no Drive informado no próprio CRLV', () => {
  assert.equal(arquivoMultasNoDrive(pendente), linkMultas);
  assert.equal(arquivoMultasNoDrive(crlv), '');
  assert.equal(arquivoMultasNoDrive({ ...pendente, categoria: 'IPVA' }), '');
  for (const url of ['javascript:alert(1)', 'https://drive.google.com.fake.example/file/d/a/view', 'https://example.org/controle']) {
    assert.equal(arquivoMultasNoDrive({ ...pendente, observacao: pendente.observacao.replace(linkMultas, url) }), '');
  }
});

test('a conferência física acompanha o CRLV sem expor texto livre nem esconder a pendência', () => {
  for (const original of [crlv, pendente]) {
    const observacao = original.observacao + '\nConferir placa e chassi antes da viagem. Detalhes internos da ficha.';
    const aviso = situacaoCRLV(ficha, [{ ...original, observacao }], hoje);
    assert.equal(aviso.conferirIdentificacao, true);
    assert.equal(aviso.nivel, original === crlv ? 'conferido' : 'pendente');
    assert.doesNotMatch(JSON.stringify(aviso), /Detalhes internos/);
    assert.ok(!situacaoCRLV(ficha, [original], hoje).conferirIdentificacao);
  }
});

test('CRLV conferido no Portal MG exibe origem e data nas duas telas e preserva o alerta físico', () => {
  for (const [data, ano, referencia] of [['18/12/2026', '2026', '2026-12-18'], ['05/02/2027', '2027', '2027-02-06']]) {
    const item = { ...crlv, nome: `CRLV ${ano}`,
      observacao: `Consulta de ${data}. CRLV ${ano} conferido no Portal MG.\nConferir placa e chassi antes da viagem.` };
    const esperado = { nivel: 'conferido', ano, documentoId: crlv.id, motivo: `Portal MG · ${data}`, conferirIdentificacao: true };
    assert.deepEqual(situacaoCRLV(ficha, [item], referencia), esperado);
    assert.deepEqual(indicadoresCRLV([ficha], { itens: [item], bens: [ficha] }, referencia).get(ficha.id), esperado);
  }
});

test('Portal MG exige a redação confirmada, data, exercício, vínculo, placa e arquivo válidos', () => {
  const observacao = 'Consulta de 18/12/2026. CRLV 2026 conferido no Portal MG.';
  for (const alteracao of [
    { observacao: observacao.replace('conferido', 'não conferido') },
    { observacao: observacao.replace('conferido', 'verificado') },
    { observacao: observacao.replace('Portal MG', 'Portal MG auxiliar') },
    { observacao: observacao.replace('Consulta de', 'Consulta em') },
    { observacao: observacao.replace('CRLV 2026', 'CRLV 2025') },
    { observacao: observacao.replace('18/12', '19/12') },
    { observacao: observacao + '\nLicenciamento 2026 pendente.' },
    { ativoIds: ['outra-ficha'] }, { identificacao: 'EXE1B23' }, { linkOficial: '' }, { estado: 'cancelado' },
  ]) {
    const sinal = situacaoCRLV(ficha, [{ ...crlv, observacao, ...alteracao }], '2026-12-18');
    assert.equal(sinal.nivel, 'conferir', JSON.stringify(alteracao));
    assert.doesNotMatch(sinal.motivo, /Portal MG/);
  }
});

test('documento apresentado registra a origem real e mantém as exigências de arquivo, data e vínculo', () => {
  const observacao = 'Consulta de 17/12/2026. CRLV 2026 conferido no documento apresentado.';
  const item = { ...crlv, observacao };
  const esperado = { nivel: 'conferido', ano: '2026', documentoId: crlv.id, motivo: 'Documento apresentado · 17/12/2026' };
  assert.deepEqual(situacaoCRLV(ficha, [item], hoje), esperado);
  assert.deepEqual(indicadoresCRLV([ficha], { itens: [item], bens: [ficha] }, hoje).get(ficha.id), esperado);
  for (const alteracao of [
    { observacao: observacao.replace('conferido', 'não conferido') },
    { observacao: observacao.replace('17/12', '18/12') },
    { observacao: observacao + '\nLicenciamento 2026 pendente.' },
    { ativoIds: ['outra-ficha'] }, { identificacao: 'EXE1B23' }, { linkOficial: '' }, { estado: 'cancelado' },
  ]) assert.equal(situacaoCRLV(ficha, [{ ...item, ...alteracao }], hoje).nivel, 'conferir');
});
