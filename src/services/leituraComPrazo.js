// O limite é só para consultas. Uma gravação pode ter sido aceita mesmo sem resposta.
// Também atende fontes que não implementam AbortSignal, inclusive a prévia local.
export async function leituraComPrazo(executar, {signal, ms = 45000} = {}) {
  if (signal?.aborted) throw new DOMException('Consulta cancelada.', 'AbortError');
  const controle = new AbortController();
  let timer, cancelar;
  const prazo = new Promise((_, rejeitar) => {
    cancelar = () => {
      rejeitar(new DOMException('Consulta cancelada.', 'AbortError'));
      controle.abort();
    };
    signal?.addEventListener('abort', cancelar, {once: true});
    timer = setTimeout(() => {
      rejeitar(new DOMException('A consulta demorou mais que o esperado. Tente novamente.', 'TimeoutError'));
      controle.abort();
    }, ms);
  });
  try {
    return await Promise.race([executar(controle.signal), prazo]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancelar);
  }
}
