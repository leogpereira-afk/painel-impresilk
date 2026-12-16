import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import './vagas-rh.css';

export function resumoVagasRH(vagas) {
  if (!vagas) return { total: '—', detalhe: 'Consulta indisponível' };
  let abertas = 0,
    triagem = 0;
  for (const vaga of vagas) {
    if (vaga.status === 'Aberta') abertas += vaga.quantidade;
    if (vaga.status === 'Em triagem') triagem += vaga.quantidade;
  }
  return {
    total: abertas + triagem,
    detalhe: abertas + (abertas === 1 ? ' aberta' : ' abertas') + ' · ' + triagem + ' em triagem',
  };
}

export function VagasRH({ vagas, mostrarTodas }) {
  const [expandido, expandir] = useState(false);
  if (!vagas)
    return (
      <div className="ov-vagas-rh" role="status">
        Não foi possível consultar as vagas. Tente “Atualizar RH”.
      </div>
    );
  if (!vagas.length)
    return (
      <div className="ov-vagas-rh" role="status">
        Nenhuma vaga aberta ou em triagem no RH.
      </div>
    );
  const visiveis = mostrarTodas || expandido ? vagas : vagas.slice(0, 4);
  return (
    <section className="ov-vagas-rh" aria-label="Vagas disponíveis no RH">
      <ul>
        {visiveis.map(({ titulo, area, quantidade, status }, i) => (
          <li key={i} data-triagem={status === 'Em triagem' || undefined}>
            <b aria-label={quantidade + (quantidade === 1 ? ' posição' : ' posições')}>{quantidade}</b>
            <span>
              <strong>{titulo}</strong>
              <small>
                {area} · <em>{status}</em>
              </small>
            </span>
          </li>
        ))}
      </ul>
      {!mostrarTodas && vagas.length > 4 && (
        <button
          className="ov-btn"
          type="button"
          aria-expanded={expandido}
          onClick={() => expandir(!expandido)}
        >
          {expandido ? 'Recolher' : 'Ver todas as vagas'} <ChevronDown />
        </button>
      )}
    </section>
  );
}
