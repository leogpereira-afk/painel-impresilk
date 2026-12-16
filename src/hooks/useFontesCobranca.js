import { useCallback, useEffect, useRef, useState } from 'react';
import { aoMudarSessao, getToken } from '../lib/sessao.js';
import { lerVendasEmAberto } from '../services/permutas.js';

const INTERVALO_MS = 10 * 60_000;
const VAZIO = { resposta:null, carregando:false, erro:'', negado:false, desatualizada:false };

function mesmoLote(anterior, dados, atualizadoEm, ordensEm) {
  // Datas ausentes não atestam que duas leituras são iguais.
  if (anterior.dados === dados) return anterior.atualizadoEm === atualizadoEm && anterior.ordensEm === ordensEm;
  return (
    Date.parse(atualizadoEm) === Date.parse(anterior.atualizadoEm) &&
    Date.parse(ordensEm) === Date.parse(anterior.ordensEm)
  );
}

// O store já carrega as bases na abertura. Cada resposta do store dispara
// uma única conciliação para todas as abas, independente de filtros e busca.
export function useFontesCobranca({ habilitado, dados, recarregar, carregando, atualizadoEm, ordensEm }) {
  const [estado, setEstado] = useState(VAZIO);
  const sessao = getToken();
  const dono = useRef(sessao);
  const emCurso = useRef(null);
  const carregandoBases = useRef(null);
  const ultimaLeitura = useRef(-Infinity);
  const ultimaReconexao = useRef(-Infinity);

  useEffect(() => aoMudarSessao(() => {
    dono.current = null;
    emCurso.current?.abort();
    carregandoBases.current = null;
    ultimaLeitura.current = -Infinity;
    ultimaReconexao.current = -Infinity;
    setEstado(VAZIO);
  }), []);

  const atualizar = useCallback(async origem => {
    if (carregando || carregandoBases.current || !recarregar || sessao !== getToken()) return;
    const automatica = origem === 'foco' || origem === 'online';
    if (automatica && emCurso.current) return;
    // Foco e visibilidade costumam chegar juntos. Uma reconexão real pode
    // chegar logo após uma falha e tem seu próprio intervalo de proteção.
    const agora = Date.now();
    if (origem === 'foco' && agora - ultimaLeitura.current < 30_000) return;
    if (origem === 'online') {
      if (agora - ultimaReconexao.current < 1_000) return;
      ultimaReconexao.current = agora;
    }
    ultimaLeitura.current = agora;
    const leitura = {};
    carregandoBases.current = leitura;
    try {
      await recarregar(true, { automatica });
    } finally {
      if (carregandoBases.current === leitura) carregandoBases.current = null;
    }
  }, [carregando, recarregar, sessao]);

  useEffect(() => {
    // Mesmo sem permissão para conciliar O.S., a fonte de títulos continua
    // sendo atualizada pelo store com sua própria autorização.
    const aoVoltar = () => {
      if (!document.hidden) atualizar('foco');
    };
    const aoReconectar = () => {
      if (document.hidden) ultimaLeitura.current = -Infinity;
      else atualizar('online');
    };
    const timer = window.setInterval(aoVoltar, INTERVALO_MS);
    window.addEventListener('focus', aoVoltar);
    window.addEventListener('online', aoReconectar);
    document.addEventListener('visibilitychange', aoVoltar);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', aoVoltar);
      window.removeEventListener('online', aoReconectar);
      document.removeEventListener('visibilitychange', aoVoltar);
    };
  }, [atualizar]);

  useEffect(() => {
    if (!habilitado || !dados) {
      setEstado(VAZIO);
      return;
    }
    if (carregando || sessao !== getToken()) return;
    const controle = new AbortController();
    emCurso.current = controle;
    const atual = () => !controle.signal.aborted && sessao === getToken();
    const mesmaSessao = dono.current === sessao;
    dono.current = sessao;
    const base = { ...VAZIO, dados, atualizadoEm, ordensEm };
    setEstado(ant => {
      const manter = mesmaSessao && mesmoLote(ant, dados, atualizadoEm, ordensEm);
      // Começar a tentar não reconfirma os dados anteriores nem libera ações.
      return { ...base, carregando:true, resposta:manter ? ant.resposta : null,
        desatualizada:manter && ant.desatualizada };
    });
    lerVendasEmAberto({signal:controle.signal}).then(resposta => {
      if (atual()) setEstado({ ...base, resposta });
    }).catch(e => {
      if (!atual()) return;
      const negado = e?.status === 401 || e?.status === 403;
      const erro = negado ? 'Acesso à conciliação indisponível.'
        : e?.name === 'TimeoutError' ? e.message : 'Não foi possível atualizar a conciliação das vendas. Tente novamente.';
      setEstado(ant => {
        const resposta = negado ? null : ant.resposta;
        return { ...base, resposta, erro, negado, desatualizada:!!resposta };
      });
    }).finally(() => {
      if (emCurso.current === controle) emCurso.current = null;
    });
    return () => {
      controle.abort();
      if (emCurso.current === controle) emCurso.current = null;
    };
  }, [habilitado, dados, carregando, atualizadoEm, ordensEm, sessao]);

  const ativo = !!(habilitado && dados);
  const visivel = ativo && dono.current === sessao && mesmoLote(estado, dados, atualizadoEm, ordensEm);
  const resultado = visivel ? estado : VAZIO;
  return {
    resposta:resultado.resposta,
    carregando:ativo && (carregando || !visivel || resultado.carregando),
    erro:resultado.erro, negado:resultado.negado, desatualizada:resultado.desatualizada,
    atualizar,
  };
}
