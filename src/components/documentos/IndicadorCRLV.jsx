import { Link } from 'react-router-dom';
import { ArrowUpRight, Check, CircleHelp, CircleAlert } from 'lucide-react';
import './indicador-crlv.css';

const estados = {
  conferido: { texto: 'Conferido', Icone: Check },
  pendente: { texto: 'Pendente', Icone: CircleAlert },
  conferir: { texto: 'Conferir', Icone: CircleHelp },
};

export default function IndicadorCRLV({ situacao, impressao = false }) {
  const { nivel, ano, motivo, documentoId } = situacao;
  const { texto, Icone } = estados[nivel];
  const detalhes = documentoId && !impressao;
  const conteudo = <>
    <span className="crlv-bola" aria-hidden="true"><Icone size={14} strokeWidth={3}/></span>
    <span>CRLV{ano && ` ${ano}`} · {texto}</span>
    {detalhes && <><span className="sr-only"> · Ver detalhes do CRLV</span><ArrowUpRight size={15} aria-hidden="true"/></>}
  </>;
  return <div className={`crlv-sinal crlv-${nivel}`}>
    {detalhes
      ? <Link className="crlv-rotulo" title="Ver detalhes do CRLV" to={`/documentos?aba=documento&item=${encodeURIComponent(documentoId)}`}>{conteudo}</Link>
      : <span className="crlv-rotulo">{conteudo}</span>}
    <span className="crlv-motivo">{motivo}</span>
    {situacao.conferirIdentificacao && <span className="crlv-identificacao">
      <CircleAlert size={15} aria-hidden="true"/>Conferir placa e chassi antes da viagem
    </span>}
  </div>;
}
