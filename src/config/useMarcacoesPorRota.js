import {useCallback, useEffect, useRef, useState} from 'react';
import {aoMudarSessao, getSessao, getToken} from '../lib/sessao.js';
import {carregarMarcacao} from '../services/marcacoes.js';
import {MODO_DEMO, getSeedOverridesRecebiveis, getSeedOverridesOrcamentos} from '../services/mubi.js';

// Cada fonte é consultada na primeira tela que a usa. Mudar de módulo não
// descarta edições, não interrompe o salvamento da configuração e não inicia
// duas leituras se o usuário sair e voltar antes da resposta.
export function useMarcacoesPorRota(fonte) {
  const [rec, setOvRec] = useState(null);
  const [orc, setOvOrc] = useState(null);
  const [erros, setErros] = useState({});
  const [tentativa, avancar] = useState(0);
  const geracao = useRef(0);
  const pendentes = useRef(new Set());

  useEffect(() => {
    function invalidar() {
      geracao.current++;
      pendentes.current = new Set();
    }
    const parar = aoMudarSessao(() => {
      invalidar();
      setOvRec(null);
      setOvOrc(null);
      setErros({});
      avancar(n => n + 1);
    });
    return () => { invalidar(); parar(); };
  }, []);

  const falta = (fonte === 'recebiveis' && rec === null) || (fonte === 'orcamentos' && orc === null);
  const erro = erros[fonte];
  const tentar = useCallback(() => {
    setErros(anteriores => ({...anteriores, [fonte]: undefined}));
    avancar(n => n + 1);
  }, [fonte]);

  useEffect(() => {
    if (!falta || erro || !getSessao() || pendentes.current.has(fonte)) return;
    const inicio = geracao.current, token = getToken(), fila = pendentes.current;
    const vigente = () => inicio === geracao.current && getToken() === token;
    fila.add(fonte);
    carregarMarcacao(fonte).then(valor => {
      if (!vigente()) return;
      if (fonte === 'recebiveis') setOvRec(valor ?? (MODO_DEMO ? getSeedOverridesRecebiveis() : {}));
      else setOvOrc(valor ?? (MODO_DEMO ? getSeedOverridesOrcamentos() : {}));
    }).catch(() => {
      if (vigente()) setErros(anteriores => ({...anteriores, [fonte]: 'Não foi possível conferir as marcações desta tela.'}));
    }).finally(() => fila.delete(fonte));
  }, [fonte, falta, erro, tentativa]);

  return {rec, orc, setOvRec, setOvOrc, falta, erro, tentar, geracao};
}
