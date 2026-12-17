// O pai indica a chefia de referência. Os demais vínculos são armazenados
// apenas no setor de origem, sem reproduzir lotação, equipe ou indicadores.
import { validar, validarVinculos } from '../../../supabase/functions/painel-organograma/modelo.mjs';

const principal = (origemId, destinoId) => ({ origemId, destinoId, tipo: 'principal' });
const rotulos = { principal: 'Chefia principal', funcional: 'Chefia funcional', lateral: 'Colaboração' };

export function listarVinculos(setores) {
  const ativos = new Set(setores.filter((s) => s.ativo !== false).map((s) => s.id));
  const lista = [];
  for (const s of setores) {
    if (!ativos.has(s.id)) continue;
    if (s.pai && ativos.has(s.pai)) lista.push(principal(s.id, s.pai));
    for (const { destinoId, tipo, descricao } of s.vinculos || []) {
      if (ativos.has(destinoId))
        lista.push({ origemId: s.id, destinoId, tipo, ...(descricao ? { descricao } : {}) });
    }
  }
  return lista;
}

function retirar(s, v) {
  if (v.tipo === 'principal' && s.pai === v.destinoId) return { ...s, pai: '' };
  const extras = s.vinculos || [];
  const outros = extras.filter((item) => item.tipo !== v.tipo || item.destinoId !== v.destinoId);
  if (outros.length === extras.length) throw Error('A ligação mudou. Confira os vínculos antes de editar.');
  // [] é a confirmação explícita de remoção do último vínculo no servidor.
  return { ...s, vinculos: outros };
}

function acrescentar(s, v) {
  if (v.tipo === 'principal') {
    if (s.pai) throw Error('Este setor já tem chefia principal. Use Trocar superior principal.');
    return { ...s, pai: v.destinoId };
  }
  if (v.descricao != null && typeof v.descricao !== 'string') throw Error('Confira a descrição da ligação.');
  const descricao = v.descricao?.trim();
  const adicional = { destinoId: v.destinoId, tipo: v.tipo, ...(descricao ? { descricao } : {}) };
  return { ...s, vinculos: [...(s.vinculos || []), adicional] };
}

// Construir e validar a proposta inteira antes de aceitar. Trocar uma relação
// significa substituir somente a indicada. A estrutura recebida é imutável.
export function aplicarVinculo(setores, novo, anterior = null) {
  if (!novo && !anterior) throw Error('Selecione uma ligação.');
  const porId = new Map(setores.map((s) => [s.id, s]));
  for (const v of [anterior, novo]) {
    if (!v) continue;
    if (!Object.hasOwn(rotulos, v.tipo)) throw Error('Selecione o tipo de ligação.');
    if (!porId.get(v.origemId)?.ativo || !porId.get(v.destinoId)?.ativo)
      throw Error('Escolha dois setores ativos.');
    if (v.origemId === v.destinoId) throw Error('Um setor não pode ser ligado a si mesmo.');
  }
  if (anterior) porId.set(anterior.origemId, retirar(porId.get(anterior.origemId), anterior));
  if (novo) porId.set(novo.origemId, acrescentar(porId.get(novo.origemId), novo));
  const proposta = [...porId.values()];
  validarVinculos(proposta);
  return proposta;
}

export function motivoMultivinculo(setores, novo, anterior = null) {
  try {
    aplicarVinculo(setores, novo, anterior);
    return '';
  } catch (e) {
    return e.message;
  }
}

export function salvarVinculo(estado, novo, anterior, em) {
  const setores = aplicarVinculo(estado.setores, novo, anterior);
  const nomes = new Map(setores.map((s) => [s.id, s.nome]));
  const relacao = (v) => [
    rotulos[v.tipo],
    nomes.get(v.origemId) + (v.tipo === 'lateral' ? ' ↔ ' : ' → ') + nomes.get(v.destinoId),
  ].join(' · ');
  const acao = !anterior
    ? 'Ligação criada · ' + relacao(novo)
    : !novo
      ? 'Ligação removida · ' + relacao(anterior)
      : 'Ligação alterada · ' + relacao(anterior) + ' para ' + relacao(novo);
  return validar({ ...estado, setores, historico: [{ em, acao }, ...estado.historico] });
}
