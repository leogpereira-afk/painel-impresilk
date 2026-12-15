import {
  conferirDocumento,
  fichasRH,
  projetarSetor,
  validar,
} from '../../../supabase/functions/painel-organograma/modelo.mjs';
import { camposLideranca, idsLideres } from './organograma-lideranca.mjs';
export { compactar } from '../../../supabase/functions/painel-organograma/modelo.mjs';

// Admissões usam a sugestão atual do RH. Um setor encerrado pelo usuário
// continua encerrado. Novos integrantes nesse caso ficam a classificar.
function destinoAdmissao(origem, setores, porId) {
  const existente = porId.get(origem.id);
  if (existente?.ativo) return existente.id;
  let novo;
  if (!existente) {
    novo = projetarSetor(origem);
    if (!porId.get(novo.pai)?.ativo) novo.pai = '';
  } else {
    let id = 'a-classificar';
    for (let n = 2; porId.has(id); n++) {
      if (porId.get(id).ativo) return id;
      id = 'a-classificar-' + n;
    }
    novo = { id, nome: 'A classificar', area: 'Gestão', pai: '', ativo: true, dono: '', alvo: 0, skills: [] };
  }
  porId.set(novo.id, novo);
  setores.push(novo);
  return novo.id;
}

export function recompor(oficial, documento) {
  const fichas = fichasRH(oficial);
  const doc = conferirDocumento(documento);
  const anteriores = new Set(doc.pessoas.map((p) => p.id));
  const { setores, vagas, parametros } = doc;
  const porId = new Map(setores.map((s) => [s.id, s]));
  const origens = new Map(oficial.setores.map((s) => [s.id, s]));
  const pessoas = doc.pessoas.filter((p) => fichas.has(p.id)).map((p) => ({ ...fichas.get(p.id), ...p }));
  for (const p of oficial.pessoas) {
    if (anteriores.has(p.id)) continue;
    const setorId = destinoAdmissao(origens.get(p.setorId), setores, porId);
    pessoas.push({ ...p, setorId, skills: [...p.skills] });
  }

  const lotacao = new Map(pessoas.map((p) => [p.id, p.setorId]));
  for (const s of setores) {
    const noSetor = (id) => lotacao.get(id) === s.id;
    const lideres = idsLideres(s);
    if (!lideres.every(noSetor)) Object.assign(s, camposLideranca(lideres.filter(noSetor)));
    if (s.gerentes) s.gerentes = s.gerentes.filter(noSetor);
    for (const equipe of s.equipes || []) equipe.membros = equipe.membros.filter(noSetor);
  }
  const cobertura = doc.cobertura.filter((c) => fichas.has(c.titularId) && fichas.has(c.substitutoId));
  const estado = validar({ setores, pessoas, vagas, parametros, cobertura, historico: [] });
  return { estado, fora: new Set(doc.fora.filter((id) => fichas.has(id))) };
}
