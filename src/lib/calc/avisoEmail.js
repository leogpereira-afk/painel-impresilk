// Guarda apenas o maior UID visto na visita à Home. Uma leitura pode fazer o
// último UID não lido recuar, e trocar de geração do IMAP reinicia a sequência.
export function acompanharAvisoEmail(consultar, exibir, janela = window, pagina = document, agora = Date.now) {
  let maior, geracao, emCurso, prazo, ativo = true;
  let confirmadoEm = -Infinity;
  let caixaVazia = false;

  async function atualizar() {
    if (!ativo || pagina.hidden || emCurso) return;
    // O navegador costuma emitir foco e visibilidade em sequência.
    // Uma falha nunca prolonga a validade do último aviso.
    const idade = agora() - confirmadoEm;
    if (idade >= 0 && idade < 10000) return;
    const ctl = new AbortController();
    emCurso = ctl;
    prazo = setTimeout(() => ctl.abort(), 30000);
    try {
      const { naoLidas, ultimaNaoLida } = await consultar(ctl.signal);
      if (!ativo || ctl.signal.aborted) return;
      if (!Number.isSafeInteger(naoLidas) || naoLidas < 0) return exibir(null);
      confirmadoEm = agora();
      if (naoLidas === 0) {
        caixaVazia = true;
        return exibir({ naoLidas, nova: false });
      }
      const chave = /^([1-9]\d{0,9}):([1-9]\d{0,9})$/.exec(ultimaNaoLida);
      let nova = false;
      if (chave) {
        const uid = Number(chave[2]);
        nova = geracao === chave[1] ? uid > maior : !geracao && caixaVazia;
        maior = geracao === chave[1] ? Math.max(maior, uid) : uid;
        geracao = chave[1];
      }
      caixaVazia = false;
      exibir({ naoLidas, nova });
    } catch {
      // A ausência de vínculo e falhas de conexão não interrompem a Home.
      if (ativo) exibir(null);
    } finally {
      clearTimeout(prazo);
      emCurso = null;
    }
  }

  const intervalo = janela.setInterval(atualizar, 120000);
  janela.addEventListener('focus', atualizar);
  pagina.addEventListener('visibilitychange', atualizar);
  atualizar();
  return () => {
    ativo = false;
    janela.clearInterval(intervalo);
    janela.removeEventListener('focus', atualizar);
    pagina.removeEventListener('visibilitychange', atualizar);
    clearTimeout(prazo);
    emCurso?.abort();
  };
}
