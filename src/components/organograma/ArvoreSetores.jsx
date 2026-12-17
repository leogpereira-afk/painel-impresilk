import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CornerLeftUp, Network, Link2 } from 'lucide-react';
import { ramosSetores, rotasArvore } from './arvore-setores.mjs';
import { caminhoSetor } from './vinculos.mjs';
import './arvore-setores.css';
import { listarVinculos } from './multivinculos.mjs';
import LinhasAdicionais, { LegendaVinculos, PontaPrincipal } from './LinhasAdicionais.jsx';

function Ramo({
  niveis,
  No,
  detalhar,
  resumoGeral,
  realce,
  realceLinhas,
  marcar,
  porId,
  gerenciar,
  rotulos,
}) {
  const seta = 'ov-chefia-' + useId().replace(/:/g, '');
  const caixa = useRef(null);
  const [linhas, tracar] = useState([]);
  useLayoutEffect(() => {
    const raiz = caixa.current;
    const itens = [...raiz.querySelectorAll('[data-ramo]')];
    function medir() {
      const area = raiz.getBoundingClientRect();
      if (!area.width || !raiz.offsetWidth) return;
      const escala = area.width / raiz.offsetWidth;
      const caixas = itens.map((item) => {
        const r = item.getBoundingClientRect();
        const id = item.dataset.ramo;
        return {
          id,
          pai: porId.get(id).pai,
          x: (r.left - area.left + r.width / 2) / escala,
          topo: (r.top - area.top) / escala,
          base: (r.bottom - area.top) / escala,
        };
      });
      tracar(rotasArvore(caixas, raiz.offsetWidth));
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
        <PontaPrincipal id={seta} />
        {[...linhas]
          .sort((a, b) => Number(realceLinhas.has(a.id)) - Number(realceLinhas.has(b.id)))
          .map(({ id, pai, d, x, y }) => (
            <g
              key={id}
              data-ligacao={id}
              data-superior={pai}
              className={realceLinhas.has(id) ? 'ov-fio-ativo' : ''}
            >
              <path
                d={d}
                data-origem={id}
                data-destino={pai}
                data-tipo="principal"
                markerStart={'url(#' + seta + ')'}
              >
                {rotulos && (
                  <title>
                    {porId.get(id)?.nome} → {porId.get(pai)?.nome} · Chefia principal
                  </title>
                )}
              </path>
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
                {gerenciar && (
                  <button
                    className="ov-vl-gestao"
                    type="button"
                    title="Gerenciar vínculos"
                    aria-label={'Gerenciar vínculos de ' + s.nome}
                    onClick={() => gerenciar(s)}
                  >
                    <Link2 aria-hidden="true" />
                  </button>
                )}
                {rotulos && pai && i > 1 && (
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

export default function ArvoreSetores({
  setores,
  destacarId,
  campos,
  legenda = campos?.legenda !== false,
  rotulos = campos?.rotulos !== false,
  ...props
}) {
  const [ativo, marcar] = useState('');
  const ramos = useMemo(() => ramosSetores(setores), [setores]);
  const porId = useMemo(() => new Map(setores.map((s) => [s.id, s])), [setores]);
  const foco = ativo || destacarId;
  const caminho = caminhoSetor(setores, foco);
  const realce = new Set(caminho.map((s) => s.id));
  const realceLinhas = new Set(realce);
  const vinculos = listarVinculos(setores);
  const ligacoes = vinculos.length;
  for (const v of vinculos) {
    if (v.origemId === foco) realce.add(v.destinoId);
    if (v.destinoId === foco) {
      realce.add(v.origemId);
      if (v.tipo === 'principal') realceLinhas.add(v.origemId);
    }
  }
  return (
    <div className="ov-tree ov-arvore-viva">
      {legenda && (
        <div className="ov-trilha">
          <Network aria-hidden="true" />
          <strong>
            {ligacoes} {ligacoes === 1 ? 'ligação' : 'ligações'}
          </strong>
          <span>
            {rotulos && caminho.length
              ? caminho.map((s) => s.nome).join(' › ')
              : 'Passe o mouse ou use Tab para destacar o caminho.'}
          </span>
          <LegendaVinculos setores={setores} />
        </div>
      )}
      {ramos.map((niveis) => (
        <Ramo
          key={niveis[0][0].id}
          {...props}
          rotulos={rotulos}
          niveis={niveis}
          porId={porId}
          marcar={marcar}
          realce={realce}
          realceLinhas={realceLinhas}
        />
      ))}
      {vinculos.some((v) => v.tipo !== 'principal') && (
        <LinhasAdicionais setores={setores} foco={foco} rotulos={rotulos} />
      )}
    </div>
  );
}
