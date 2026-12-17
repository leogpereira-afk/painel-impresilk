import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { respostaDocumentos } from '../src/review/documentos.mjs';

const carregar = createRequire(import.meta.url);
const hoje = '2026-12-14';
const sessao = { usuario: 'demo', permissoes: ['licitacoes', 'documentos'] };
const localizar = (arvore, teste) => {
  if (!React.isValidElement(arvore)) return;
  if (teste(arvore)) return arvore;
  for (const filho of React.Children.toArray(arvore.props.children)) {
    const localizado = localizar(filho, teste);
    if (localizado) return localizado;
  }
};

// O hook da carteira usa a memória desta instância, sem navegador ou servidor.
function previa(modo = 'review') {
  const bundle = buildSync({
    entryPoints: ['src/components/AtasLicitacoes.jsx'], bundle: true, packages: 'external',
    platform: 'node', format: 'cjs', write: false, jsx: 'automatic', loader: { '.css': 'empty' },
    define: { 'import.meta.env.MODE': JSON.stringify(modo), 'import.meta.hot': 'false', 'import.meta.env': '{}' },
  });
  const modulo = { exports: {} };
  const estados = [];
  let cursor = 0;
  const hooks = {
    ...React, useEffect() {}, useSyncExternalStore: (_, ler) => ler(), useMemo: calcular => calcular(), useCallback: fn => fn,
    useState(inicial) {
      const p = cursor++;
      if (!(p in estados)) estados[p] = typeof inicial === 'function' ? inicial() : inicial;
      return [estados[p], alterar => { estados[p] = typeof alterar === 'function' ? alterar(estados[p]) : alterar; }];
    },
  };
  runInNewContext(bundle.outputFiles[0].text, {
    module: modulo, require: n => n === 'react' ? hooks : carregar(n), structuredClone, URL, URLSearchParams, crypto, Intl, File,
    // A disputa desta prévia vence três dias após a data fictícia de referência.
    // Use o mesmo dia para o relógio da tela, mesmo quando a CI rodar meses depois.
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : [hoje + 'T12:00:00-03:00'])); }
      static now() { return Date.parse(hoje + 'T12:00:00-03:00'); }
    },
    location: { search: '?cenario=licitacoes-workspace' },
  });
  return (props = {}) => {
    cursor = 0;
    const raiz = modulo.exports.default({ hoje, sessao, ...props });
    const arvore = typeof raiz.type === 'function' ? raiz.type(raiz.props) : raiz;
    const clicar = nome => localizar(arvore, n => n.type === 'button' &&
      React.Children.toArray(n.props.children).some(c => typeof c === 'string' && c.trim() === nome)).props.onClick();
    const linha = id => localizar(arvore, n => n.props.linha?.ata?.id === id).props;
    return { html: renderToStaticMarkup(arvore), clicar, linha };
  };
}

test('prévia exibe oportunidade, confirmação, item sem saldo, histórico e recuperação', () => {
  const abrir = previa();
  const painel = abrir();
  assert.match(painel.html, /Dados de demonstração/);
  assert.match(painel.html, /Placas de sinalização viária/);
  assert.match(painel.html, /1 participação comprovada/);
  painel.linha('exemplo-ata-015').alternar();
  assert.match(abrir().html, /não confirma a possibilidade de ingresso/);
  abrir().clicar('Minhas atas');
  abrir().linha('exemplo-ata-048').alternar();
  const detalhe = abrir().html;
  assert.match(detalhe, /Comprovada por conferência manual/);
  assert.match(detalhe, /Saldo não confirmado/);
  assert.match(detalhe, /Saldo de 75/);
  assert.match(detalhe, /Conferir saldo do item 02/);
  abrir().clicar('Histórico');
  const historico = abrir();
  assert.match(historico.html, /Prazo de instalação incompatível/);
  historico.linha('exemplo-ata-042').recuperar();
  assert.match(abrir().html, /Oportunidade recuperada/);
});

test('fora da prévia a lista começa vazia, identifica falha do radar e respeita acesso', () => {
  const abrir = previa('production');
  const restrito = { usuario: 'local', permissoes: ['licitacoes'] };
  const vazio = abrir({ erroPesquisa: 'Falha simulada', sessao: restrito });
  assert.match(vazio.html, /Nenhuma oportunidade/);
  assert.match(vazio.html, /Falha simulada/);
  assert.doesNotMatch(vazio.html, /Serra Azul|Dados de demonstração/);
  vazio.clicar('Novo registro');
  const ficha = abrir({ sessao: restrito });
  assert.match(ficha.html, /PDF restrito a Documentos/);
  assert.doesNotMatch(ficha.html, /type="file"/);
  const bloqueado = abrir({ sessao: { usuario: 'negado', permissoes: [] } });
  assert.match(bloqueado.html, /Acesso a Licitações necessário/);
  assert.doesNotMatch(bloqueado.html, /Novo registro/);
});

test('cadastro manual permite PDF, vínculo de edital e resultado disponível', () => {
  const abrir = previa();
  abrir().clicar('Novo registro');
  const form = abrir({ licitacoes: [{ id: 'edital', nome: 'Edital de teste', status: 'ganha' }] });
  assert.match(form.html, /type="file"/);
  assert.match(form.html, /Edital de teste · Ganha/);
  assert.match(form.html, /Adicionar item ou lote/);
  assert.match(form.html, /Alterações e anexos locais até recarregar ou sair/);
});

test('vínculos do cenário de demonstração exibem o resultado e os documentos só para perfis permitidos', async () => {
  const resposta = await respostaDocumentos({ action: 'listarDocumentos' }, { perms: sessao.permissoes }, []);
  const { itens: documentos, titulares } = await resposta.json();
  const licitacoes = [{ id: 'demo-trabalho-5', nome: 'Placas de identificação', status: 'ganha' }];
  const detalhe = permissoes => {
    const abrir = previa();
    const dados = { documentos, titulares, licitacoes, sessao: { ...sessao, permissoes }, aoDocumentos: () => {} };
    abrir(dados).clicar('Minhas atas');
    abrir(dados).linha('exemplo-ata-048').alternar();
    return abrir(dados).html;
  };
  const completo = detalhe(sessao.permissoes);
  assert.match(completo, /Placas de identificação · Ganha/);
  assert.match(completo, /Kit do edital/);
  assert.match(completo, /CND Federal/);
  const restrito = detalhe(['licitacoes']);
  assert.match(restrito, /Acesso restrito/);
  assert.doesNotMatch(restrito, /CND Federal|Kit do edital/);
});
