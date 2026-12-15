import { rotuloEquipe } from './equipes-setor.mjs';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Crown, Network, Printer, Star } from 'lucide-react';
import { normalizar } from './organograma-motor.mjs';
import { chefias, equipePorChefia, funcaoChefia } from './chefia.mjs';
import { Iniciais } from './Detalhe.jsx';
import { IconeSetor } from './Setor.jsx';
import './impressao.css';

const vagas = (s) => s.vagas.reduce((n, v) => n + v.quantidade, 0);
function Cabecalho({ titulo, setores, data }) {
  const somar = (chave) => setores.reduce((n, s) => n + s[chave], 0);
  return (
    <header>
      <div>
        <small>Impresilk Soluções Visuais · Montes Claros</small>
        <h1>{titulo}</h1>
        <p>{data} · Uso interno</p>
      </div>
      <div className="ov-p-somas">
        {[
          [setores.length, 'Setores'],
          [somar('alvo'), 'Previstas'],
          [somar('efetivo'), 'Preenchidas'],
          [somar('faltam'), 'A preencher'],
        ].map(([n, t]) => (
          <div key={t}>
            <strong>{n}</strong>
            <small>{t}</small>
          </div>
        ))}
      </div>
    </header>
  );
}
function Pessoa({ s, p }) {
  const funcao = funcaoChefia(s, p);
  const Icone = funcao === 'Líder' ? Star : Crown;
  const mostrarCargo = s.id === 'diretoria' && p.cargo && normalizar(p.cargo) !== normalizar(funcao);
  return (
    <div className={funcao ? 'ov-p-lider' : undefined} data-funcao={funcao || undefined}>
      <Iniciais nome={p.nome} foto={p.foto} />
      <span>
        <strong>{p.nome}</strong>
        {funcao && (
          <small>
            <Icone /> {funcao}
            {mostrarCargo && ' · ' + p.cargo}
          </small>
        )}
      </span>
    </div>
  );
}
function Cartao({ s }) {
  return (
    <article data-area={s.area} className="ov-p-setor">
      <div className="ov-p-nome">
        <IconeSetor id={s.id} />
        <strong>{s.nome}</strong>
        <span>
          {s.efetivo} / {s.alvo}
        </span>
      </div>
      <div className="ov-p-pessoas">
        {equipePorChefia(s).map((p) => (
          <Pessoa key={p.id} s={s} p={p} />
        ))}
        {!s.efetivo && <small>Sem pessoas cadastradas</small>}
      </div>
      {s.faltam > 0 && <p>{s.faltam} a preencher</p>}
    </article>
  );
}
function Hierarquia({ setores }) {
  const grupos = [];
  let pais = setores.filter((s) => !s.pai);
  while (pais.length) {
    const fila = pais
      .map((pai) => ({ pai, filhos: setores.filter((s) => s.pai === pai.id) }))
      .filter((g) => g.filhos.length);
    if (!fila.length) break;
    grupos.push(fila);
    pais = fila.flatMap((g) => g.filhos);
  }
  return (
    <>
      <div className="ov-p-raizes">
        {setores
          .filter((s) => !s.pai)
          .map((s) => (
            <Cartao key={s.id} s={s} />
          ))}
      </div>
      {grupos.map((fila, i) => (
        <div className="ov-p-nivel" key={i}>
          {fila.map(({ pai, filhos }) => (
            <div key={pai.id} className="ov-p-grupo" style={{ '--cols': Math.min(4, filhos.length) }}>
              <h2>
                <Network /> {pai.nome}
                <span />
              </h2>
              <div>
                {filhos.map((s) => (
                  <Cartao key={s.id} s={s} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ))}
      <footer>
        Os números mostram posições preenchidas e previstas. A coroa identifica CEO e gerentes. A estrela
        indica líderes. As iniciais substituem fotos indisponíveis.
      </footer>
    </>
  );
}
function Chefias({ s }) {
  const lista = chefias(s);
  if (!lista.length) return 'Sem indicação';
  return lista.map((p) => {
    const funcao = funcaoChefia(s, p);
    return (
      <div key={p.id} data-funcao={funcao}>
        <b>{funcao}</b> · {p.nome}
      </div>
    );
  });
}
function Distribuicao({ s }) {
  const equipes = s.equipes || [];
  const outras = s.equipe.filter((p) => !equipes.some((g) => g.membros.includes(p.id)));
  return (
    <>
      {equipes.map((g) => (
        <div key={g.id}>
          <b>{rotuloEquipe(g.nome)}</b> ·{' '}
          {s.equipe
            .filter((p) => g.membros.includes(p.id))
            .map((p) => p.nome)
            .join(', ') || 'Sem integrantes'}
        </div>
      ))}
      {!!outras.length && (
        <div>
          {!!equipes.length && <b>Sem equipe · </b>}
          {outras.map((p) => p.nome).join(', ')}
        </div>
      )}
      {!s.efetivo && !equipes.length && 'Sem integrantes'}
    </>
  );
}
function Documento({ setores, finalizar }) {
  const ref = useRef(null);
  const [data] = useState(() =>
    new Date().toLocaleDateString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
  );
  useEffect(() => {
    let cancelado = false;
    const apos = () => finalizar(false);
    window.addEventListener('afterprint', apos);
    const imagens = [...ref.current.querySelectorAll('img')].map((i) => i.decode().catch(() => null));
    Promise.all([...imagens, document.fonts.ready]).then(() => {
      if (cancelado) return;
      window.print();
    });
    return () => {
      cancelado = true;
      window.removeEventListener('afterprint', apos);
    };
  }, [finalizar]);
  return createPortal(
    <div ref={ref} className="ov ov-print">
      <style>{'@page { size: A3 landscape; margin: 12mm; }'}</style>
      <section>
        <Cabecalho titulo="Organograma Vivo" setores={setores} data={data} />
        <Hierarquia setores={setores} />
      </section>
      <section>
        <Cabecalho titulo="Lotação e equipes" setores={setores} data={data} />
        <table>
          <thead>
            <tr>
              {[
                'Setor',
                'Gerência e liderança',
                'Distribuição',
                'Previstas',
                'Preenchidas',
                'A preencher',
                'Vagas abertas',
              ].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {setores.map((s) => (
              <tr key={s.id} data-area={s.area}>
                <th>{s.nome}</th>
                <td>
                  <Chefias s={s} />
                </td>
                <td>
                  <Distribuicao s={s} />
                </td>
                <td>{s.alvo}</td>
                <td>{s.efetivo}</td>
                <td>{s.faltam || (s.efetivo > s.alvo ? s.efetivo - s.alvo + ' acima' : 0)}</td>
                <td>{vagas(s)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <footer>
          Uma posição a preencher indica diferença no quadro do setor. Vagas abertas representam contratações
          registradas. Lideranças e integrantes das equipes contam uma única vez.
        </footer>
      </section>
    </div>,
    document.body
  );
}
export function Imprimir({ setores }) {
  const [foto, imprimir] = useState(null);
  return (
    <>
      <button
        type="button"
        className="ov-btn"
        onClick={() => imprimir(foto ? null : setores)}
        aria-label={foto ? 'Fechar impressão' : 'Salvar em PDF'}
        title="Imprimir ou salvar o organograma em PDF"
      >
        <Printer />
        {foto ? 'Fechar impressão' : 'Salvar em PDF'}
      </button>
      {foto && <Documento setores={foto} finalizar={imprimir} />}
    </>
  );
}
