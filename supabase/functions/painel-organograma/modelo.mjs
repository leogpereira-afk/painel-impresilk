// Modelo puro compartilhado pela tela e pela função. Nenhuma consulta ou gravação no RH.
// O primeiro identificador mantém a compatibilidade com as estruturas antigas.
// A ordem serve apenas para apresentação. As lideranças têm o mesmo destaque.
export function idsLideres(setor) {
  return setor.dono ? [setor.dono, ...(setor.coLideres || [])] : [];
}

const formatoUUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
export const limparEquipe = (s) => (typeof s === 'string' ? s.trim().replace(/\s+/g, ' ') : '');
export const chaveEquipe = (s) =>
  limparEquipe(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export const maxEquipes = 100;

// O chamador fornece só a lotação do setor. Ausência não altera o cadastro.
export function validarEquipes(equipes = [], pessoasDoSetor) {
  if (!Array.isArray(equipes) || equipes.length > maxEquipes)
    throw Error('Use uma lista de até 100 equipes por setor.');
  const disponiveis = new Set(pessoasDoSetor.filter((p) => p.ativo).map((p) => p.id));
  const ids = new Set(),
    nomes = new Set(),
    alocados = new Set();
  for (const e of equipes) {
    if (typeof e?.id !== 'string' || !formatoUUID.test(e.id) || ids.has(e.id.toLowerCase()))
      throw Error('Há equipes com identificação inválida ou repetida.');
    const nome = chaveEquipe(e.nome);
    if (!nome || e.nome.length > 80 || e.nome.includes('\0'))
      throw Error('Informe um nome de equipe com até 80 caracteres.');
    if (nomes.has(nome)) throw Error('Já existe uma equipe com esse nome no setor.');
    ids.add(e.id.toLowerCase());
    nomes.add(nome);
    if (!Array.isArray(e.membros)) throw Error('Confira a lista de pessoas da equipe.');
    for (const id of e.membros) {
      if (typeof id !== 'string' || !disponiveis.has(id))
        throw Error('Escolha apenas pessoas ativas deste setor.');
      if (alocados.has(id)) throw Error('Cada pessoa só pode integrar uma equipe no setor.');
      alocados.add(id);
    }
  }
  return equipes;
}

// Principal e funcional são relações dirigidas. As colaborações são
// simétricas e não participam da hierarquia nem dos totais do organograma.
export function validarVinculos(setores) {
  const ativos = new Map(setores.filter((s) => s.ativo).map((s) => [s.id, { acima: 0, abaixo: [] }]));
  const laterais = new Set();
  for (const s of setores) {
    const extras = s.vinculos === undefined ? [] : s.vinculos;
    if (!Array.isArray(extras)) throw Error('Confira a lista de vínculos adicionais do setor.');
    if (extras.length && !s.ativo)
      throw Error('Remova os vínculos adicionais antes de desativar o setor.');
    if (!s.ativo) continue;
    const superiores = new Set(s.pai ? [s.pai] : []);
    for (const v of extras) {
      if (!v || (v.tipo !== 'funcional' && v.tipo !== 'lateral'))
        throw Error('Escolha chefia funcional ou colaboração lateral.');
      if (v.destinoId === s.id) throw Error('Um setor não pode ser ligado a si mesmo.');
      if (!ativos.has(v.destinoId)) throw Error('Escolha um setor ativo como destino da ligação.');
      if (v.descricao !== undefined &&
          (typeof v.descricao !== 'string' || v.descricao.length > 120 || v.descricao.includes('\0')))
        throw Error('Use uma descrição de até 120 caracteres.');
      if (v.tipo === 'lateral') {
        const chave = JSON.stringify([s.id, v.destinoId].sort());
        if (laterais.has(chave)) throw Error('Já existe uma colaboração entre estes setores.');
        laterais.add(chave);
      } else {
        if (superiores.has(v.destinoId)) throw Error('Esse setor já é superior principal ou funcional.');
        superiores.add(v.destinoId);
      }
    }
    for (const id of superiores) {
      if (!ativos.has(id)) throw Error('Escolha um superior ativo.');
      ativos.get(id).abaixo.push(s.id);
    }
    ativos.get(s.id).acima = superiores.size;
  }

  // Ordenação topológica. Um setor com dois superiores entra na fila apenas
  // depois de ambos. Caminhos convergentes são válidos e não repetem cartões.
  const fila = [...ativos.values()].filter((n) => n.acima === 0);
  for (const n of fila) {
    for (const id of n.abaixo) {
      const filho = ativos.get(id);
      if (--filho.acima === 0) fila.push(filho);
    }
  }
  if (fila.length !== ativos.size)
    throw Error('A ligação criaria um ciclo de subordinação entre chefias principais ou funcionais.');
}

export function validar(e) {
  return validarEstrutura(e, false);
}

function validarEstrutura(e, semFichas) {
  const erro = (t) => {
    throw new Error(t);
  };
  if (
    !e ||
    !['setores', 'pessoas', 'cobertura', 'vagas', 'historico'].every((k) => Array.isArray(e[k])) ||
    !e.parametros?.limites ||
    !Array.isArray(e.parametros.feriados)
  )
    erro('Confira o arquivo da estrutura.');
  const index = (l) => new Map(l.map((v) => [v.id, v]));
  for (const l of [e.setores, e.pessoas, e.vagas]) {
    if (
      index(l).size !== l.length ||
      l.some(
        (v) =>
          !v ||
          typeof v.id !== 'string' ||
          Object.hasOwn(Object.prototype, v.id) ||
          v.id === 'prototype' ||
          !/^[a-z0-9][a-z0-9_.:-]{0,99}$/i.test(v.id)
      )
    )
      erro('Há identificadores inválidos ou repetidos.');
  }
  const setores = index(e.setores),
    pessoas = index(e.pessoas);
  if (!e.setores.some((s) => s.ativo)) erro('Mantenha ao menos um setor ativo.');
  for (const s of e.setores) {
    if (
      s.posicao != null &&
      ![s.posicao.x, s.posicao.y].every((v) => Number.isInteger(v) && v >= 0 && v <= 10000)
    )
      erro('Posição de cartão inválida.');
    if (
      !s.nome?.trim() ||
      !Array.isArray(s.skills) ||
      !Number.isInteger(s.alvo) ||
      s.alvo < 0 ||
      s.alvo > 10000
    )
      erro('Confira o nome e o quadro previsto de cada setor.');
    const vistos = new Set();
    for (let cursor = s; cursor; cursor = setores.get(cursor.pai)) {
      if (vistos.has(cursor.id)) erro('Um setor não pode ficar abaixo de si mesmo.');
      vistos.add(cursor.id);
      if (cursor.pai && (!setores.has(cursor.pai) || (cursor.ativo && !setores.get(cursor.pai).ativo)))
        erro('Mova antes os setores subordinados para uma área ativa.');
    }
    if (s.coLideres !== undefined && (!Array.isArray(s.coLideres) || (!s.dono && s.coLideres.length)))
      erro('Confira as lideranças do setor.');
    const lideres = idsLideres(s);
    const chefias = new Set(lideres);
    if (chefias.size !== lideres.length) erro('Uma liderança está repetida.');
    if (lideres.some((id) => !s.ativo || !pessoas.get(id)?.ativo || pessoas.get(id).setorId !== s.id))
      erro('Escolha uma pessoa ativa no próprio setor.');
    if (
      s.gerentes !== undefined &&
      (!Array.isArray(s.gerentes) ||
        new Set(s.gerentes).size !== s.gerentes.length ||
        s.gerentes.some((id) => !chefias.has(id)))
    )
      erro('Escolha gerentes entre as lideranças do setor, sem repetições.');
    validarEquipes(
      s.equipes,
      e.pessoas.filter((p) => p.ativo && p.setorId === s.id)
    );
  }
  validarVinculos(e.setores);
  const vinculos = new Set(),
    fichas = new Set();
  for (const p of e.pessoas) {
    if (
      p.rhId !== undefined &&
      p.rhId !== '' &&
      (typeof p.rhId !== 'string' ||
        !/^[a-z0-9][a-z0-9_.:-]{0,159}$/i.test(p.rhId) ||
        Object.hasOwn(Object.prototype, p.rhId) ||
        p.rhId === 'prototype')
    )
      erro('Confira o identificador da ficha do RH.');
    if (p.ativo && p.rhId) {
      if (fichas.has(p.rhId)) erro('A ficha do RH já está vinculada a outra pessoa ativa.');
      fichas.add(p.rhId);
    }
    if (
      (!semFichas && (!p.nome?.trim() || !p.cargo?.trim())) ||
      !Array.isArray(p.skills) ||
      !setores.has(p.setorId)
    )
      erro('Informe pessoa, cargo e setor.');
    if (p.ativo && !setores.get(p.setorId).ativo) erro('Mova as pessoas ativas antes de encerrar o setor.');
    if (!p.ativo || !p.vinculo) continue;
    if (vinculos.has(p.vinculo)) erro('Esse vínculo de vendedor já está em uso.');
    vinculos.add(p.vinculo);
  }
  for (const v of e.vagas) {
    if (
      !setores.has(v.setorId) ||
      !['Normal', 'Alta', 'Imediata'].includes(v.urgencia) ||
      v.quantidade > 10000
    )
      erro('Confira o setor, a quantidade e a urgência da vaga.');
    if (v.aberta && !setores.get(v.setorId)?.ativo)
      erro('Encerre ou transfira as vagas antes de desativar o setor.');
    if (!v.cargo?.trim() || !v.motivo?.trim() || !Number.isInteger(v.quantidade) || v.quantidade < 1)
      erro('Complete os dados da vaga.');
  }
  if (new Set(e.cobertura.map((c) => c.titularId + '|' + c.substitutoId)).size !== e.cobertura.length)
    erro('Substituto repetido para o mesmo titular.');
  for (const c of e.cobertura)
    if (
      !pessoas.get(c.titularId)?.ativo ||
      !pessoas.get(c.substitutoId)?.ativo ||
      c.titularId === c.substitutoId
    )
      erro('Selecione duas pessoas ativas diferentes.');
  for (const { amarelo: a, vermelho: v } of Object.values(e.parametros.limites)) {
    if (
      [a, v].some((n) => n !== null && (!Number.isFinite(n) || n < 0)) ||
      (a !== null && v !== null && v <= a)
    )
      erro('O limite crítico deve ser maior que o de atenção.');
  }
  if (
    e.parametros.feriados.some(
      (d) =>
        !/^\d{4}-\d\d-\d\d$/.test(d) || isNaN(Date.parse(d)) || new Date(d).toISOString().slice(0, 10) !== d
    )
  )
    erro('Use feriados válidos no formato AAAA-MM-DD.');
  return e;
}

// O mesmo formato projeta os campos editáveis para gravação e rejeita campos
// desconhecidos na leitura. Não há nomes, cargos, retratos ou histórico das fichas.
function conferir(ok) {
  if (!ok) throw Error('Confira o formato e os campos do organograma salvo.');
}
const texto = (v) => {
  conferir(typeof v === 'string' && !v.includes('\0'));
  return v;
};
const numero = (v) => {
  conferir(Number.isFinite(v));
  return v;
};
const booleano = (v) => {
  conferir(typeof v === 'boolean');
  return v;
};
const opcional = (ler) => (v, estrito) => (v === undefined ? undefined : ler(v, estrito));
const anulavel = (ler) => (v, estrito) => (v === null ? null : ler(v, estrito));
const lista = (ler) => (v, estrito) => {
  conferir(Array.isArray(v));
  return Array.from(v, (item) => ler(item, estrito));
};
function conferirObjeto(v) {
  conferir(v && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v)));
}
const objeto = (campos) => (v, estrito) => {
  conferirObjeto(v);
  if (estrito) conferir(Object.keys(v).every((k) => Object.hasOwn(campos, k)));
  const saida = {};
  for (const [k, ler] of Object.entries(campos)) {
    const item = ler(v[k], estrito);
    if (item !== undefined) saida[k] = item;
  }
  return saida;
};
const limite = objeto({ amarelo: anulavel(numero), vermelho: anulavel(numero) });
function limites(v, estrito) {
  conferirObjeto(v);
  return Object.fromEntries(
    Object.entries(v).map(([chave, item]) => {
      conferir(
        /^[a-z0-9][a-z0-9_.:-]{0,199}$/i.test(chave) &&
          !Object.hasOwn(Object.prototype, chave) &&
          chave !== 'prototype'
      );
      return [chave, limite(item, estrito)];
    })
  );
}
const setor = objeto({
  id: texto,
  nome: texto,
  area: texto,
  pai: texto,
  vinculos: opcional(lista(objeto({ destinoId: texto, tipo: texto, descricao: opcional(texto) }))),
  ativo: booleano,
  dono: texto,
  coLideres: opcional(lista(texto)),
  gerentes: opcional(lista(texto)),
  alvo: numero,
  skills: lista(texto),
  posicao: opcional(anulavel(objeto({ x: numero, y: numero }))),
  equipes: opcional(lista(objeto({ id: texto, nome: texto, membros: lista(texto) }))),
});
const projetar = objeto({
  schema: numero,
  setores: lista(setor),
  pessoas: lista(
    objeto({ id: texto, setorId: texto, skills: lista(texto), ausente: booleano, vinculo: texto })
  ),
  cobertura: lista(objeto({ titularId: texto, substitutoId: texto })),
  vagas: lista(
    objeto({
      id: texto,
      setorId: texto,
      cargo: texto,
      urgencia: texto,
      quantidade: numero,
      motivo: texto,
      aberta: booleano,
    })
  ),
  parametros: objeto({ limites, feriados: lista(texto) }),
  fora: lista(texto),
});

