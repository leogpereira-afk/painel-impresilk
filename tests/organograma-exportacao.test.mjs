import test from 'node:test';
import assert from 'node:assert/strict';
import { pdfOrganograma } from '../src/components/organograma/arquivo-vetorial.mjs';
import { medirProjecao, recorteSetor } from '../src/components/organograma/mapa-exportacao.mjs';
import { prepararPaginas } from '../src/components/organograma/paginas-organograma.mjs';
import { modelos, padraoVisao, projetarVisao } from '../src/components/organograma/visoes-pessoais.mjs';

const setor = {
  id: 'interno-001', nome: 'Operações (A)', dono: 'a', gerentes: ['a'],
  equipe: [
    { id: 'a', nome: 'Ana Teste', cargo: 'Coordenadora', foto: 'foto-ficticia' },
    { id: 'b', nome: 'Bia Teste', cargo: 'Analista', salario: '9123,45' },
  ],
  equipes: [{ id: 'equipe-01', nome: 'Turno privado', membros: ['b'] }],
  alvo: 9, efetivo: 2, vagas: [{ quantidade: 7 }], descobertos: [{ id: 'a' }],
};
const config = { orientacao: 'auto', papel: 'A4', dataRH: '17/05/2031' };
function caixa(s, i = 0) {
  return {
    id: 'interno-' + i, setor: s, raiz: i === 0, escala: 1, cor: '#244399',
    x: 440 * (i % 4), y: 370 * Math.floor(i / 4), w: 415, h: 333, indicadores: [],
  };
}
async function arquivo(paginas) {
  const pdf = pdfOrganograma(paginas);
  assert.equal(pdf.type, 'application/pdf');
  const bytes = Buffer.from(await pdf.arrayBuffer()).toString('latin1');
  assert.ok(bytes.startsWith('%PDF-1.4'));
  const xref = Number(bytes.split('startxref\n').at(-1).split('\n')[0]);
  assert.equal(bytes.slice(xref, xref + 4), 'xref');
  const offsets = [...bytes.matchAll(/^(\d{10}) 00000 n /gm)];
  offsets.forEach((m, i) => assert.ok(bytes.slice(Number(m[1])).startsWith(i + 1 + ' 0 obj')));
  assert.ok(!bytes.includes('NaN'));
  assert.equal([...bytes.matchAll(/\/Type \/Page /g)].length, paginas.length);
  return bytes;
}

test('Só setores não inclui dados pessoais, datas, fotos ou totais no PDF nem no anexo', async () => {
  const campos = modelos['Só setores'];
  const modelo = { caixas: [caixa(recorteSetor(setor, campos))], tracos: [] };
  const paginas = prepararPaginas(modelo, { ...config, campos, relatorio: true });
  assert.equal(paginas.length, 2);
  const bytes = await arquivo(paginas);
  assert.match(bytes, /Lotação e equipes/);
  assert.match(bytes, /Operações/);
  assert.doesNotMatch(bytes, /interno-|Teste|Analista|Coordenadora|Turno privado|9123|2031|previstas|pessoas|vagas|substituto|Image|foto/);
});

test('Lideranças, colaboradores e equipes recolhidas têm projeções independentes', () => {
  const lideres = recorteSetor(setor, modelos['Setores e lideranças']);
  assert.deepEqual(lideres.equipe.map(p => p.nome), ['Ana Teste']);
  const semCargo = recorteSetor(setor, { ...modelos.Completa, cargos: false });
  assert.equal(semCargo.equipe[0].funcao, 'Liderança');
  assert.equal(semCargo.equipe[0].cargo, '');
  const pessoas = recorteSetor(setor, { ...modelos.Completa, lideres: false });
  assert.deepEqual(pessoas.equipe.map(p => p.nome), ['Bia Teste']);
  const recolhida = recorteSetor({ ...setor, resumido: true }, modelos.Completa);
  assert.deepEqual(recolhida.equipe, []);
  assert.deepEqual(recolhida.grupos, []);
  for (const campo of ['lotacao', 'quantidade', 'vagas', 'cobertura']) assert.equal(recolhida[campo], null);
});

test('Uma pessoa ocultada não reaparece no agregado salarial nem no relatório de lotação', async t => {
  const visao = { ...padraoVisao(), pessoas: ['invisivel'] };
  const lista = projetarVisao([setor], visao, new Map([['a', 'visivel'], ['b', 'invisivel']]));
  const consulta = [];
  const totais = { querySelector: chave => { consulta.push(chave); return null; } };
  const no = {
    dataset: { setor: setor.id }, offsetWidth: 330, classList: { contains: () => false },
    getBoundingClientRect: () => ({ width: 330, height: 270, left: 8, top: 15 }),
    querySelector: chave => chave === '.orc-setor' ? totais : null, querySelectorAll: () => [],
  };
  const mapa = { querySelectorAll: chave => chave.startsWith('path') ? [] : [no] };
  const anterior = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
  t.after(() => { if (anterior) globalThis.getComputedStyle = anterior; else delete globalThis.getComputedStyle; });
  const modelo = await medirProjecao(mapa, lista, visao.campos);
  assert.equal(modelo.caixas[0].setor.quantidade, 1);
  assert.ok(!consulta.includes('.orc-salarios'));
  const paginas = prepararPaginas(modelo, { ...config, campos: visao.campos, relatorio: true });
  const bytes = await arquivo(paginas);
  assert.match(bytes, /Ana Teste/);
  assert.match(bytes, /1 pessoa/);
  assert.doesNotMatch(bytes, /Bia Teste|Analista|9123|Salários|2 pessoas|interno-/);
});

test('Página única fica sem anexo por padrão e os detalhes não cortam cartões nem perdem vínculos', async () => {
  const campos = modelos['Só setores'];
  const caixas = Array.from({ length: 16 }, (_, i) =>
    caixa(recorteSetor({ ...setor, nome: 'Setor da fila ' + i }, campos), i));
  const tracos = ['principal', 'funcional', 'lateral'].map((tipo, i) => ({
    tipo, origem: caixas[i].id, destino: caixas[4+i].id,
    pontos: [[200 + i*440, 333], [200 + i*440, 370]],
  }));
  const modelo = { caixas, tracos };
  const unicas = prepararPaginas(modelo, { ...config, campos });
  assert.equal(unicas.length, 1);
  const bytes = await arquivo(unicas);
  assert.ok(bytes.includes('/MediaBox [0 0 842 595]'));
  assert.doesNotMatch(bytes, /Lotação e equipes|\/Image/);
  for (const tipo of ['Chefia principal', 'Chefia funcional', 'Colaboração']) assert.ok(bytes.includes(tipo));
  const paginas = prepararPaginas(modelo, { ...config, campos, dividir: true, orientacao: 'retrato', papel: 'A3' });
  assert.ok(paginas.length > 1);
  assert.ok((await arquivo(paginas)).includes('/MediaBox [0 0 842 1191]'));
  const detalhes = paginas.slice(1).flatMap(p => p.formas.map(f => f.texto));
  for (const c of caixas) assert.equal(detalhes.filter(n => n === c.setor.nome).length, 1);
  for (const p of paginas) for (const forma of p.formas.filter(f => f.tipo === 'retangulo')) {
    assert.ok(forma.x >= 0 && forma.y >= 0);
    assert.ok(forma.x + forma.w <= p.w + 0.01 && forma.y + forma.h <= p.h + 0.01);
  }
});
