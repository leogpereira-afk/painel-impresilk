import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { rotasVinculos } from './rotas-vinculos.mjs';
import { listarVinculos } from './multivinculos.mjs';
import './linhas-adicionais.css';

export const rotuloVinculo = {
  principal: 'Chefia principal',
  funcional: 'Chefia funcional',
  lateral: 'Colaboração',
};
export const igualVinculo = (a, b) =>
  !!a && !!b && a.tipo === b.tipo && a.origemId === b.origemId && a.destinoId === b.destinoId;

export function LegendaVinculos({ setores }) {
  const tipos = new Set(listarVinculos(setores).map((v) => v.tipo));
  if (!tipos.size) return null;
  return (
    <div className="ov-vl-legenda" aria-label="Tipos de vínculo">
      {Object.entries(rotuloVinculo)
        .filter(([tipo]) => tipos.has(tipo))
        .map(([tipo, nome]) => (
          <span key={tipo}>
            <i data-tipo={tipo} />
            {nome}
          </span>
        ))}
    </div>
  );
}

export function PontaPrincipal({ id }) {
  return (
    <defs>
      <marker
        id={id}
        markerWidth="7"
        markerHeight="9"
        refX="7"
        refY="4.5"
        markerUnits="userSpaceOnUse"
        orient="auto-start-reverse"
      >
        <polygon points="0 0 7 4.5 0 9" fill="#6884a9" />
      </marker>
    </defs>
  );
}

export function CaminhosAdicionais({
  setores,
  caixas,
  foco,
  rotulos = true,
  principais = false,
  selecionar,
  previa,
  removendo,
}) {
  const seta = 'ov-vl-' + useId().replace(/:/g, '');
  const nomes = useMemo(() => new Map(setores.map((s) => [s.id, s.nome])), [setores]);
  const rotas = useMemo(() => {
    const relacoes = listarVinculos(setores).filter((v) => principais || v.tipo !== 'principal');
    if (previa && previa.tipo !== 'principal') relacoes.unshift({ ...previa, proposta: true });
    return rotasVinculos(caixas, relacoes);
  }, [setores, caixas, principais, previa]);
  if (!rotas.length) return null;
  return (
    <g className="ov-vl-caminhos">
      <defs>
        <marker
          id={seta}
          markerWidth="6"
          markerHeight="8"
          refX="6"
          refY="4"
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <polygon points="0 0 6 4 0 8" fill="#9251c4" />
        </marker>
        <marker
          id={seta + '-ponto'}
          markerWidth="6"
          markerHeight="6"
          refX="3"
          refY="3"
          markerUnits="userSpaceOnUse"
        >
          <circle cx="3" cy="3" r="2.75" fill="#047e74" />
        </marker>
      </defs>
      {rotas.map((v) => {
        const { origemId, destinoId, tipo, descricao, d } = v;
        const ativo = foco === origemId || foco === destinoId;
        const lateral = tipo === 'lateral';
        const titulo =
          nomes.get(origemId) +
          (lateral ? ' ↔ ' : ' → ') +
          nomes.get(destinoId) +
          (rotulos ? ' · ' + rotuloVinculo[tipo] + (descricao ? ' · ' + descricao : '') : '');
        const fim = 'url(#' + seta + (lateral ? '-ponto' : '') + ')';
        const estado = v.proposta
          ? 'nova'
          : igualVinculo(v, removendo)
            ? 'antiga'
            : ativo
              ? 'ativa'
              : foco
                ? 'tenue'
                : 'normal';
        return (
          <g key={JSON.stringify([origemId, destinoId, tipo, !!v.proposta])}>
            <path
              d={d}
              data-origem={origemId}
              data-destino={destinoId}
              data-tipo={tipo}
              data-estado={estado}
              markerStart={lateral ? fim : undefined}
              markerEnd={fim}
            />
            {(rotulos || selecionar) && (
              <path
                className="ov-vl-alvo"
                d={d}
                data-elo-extra="true"
                role={selecionar ? 'button' : undefined}
                tabIndex={selecionar ? 0 : undefined}
                aria-label={selecionar ? titulo : undefined}
                onClick={selecionar ? () => selecionar(v) : undefined}
                onKeyDown={
                  selecionar
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          selecionar(v);
                        }
                      }
                    : undefined
                }
              >
                {rotulos && <title>{titulo}</title>}
              </path>
            )}
          </g>
        );
      })}
    </g>
  );
}

// Para cartões de tamanhos variáveis, mede o desenho após cada mudança de
// conteúdo, inclusive na troca de orientação e quando a escala CSS muda.
export default function LinhasAdicionais({ setores, seletor = '[data-ramo]', ...props }) {
  const ref = useRef(null);
  const [caixas, medir] = useState([]);
  useLayoutEffect(() => {
    const svg = ref.current;
    const raiz = svg.parentElement;
    const itens = [...raiz.querySelectorAll(seletor)];
    function atualizar() {
      const area = svg.getBoundingClientRect();
      if (!area.width || !svg.clientWidth) return;
      const escala = area.width / svg.clientWidth;
      medir(
        itens.map((el) => {
          const r = (el.querySelector(':scope > .ov-node') || el).getBoundingClientRect();
          return {
            id: el.dataset.ramo || el.dataset.cartao || el.dataset.setor,
            x: (r.left - area.left) / escala,
            y: (r.top - area.top) / escala,
            w: r.width / escala,
            h: r.height / escala,
          };
        })
      );
    }
    const obs = new ResizeObserver(atualizar);
    obs.observe(raiz);
    itens.forEach((el) => obs.observe(el));
    atualizar();
    return () => obs.disconnect();
  }, [setores, seletor]);
  return (
    <svg ref={ref} className="ov-vl-adicionais" aria-hidden={!props.selecionar}>
      <CaminhosAdicionais {...props} setores={setores} caixas={caixas} />
    </svg>
  );
}
