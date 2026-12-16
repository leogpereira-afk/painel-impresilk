import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CornerLeftUp, Network } from 'lucide-react';
import { ramosSetores, rotasArvore } from './arvore-setores.mjs';
import { caminhoSetor } from './vinculos.mjs';
import './arvore-setores.css';

function Ramo({ niveis, No, detalhar, resumoGeral, realce, marcar, porId }) {
  const caixa = useRef(null);
  const [linhas, tracar] = useState([]);
  useLayoutEffect(() => {
    const raiz = caixa.current;
    const itens = [...raiz.querySelectorAll('[data-ramo]')];
    function medir() {
      const area = raiz.getBoundingClientRect();
      const caixas = itens.map((item) => {
        const r = item.getBoundingClientRect();
        const id = item.dataset.ramo;
        return {
          id,
          pai: porId.get(id).pai,
          x: r.left - area.left + r.width / 2,
          topo: r.top - area.top,
          base: r.bottom - area.top,
        };
      });
      tracar(rotasArvore(caixas, area.width));
    }
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(raiz);
    for (const item of itens) observador.observe(item);
    return () => observador.disconnect();
  }, [niveis, porId]);
  return (
    <div ref={caixa} className="ov-ramo-vivo" onMouseLeave={() => marcar('')} onBlur={() => marcar('')}>
      <svg className="ov-fios" aria-hidden="true">
        {[...linhas]
          .sort((a, b) => Number(realce.has(a.id)) - Number(realce.has(b.id)))
          .map(({ id, pai, d, x, y }) => (
            <g
              key={id}
              data-ligacao={id}
              data-superior={pai}
              className={realce.has(id) ? 'ov-fio-ativo' : ''}
            >
              <path d={d} />
              <circle cx={x} cy={y} r="3.5" />
            </g>
          ))}
      </svg>
      {niveis.map((nivel, i) => (
        <div key={i} className={i === 0 ? 'ov-roots' : 'ov-fileira'} style={{ '--quantidade': nivel.length }}>
          {nivel.map((s) => {
            const pai = porId.get(s.pai);
            return (
              <div
                key={s.id}
                data-ramo={s.id}
                data-caminho={realce.has(s.id) || undefined}
                onMouseEnter={() => marcar(s.id)}
                onFocus={() => marcar(s.id)}
              >
                <No s={s} raiz={!i} detalhar={detalhar} resumoGeral={resumoGeral} />
                {pai && i > 1 && (
                  <button
                    className="ov-ramo-pai"
                    type="button"
                    aria-label={'Ver setor superior ' + pai.nome}
                    aria-description={s.nome + ' responde a ' + pai.nome}
                    title={'Ver setor superior ' + pai.nome}
                    onClick={() => detalhar(pai)}
                  >
                    <CornerLeftUp aria-hidden="true" />
                    <span>{pai.nome}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export default function ArvoreSetores({ setores, destacarId, ...props }) {
  const [ativo, marcar] = useState('');
  const ramos = useMemo(() => ramosSetores(setores), [setores]);
  const porId = useMemo(() => new Map(setores.map((s) => [s.id, s])), [setores]);
  const caminho = caminhoSetor(setores, destacarId || ativo);
  const realce = new Set(caminho.map((s) => s.id));
  const ligacoes = setores.length - ramos.length;
  return (
    <div className="ov-tree ov-arvore-viva">
      <div className="ov-trilha">
        <Network aria-hidden="true" />
        <strong>
          {ligacoes} {ligacoes === 1 ? 'ligação' : 'ligações'}
        </strong>
        <span>
          {caminho.length
            ? caminho.map((s) => s.nome).join(' › ')
            : 'Passe o mouse ou use Tab para destacar o caminho.'}
        </span>
      </div>
      {ramos.map((niveis) => (
        <Ramo
          key={niveis[0][0].id}
          {...props}
          niveis={niveis}
          porId={porId}
          marcar={marcar}
          realce={realce}
        />
      ))}
    </div>
  );
}
