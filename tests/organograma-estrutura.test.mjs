import test from 'node:test';
import assert from 'node:assert/strict';
import {
  estadoPessoa,
  necessidade,
  combina,
  estrutura,
  registrar,
  separar,
  validar,
} from '../src/components/organograma/estrutura.mjs';
import { classificarPergunta, responder } from '../src/components/organograma/assistente.mjs';
import { realocar } from '../src/components/organograma/mapa.mjs';
import { avaliar, porPosto } from '../src/components/organograma/organograma-motor.mjs';

const em = '2026-08-25T13:00:00.000Z';
const iniciar = () =>
  estrutura({
    comercial: [
      ['a', 'Pessoa Alfa', 'Vendas', true],
      ['b', 'Pessoa Beta', 'Vendas'],
    ],
    arte: [['c', 'Pessoa Gama', 'Desenho', true]],
  });
const setor = (e, id) => e.setores.find((s) => s.id === id);
const pessoa = (e, id) => e.pessoas.find((p) => p.id === id);
const salvar = (e, t, v) => registrar(e, t, v, em);
const vaga = {
  setorId: 'arte',
  cargo: 'Desenho',
  motivo: 'Fila em alta',
  quantidade: 2,
  urgencia: 'Alta',
  aberta: true,
};
const pares = [
  { titularId: 'c', substitutoId: 'a' },
  { titularId: 'b', substitutoId: 'c' },
];

test('estrutura inicial usa grupos editáveis e só recebe pessoas por vínculo explícito', () => {
  const e = validar(iniciar());
  assert.equal(e.setores.length, 14);
  assert.equal(estrutura().pessoas.length, 0);
  assert.equal(setor(e, 'recepcao').pai, 'comercial');
  assert.equal(setor(e, 'laser').pai, 'producao');
  assert.equal(setor(e, 'comercial').alvo, 2);
  assert.equal(setor(e, 'comercial').dono, 'a');
  assert.ok(e.pessoas.every((p) => p.ativo && !p.vinculo && !p.ausente));
  assert.deepEqual(separar(' Cor, Layout; Cor\n Orçamento ,, '), ['Cor', 'Layout', 'Orçamento']);
});

test('cadastrar e realocar setor e pessoa preserva o estado anterior e registra as ações', () => {
  const antes = iniciar();
  const novo = salvar(antes, 'setores', {
    nome: 'Revisão',
    area: 'Arte',
    pai: 'arte',
    dono: '',
    alvo: 2,
    ativo: true,
    skills: ['Revisão'],
  });
  const id = novo.setores.at(-1).id;
  assert.ok(id && !setor(antes, id));
  const comPessoa = salvar(novo, 'pessoas', {
    nome: 'Pessoa Delta',
    cargo: 'Revisão',
    setorId: id,
    skills: ['Revisão'],
    ativo: true,
    ausente: false,
    vinculo: '',
  });
  const p = comPessoa.pessoas.at(-1);
  assert.ok(p.id && !pessoa(novo, p.id));
  const promovido = salvar(comPessoa, 'setores', { ...setor(comPessoa, id), pai: 'diretoria', dono: p.id });
  assert.equal(setor(promovido, id).pai, 'diretoria');
  assert.equal(setor(comPessoa, id).pai, 'arte');
  assert.equal(promovido.historico.length, 3);
  assert.ok(promovido.historico.every((h) => h.em === em && h.acao));
  assert.match(promovido.historico.at(-1).acao, /Revisão/);
  assert.deepEqual(antes, iniciar());
});

test('mudança de lotação e desligamento limpam a chefia e ambos os sentidos da cobertura', () => {
  const e = iniciar();
  e.cobertura = pares;
  for (const mudanca of [{ setorId: 'laser' }, { ativo: false }]) {
    const atual = salvar(e, 'pessoas', { ...pessoa(e, 'c'), ...mudanca });
    assert.equal(setor(atual, 'arte').dono, '');
    assert.deepEqual(atual.cobertura, []);
    assert.ok(pessoa(atual, 'c'));
    assert.match(atual.historico[0].acao, /Pessoa Gama/);
    if (mudanca.setorId) assert.match(atual.historico[0].acao, /Arte.*Laser/);
    else assert.ok(!porPosto(atual.pessoas, atual.cobertura).some((p) => p.id === 'c'));
  }
  assert.equal(setor(e, 'arte').dono, 'c');
  assert.deepEqual(e.cobertura, pares);
});

