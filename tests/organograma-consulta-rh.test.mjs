import test from 'node:test';
import assert from 'node:assert/strict';
import { projetarEquipe } from '../supabase/functions/painel-organograma/equipe.mjs';

function ficha(id, campos = {}) {
  return {
    id,
    nome: 'Pessoa de teste',
    apagado: false,
    statusId: 'ativo',
    empresa: 'Impresilk',
    areaId: 'area-a',
    cargoId: 'cargo-a',
    ...campos,
  };
}

function consultar(fichas) {
  return projetarEquipe(
    fichas,
    [
      { id: 'area-b', nome: 'Área B', ordem: 2, apagado: false },
      { id: 'area-a', nome: 'Área A', ordem: 1, apagado: false },
      { id: 'area-x', nome: 'Área removida', ordem: 0, apagado: true },
    ],
    [
      {
        id: 'cargo-a',
        nome: 'Cargo de teste',
        apagado: false,
        tecnicas: 'Conferência',
        comportamentais: 'Comunicação',
        faixaSalarial: 'reservado',
      },
      { id: 'cargo-x', nome: 'Cargo removido', apagado: true, tecnicas: 'não mostrar' },
    ]
  );
}

test('o quadro mantém a Direção e a ficha sem empresa, sem misturar homônimos ou incluir quem saiu', () => {
  const { pessoas } = consultar([
    ficha('a', { statusId: 'direcao' }),
    ficha('b', { empresa: null, gestorId: 'a' }),
    ficha('c', { statusId: 'inativo' }),
    ficha('d', { dataDesligamento: '2000-01-01' }),
    ficha('e', { apagado: true }),
    ficha('f', { empresa: 'Outra empresa' }),
  ]);
  assert.equal(pessoas.length, 2);
  const direcao = pessoas.find((p) => p.id === 'a');
  const semEmpresa = pessoas.find((p) => p.id === 'b');
  assert.equal(direcao.nome, semEmpresa.nome);
  assert.equal(direcao.empresa, 'Impresilk');
  assert.ok(!semEmpresa.empresa);
  assert.equal(semEmpresa.gestor, 'a');
});

test('a consulta prioriza o cargo cadastrado e só entrega campos do organograma', () => {
  const foto =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const quadro = consultar([
    ficha('a', {
      cargoLivre: 'Rótulo antigo',
      areaId: 'area-b',
      setor: 'Setor de teste',
      subarea: 'Subárea de teste',
      fotoDataUrl: foto,
      salario: 'reservado',
      contato: 'reservado',
      registro: { extra: 'reservado' },
    }),
  ]);
  assert.deepEqual(Object.keys(quadro).sort(), ['areas', 'data', 'pessoas']);
  assert.equal(typeof quadro.data, 'string');
  assert.ok(quadro.data.trim());
  assert.deepEqual(quadro.areas, ['Área A', 'Área B']);
  assert.deepEqual(quadro.pessoas, [
    {
      id: 'a',
      nome: 'Pessoa de teste',
      empresa: 'Impresilk',
      cargo_id: 'cargo-a',
      cargo: 'Cargo de teste',
      area_id: 'area-b',
      area: 'Área B',
      setor: 'Setor de teste',
      subarea: 'Subárea de teste',
      gestor: null,
      tecnicas: 'Conferência',
      comportamentais: 'Comunicação',
      fotoDataUrl: foto,
    },
  ]);
});

test('o cargo livre só substitui o ausente, sem expor chefia externa nem competências removidas', () => {
  const { pessoas } = consultar([
    ficha('a', { cargoId: 'desconhecido', cargoLivre: 'Livre A', gestorId: 'inexistente' }),
    ficha('b', { cargoId: 'cargo-x', cargoLivre: 'Livre B', gestorId: 'fora' }),
    ficha('fora', { empresa: 'Outra empresa' }),
  ]);
  assert.equal(pessoas.length, 2);
  assert.equal(pessoas.find((p) => p.id === 'a').cargo, 'Livre A');
  assert.equal(pessoas.find((p) => p.id === 'b').cargo, 'Livre B');
  for (const pessoa of pessoas) {
    assert.equal(pessoa.gestor, null);
    assert.ok(!pessoa.tecnicas && !pessoa.comportamentais);
  }
});

test('foto remota ou em formato não permitido é removida sem excluir a ficha', () => {
  const { pessoas } = consultar([
    ficha('a', { fotoDataUrl: 'https://teste.invalid/imagem.jpg' }),
    ficha('b', { fotoDataUrl: 'data:image/svg+xml;base64,AA==' }),
  ]);
  assert.equal(pessoas.length, 2);
  for (const pessoa of pessoas) assert.equal(pessoa.fotoDataUrl, null);
});

test('quadro vazio ou sem fichas elegíveis não é uma consulta válida', () => {
  assert.throws(() => consultar([]));
  assert.throws(() => consultar([ficha('a', { statusId: 'inativo' })]));
});

test('duas fichas elegíveis não podem compartilhar a mesma identidade', () => {
  assert.throws(() => consultar([ficha('a'), ficha('a', { nome: 'Outra pessoa de teste' })]));
});

test('consulta direta lê apenas as três coleções projetadas, falhas e cadastros incompletos bloqueiam o quadro', async () => {
  const { carregarEquipe } = await import('../supabase/functions/painel-organograma/equipe.mjs');
  const fontes = {
    areas: [{ id: 'area-a', nome: 'Área A' }],
    cargos: [{ id: 'cargo-a', nome: 'Cargo A' }],
    colaboradores: [ficha('id-a')],
  };
  let falhar = false;
  const sb = {
    from(tabela) {
      assert.equal(tabela, 'registros');
      let tipo;
      return {
        select(campos) {
          assert.doesNotMatch(campos, /\*|salario|documento|cpf|telefone|email|registro(,|$)/i);
          return this;
        },
        eq(coluna, valor) {
          if (coluna === 'colecao') tipo = valor;
          else assert.deepEqual([coluna, valor], ['apagado', false]);
          return this;
        },
        order() {
          return this;
        },
        or() {
          return this;
        },
        async range() {
          return falhar && tipo === 'areas' ? { error: {} } : { data: fontes[tipo] };
        },
      };
    },
  };
  const resultado = await carregarEquipe(sb);
  assert.equal(resultado.pessoas.length, 1);
  assert.equal(resultado.pessoas[0].cargo, 'Cargo A');
  assert.equal(resultado.pessoas[0].area, 'Área A');
  falhar = true;
  await assert.rejects(carregarEquipe(sb));
  falhar = false;
  fontes.areas = [];
  await assert.rejects(carregarEquipe(sb));
});
