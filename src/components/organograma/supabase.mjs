import { montarRH } from './montar-rh.mjs';
import { conferirPessoas } from './rh-direto.mjs';
import { compactar, recompor } from './persistencia.mjs';
import { chavesLocais, preservarFora, recortar } from './visibilidade.mjs';
import { validar } from './estrutura.mjs';

const mensagens = {
  401: 'Entre novamente no Painel para acessar o organograma.',
  403: 'O organograma é exclusivo da Direção.',
  409: 'Outra aba salvou uma versão mais recente. Confira suas mudanças e atualize o organograma antes de editar de novo.',
  413: 'O organograma ultrapassou o limite de 512 KB.',
  422: 'Confira a estrutura e atualize a equipe do RH antes de tentar novamente.',
};
function falha(status, mensagem) {
  return Object.assign(Error(mensagens[status] || mensagem), { status });
}
function confirmado(r) {
  return (
    Number.isSafeInteger(r?.versao) &&
    r.versao > 0 &&
    typeof r.salvoEm === 'string' &&
    Number.isFinite(Date.parse(r.salvoEm))
  );
}
const interrompida = () => new DOMException('Consulta interrompida', 'AbortError');

// As antigas preferências do navegador só participam do primeiro salvamento.
// A partir daí a única fonte da visibilidade é a versão compartilhada.
async function anteriores(usuario, pessoas, memoria) {
  const ids = new Set();
  try {
    for (const [id, chave] of await chavesLocais(usuario, pessoas)) {
      if ((memoria ?? window.localStorage).getItem(chave) === '1') ids.add(id);
    }
  } catch {
    return new Set();
  }
  return ids;
}

// Uma segunda edição pode ter sido feita antes de o servidor confirmar a
// primeira. Reaproveite o histórico já confirmado a partir da ação em comum.
function historicoLocal(recebido, anterior) {
  if (!anterior.length) return recebido;
  const chave = (h) => JSON.stringify([h.em, h.acao]);
  const salvo = new Set(anterior.map(chave));
  const indice = recebido.findIndex((h) => salvo.has(chave(h)));
  if (indice < 0) return [...recebido, ...anterior];
  return [...recebido.slice(0, indice), ...anterior];
}