test('gerentes são opcionais, exclusivos e restritos à liderança ativa do próprio setor', () => {
  const e = iniciar();
  assert.equal(setor(validar(e), 'comercial').gerentes, undefined);
  for (const gerentes of [null, 'a', [null], [1], [''], ['a', 'a'], ['b'], ['c'], ['fantasma']]) {
    const copia = structuredClone(e);
    setor(copia, 'comercial').gerentes = gerentes;
    assert.throws(() => validar(copia), /gerente/i);
    assert.throws(() => salvar(e, 'setores', { id: 'comercial', gerentes }), /gerente/i);
  }
  const inativo = iniciar();
  setor(inativo, 'comercial').gerentes = ['a'];
  pessoa(inativo, 'a').ativo = false;
  assert.throws(() => validar(inativo), /ativa/i);
});

test('trocar apenas o papel atualiza o histórico e a busca sem duplicar a lotação', () => {
  const ler = (e) => setor(avaliar(e, { fontes: [], metricas: [], historico: [] }, em), 'comercial');
  const e = iniciar();
  assert.equal(combina(ler(e), 'líder'), true);
  assert.equal(combina(ler(e), 'gerente'), false);
  const promovido = salvar(e, 'setores', { id: 'comercial', gerentes: ['a'] });
  assert.match(promovido.historico[0].acao, /Comercial.*Líder.*Pessoa Alfa.*Gerente.*Pessoa Alfa/);
  const s = ler(promovido);
  assert.equal(combina(s, 'gerente'), true);
  assert.equal(combina(s, 'gerencia'), true);
  assert.equal(combina(s, 'líder'), false);
  assert.equal(s.efetivo, 2);
  assert.equal(necessidade(promovido, 'comercial').quadro, 2);
  const misto = salvar(promovido, 'setores', { id: 'comercial', coLideres: ['b'] });
  assert.equal(combina(ler(misto), 'líder'), true);
  assert.equal(combina(ler(misto), 'gerência'), true);
  const sem = salvar(misto, 'setores', { id: 'comercial', gerentes: [] });
  assert.match(sem.historico[0].acao, /Gerente.*Pessoa Alfa.*Líder.*Pessoa Alfa/);
  assert.equal(combina(ler(sem), 'gerência'), false);
  assert.equal(setor(e, 'comercial').gerentes, undefined);
});

test('reordenar pessoas e editar a liderança preserva os gerentes que continuam na função', () => {
  const e = salvar(iniciar(), 'setores', { id: 'comercial', coLideres: ['b'], gerentes: ['a', 'b'] });
  const ausente = salvar(e, 'pessoas', { id: 'a', ausente: true });
  assert.deepEqual(setor(ausente, 'comercial').gerentes, ['a', 'b']);
  assert.match(ausente.historico[0].acao, /Atualização.*Pessoa Alfa/);
  const ordenado = realocar(ausente, 'b', 'comercial', 'a', em);
  const invertido = salvar(ordenado, 'setores', { id: 'comercial', dono: 'b', coLideres: ['a'] });
  assert.deepEqual(setor(invertido, 'comercial').gerentes, ['a', 'b']);
  const renomeado = salvar(invertido, 'setores', { id: 'comercial', nome: 'Vendas' });
  assert.deepEqual(setor(renomeado, 'comercial').gerentes, ['a', 'b']);
  assert.doesNotMatch(renomeado.historico[0].acao, /Liderança|Quadro previsto|undefined/);
  for (const dados of [{ id: 'comercial' }, setor(renomeado, 'comercial')]) {
    const um = salvar(renomeado, 'setores', { ...dados, coLideres: [] });
    assert.deepEqual(setor(um, 'comercial').gerentes, ['b']);
    assert.match(um.historico[0].acao, /Gerente.*Pessoa Alfa/);
    const vazio = salvar(um, 'setores', { id: 'comercial', dono: '' });
    assert.deepEqual(setor(vazio, 'comercial').gerentes, []);
    assert.match(vazio.historico[0].acao, /Pessoa Beta.*Sem líder/);
  }
  assert.deepEqual(setor(e, 'comercial').gerentes, ['a', 'b']);
});

