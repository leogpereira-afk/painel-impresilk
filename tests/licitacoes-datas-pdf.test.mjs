import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';
import assert from 'node:assert/strict';
import { identificarDatasPdf, lerDatasPdf } from '../src/lib/licitacoes-datas-pdf.mjs';

test('reconhece os rótulos de CND, mesmo com horário e quebras do texto do PDF', () => {
  assert.deepEqual(identificarDatasPdf('Emitida às 08:02:01 do dia 29/02/2024.\nVÁLIDA ATÉ\n15 / 06 / 2024.'), {
    emissao: '2024-02-29', validade: '2024-06-15',
  });
});

test('entende dia e mês sem zeros, texto por extenso e formato ISO', () => {
  assert.deepEqual(identificarDatasPdf('Expedição: 5 de março de 2022. Vence em 3.7.2022.'), {
    emissao: '2022-03-05', validade: '2022-07-03',
  });
  assert.deepEqual(identificarDatasPdf('Data de Emissão 2022-12-31. Vencimento 31-01-2023'), {
    emissao: '2022-12-31', validade: '2023-01-31',
  });
});

test('usa o fim de cada período de validade, sem tratar início como emissão', () => {
  for (const separador of ['a', 'até', '-']) {
    assert.deepEqual(identificarDatasPdf('Validade: 27/06/2024 ' + separador + ' 26/07/2024'), { validade: '2024-07-26' });
  }
});

test('não sugere uma data por proximidade com o nome da empresa, histórico ou duração', () => {
  for (const texto of ['', 'Emitida há 30 dias. Acesso 23/09/2025', 'Abertura 01/02/2020', 'Validade de 30 dias', 'Sem vencimento']) {
    assert.deepEqual(identificarDatasPdf(texto), {});
  }
});

test('duas menções iguais não geram duplicidade e valores divergentes ficam manuais', () => {
  assert.deepEqual(identificarDatasPdf('Emissão 04/03/2023 Emitido em: 04/03/2023 Vencimento 07/07/2023 Validade 09/09/2023'), {
    emissao: '2023-03-04',
  });
  assert.deepEqual(identificarDatasPdf('Emissão 04/03/2023 Emitido em: 04/05/2023'), {});
});

test('não aceita datas inexistentes, incompletas ou com validade anterior à emissão', () => {
  for (const texto of ['Validade 29/02/2023', 'Emitido em 1/13/2023', 'Emissão 11/02/23', 'Emissão 01/03/2024 Validade 28/02/2024']) {
    assert.deepEqual(identificarDatasPdf(texto), {});
  }
});

test('respeita o limite de anexo antes de abrir o leitor ou acessar os bytes', async () => {
  await assert.rejects(lerDatasPdf({ size: 3 * 1024 * 1024 + 1 }, new AbortController().signal), RangeError);
});

// Mesmo padrão dos testes do formulário de Licitações: manter os hooks entre
// renders para conferir o que ocorre quando dois PDFs chegam fora de ordem.
test('a troca de anexo cancela a leitura antiga e só o clique altera uma data por vez', async () => {
  const fonte = readFileSync(new URL('../src/components/documentos/SugestaoDatasPdf.jsx', import.meta.url), 'utf8');
  const codigo = transformSync(fonte, { loader: 'jsx', format: 'cjs', jsx: 'automatic', target: 'es2022' }).code;
  let estado = null, anterior, limpar;
  const pedidos = [];
  const hooks = {
    useState: () => [estado, novo => { estado = novo; }],
    useEffect: (fn, [arquivo]) => {
      if (anterior !== arquivo) { limpar?.(); anterior = arquivo; limpar = fn(); }
    },
  };
  const jsx = (type, props) => ({ type, ...props });
  const lerDatasPdf = (_, signal) => new Promise(resolve => pedidos.push({ signal, resolve }));
  const contexto = {
    module: { exports: {} }, AbortController, setTimeout, clearTimeout,
    require: nome => nome === 'react' ? hooks : { lerDatasPdf, jsx, jsxs: jsx, dataLonga: valor => valor },
  };
  runInNewContext(codigo, contexto);
  const arquivo1 = new File([], 'arquivo.pdf'), arquivo2 = new File([], 'arquivo.pdf');
  let item = { emissao: '2020-01-12', semVencimento: true };
  const render = arquivo => contexto.module.exports.default({ arquivo, item, setItem: fn => { item = fn(item); } });
  render(arquivo1);
  render(arquivo2);
  assert.equal(pedidos[0].signal.aborted, true);
  pedidos[1].resolve({ emissao: '2025-02-12', validade: '2025-05-12' });
  pedidos[0].resolve({ emissao: '2019-01-10' });
  await new Promise(resolve => setImmediate(resolve));
  const botoes = render(arquivo2).children[1].children;
  assert.equal(item.emissao, '2020-01-12');
  assert.equal(item.semVencimento, true);
  botoes[1].onClick();
  assert.equal(item.validade, '2025-05-12');
  assert.equal(item.emissao, '2020-01-12');
  assert.equal(item.semVencimento, false);
  botoes[0].onClick();
  assert.equal(item.emissao, '2025-02-12');
  assert.equal(render(null), null);
  assert.equal(estado, null);
  limpar?.();
});
