import { useEffect, useState } from 'react';
import { podeAbrir } from '../lib/sessao.js';
import { listarDocumentos } from '../services/documentos.js';
import { conferirCRLV, indicadoresCRLV } from '../lib/calc/crlv.js';
import { hojeBrasilia } from '../lib/calc/documentos-licitacoes.js';

export default function useCRLVPatrimonio({ tipo, ativos, sessao, carregando, erro }) {
  const [leitura, setLeitura] = useState(null);
  const permitido = tipo === 'veiculo' && sessao && podeAbrir('documentos', sessao);
  const consultar = permitido && !carregando && !erro && ativos?.some(a => a.tipo === 'veiculo');
  const hoje = consultar ? hojeBrasilia() : '';
  const chave = consultar && JSON.stringify([sessao.usuario, sessao.master, sessao.permissoes, hoje]);
  useEffect(() => {
    setLeitura(null);
    if (!chave) return;
    const controle = new AbortController();
    const { signal } = controle;
    listarDocumentos({ signal }).then(dados => {
      if (!signal.aborted) setLeitura({ chave, ativos, porId: indicadoresCRLV(ativos, dados, hoje) });
    }).catch(() => {
      if (!signal.aborted) setLeitura({ chave, ativos, falha: true });
    });
    return () => controle.abort();
  }, [ativos, chave, hoje]);

  // Invalidar já na renderização, inclusive se mudar só o acesso a documentos
  // pessoais. A consulta anterior pode ainda estar em trânsito.
  return ficha => {
    if (!permitido) return conferirCRLV('Sem acesso a Documentos.');
    if (ficha.somenteBem) return conferirCRLV('Sem ficha de veículo.');
    if (ficha.vinculo === 'conflito') return conferirCRLV('Vínculo em conflito.');
    if (ficha.bem?.situacao === 'baixado') return conferirCRLV('Veículo retirado.');
    if (erro) return conferirCRLV('Atualize a lista de carros.');
    if (!chave || leitura?.chave !== chave || leitura.ativos !== ativos) return conferirCRLV('Consultando documentos…');
    if (leitura.falha) return conferirCRLV('Falha ao consultar. Atualize a lista.');
    return leitura.porId.get(ficha.id) || conferirCRLV('Confira a ficha do veículo.');
  };
}