test('transferir, desligar e encerrar setor removem apenas os vínculos de gerência correspondentes', () => {
  const e = salvar(iniciar(), 'setores', { id: 'comercial', coLideres: ['b'], gerentes: ['a', 'b'] });
  const movido = realocar(e, 'a', 'arte', '', em);
  assert.equal(setor(movido, 'comercial').dono, 'b');
  assert.deepEqual(setor(movido, 'comercial').gerentes, ['b']);
  assert.deepEqual(setor(movido, 'arte'), setor(e, 'arte'));
  assert.match(movido.historico[0].acao, /Pessoa Alfa.*gerência de Comercial/i);
  const fim = salvar(movido, 'pessoas', { ...pessoa(movido, 'b'), ativo: false });
  assert.deepEqual(setor(fim, 'comercial').gerentes, []);
  assert.match(fim.historico[0].acao, /Pessoa Beta.*gerência de Comercial/i);
  const arte = salvar(fim, 'setores', { id: 'arte', gerentes: ['c'] });
  const encerrar = { ...setor(arte, 'arte'), ativo: false };
  assert.throws(() => salvar(arte, 'setores', encerrar), /pessoas ativas/i);
  const semAlfa = realocar(arte, 'a', 'laser', '', em);
  const semGama = realocar(semAlfa, 'c', 'laser', '', em);
  const encerrado = salvar(semGama, 'setores', encerrar);
  assert.equal(setor(encerrado, 'arte').dono, '');
  assert.deepEqual(setor(encerrado, 'arte').gerentes, []);
  assert.deepEqual(setor(e, 'comercial').gerentes, ['a', 'b']);
});

test('não aceita ciclos, setores órfãos, responsáveis externos e vínculos repetidos', () => {
  for (const alterar of [
    (e) => {
      setor(e, 'diretoria').pai = 'laser';
    },
    (e) => {
      setor(e, 'laser').pai = 'inexistente';
    },
    (e) => {
      setor(e, 'producao').ativo = false;
    },
    (e) => {
      setor(e, 'arte').dono = 'a';
    },
    (e) => {
      pessoa(e, 'c').ativo = false;
    },
    (e) => {
      pessoa(e, 'a').vinculo = pessoa(e, 'b').vinculo = 'ref';
    },
    (e) => {
      setor(e, 'arte').alvo = -1;
    },
    (e) => {
      setor(e, 'arte').alvo = 1.5;
    },
    (e) => {
      pessoa(e, 'b').id = 'c';
    },
    (e) => {
      pessoa(e, 'b').cargo = '  ';
    },
    (e) => {
      e.setores.forEach((s) => (s.ativo = false));
    },
  ]) {
    const e = iniciar();
    alterar(e);
    assert.throws(() => validar(e), Error);
  }
});

test('identificadores ausentes são recusados como no servidor', () => {
  const e = iniciar();
  delete pessoa(e, 'b').id;
  assert.throws(() => validar(e), Error);
});

test('cobertura considera cargo e setor, substitutos ausentes e desativados não cobrem o posto', () => {
  const e = iniciar();
  pessoa(e, 'b').cargo = ' VÉNDAS ';
  const cobertura = salvar(e, 'cobertura', { titularId: 'c', ids: ['a', 'b'] });
  const postos = (estado) => porPosto(estado.pessoas, estado.cobertura);
  assert.ok(postos(e).find((p) => p.id === 'c').descoberto);
  assert.ok(!postos(e).find((p) => p.id === 'b').unico);
  assert.ok(!postos(cobertura).find((p) => p.id === 'c').descoberto);
  const uma = salvar(cobertura, 'cobertura', { titularId: 'c', ids: ['b'] });
  assert.deepEqual(uma.cobertura, [{ titularId: 'c', substitutoId: 'b' }]);
  pessoa(uma, 'b').ausente = true;
  assert.ok(postos(uma).find((p) => p.id === 'c').descoberto);
  const sem = salvar(uma, 'cobertura', { titularId: 'c', ids: [] });
  assert.deepEqual(sem.cobertura, []);
  for (const id of ['c', 'inexistente'])
    assert.throws(() => salvar(e, 'cobertura', { titularId: 'c', ids: [id] }));
  pessoa(uma, 'b').ativo = false;
  assert.throws(() => validar(uma));
});

