import test from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from 'fflate';
import { excelIndustrial, imprimirIndustrial } from '../src/lib/industrial-exportar.mjs';

const dados = [
  ['Pessoa', 'Unidade', 'Situação'],
  ['0123', 'Serviço <A> & "B"', '=SOMA(1,2)'],
  ['\x01 Texto com acento · 🌿', '<img src=x onerror=alert(1)>', '_x0041_'],
];

test('XLSX abre como pacote de planilha e mantém fórmulas externas e marcação como texto', () => {
  const antes = structuredClone(dados);
  let partes;
  excelIndustrial('Passaporte · João / Filial', dados, (bytes, mime, nome) => {
    assert.equal(mime, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    assert.equal(nome, 'impresilk-passaporte-joao-filial.xlsx');
    partes = unzipSync(bytes);
  });
  assert.deepEqual(dados, antes);
  assert.equal(Object.keys(partes).length, 6);
  assert.match(strFromU8(partes['[Content_Types].xml']), /spreadsheetml\.sheet\.main\+xml/);
  assert.match(strFromU8(partes['xl/workbook.xml']), /name="Indústrias"/);
  const xml = strFromU8(partes['xl/worksheets/sheet1.xml']);
  assert.match(xml, /<autoFilter ref="A1:C3"/);
  assert.match(xml, /state="frozen"/);
  assert.equal(xml.match(/t="inlineStr"/g).length, 9);
  assert.doesNotMatch(xml, /<f\b|<img|\x01|<hyperlink/);
  assert.match(xml, /0123/);
  assert.match(xml, /Texto com acento · 🌿/);
  assert.match(xml, /_x005F_x0041_/);
  assert.match(xml, /Serviço &lt;A&gt; &amp; &quot;B&quot;/);
  assert.match(xml, /=SOMA\(1,2\)/);
});

test('matriz larga suporta referências depois de Z e preserva o cabeçalho sem registros', () => {
  excelIndustrial('Matriz', [Array.from({length:55}, (_,i) => String(i))], bytes => {
    const xml = strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']);
    assert.match(xml, /ref="A1:BC1"/);
    assert.match(xml, /r="AA1"/);
  });
});

test('a exportação recusa objetos privados, linhas com colunas extras e campos acima do limite', () => {
  for (const linhas of [[], [[]], [['Nome'],[{ cpf:'restrito' }]], [['Nome'],['A','B']], [['Nome'],['1'.repeat(32768)]]]) {
    assert.throws(() => excelIndustrial('Teste', linhas, () => assert.fail('Não deveria exportar')), /tabela|texto|colunas|caracteres/);
    assert.throws(() => imprimirIndustrial('Teste', linhas, {}), /tabela|texto|colunas|caracteres/);
  }
});

function ambiente(imprimir) {
  const nos = [];
  function criar(tag) {
    const no = { tag, style:{}, append() {}, setAttribute(k,v) { this[k] = v; }, remove() { this.removido = true; } };
    nos.push(no);
    return no;
  }
  const frame = criar('iframe');
  frame.contentDocument = { createElement:criar, body:criar('body'), head:criar('head'), documentElement:{} };
  frame.contentWindow = { print:imprimir, addEventListener(nome,fn) { this[nome] = fn; } };
  return { nos, frame, pagina:{ body:criar('body'), createElement:() => frame } };
}

test('a impressão isola os textos em quadro sem scripts e limpa o conteúdo no fim', () => {
  let vezes = 0;
  const {nos, frame, pagina} = ambiente(() => vezes++);
  imprimirIndustrial('Indústria <script>', dados, pagina);
  assert.equal(vezes, 1);
  assert.equal(frame.sandbox, 'allow-same-origin allow-modals');
  assert.equal(nos.find(n => n.tag === 'h1').textContent, 'Indústria <script>');
  assert.deepEqual(nos.filter(n => n.tag === 'th').map(n => n.textContent), dados[0]);
  assert.deepEqual(nos.filter(n => n.tag === 'td').map(n => n.textContent), dados.slice(1).flat());
  assert.ok(!nos.some(n => ['script','img'].includes(n.tag)));
  frame.contentWindow.afterprint();
  assert.ok(frame.removido);
});

test('uma impressão recusada fecha o quadro e retorna mensagem legível', () => {
  const {frame,pagina} = ambiente(() => { throw new Error('bloqueada'); });
  assert.throws(() => imprimirIndustrial('Relatório', dados, pagina), /Não foi possível abrir a impressão/);
  assert.ok(frame.removido);
});

test('a impressão reparte matrizes largas, repete as duas primeiras colunas e admite cargo vazio', () => {
  const {nos, frame, pagina} = ambiente(() => {});
  const linha = ['Exemplo', undefined, 1, 2, 3, 4, 5, 6, 7, null];
  imprimirIndustrial('Matriz', [linha.map((_, i) => 'C' + i), linha], pagina);
  frame.contentWindow.afterprint();
  assert.equal(nos.filter(n => n.tag === 'table').length, 2);
  assert.deepEqual(nos.filter(n => n.tag === 'td').map(n => n.textContent),
    ['Exemplo','','1','2','3','4','5','6','Exemplo','','7','']);
});
