import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { MODULOS } from '../src/lib/modulos.js';

const require = createRequire(import.meta.url);
const { build } = createRequire(require.resolve('vite'))('esbuild');

// Renderiza a navegação real, sem efeitos do navegador ou consultas à API.
const resultado = await build({
  stdin: {
    resolveDir: fileURLToPath(new URL('../src/', import.meta.url)),
    loader: 'jsx',
    contents: `
      import { renderToStaticMarkup } from 'react-dom/server.browser';
      import { MemoryRouter } from 'react-router-dom';
      import CentralShell from './components/CentralShell.jsx';
      export const renderizar = sessao => renderToStaticMarkup(
        <MemoryRouter initialEntries={['/fiscal']}>
          <CentralShell sessao={sessao} />
        </MemoryRouter>
      );
    `,
  },
  bundle: true, write: false, format: 'esm', platform: 'neutral', jsx: 'automatic',
  mainFields: ['module', 'main'], conditions: ['browser', 'import', 'default'],
  loader: { '.css': 'empty', '.webp': 'empty', '.png': 'empty', '.ttf': 'empty' },
  define: { 'import.meta.env': '{"MODE":"test","BASE_URL":"/"}', 'process.env.NODE_ENV': '"production"' },
});
const { renderizar } = await import('data:text/javascript;base64,' + Buffer.from(resultado.outputFiles[0].contents).toString('base64'));

test('Direção encontra uma única entrada Fiscal ativa e vê o título da página', () => {
  const html = renderizar({ master: true, permissoes: [] });
  const links = html.match(/<a\b[^>]*href="\/fiscal"[^>]*>/g) || [];
  assert.equal(links.length, 1);
  assert.match(links[0], /aria-current="page"/);
  assert.match(html, /<header\b[^>]*>.*?<span>Fiscal<\/span>.*?<\/header>/s);
});

test('Fiscal não pode ser delegado por acesso total, por módulo ou com senha provisória', () => {
  assert.equal(MODULOS.some(m => m.id === 'fiscal'), false);
  for (const sessao of [
    { master: false, permissoes: [] },
    { master: false, permissoes: ['*'] },
    { master: false, permissoes: ['fiscal', 'bancos'] },
    { master: true, permissoes: ['*'], trocarSenha: true },
  ]) {
    assert.doesNotMatch(renderizar(sessao), /href="\/fiscal"/);
  }
});

test('acesso direto a /fiscal exige Direção antes de montar a página lazy', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /const Fiscal = lazy\(\(\) => import\("\.\/pages\/Fiscal\.jsx"\)\)/);
  assert.equal((app.match(/path="\/fiscal"/g) || []).length, 1);
  assert.match(app, /path="\/fiscal"\s+element=\{ehDirecao\(sessao\)\s*\?\s*<Fiscal\b[^>]*\/>\s*:\s*<SemAcesso\s*\/>\}/);
});
