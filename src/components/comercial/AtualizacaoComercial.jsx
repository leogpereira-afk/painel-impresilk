import {useEffect, useState} from 'react';
import {fontesComerciais} from '../../lib/calc/fontesComerciais.js';

const horario = new Intl.DateTimeFormat('pt-BR', {day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});

export default function AtualizacaoComercial({dados}) {
  const [, atualizar] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => atualizar(n => n + 1), 60000);
    return () => clearInterval(timer);
  }, []);
  if (!dados) return <span>Aguardando atualização</span>;
  const fontes = fontesComerciais(dados.fontes);
  const atrasadas = fontes.filter(f => f.atrasada);
  const incertas = fontes.some(f => f.data === null);
  const chamada = atrasadas.length
    ? 'Dados desatualizados · ' + atrasadas.map(f => f.nome).join(' e ')
    : incertas ? 'Atualização não confirmada'
    : 'Pedidos e orçamentos · ' + horario.format(Math.min(fontes[0].data, fontes[1].data));
  return <details className="com-horarios" data-aviso={Boolean(atrasadas.length || incertas)}>
    <summary aria-live="polite">{chamada}</summary>
    {fontes.map(f => <div key={f.chave}>{f.nome} · {f.data === null ? 'horário indisponível' : horario.format(f.data)}{f.atrasada && ' · em atraso'}</div>)}
    {(atrasadas.length > 0 || incertas) && <div>Confirme na origem antes de assumir um compromisso.</div>}
  </details>;
}
