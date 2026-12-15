import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerArquivo, arquivoPrivado } from '../src/components/organograma/arquivo.mjs';
import {
  chefias,
  funcaoChefia,
  equipePorChefia,
  tituloChefias,
} from '../src/components/organograma/chefia.mjs';
import { estrutura } from '../src/components/organograma/estrutura.mjs';
import { avaliar } from '../src/components/organograma/organograma-motor.mjs';
const exemplo = () =>
  estrutura({
    diretoria: [
      ['a', 'Pessoa A', 'Liderança', true],
      ['b', 'Pessoa B', 'Coordenador', true],
      ['c', 'Pessoa C', 'CEO', true],
      ['d', 'Pessoa D', 'Analista'],
    ],
  });
test('ordena CEO, gerência e liderança, sem alterar cargos, somar em dobro ou mudar a ordem de cadastro', () => {
  const e = exemplo();
  e.setores[0].gerentes = ['b'];
  const s = avaliar(e, lerArquivo().dados, '2026-12-15T14:00:00Z').setores[0];
  assert.equal(s.efetivo, 4);
  assert.equal(tituloChefias(s), 'Gerência e liderança');
  assert.deepEqual(
    chefias(s).map((p) => funcaoChefia(s, p)),
    ['CEO', 'Gerente', 'Líder']
  );
  assert.deepEqual(
    equipePorChefia(s).map((p) => p.id),
    ['c', 'b', 'a', 'd']
  );
  assert.deepEqual(
    s.equipe.map((p) => p.id),
    ['a', 'b', 'c', 'd']
  );
  assert.equal(s.equipe[1].cargo, 'Coordenador');
  assert.equal(funcaoChefia(s, 'd'), '');
});
test('arquivo privado preserva gerência, sem transferir sugestões, perfis sem vínculo ou dados de sessão', () => {
  const e = exemplo();
  e.setores[0].gerentes = ['a', 'b'];
  e.pessoas[0].rhId = 'retrato';
  const foto = { fotoDataUrl: 'data:image/png;base64,AAAA', nome: 'Ficha' };
  const pacote = arquivoPrivado({
    estado: e,
    sugestoes: { livre: 'avulso' },
    retratos: { retrato: foto, avulso: foto },
    aviso: 'Reservado',
  });
  const lido = lerArquivo(JSON.parse(JSON.stringify(pacote)));
  assert.deepEqual(lido.estado, e);
  assert.deepEqual(Object.keys(lido.retratos), ['retrato']);
  assert.equal(lido.retratos.retrato.nome, 'Pessoa A');
  assert.equal(lido.sugestoes, undefined);
  assert.equal(lido.aviso, undefined);
});
test('abre exportação antiga, recusa arquivo incompatível e ignora URLs de foto que saem do navegador', () => {
  const estado = exemplo();
  estado.pessoas[1].rhId = 'ficha';
  assert.deepEqual(lerArquivo(estado).estado, estado);
  assert.deepEqual(
    lerArquivo(arquivoPrivado({ estado, retratos: { ficha: { fotoDataUrl: 'https://example.invalid/x' } } }))
      .retratos,
    {}
  );
  assert.throws(() => lerArquivo({ formato: 'errado', estado }));
  assert.throws(() => lerArquivo({ ...estado, setores: [] }));
  assert.throws(() => lerArquivo({ ...arquivoPrivado({ estado }), dados: { metricas: [null] } }));
});
