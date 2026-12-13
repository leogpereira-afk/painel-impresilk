import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { buildSync } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { documentoPublico } from '../supabase/functions/_shared/documentos.mjs';
import {
  DATA_PESQUISA_PORTAIS, PLATAFORMAS_PAGAS, PORTAIS_RECOMENDADOS,
  classificarPortalOportunidade, oportunidadeForaDoRadar,
} from '../src/lib/licitacoes-portais.mjs';
import { IDS_ITENS_KIT } from '../supabase/functions/_shared/licitacoes-kit-habilitacao.mjs';
import {
  CONTA_LICITACOES, ITENS_KIT_HABILITACAO, montarKitHabilitacao, textoContaLicitacoes,
} from '../src/lib/licitacoes-kit-habilitacao.mjs';
import { filtrarOportunidades } from '../src/lib/licitacoes-pesquisa.mjs';

const hoje = '2026-12-13';
const doc = (patch) => ({ tipo: 'documento', titularTipo: 'empresa', usoLicitacoes: true, temArquivo: true, emissao: '2026-10-01', validade: '2027-04-01', estado: 'ativo', ...patch });

test('portais recomendados são só os gratuitos, com PNCP em destaque e pesquisa de 13/12/2026', () => {
  assert.equal(DATA_PESQUISA_PORTAIS, '2026-12-13');
  assert.equal(PORTAIS_RECOMENDADOS[0].id, 'pncp');
  assert.equal(PORTAIS_RECOMENDADOS[0].destaque, true);
  assert.deepEqual(PORTAIS_RECOMENDADOS.map(portal => portal.gratuito), PORTAIS_RECOMENDADOS.map(() => true));
  const ids = PORTAIS_RECOMENDADOS.map(portal => portal.id);
  assert.deepEqual(ids.filter((id, indice) => ids.indexOf(id) === indice).length, ids.length);
  for (const id of ['portal-compras-publicas', 'fundep', 'bll', 'licitanet']) assert.equal(ids.includes(id), false);
  for (const nome of ['SICAF / Compras.gov.br', 'CAGEF · Compras MG', 'FIEMG · SESI/SENAI', 'Sebrae Minas', 'Cemig', 'Copasa', 'Prefeitura de Montes Claros']) {
    assert.equal(PORTAIS_RECOMENDADOS.some(portal => portal.nome === nome), true, nome);
  }
  assert.deepEqual(PLATAFORMAS_PAGAS.map(portal => portal.id), ['portal-compras-publicas', 'bll', 'licitanet']);
});

test('oportunidade de plataforma paga sai do radar padrão e o PNCP permanece', () => {
  const pncp = { id: 'pncp', oficialUrl: 'https://pncp.gov.br/app/editais/00000000000000/2026/1' };
  const portal = { id: 'portal', oficialUrl: 'https://pncp.gov.br/app/editais/00000000000000/2026/2', datasEdital: { sessaoPublica: { fonteUrl: 'https://www.portaldecompraspublicas.com.br/processos/MG/exemplo/1' } } };
  const bll = { id: 'bll', linkSistemaOrigem: 'https://app.bll.org.br/processo/9' };
  const licitanet = { id: 'licitanet', oficialUrl: 'https://licitanet.com.br/edital/1' };
  const municipal = { id: 'municipal', oficialUrl: 'https://licitacoes.montesclaros.mg.gov.br/cadastro-de-fornecedores' };
  assert.equal(classificarPortalOportunidade(pncp).pncp, true);
  assert.equal(oportunidadeForaDoRadar(pncp), false);
  assert.equal(classificarPortalOportunidade(portal).plataforma.id, 'portal-compras-publicas');
  assert.equal(oportunidadeForaDoRadar(bll), true);
  assert.equal(oportunidadeForaDoRadar(licitanet), true);
  assert.equal(oportunidadeForaDoRadar(municipal), false);
  assert.equal(oportunidadeForaDoRadar({ oficialUrl: 'https://usuario:senha@portaldecompraspublicas.com.br/processo' }), false);
  assert.equal(oportunidadeForaDoRadar({ oficialUrl: 'https://evilportaldecompraspublicas.com.br/processo' }), false);
  const lista = [pncp, portal, bll, municipal];
  assert.deepEqual(filtrarOportunidades(lista, {}).map(item => item.id), ['pncp', 'portal', 'bll', 'municipal']);
  assert.deepEqual(filtrarOportunidades(lista, { radar: 'padrao' }).map(item => item.id), ['pncp', 'municipal']);
  assert.deepEqual(filtrarOportunidades(lista, { radar: 'pagas' }).map(item => item.id), ['portal', 'bll']);
  assert.deepEqual(filtrarOportunidades(lista, { radar: 'todas' }).map(item => item.id), ['pncp', 'portal', 'bll', 'municipal']);
});

