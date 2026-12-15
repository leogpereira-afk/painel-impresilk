import { idsLideres, camposLideranca } from './organograma-lideranca.mjs';
import { funcaoChefia } from './chefia.mjs';
import { validar } from '../../../supabase/functions/painel-organograma/modelo.mjs';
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
export { validar };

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
