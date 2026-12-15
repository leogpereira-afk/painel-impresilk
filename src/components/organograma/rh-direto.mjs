import { chavesLocais, preservarFora, recortar } from './visibilidade.mjs';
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
// identidade ou é desligada pelo organograma. Nenhuma ficha é persistida.
export function conferirPessoas(base, novo) {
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

export function diretoRH(solicitar, usuario, memoria) {
  let oficial,
    simulacao,
    versao = 0,
    pedido = 0;
  let fora = new Set();
  let chaves = new Map();
  let soNestaAba = !usuario;
  const armazenamento = () => memoria ?? window.localStorage;
  function quadro() {
    const completo = simulacao || oficial;
    return {
      estado: recortar(completo, fora),
      fora: completo.pessoas.filter((p) => fora.has(p.id)),
      versao,
      soNestaAba,
      simulacao: !!simulacao,
    };
  }
  function conferirVersao(anterior) {
    if (!oficial || anterior !== versao) throw Error('O RH mudou. Confira a equipe antes de editar.');
  }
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
          fora.clear();
          chaves.clear();
          versao++;
        }
        throw erro;
      }
      if (signal?.aborted || pedido !== seq) throw new DOMException('Consulta interrompida', 'AbortError');
      // Foto ou horário novos não apagam uma simulação. A composição oficial
      // prevalece em caso de admissões, saídas, mudanças de cargo ou de setor.
      const mudou = oficial && JSON.stringify(oficial.pessoas) !== JSON.stringify(leitura.estado.pessoas);
      const reiniciou = !!(mudou && simulacao);
      if (!oficial || mudou) {
        const pessoas = leitura.estado.pessoas;
        const presentes = new Set(pessoas.map((p) => p.id));
        let locais;
        try {
          locais = await chavesLocais(usuario, pessoas);
        } catch {
          locais = new Map();
        }
        if (signal?.aborted || pedido !== seq) throw new DOMException('Consulta interrompida', 'AbortError');
        chaves = locais;
        fora = new Set([...fora].filter((id) => presentes.has(id)));
        if (!chaves.size) soNestaAba = true;
      }
      // Releia as preferências ao voltar à aba, inclusive quando o RH não mudou.
      if (!soNestaAba) {
        try {
          const marcados = new Set();
          for (const [id, chave] of chaves) {
            if (armazenamento().getItem(chave) === '1') marcados.add(id);
          }
          if (oficial && !mudou && (fora.size !== marcados.size || [...fora].some((id) => !marcados.has(id))))
            versao++;
          fora = marcados;
        } catch {
          soNestaAba = true;
        }
      }
      if (mudou) {
        simulacao = null;
        versao++;
      }
      oficial = leitura.estado;
      return {
        ...leitura,
        ...quadro(),
        podeEditar: true,
        aviso: reiniciou
          ? 'O quadro do RH mudou. A simulação foi encerrada para mostrar a equipe atual.'
          : '',
      };
    },
    exibirPessoa(id, exibir, anterior) {
      conferirVersao(anterior);
      if (!oficial.pessoas.some((p) => p.id === id) || fora.has(id) !== exibir)
        throw Error('Confira a pessoa no quadro atual do RH.');
      if (!soNestaAba) {
        try {
          if (exibir) armazenamento().removeItem(chaves.get(id));
          else armazenamento().setItem(chaves.get(id), '1');
        } catch {
          soNestaAba = true;
        }
      }
      if (exibir) fora.delete(id);
      else fora.add(id);
      versao++;
      return quadro();
    },
    async salvar(novo, anterior, edicaoEquipes) {
      conferirVersao(anterior);
      validar(novo);
      conferirPessoas(recortar(oficial, fora), novo);
      const completo = preservarFora(simulacao || oficial, novo, fora, edicaoEquipes);
      validar(completo);
      conferirPessoas(oficial, completo);
      simulacao = structuredClone(completo);
      versao++;
      return quadro();
    },
    descartar() {
      simulacao = null;
      versao++;
      return { ...quadro(), aviso: '' };
    },
  };
}