test('kit usa o acervo quando o vínculo existe e preserva o catálogo sem ele', () => {
  assert.deepEqual([...IDS_ITENS_KIT].sort(), ITENS_KIT_HABILITACAO.map(item => item.id).sort());
  const grupos = montarKitHabilitacao([
    doc({ id: 'fed', nome: 'CND Federal 2026', categoria: 'CND Federal' }),
    doc({ id: 'outro', nome: 'Apólice predial', categoria: 'Seguro', kitItemId: 'nao-existe', responsavelKit: 'SST Engenharia' }),
    doc({ id: 'pessoa', nome: 'PESSOAL', titularTipo: 'pessoa', responsavelKit: 'olis' }),
    doc({ id: 'fora', nome: 'Nota interna', usoLicitacoes: false }),
  ], hoje);
  const olis = grupos.find(grupo => grupo.id === 'olis');
  const federal = olis.itens.find(item => item.id === 'cnd-federal');
  const estadual = olis.itens.find(item => item.id === 'cnd-estadual');
  const conta = olis.itens.find(item => item.id === 'dados-bancarios');
  assert.equal(federal.documento.id, 'fed');
  assert.equal(federal.situacao.grupo, 'ok');
  assert.equal(estadual.documento, null);
  assert.equal(estadual.situacao.rotulo, 'Ainda não vinculado ao acervo');
  assert.equal(conta.situacao.rotulo, 'Conta oficial definida');
  assert.equal(grupos.find(grupo => grupo.id === 'sst').extras[0].documento.id, 'outro');
  assert.equal(JSON.stringify(grupos).includes('PESSOAL'), false);
  assert.equal(JSON.stringify(grupos).includes('Nota interna'), false);
  const marcado = montarKitHabilitacao([doc({ id: 'marcado', nome: 'Arquivo genérico', kitItemId: 'cnd-estadual', responsavelKit: 'olis' })], hoje);
  assert.equal(marcado.find(grupo => grupo.id === 'olis').itens.find(item => item.id === 'cnd-estadual').documento.id, 'marcado');
});

test('projeção pública do documento não espalha vínculo desconhecido', () => {
  const titulares = new Map([['empresa', { tipo: 'empresa', nome: 'Empresa fictícia' }]]);
  const publico = documentoPublico('doc', { tipo: 'documento', titularId: 'empresa', nome: 'CND', kitItemId: 'cnd-federal', responsavelKit: 'Comercial', extra: 'SEGREDO' }, titulares);
  assert.equal(publico.kitItemId, 'cnd-federal');
  assert.equal(publico.responsavelKit, 'comercial');
  assert.equal(publico.extra, undefined);
});

test('painel operacional copia a conta e abre o Drive em nova aba', () => {
  const arquivo = new URL('../src/components/OperacaoLicitacoes.jsx', import.meta.url);
  const compilado = buildSync({ stdin: { contents: readFileSync(arquivo, 'utf8'), resolveDir: dirname(fileURLToPath(arquivo)), loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react-dom', 'react/jsx-runtime', 'lucide-react'], loader: { '.css': 'empty' } }).outputFiles[0].text;
  const modulo = { exports: {} };
  new Function('require', 'module', 'exports', compilado)(createRequire(import.meta.url), modulo, modulo.exports);
  const html = renderToStaticMarkup(React.createElement(modulo.exports.default, { documentos: [], hoje }));
  assert.match(html, new RegExp(CONTA_LICITACOES.codigo));
  assert.match(html, new RegExp(CONTA_LICITACOES.agencia));
  assert.match(html, new RegExp(CONTA_LICITACOES.conta));
  assert.match(html, /OLIS/);
  assert.match(html, /SST Engenharia/);
  assert.match(html, /Comercial/);
  assert.match(html, /Ainda não vinculado ao acervo/);
  assert.equal(html.includes('target="_blank" rel="noopener noreferrer"'), true);
  assert.match(html, /08_Licitações/);
  assert.match(html, /Inventário Fase 1 v2/);
  assert.match(html, /Ficha de Pré-Cadastro v2/);
  assert.match(html, /1C4URRv8zCIadgLW8ZaJxdaYExGeckuwD/);
  assert.equal(textoContaLicitacoes(), 'Banco do Brasil (001)\nAgência 1479-6\nConta corrente 10541-4');
});
