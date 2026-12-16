// Apenas dados autorizados para o painel e o portal. O endpoint já autenticou
// a sessão e, no portal, verificou o convite e a validade do seu emissor.
import { idValido } from './reunioes.mjs';

export const LIMITE_FICHA = 600000;

// O administrador externo pode convidar pessoas já cadastradas. Delegar
// colaboração nos registros legados jamais delega o dossiê do consultor.
export function conviteDireto(c) {
  return c?.paiId == null && !c?.rhId && idValido(c?.consultorId) &&
    !(typeof c.criadoPor === 'string' && c.criadoPor.startsWith('convite:')) &&
    (c.nivel === 'administrador' || c.nivel === 'colaborador');
}

export function consultorAutorizado(r, s) {
  if (r?.tipo !== 'consultoria' || s?.externo !== true || !conviteDireto(s)) return false;
  const original = s.conviteId && r.convites?.find(c => c.id === s.conviteId);
  if (s.conviteId && (!conviteDireto(original) || original.consultorId !== s.consultorId)) return false;
  return r.consultores?.some(c => c.id === s.consultorId) === true;
}

// O mesmo mapa é usado no envio e no recebimento. Só o compartilhamento atual
// de pessoas ainda envolvidas autoriza o uso de um alias no portal.
export function pessoasPublicas(r) {
  const d = r?.desenvolvimento;
  const envolvidos = new Set((r?.envolvidos || []).map(p => p.rhId));
  const liberados = new Set(d?.compartilhados || []);
  const mapa = new Map(), usados = new Set();
  for (const { id, rhId } of d?.aliases || []) {
    if (!envolvidos.has(rhId) || !liberados.has(rhId)) continue;
    if (!idValido(id) || envolvidos.has(id) || mapa.has(id) || usados.has(rhId)) return new Map();
    mapa.set(id, rhId);
    usados.add(rhId);
  }
  return mapa;
}

const campos = (registro, permitidos) => Object.fromEntries(
  permitidos.filter(k => Object.hasOwn(registro, k)).map(k => [k, registro[k]])
);

export { campos as camposDoPortal };

const criterios = ['comprometimento', 'qualidade', 'aplicacao', 'prazos', 'participacao', 'resposta', 'evolucao'];
const ciclo = [
  'disponivelEm', 'inicioEm', 'respostaEm', 'resposta', 'evidencia',
  'devolutivaEm', 'devolutiva', 'nota', 'correcao',
];
const dadosFerramenta = [
  'id', 'titulo', 'etapaId', 'descricao', 'prazo', 'unidade', 'prazoRetorno', 'link',
  'em', 'autor', 'origem', ...ciclo,
];
const avaliacao = [
  'id', 'em', 'autor', 'origem', 'evidencia', 'fortes', 'melhorar', 'etapaId', 'data',
];
const pdi = [
  'id', 'pdiId', 'rhId', 'em', 'autor', 'meta', 'acao', 'responsavel', 'prazo', 'situacao', 'evidencia',
];

// Os registros completos permanecem no servidor. Datas da pausa participam do
// cálculo de horas úteis, mas o motivo e a identificação de quem a registrou
// são privados. Nunca encaminhar objetos de autoria ou do histórico em bloco.
function recortePessoa(d, pessoas, consultorId) {
  const visivel = x => pessoas.has(x.rhId) && (!consultorId ||
    (x.origem === 'consultor' && x.consultorId === consultorId));
  return {
    avaliacoes: (d.avaliacoes || []).filter(visivel).map(a => ({
      ...campos(a, avaliacao),
      rhId: pessoas.get(a.rhId),
      notas: campos(a.notas || {}, criterios),
      pesos: campos(a.pesos || {}, criterios),
      ...(a.origem === 'consultor' ? { feedback: a.feedback } : {}),
    })),
    ferramentas: (d.ferramentas || []).filter(visivel).map(f => ({
      ...campos(f, dadosFerramenta),
      rhId: pessoas.get(f.rhId),
      pausas: (f.pausas || []).map(({ inicio, fim }) => ({ inicio, fim })),
      historico: (f.historico || []).map(h => campos(h, [...ciclo, 'pausasAteAqui'])),
    })),
    pdis: consultorId ? [] : (d.pdis || []).filter(visivel).map(p => campos(p, pdi)),
  };
}

export function projetarDesenvolvimento(r, s, gerir) {
  if (r.tipo !== 'consultoria') return {};
  const d = r.desenvolvimento || {};
  if (s.externo) {
    if (!consultorAutorizado(r, s)) return {};
    const pessoas = new Map([...pessoasPublicas(r)].map(([alias, rhId]) => [rhId, alias]));
    if (!pessoas.size) return {};
    return {
      envolvidos: r.envolvidos.filter(p => pessoas.has(p.rhId)).map(({ rhId, nome, area, cargo }) => ({
        rhId: pessoas.get(rhId), nome, area, cargo,
      })),
      permissoesDesenvolvimento: { gerir: false, avaliar: true, responder: false, meuRhId: '' },
      desenvolvimento: recortePessoa(d, pessoas, s.consultorId),
    };
  }
  const meuRhId = s.rhId || '';
  if (gerir) {
    return {
      permissoesDesenvolvimento: {
        gerir: true, avaliar: true, responder: true, meuRhId,
        usoPercentual: Math.min(100, Math.round(JSON.stringify(r).length * 1000 / LIMITE_FICHA) / 10),
      },
      desenvolvimento: {
        ...campos(d, ['pesos', 'financeiro']),
        compartilhados: d.compartilhados || [],
        pastas: d.pastas || [],
        avaliacoes: d.avaliacoes || [],
        pdis: d.pdis || [],
        ferramentas: d.ferramentas || [],
        servicos: d.servicos || [],
      },
    };
  }
  if (!meuRhId || !r.envolvidos.some(p => p.rhId === meuRhId)) return {};
  return {
    permissoesDesenvolvimento: { gerir: false, avaliar: false, responder: true, meuRhId },
    desenvolvimento: recortePessoa(d, new Map([[meuRhId, meuRhId]]), null),
  };
}

// A avaliação legada da entrega é um retorno explicitamente compartilhado.
// É independente das avaliações privadas do serviço e de cada participante.
export function etapaDoPortal(e, responsavel) {
  const visivel = campos(e, [
    'id', 'titulo', 'descricao', 'prazo', 'situacao', 'dependeDe', 'nota',
    'inicioPrevisto', 'inicioReal', 'fimReal', 'progresso', 'concluidaEm', 'planejadaPor',
  ]);
  if (e.avaliacoes) visivel.avaliacoes = e.avaliacoes.map(a =>
    campos(a, ['em', 'nome', 'pontuacao', 'comentario']));
  return { ...visivel, responsavel };
}
