import './ano-veiculo.css';

export default function AnoVeiculo({ano}) {
  const valor = String(ano ?? '').trim();
  const rotulo = /^\d{4}\s*\/\s*\d{4}$/.test(valor) ? 'Fab./modelo' : 'Ano';
  return <span className="veiculo-ano">
    {valor ? <><span>{rotulo}</span>{' '}<span className="veiculo-ano-valor">{valor}</span></> : 'Ano a confirmar'}
  </span>;
}