test('pares de cobertura duplicados são rejeitados como na API', () => {
  const e = iniciar();
  e.cobertura = [pares[0], pares[0]];
  assert.throws(() => validar(e));
});

test('vaga aberta impede desativação do setor, vaga encerrada preserva o histórico', () => {
  const e = salvar(iniciar(), 'vagas', { ...vaga, setorId: 'laser' });
  const encerrar = { ...setor(e, 'laser'), ativo: false };
  assert.throws(() => salvar(e, 'setores', encerrar), /vaga/i);
  const fechada = salvar(e, 'vagas', { ...e.vagas[0], aberta: false });
  assert.match(fechada.historico[0].acao, /vaga encerrada/i);
  const fim = salvar(fechada, 'setores', encerrar);
  assert.equal(setor(fim, 'laser').ativo, false);
  assert.equal(fim.vagas.length, 1);
  assert.equal(fim.vagas[0].aberta, false);
  assert.equal(fim.historico.length, 3);
  for (const patch of [
    { quantidade: 0 },
    { quantidade: 1.5 },
    { motivo: '' },
    { cargo: ' ' },
    { setorId: 'inexistente' },
  ]) {
    assert.throws(() => salvar(e, 'vagas', { ...vaga, ...patch }));
  }
});

test('urgência e setor de vaga encerrada seguem os mesmos critérios da API', () => {
  for (const patch of [{ urgencia: 'inválida' }, { aberta: false, setorId: 'inexistente' }]) {
    assert.throws(() => salvar(iniciar(), 'vagas', { ...vaga, ...patch }));
  }
});

test('faróis editáveis admitem um único limite e recusam intervalos inválidos e datas inexistentes', () => {
  const e = iniciar();
  const salvarFaixa = (amarelo, vermelho, feriados = []) =>
    salvar(e, 'parametros', {
      limites: { espera: { amarelo, vermelho } },
      feriados,
    });
  for (const faixa of [
    [2, 2],
    [3, 1],
    [-1, 0],
    [1, Infinity],
    [null, NaN],
  ])
    assert.throws(() => salvarFaixa(...faixa));
  for (const data of ['2026-02-29', '25/08/2026', '2026-14-11'])
    assert.throws(() => salvarFaixa(2, 8, [data]));
  const p = salvarFaixa(null, 0, ['2028-02-29']);
  assert.deepEqual(p.parametros.limites.espera, { amarelo: null, vermelho: 0 });
  assert.deepEqual(p.parametros.feriados, ['2028-02-29']);
  assert.equal(p.historico.length, 1);
});

function diagnostico() {
  const e = salvar(iniciar(), 'vagas', vaga);
  setor(e, 'arte').alvo = 3;
  setor(e, 'arte').skills = ['Revisão', 'Cor'];
  pessoa(e, 'c').skills = ['revisao'];
  e.cobertura = [pares[0]];
  return avaliar(
    e,
    {
      fontes: [{ id: 'teste', ok: true, em }],
      metricas: [
        { id: 'atrasadas', nome: 'Atrasos', valor: 7, fonte: 'teste', setorId: 'comercial' },
        { id: 'fila', nome: 'Fila de arte', valor: 5, carga: true, fonte: 'teste', setorId: 'arte' },
        {
          id: 'aprovacao',
          nome: 'Aceite',
          valor: null,
          nota: 'Falta evento',
          fonte: 'teste',
          setorId: 'arte',
        },
      ],
    },
    em
  ).setores;
}

test('assistente local escolhe intenções, incorpora exemplo autorizado e admite desconhecimento', () => {
  for (const [pergunta, id] of [
    ['Onde está o gargalo?', 'risco'],
    ['Quem substitui quem?', 'cobertura'],
    ['Falta gente?', 'demanda'],
    ['Quais competências faltam?', 'skills'],
    ['O que falta integrar?', 'dados'],
    ['  ', null],
    ['quantos copos?', null],
  ])
    assert.equal(classificarPergunta(pergunta), id, pergunta);
  const treino = [{ id: 'cobertura', frase: 'plantonista alternativo' }];
  assert.equal(classificarPergunta('plantonista alternativo', treino), 'cobertura');
  assert.equal(classificarPergunta('plantonista alternativo'), null);
  assert.equal(
    classificarPergunta('código desconhecido', [{ id: 'externo', frase: 'código desconhecido' }]),
    null
  );
  const resposta = responder('quantos copos?', diagnostico());
  assert.deepEqual(resposta.resultados, []);
  assert.match(resposta.vazio, /não reconheci/i);
});