export function organogramaRemoto(solicitar, usuario, memoria) {
  let atual = null;
  let pedido = 0;
  let salvando = false;

  async function enviar(corpo, signal) {
    const erro =
      corpo.action === 'alterarGestor'
        ? 'Não foi possível confirmar a mudança no RH. Atualize o cadastro antes de tentar novamente.'
        : corpo.action === 'resultados'
          ? 'Não foi possível consultar os resultados agora.'
          : corpo.action === 'salvar'
            ? 'Não foi possível confirmar a gravação. Confira a conexão e a versão antes de tentar de novo.'
            : 'Não foi possível ler o organograma e o RH. Tente atualizar em instantes.';
    let resposta;
    try {
      resposta = await solicitar({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify(corpo),
        signal,
      });
    } catch (e) {
      if (signal.aborted) throw e;
      throw falha(e.status || 503, erro);
    }
    if (!resposta.ok) {
      if (corpo.action === 'alterarGestor' && [409, 422].includes(resposta.status))
        throw Object.assign(
          Error(
            resposta.status === 409
              ? 'O cadastro ou o organograma mudou. Feche e atualize o RH antes de escolher novamente.'
              : 'Confira se as duas pessoas estão ativas e se a troca não cria um ciclo na hierarquia.'
          ),
          { status: resposta.status }
        );
      throw falha(resposta.status, erro);
    }
    try {
      return await resposta.json();
    } catch {
      throw falha(502, erro);
    }
  }

  function quadro() {
    const { completo, fora, versao, salvoEm } = atual;
    return structuredClone({
      estado: recortar(completo, fora),
      fora: completo.pessoas.filter((p) => fora.has(p.id)),
      versao,
      salvoEm,
      podeEditar: true,
    });
  }

  async function consultar(signal = new AbortController().signal) {
    if (salvando) throw interrompida();
    const seq = ++pedido;
    try {
      const resposta = await enviar({ action: 'consultar' }, signal);
      const registro = resposta?.organograma;
      const novo = registro?.versao === 0 && registro.documento === null && registro.salvoEm === null;
      if (!novo && !confirmado(registro)) throw Error('Leitura incompleta.');
      const leitura = montarRH(resposta);
      const oficial = leitura.estado;
      const { estado: completo, fora } = novo
        ? { estado: oficial, fora: await anteriores(usuario, oficial.pessoas, memoria) }
        : recompor(oficial, registro.documento);
      if (signal.aborted || seq !== pedido) throw interrompida();
      const { versao, salvoEm } = registro;
      if (atual && versao < atual.versao) throw Error('Versão anterior à última leitura.');
      if (atual?.versao === versao) completo.historico = atual.completo.historico;
      else if (versao) completo.historico = [{ em: salvoEm, acao: 'Organograma salvo · versão ' + versao }];
      atual = { oficial, completo, fora, versao, salvoEm };
      const podeGerirRH = resposta.podeGerirRH === true;
      if (podeGerirRH) {
        const revisoes = new Map(resposta.pessoas.map((p) => [p.id, p.versaoRH]));
        for (const p of leitura.cadastro.pessoas) p.versaoRH = revisoes.get(p.id);
      }
      return {
        ...leitura,
        ...quadro(),
        podeGerirRH,
        ...(podeGerirRH ? { vagasRH: Array.isArray(resposta.vagasRH) ? resposta.vagasRH : null } : {}),
        acessoRHIndisponivel: resposta.acessoRHIndisponivel === true,
      };
    } catch (e) {
      if (signal.aborted || seq !== pedido) throw interrompida();
      if ([401, 403].includes(e.status)) atual = null;
      if (e.status) throw e;
      throw falha(
        502,
        'Não foi possível conferir a estrutura salva e a equipe do RH. Atualize para tentar de novo.'
      );
    }
  }

  async function gravar(anterior, preparar) {
    if (salvando) throw Error('Aguarde a confirmação da gravação.');
    if (!atual || anterior !== atual.versao) throw falha(409);
    const { completo, fora } = structuredClone(preparar());
    conferirPessoas(atual.oficial, completo);
    const documento = compactar(completo, fora);
    const ctrl = new AbortController();
    const limite = setTimeout(() => ctrl.abort(), 30000);
    salvando = true;
    pedido++;
    try {
      const r = await enviar({ action: 'salvar', anterior, documento }, ctrl.signal);
      if (!confirmado(r) || r.versao !== anterior + 1)
        throw falha(502, 'Gravação sem confirmação. Confira a versão antes de tentar novamente.');
      const { versao, salvoEm } = r;
      const historico = [
        { em: salvoEm, acao: 'Organograma salvo · versão ' + versao },
        ...historicoLocal(completo.historico, atual.completo.historico),
      ];
      atual = {
        ...atual,
        completo: { ...completo, historico: historico.slice(0, 200) },
        fora,
        versao,
        salvoEm,
      };
      return quadro();
    } catch (e) {
      if ([401, 403].includes(e.status)) atual = null;
      if (ctrl.signal.aborted)
        throw falha(504, 'Gravação sem confirmação. Atualize para verificar a versão salva.');
      throw e;
    } finally {
      clearTimeout(limite);
      salvando = false;
    }
  }

  return {
    somenteRH: true,
    nuvem: true,
    local: true,
    consultar,
    resultados(mes, versao, signal) {
      return enviar({ action: 'resultados', mes, versao }, signal);
    },
    async alterarGestor({ pessoaId, gestorId, anterior, versao, versaoRH }) {
      if (salvando || !atual || atual.versao !== versao) throw falha(409);
      salvando = true;
      pedido++;
      const ctrl = new AbortController();
      const limite = setTimeout(() => ctrl.abort(), 30000);
      try {
        const r = await enviar(
          { action: 'alterarGestor', pessoaId, gestorId, anterior, versao, versaoRH },
          ctrl.signal
        );
        if (
          r?.pessoaId !== pessoaId ||
          r.gestorId !== gestorId ||
          !Number.isSafeInteger(r.versaoRH) ||
          r.versaoRH <= versaoRH
        )
          throw falha(502, 'O RH não confirmou o gestor. Atualize o cadastro.');
        return r;
      } catch (e) {
        if ([401, 403].includes(e.status)) atual = null;
        if (ctrl.signal.aborted)
          throw falha(504, 'A confirmação demorou. Atualize o RH antes de tentar de novo.');
        throw e;
      } finally {
        clearTimeout(limite);
        salvando = false;
      }
    },
    temCoberturaOculta(id) {
      return atual?.completo.cobertura.some(
        ({ titularId, substitutoId }) =>
          (titularId === id && atual.fora.has(substitutoId)) ||
          (substitutoId === id && atual.fora.has(titularId))
      );
    },
    salvar(novo, anterior, edicaoEquipes) {
      return gravar(anterior, () => {
        validar(novo);
        const { oficial, completo, fora } = atual;
        conferirPessoas(recortar(oficial, fora), novo);
        return { completo: preservarFora(completo, novo, fora, edicaoEquipes), fora };
      });
    },
    exibirPessoa(id, exibir, anterior) {
      return gravar(anterior, () => {
        const fora = new Set(atual.fora);
        if (!atual.oficial.pessoas.some((p) => p.id === id) || fora.has(id) !== exibir)
          throw Error('Confira a pessoa no quadro atual do RH.');
        if (exibir) fora.delete(id);
        else fora.add(id);
        return { completo: atual.completo, fora };
      });
    },
  };
}