export function fichasRH(estado) {
  validar(estado);
  if (!estado.pessoas.length || estado.pessoas.some((p) => p.id !== p.rhId || p.ativo !== true))
    throw Error('Atualize as fichas ativas do RH antes de continuar.');
  return new Map(estado.pessoas.map((p) => [p.id, p]));
}

function conferirFora(fora, fichas) {
  if (new Set(fora).size !== fora.length || fora.some((id) => !fichas.has(id)))
    throw Error('Confira as pessoas fora do organograma.');
}

export function compactar(estadoCompleto, fora = new Set()) {
  const fichas = fichasRH(estadoCompleto);
  conferir(fora instanceof Set);
  conferirFora([...fora], fichas);
  return projetar({ ...estadoCompleto, schema: 1, fora: [...fora] }, false);
}

export function projetarSetor(origem) {
  return setor(origem, false);
}

export function conferirDocumento(documento) {
  if (documento?.schema !== 1) throw Error('Versão do organograma salvo incompatível.');
  const doc = projetar(documento, true);
  const anteriores = new Set(doc.pessoas.map((p) => p.id));
  conferir(anteriores.size > 0);
  conferirFora(doc.fora, anteriores);
  // As relações antigas precisam estar íntegras mesmo antes de excluir desligados.
  validarEstrutura(
    {
      ...doc,
      historico: [],
      pessoas: doc.pessoas.map((p) => ({ ...p, ativo: true })),
    },
    true
  );

  return doc;
}

// Em uma gravação o conjunto deve ser exatamente o do RH consultado no
// servidor, inclusive quem foi ocultado. Uma leitura pode reconciliar mudanças.
export function conferirMapa(quadro, documento) {
  const doc = conferirDocumento(documento);
  const equipe = quadro?.pessoas;
  if (!Array.isArray(equipe) || equipe.length !== doc.pessoas.length)
    throw Error('A equipe do RH mudou. Atualize o organograma antes de salvar.');
  const ids = new Set(equipe.map((p) => p?.id));
  if (ids.size !== equipe.length || doc.pessoas.some((p) => !ids.has(p.id)))
    throw Error('A equipe do RH mudou. Atualize o organograma antes de salvar.');
  return doc;
}
