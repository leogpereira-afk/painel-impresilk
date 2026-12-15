import { idsLideres, camposLideranca } from './organograma-lideranca.mjs';
import { funcaoChefia } from './chefia.mjs';
import { validarEquipes } from './equipes-setor.mjs';
import { normalizar } from './organograma-motor.mjs';

const modelo = [
  ['diretoria', 'Diretoria', '', 'Direção'],
  ['comercial', 'Comercial', 'diretoria', 'Comercial'],
  ['recepcao', 'Recepção e triagem', 'comercial', 'Comercial'],
  ['financeiro', 'Financeiro e RH', 'diretoria', 'Gestão'],
  ['arte', 'Arte', 'diretoria', 'Criação'],
  ['producao', 'Coordenação de Produção', 'diretoria', 'Produção'],
  ['impressao', 'Impressão', 'producao', 'Impressão'],
  ['laser', 'Laser e UV', 'producao', 'Digital'],
  ['acabamento', 'Acabamento', 'producao', 'Produção'],
  ['router', 'Router e Plasma', 'producao', 'Industrial'],
  ['serralheria', 'Serralheria', 'producao', 'Industrial'],
  ['montagem', 'Montagem e Letras', 'producao', 'Montagem'],
  ['pintura', 'Pintura', 'producao', 'Criação'],
  ['instalacao', 'Instalação', 'producao', 'Campo'],
];
export const areas = [...new Set(modelo.map((row) => row[3]))];
export const separar = (s) => [
  ...new Set(
    s
      .split(/[,;\n]/)
      .map((x) => x.trim())
      .filter(Boolean)
  ),
];
export function estrutura(inicio = {}) {
  const pessoas = [],
    setores = [];
  for (const [id, nome, pai, area] of modelo) {
    const lista = inicio[id] || [];
    setores.push({
      id,
      nome,
      pai,
      area,
      ativo: true,
      dono: lista.find((p) => p[3])?.[0] || '',
      ...(lista.filter((p) => p[3]).length > 1
        ? {
            coLideres: lista
              .filter((p) => p[3])
              .slice(1)
              .map((p) => p[0]),
          }
        : {}),
      alvo: lista.length,
      skills: [],
    });
    for (const [chave, n, cargo] of lista) {
      pessoas.push({
        id: chave,
        nome: n,
        cargo: cargo || nome,
        setorId: id,
        ativo: true,
        ausente: false,
        skills: [],
        vinculo: '',
      });
    }
  }
  return {
    setores,
    pessoas,
    vagas: [],
    cobertura: [],
    parametros: { limites: {}, feriados: [] },
    historico: [],
  };
}
export function validar(e) {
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
    if (!p.nome?.trim() || !p.cargo?.trim() || !Array.isArray(p.skills) || !setores.has(p.setorId))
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

function editarSetor(antigo, dados) {
  const novo = { ...antigo, ...dados };
  if (!novo.ativo) return { ...novo, ...camposLideranca([]), gerentes: [] };
  if (antigo.dono && !novo.dono && dados.coLideres === undefined) novo.coLideres = [];
  if (dados.gerentes === undefined && antigo.gerentes) novo.gerentes = antigo.gerentes;
  if (novo.gerentes !== undefined) {
    if (!Array.isArray(novo.gerentes)) throw Error('Confira os gerentes do setor.');
    const anteriores = new Set(antigo.gerentes);
    const lideres = new Set(idsLideres(novo));
    // Descarte só vínculos antigos de quem saiu. Novos IDs inválidos devem ser recusados.
    novo.gerentes = novo.gerentes.filter((id) => lideres.has(id) || !anteriores.has(id));
  }
  return novo;
}

function historicoLideranca(antigo, novo, pessoas) {
  const gerentes = new Set(novo.gerentes);
  const anteriores = antigo.gerentes || [];
  if (
    idsLideres(antigo).join('|') === idsLideres(novo).join('|') &&
    anteriores.length === gerentes.size &&
    anteriores.every((id) => gerentes.has(id))
  )
    return '';
  const porId = new Map(pessoas.map((p) => [p.id, p]));
  const nomes = (s) =>
    idsLideres(s)
      .map((id) => funcaoChefia(s, porId.get(id) ?? id) + ' · ' + porId.get(id)?.nome)
      .join(', ') || 'Sem líder';
  return ' · Liderança · ' + nomes(antigo) + ' → ' + nomes(novo);
}

export function registrar(estado, tipo, valor, em) {
  const e = structuredClone(estado);
  let acao = '';
  if (tipo === 'equipes') {
    const s = e.setores.find((s) => s.ativo && s.id === valor.id);
    if (!s) throw Error('O setor não está mais disponível.');
    if (!Array.isArray(valor.equipes)) throw Error('Confira as equipes.');
    s.equipes = structuredClone(valor.equipes);
    acao =
      'Equipes · ' +
      s.nome +
      ' · ' +
      (s.equipes.map((g) => g.nome + ' (' + g.membros.length + ')').join(', ') || 'Sem equipes');
  } else if (tipo === 'parametros') {
    e.parametros = valor;
    acao = 'Parâmetros dos faróis e dias úteis atualizados';
  } else if (tipo === 'cobertura') {
    e.cobertura = e.cobertura.filter((c) => c.titularId !== valor.titularId);
    e.cobertura.push(...valor.ids.map((substitutoId) => ({ titularId: valor.titularId, substitutoId })));
    const nome = (id) => e.pessoas.find((p) => p.id === id)?.nome;
    acao =
      'Cobertura de ' + nome(valor.titularId) + ' · ' + (valor.ids.map(nome).join(', ') || 'Sem substituto');
  } else {
    const antigo = e[tipo].find((v) => v.id === valor.id);
    if (tipo === 'setores' && antigo) valor = editarSetor(antigo, valor);
    if (tipo === 'pessoas' && antigo) valor = { ...antigo, ...valor };
    const setor = (id) => e.setores.find((s) => s.id === id)?.nome;
    const operacao = !antigo
      ? 'Inclusão'
      : antigo.ativo && !valor.ativo
        ? 'Desativação'
        : antigo.aberta && !valor.aberta
          ? 'Vaga encerrada'
          : antigo.setorId !== valor.setorId
            ? 'Mudança de setor'
            : 'Atualização';
    acao =
      operacao +
      ' · ' +
      (valor.nome || valor.cargo) +
      (valor.setorId
        ? ' · ' +
          (antigo && antigo.setorId !== valor.setorId ? setor(antigo.setorId) + ' para ' : '') +
          setor(valor.setorId)
        : '');
    if (tipo === 'pessoas' && antigo && (!valor.ativo || antigo.setorId !== valor.setorId)) {
      e.setores.forEach((s) => {
        const ids = idsLideres(s);
        if (ids.includes(valor.id)) {
          const gerente = s.gerentes?.includes(valor.id);
          if (gerente) s.gerentes = s.gerentes.filter((id) => id !== valor.id);
          Object.assign(s, camposLideranca(ids.filter((id) => id !== valor.id)));
          acao += (gerente ? ' · Saiu da gerência de ' : ' · Saiu da liderança de ') + s.nome;
        }
        for (const grupo of s.equipes || [])
          if (grupo.membros.includes(valor.id)) {
            grupo.membros = grupo.membros.filter((id) => id !== valor.id);
            acao += ' · Saiu de ' + grupo.nome;
          }
      });
      e.cobertura = e.cobertura.filter((c) => c.titularId !== valor.id && c.substitutoId !== valor.id);
    }
    if (tipo === 'setores' && antigo) {
      acao += historicoLideranca(antigo, valor, e.pessoas);
      if (valor.alvo !== antigo.alvo) acao += ' · Quadro previsto de ' + antigo.alvo + ' para ' + valor.alvo;
    }
    if (antigo) Object.assign(antigo, valor);
    else e[tipo].push({ ...valor, id: crypto.randomUUID() });
  }
  e.historico.unshift({ em, acao });
  return validar(e);
}
export function combina(s, termo) {
  return normalizar(
    [
      s.nome,
      s.area,
      ...(s.equipes || []).map((g) => g.nome),
      ...s.skills,
      ...s.equipe.flatMap((p) => {
        const funcao = funcaoChefia(s, p);
        return [p.nome, p.cargo, ...p.skills, funcao, funcao === 'Gerente' ? 'Gerência' : ''];
      }),
    ].join(' ')
  ).includes(normalizar(termo));
}

export function necessidade(estado, setorId, desconsiderar = '') {
  const alvo = estado.setores.find((s) => s.id === setorId)?.alvo ?? 0;
  const quadro = estado.pessoas.filter((p) => p.ativo && p.setorId === setorId).length;
  const vagas = estado.vagas
    .filter((v) => v.setorId === setorId && v.aberta && v.id !== desconsiderar)
    .reduce((n, v) => n + v.quantidade, 0);
  return { alvo, quadro, vagas, pendente: Math.max(0, alvo - quadro - vagas) };
}
export function estadoPessoa(p) {
  if (p.ausente) return 'Ausente';
  if (p.cor !== 'cinza') return undefined;
  const medidas = p.metricas.filter((m) => Number.isFinite(m.valor));
  if (!medidas.length) return 'Sem dado';
  return medidas.some((m) => !m.velha) ? 'Sem limite' : 'Desatualizado';
}

// O servidor pode demorar ou falhar ao consultar a versão recém-gravada.
// Desvincule apenas as atribuições individuais incompatíveis com essa versão.
export function revalidarAtribuicoes(dados, anterior, atual) {
  const origem = new Map((anterior?.pessoas || []).filter((p) => p.ativo).map((p) => [p.id, p]));
  const preservados = new Map();
  for (const p of atual.pessoas) {
    const antes = origem.get(p.id);
    if (p.ativo && antes && p.setorId === antes.setorId && p.vinculo === antes.vinculo) {
      preservados.set(p.id, p.setorId);
    }
  }
  const copia = structuredClone(dados);
  for (const m of copia.metricas) {
    const valido = (id) => preservados.has(id) && preservados.get(id) === m.setorId;
    for (const id of Object.keys(m.porPessoa || {})) {
      if (!valido(id)) delete m.porPessoa[id];
    }
    for (const item of m.itens || []) {
      if (item.pessoaId && !valido(item.pessoaId)) delete item.pessoaId;
    }
  }
  return copia;
}
