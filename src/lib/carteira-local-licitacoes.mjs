// A simulação fica apenas na memória desta aba. A troca de usuário invalida as
// referências anteriores, inclusive importações demoradas e anexos de teste.
export function criarCarteira(exemplos = []) {
  let atual = structuredClone(exemplos);
  const ouvintes = new Set();
  let ativa = true;
  const avisar = () => ouvintes.forEach(fn => fn());
  return {
    ler: () => atual,
    assinar(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); },
    substituir(base, novos) {
      if (!ativa) throw new Error('Sessão encerrada. Reabra a ficha.');
      if (base !== atual) throw new Error('A lista mudou. Confira os registros antes de salvar novamente.');
      if (!Array.isArray(novos) || novos.some(i => !i?.id) || new Set(novos.map(i => i.id)).size !== novos.length) {
        throw new Error('Confira os identificadores dos registros duplicados ou ausentes.');
      }
      atual = structuredClone(novos);
      avisar();
    },
    encerrar() { ativa = false; atual = []; avisar(); ouvintes.clear(); },
  };
}
