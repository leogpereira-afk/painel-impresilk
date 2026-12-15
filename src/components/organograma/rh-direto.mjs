import { montarRH } from './montar-rh.mjs';
import { validar } from './estrutura.mjs';

const falha = (status, mensagem) => Object.assign(Error(mensagem), { status });
export async function lerRH(solicitar, signal) {
  const resposta = await solicitar({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ action: 'consultar' }),
    signal,
  });
  if (resposta.status === 403) throw falha(403, 'O organograma é exclusivo da Direção.');
  if (resposta.status === 401) throw falha(401, 'Entre no Painel novamente para ver a equipe.');
  if (!resposta.ok) throw falha(503, 'O RH não respondeu. Tente atualizar em instantes.');
  try {
    return montarRH(await resposta.json());
  } catch {
    throw falha(502, 'Não foi possível conferir as fichas do RH. Tente atualizar em instantes.');
  }
}

// Somente a distribuição do trabalho é editável. Nenhuma ficha nasce, muda de
// identidade ou é desligada pelo organograma. Não há cópia em disco ou cache.
function conferirPessoas(base, novo) {
  const cadastrados = new Map(base.pessoas.map((p) => [p.id, p]));
  if (
    cadastrados.size !== novo.pessoas.length ||
    novo.pessoas.some((p) => {
      const original = cadastrados.get(p.id);
      return (
        !original ||
        ['rhId', 'nome', 'cargo', 'ativo', 'setorBase', 'origemRH', 'semEmpresa'].some(
          (k) => original[k] !== p[k]
        )
      );
    })
  )
    throw Error('Cadastre ou altere a pessoa no RH e atualize o organograma.');
}

export function diretoRH(solicitar) {
  let oficial,
    simulacao,
    versao = 0,
    pedido = 0;
  return {
    somenteRH: true,
    local: true,
    async consultar(signal) {
      const seq = ++pedido;
      let leitura;
      try {
        leitura = await lerRH(solicitar, signal);
      } catch (erro) {
        if (!signal?.aborted && seq === pedido && [401, 403].includes(erro.status)) {
          oficial = simulacao = null;
          versao++;
        }
        throw erro;
      }
      if (signal?.aborted || pedido !== seq) throw new DOMException('Consulta interrompida', 'AbortError');
      // Foto ou horário novos não apagam uma simulação. A composição oficial
      // prevalece em caso de admissões, saídas, mudanças de cargo ou de setor.
      const mudou = oficial && JSON.stringify(oficial.pessoas) !== JSON.stringify(leitura.estado.pessoas);
      const reiniciou = !!(mudou && simulacao);
      if (mudou) {
        simulacao = null;
        versao++;
      }
      oficial = leitura.estado;
      return {
        ...leitura,
        estado: simulacao || oficial,
        versao,
        podeEditar: true,
        simulacao: !!simulacao,
        aviso: reiniciou
          ? 'O quadro do RH mudou. A simulação foi encerrada para mostrar a equipe atual.'
          : '',
      };
    },
    async salvar(novo, anterior) {
      if (!oficial || anterior !== versao) throw Error('O RH mudou. Confira a equipe antes de editar.');
      validar(novo);
      conferirPessoas(oficial, novo);
      simulacao = structuredClone(novo);
      return { estado: simulacao, versao: ++versao, simulacao: true };
    },
    descartar() {
      simulacao = null;
      return { estado: oficial, versao: ++versao, simulacao: false, aviso: '' };
    },
  };
}