test('respostas de cobertura, lacunas, vagas e capacitação usam apenas o grupo e os fatos calculados', () => {
  const setores = diagnostico();
  const arte = setores.find((s) => s.id === 'arte');
  assert.equal(combina(arte, 'revisao'), true);
  assert.equal(combina(arte, 'pessoa gama'), true);
  assert.equal(combina(arte, 'pessoa beta'), false);
  assert.deepEqual(arte.necessarias, ['Cor']);
  const obter = (q) => {
    const r = responder(q, setores);
    assert.deepEqual(
      r.resultados.map((x) => x.setor),
      ['arte'],
      q
    );
    return r.resultados[0].detalhe;
  };
  assert.match(obter('quem substitui quem na Arte?'), /Pessoa Gama.*Pessoa Alfa/);
  assert.match(obter('quais competências faltam na Arte?'), /Cor.*Pessoa Gama/);
  assert.match(obter('o que falta integrar na Arte?'), /Aceite.*Falta evento/);
  const carga = obter('precisa de mais gente na Arte?');
  assert.match(carga, /Faltam 2.*Vagas abertas para 2.*5 itens por pessoa/);
  assert.match(carga, /histórico insuficiente/i);
  assert.doesNotMatch(carga, /precisa de mais gente/i);
  assert.deepEqual(
    responder('onde está o gargalo?', setores).resultados.map((x) => x.setor),
    ['comercial']
  );
});

test('uma palavra que termina em arte não restringe a busca ao setor Arte', () => {
  const r = responder('qual parte precisa de atenção?', diagnostico());
  assert.deepEqual(
    r.resultados.map((x) => x.setor),
    ['comercial']
  );
});

test('assistente entende nome de três letras como palavra completa', () => {
  const setores = diagnostico();
  const titular = setores.find((s) => s.id === 'arte').equipe[0];
  titular.nome = 'Luz';
  const r = responder('Quem substitui Luz?', setores);
  assert.equal(r.id, 'cobertura');
  assert.deepEqual(
    r.resultados.map((x) => x.setor),
    ['arte']
  );
  assert.match(r.resultados[0].detalhe, /Luz.*Pessoa Alfa/);
  assert.deepEqual(
    responder('Há risco com as luzes?', setores).resultados.map((x) => x.setor),
    ['comercial']
  );
});

test('assistente prioriza o nome completo quando o primeiro nome coincide com outro cadastro', () => {
  const setores = diagnostico();
  setores.find((s) => s.id === 'comercial').equipe[1].nome = 'Estrela';
  setores.find((s) => s.id === 'arte').equipe[0].nome = 'Estrela Azul';
  const r = responder('Quem substitui ESTRELA AZUL?', setores);
  assert.deepEqual(
    r.resultados.map((x) => x.setor),
    ['arte']
  );
  assert.match(r.resultados[0].detalhe, /Estrela Azul.*Pessoa Alfa/);
  const curto = responder('Quem substitui Estrela?', setores);
  assert.deepEqual(
    curto.resultados.map((x) => x.setor),
    ['comercial']
  );
  assert.doesNotMatch(curto.resultados[0].detalhe, /Pessoa Alfa/);
});

test('competência pesquisada usa apenas vínculos individuais confirmados dentro do recorte', () => {
  const setores = diagnostico();
  const comercial = setores.find((s) => s.id === 'comercial');
  comercial.equipe[0].skills = ['Solda', 'Planilhas'];
  comercial.equipe[1].skills = ['Pintura'];
  const arte = setores.find((s) => s.id === 'arte');
  arte.necessarias = ['Solda'];
  const r = responder('Quem sabe SOLDA?', setores);
  assert.equal(r.id, 'skills');
  assert.deepEqual(
    r.resultados.map((x) => x.setor),
    ['comercial']
  );
  assert.match(r.resultados[0].detalhe, /Pessoa Alfa.*Solda/);
  assert.doesNotMatch(r.resultados[0].detalhe, /Pessoa Beta|Pessoa Gama|Planilhas/);
  assert.deepEqual(responder('Quem sabe solda na Arte?', setores).resultados, []);
  assert.deepEqual(responder('Quem sabe corte?', setores).resultados, []);
  const r2 = responder('Quem sabe revisão?', setores);
  assert.deepEqual(
    r2.resultados.map((x) => x.setor),
    ['arte']
  );
  assert.match(r2.resultados[0].detalhe, /Pessoa Gama.*revisao/);
});

