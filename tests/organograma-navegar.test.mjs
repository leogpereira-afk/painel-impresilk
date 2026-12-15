import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { estrutura } from '../src/components/organograma/estrutura.mjs';
import { avaliar } from '../src/components/organograma/organograma-motor.mjs';

const require = createRequire(import.meta.url);
const { build } = createRequire(require.resolve('vite'))('esbuild');
const pacote = await build({
  stdin: {
    contents: `
      import { renderToStaticMarkup } from 'react-dom/server.browser';
      import { Detalhe } from './Detalhe.jsx';
      import { Arvore } from './Visoes.jsx';
      export const ficha = (props) => renderToStaticMarkup(<Detalhe {...props} />);
      export const arvore = (props) => renderToStaticMarkup(<Arvore {...props} />);
    `,
    resolveDir: fileURLToPath(new URL('../src/components/organograma/', import.meta.url)),
    loader: 'jsx',
  },
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'browser',
  jsx: 'automatic',
  loader: { '.css': 'empty' },
  define: { 'import.meta.env.BASE_URL': '"/"', 'process.env.NODE_ENV': '"production"' },
});
const { ficha, arvore } = await import(
  'data:text/javascript;base64,' + Buffer.from(pacote.outputFiles[0].text).toString('base64')
);
const dia = '2099-01-05';
const dados = { fontes: [], historico: [], metricas: [] };
const setoresDe = (estado) => avaliar(estado, dados, dia + 'T12:00:00Z').setores;
function relacoes(setores, id, mapaPendente = false) {
  const s = setores.find((item) => item.id === id);
  const html = ficha({ s, setores, dia, fontes: [], mapaPendente });
  return html.match(/<nav[^>]+aria-label="Hierarquia do setor"[^>]*>(.*?)<\/nav>/s)?.[1];
}

test('a ficha mostra o caminho até a raiz e somente os subordinados diretos, inclusive depois de trocar o superior', () => {
  const estado = estrutura();
  const setores = setoresDe(estado);
  const raiz = relacoes(setores, 'diretoria');
  assert.match(raiz, /Sem setor superior/);
  assert.match(raiz, /Comercial/);
  assert.doesNotMatch(raiz, /Recepção e triagem/);
  const folha = relacoes(setores, 'recepcao', true);
  assert.match(folha, /Diretoria<\/button>.*Comercial<\/button>.*aria-current="location">Recepção e triagem/);
  assert.match(folha, /Responde a Comercial/);
  assert.match(folha, /Sem subordinados diretos/);
  assert.match(folha, /mudanças pendentes no mapa/);
  estado.setores.find((s) => s.id === 'recepcao').pai = 'arte';
  const nova = relacoes(setoresDe(estado), 'recepcao');
  assert.match(nova, /Responde a Arte/);
  assert.doesNotMatch(nova, /Comercial|mudanças pendentes/);
});

test('os cartões da árvore do RH, da árvore padrão e da lista permitem localizar o mesmo setor por ID', () => {
  const setores = setoresDe(estrutura());
  for (const comRH of [true, false]) {
    const html = arvore({ setores, comRH, filtro: '' });
    assert.match(html, /aria-label="Ver setor superior Comercial"/);
    for (const s of setores) assert.ok(html.includes('data-setor="' + s.id + '"'));
    const lista = arvore({ setores, comRH, filtro: 'vazio' });
    assert.match(lista, /ov-linecard[^>]+data-setor="recepcao"/);
  }
});
