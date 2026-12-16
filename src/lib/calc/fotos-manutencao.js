import { vinculoDoEquipamento } from './equipamentos-patrimonio.js';

// O vínculo é o mesmo de Máquinas, inclusive para os bens antigos que só têm
// origemAtivoId. Da consulta do inventário ficam em memória apenas os IDs.
async function indiceDeFotos(itens, { lerBens, resumoFotos }) {
  const [mapa, resumo] = await Promise.all([lerBens(), resumoFotos().catch(() => null)]);
  const bens = Object.entries(mapa).map(([id, bem]) => ({ id, origemAtivoId: bem?.origemAtivoId }));
  const porBem = new Map();
  for (const item of itens) {
    const { bem } = vinculoDoEquipamento(item, bens);
    // Sem o resumo, consultar a galeria sob demanda. Nunca inferir o vínculo
    // pelo nome ou escolher um dono quando duas fichas disputam o mesmo bem.
    if (!bem || (resumo && !(resumo[bem.id] > 0))) continue;
    porBem.set(bem.id, porBem.has(bem.id) ? null : item.id);
  }
  const porItem = new Map();
  for (const [bemId, ativoId] of porBem) if (ativoId) porItem.set(ativoId, bemId);
  return porItem;
}

// Uma consulta por tela, só quando o primeiro cartão se aproxima da janela.
// A agenda e o histórico compartilham requisições em andamento, sem gravar
// URLs no ativo, no histórico ou no armazenamento do navegador.
export function criarLeitorFotosManutencao(itens, servicos) {
  let indice;
  const consultas = new Map();
  return async ativoId => {
    indice ??= indiceDeFotos(itens, servicos).catch(() => {
      indice = null;
      return new Map();
    });
    const bemId = (await indice).get(ativoId);
    if (!bemId) return [];
    const atual = consultas.get(bemId);
    if (atual && Date.now() < atual.ate) return atual.fotos;
    const fotos = servicos.listarFotos(bemId, 'inventario').catch(() => {
      consultas.delete(bemId);
      return [];
    });
    // painel-fotos assina por 10 minutos. Ao reabrir, renovar antes do prazo.
    consultas.set(bemId, { fotos, ate: Date.now() + 8 * 60 * 1000 });
    return fotos;
  };
}
