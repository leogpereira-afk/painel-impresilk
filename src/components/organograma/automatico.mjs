// A fila pertence à página, não ao cartão. A troca de aba interna não
// interrompe a gravação. Nunca há dois envios da mesma versão em paralelo.
export function filaAutomatica({ salvar, confirmar, mostrar, negar, atraso = 400 }) {
  let ultimo = null,
    erro = null,
    versao,
    timer,
    envio = null;
  const pendente = () => !!ultimo;

  async function esvaziar() {
    while (ultimo && !erro) {
      const alvo = ultimo;
      try {
        const resposta = await salvar(alvo.estado, versao);
        if (resposta?.versao !== versao + 1) throw Error('Não foi possível confirmar a versão salva.');
        versao = resposta.versao;
        confirmar(resposta);
        // Mesmo um desfazer que volta à posição de partida precisa ser
        // enviado se o movimento anterior já estava a caminho do servidor.
        if (alvo === ultimo) {
          ultimo = null;
          mostrar(null);
        }
      } catch (e) {
        erro = e;
        if ([401, 403].includes(e.status)) {
          ultimo = null;
          mostrar(null);
          negar(e);
        } else mostrar({ ...ultimo, erro });
      }
    }
  }
  function iniciar() {
    clearTimeout(timer);
    if (envio || !ultimo || erro) return envio;
    envio = esvaziar().finally(() => {
      envio = null;
      if (ultimo && !erro) iniciar();
    });
    return envio;
  }
  return {
    pendente,
    agendar(estado, anterior) {
      if (!ultimo) {
        versao = anterior;
        erro = null;
      }
      // Os estados do Organograma são imutáveis. Uma nova edição sempre
      // substitui a intenção anterior, inclusive durante a espera da rede.
      ultimo = { estado };
      mostrar({ ...ultimo, erro });
      clearTimeout(timer);
      if (!envio && !erro) timer = setTimeout(iniciar, atraso);
    },
    async concluir(anterior) {
      if (!ultimo) return anterior;
      do {
        await iniciar();
        if (erro) throw erro;
      } while (ultimo);
      return versao;
    },
    antecipar: iniciar,
    repetir() {
      if (!ultimo || !erro || !podeRepetir(erro)) return;
      erro = null;
      mostrar({ ...ultimo, erro });
      return iniciar();
    },
    descartar() {
      if (!erro || envio) return;
      ultimo = erro = null;
      mostrar(null);
    },
    parar() {
      clearTimeout(timer);
      ultimo = null;
    },
  };
}

export function podeRepetir(erro) {
  return ![401, 403, 409, 413, 422].includes(erro?.status);
}