test('o nome de uma área não certifica a habilidade nem amplia uma pergunta restrita a outro setor', () => {
  const setores = diagnostico();
  const comercial = setores.find((s) => s.id === 'comercial');
  comercial.equipe[0].skills = ['Pintura', 'Arte'];
  comercial.equipe[1].skills = ['Solda', 'Solda MIG'];
  assert.deepEqual(
    responder('Quem sabe pintura?', setores).resultados.map((x) => x.setor),
    ['comercial']
  );
  assert.deepEqual(responder('Quem sabe fazer pintura na Arte?', setores).resultados, []);
  const r = responder('Quem sabe solda MIG?', setores);
  assert.equal(r.resultados[0].detalhe, 'Pessoa Beta · Solda MIG');
});

test('Uma segunda abertura considera apenas a quantidade ainda sem vaga registrada', () => {
  const estado = estrutura({
    arte: [
      ['um', 'Pessoa A', 'Posto A'],
      ['dois', 'Pessoa B', 'Posto B'],
    ],
  });
  estado.setores.find((s) => s.id === 'arte').alvo = 5;
  estado.vagas = [
    { id: 'a', setorId: 'arte', aberta: true, quantidade: 2 },
    { id: 'b', setorId: 'arte', aberta: false, quantidade: 6 },
    { id: 'c', setorId: 'producao', aberta: true, quantidade: 4 },
  ];
  assert.deepEqual(necessidade(estado, 'arte'), { alvo: 5, quadro: 2, vagas: 2, pendente: 1 });
  assert.equal(necessidade(estado, 'arte', 'a').pendente, 3);
  estado.vagas[0].quantidade = 4;
  assert.equal(necessidade(estado, 'arte').pendente, 0);
});
test('Selo individual distingue número sem regra, valor desatualizado e falta de dado', () => {
  const p = { cor: 'cinza', metricas: [{ valor: null }] };
  assert.equal(estadoPessoa(p), 'Sem dado');
  p.metricas.push({ valor: 0, velha: true });
  assert.equal(estadoPessoa(p), 'Desatualizado');
  p.metricas.push({ valor: 0, velha: false });
  assert.equal(estadoPessoa(p), 'Sem limite');
  assert.equal(estadoPessoa({ ...p, ausente: true }), 'Ausente');
  assert.equal(estadoPessoa({ ...p, cor: 'amarelo' }), undefined);
});

test('Uma ficha editada perde toda atribuição antiga até uma nova leitura, preservando os totais', async () => {
  const { revalidarAtribuicoes } = await import('../src/components/organograma/estrutura.mjs');
  const e = iniciar();
  pessoa(e, 'a').vinculo = 'origem';
  const dados = {
    metricas: [
      {
        setorId: 'comercial',
        valor: 42,
        porPessoa: { a: 32, b: 10 },
        itens: [{ pessoaId: 'a' }, { pessoaId: 'b' }],
      },
      { setorId: 'comercial', itens: [{ pessoaId: 'a' }] },
    ],
  };
  for (const alteracao of [{ vinculo: 'destino' }, { ativo: false }, { setorId: 'arte' }]) {
    const novo = structuredClone(e);
    Object.assign(pessoa(novo, 'a'), alteracao);
    const [m, outra] = revalidarAtribuicoes(dados, e, novo).metricas;
    assert.equal(m.valor, 42);
    assert.deepEqual(m.porPessoa, { b: 10 });
    assert.deepEqual(m.itens, [{}, { pessoaId: 'b' }]);
    assert.deepEqual(outra.itens, [{}]);
  }
  assert.equal(dados.metricas[0].porPessoa.a, 32);
  assert.equal(dados.metricas[0].itens[0].pessoaId, 'a');
  assert.deepEqual(revalidarAtribuicoes(dados, e, e), dados);
  assert.deepEqual(revalidarAtribuicoes({ metricas: [] }, null, e), { metricas: [] });
});
