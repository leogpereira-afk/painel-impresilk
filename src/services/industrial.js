import { comCracha, mensagemDoStatus } from '../lib/sessao.js';
import { API } from '../lib/api.js';

async function chamar(pedido, signal) {
  const resposta = await comCracha(API + '/painel-industrias', {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(pedido),
    signal,
  });
  const corpo = await resposta.json().catch(() => null);
  if (!resposta.ok || corpo?.erro) {
    const erro = corpo?.erro || mensagemDoStatus(resposta.status);
    throw Object.assign(new Error(erro), { status: resposta.status });
  }
  if (
    !Number.isSafeInteger(corpo?.versao) ||
    corpo.versao < 0 ||
    !['unidades', 'pessoas', 'equipamentos', 'equipes'].every((k) => Array.isArray(corpo.dados?.[k])) ||
    !corpo.dados.custos ||
    !Array.isArray(corpo.rh) ||
    !Array.isArray(corpo.historico) ||
    !['podeEditar', 'rhIndisponivel', 'acessoRestrito'].every((k) => typeof corpo[k] === 'boolean')
  ) {
    throw new Error('Resposta incompleta da carteira industrial. Atualize antes de editar.');
  }
  return corpo;
}

export async function carregarIndustrial(signal) {
  return chamar({ action: 'carregar' }, signal);
}

export async function salvarIndustrial(versao, dados, motivo, signal) {
  return chamar({ action: 'salvar', versao, dados, motivo }, signal);
}
