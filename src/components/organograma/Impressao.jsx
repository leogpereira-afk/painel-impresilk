import { rotuloEquipe } from './equipes-setor.mjs';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Crown, Network, Printer, Star } from 'lucide-react';
import { chefias, equipePorChefia, funcaoChefia } from './chefia.mjs';
import { Iniciais } from './Detalhe.jsx';
import { IconeSetor } from './Setor.jsx';
import './impressao.css';

const vagas = (s) => s.vagas.reduce((n, v) => n + v.quantidade, 0);
function Cabecalho({ titulo, setores, data, dataRH }) {
  const somar = (chave) => setores.reduce((n, s) => n + s[chave], 0);
  return (
    <header>
      <div>
        <small>Impresilk Soluções Visuais · Montes Claros</small>
        <h1>{titulo}</h1>
        <p>
          {dataRH && <>RH de {dataRH} · Brasília · </>}
          Emissão em {data} · Uso interno
        </p>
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
function papel(s, p) {
  const funcao = funcaoChefia(s, p);
  return funcao === 'Líder' && s.id === 'diretoria' && p.cargo === 'Diretor' ? 'Diretor' : funcao;
}

function marcacao(s, p) {
  if (!p.origemRH || !p.setorBase) return '';
  if (p.setorBase !== s.id) return 'Local';
  return ['Área', 'Cargo'].includes(p.origemRH) ? 'Proposta' : '';
}

function Pessoa({ s, p }) {
  const funcao = papel(s, p);
  const Icone = funcao === 'Líder' ? Star : Crown;
  const etiqueta = marcacao(s, p);
  const mostrarFuncao = funcao && !p.cargo.toLowerCase().startsWith(funcao.toLowerCase());
  return (
    <div className={funcao ? 'ov-p-lider' : undefined} data-funcao={funcao || undefined}>
      <Iniciais nome={p.nome} foto={p.foto} />
      <span className="ov-p-ficha">
        <strong>{p.nome}</strong>
        <small>
          {funcao && <Icone />}
          {mostrarFuncao && funcao + ' · '}
          {p.cargo}
        </small>
      </span>
      {(etiqueta || p.semEmpresa === true) && (
        <span className="ov-p-etiquetas">
          {etiqueta && <em>{etiqueta}</em>}
          {p.semEmpresa === true && <em>Sem empresa</em>}
        </span>
      )}
    </div>
  );
}
function Cartao({ s, pai }) {
  return (
    <article data-area={s.area} className="ov-p-setor">
      {pai && <div className="ov-p-origem">{pai.nome}</div>}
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
        {!s.efetivo && <small>Sem pessoas vinculadas a este setor</small>}
      </div>
      {s.faltam > 0 && <p>{s.faltam} a preencher</p>}
    </article>
  );
}
function Hierarquia({ setores }) {
  const raizes = setores.filter((s) => !s.pai);
  const marcacoes = new Set(setores.flatMap((s) => s.equipe.map((p) => marcacao(s, p))));
  const grupos = [];
  let pais = raizes;
  while (pais.length) {
    const fila = pais.flatMap((pai) => setores.filter((s) => s.pai === pai.id).map((s) => ({ pai, s })));
    if (!fila.length) break;
    grupos.push(fila);
    pais = fila.map(({ s }) => s);
  }
  return (
    <>
      <div className="ov-p-raizes">
        {raizes.map((s) => (
          <Cartao key={s.id} s={s} />
        ))}
      </div>
      {grupos.map((fila, i) => {
        const variosPais = new Set(fila.map(({ pai }) => pai.id)).size > 1;
        return (
          <div className="ov-p-nivel" key={i}>
            <h2>
              <Network /> {variosPais ? 'Equipes por setor' : 'Setores vinculados a ' + fila[0].pai.nome}
            </h2>
            <div className="ov-p-grade" style={{ '--cols': Math.min(4, fila.length) }}>
              {fila.map(({ pai, s }) => (
                <Cartao key={s.id} s={s} pai={variosPais && pai} />
              ))}
            </div>
          </div>
        );
      })}
      <footer>
        <span>
          {marcacoes.has('Proposta') && (
            <>
              <b>Proposta</b> indica distribuição por área ou cargo quando o RH não informa setor nem
              subárea.{' '}
            </>
          )}
          {marcacoes.has('Local') && (
            <>
              <b>Local</b> identifica ajustes no organograma.{' '}
            </>
          )}
          Os números mostram posições preenchidas e previstas. As iniciais substituem fotos indisponíveis.
        </span>
      </footer>
    </>
  );
}
function Chefias({ s }) {
  const lista = chefias(s);
  if (!lista.length) return 'Sem indicação';
  return lista.map((p) => {
    const funcao = papel(s, p);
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
function Documento({ setores, dataRH, finalizar }) {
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
      <section className="ov-p-pagina">
        <Cabecalho titulo="Organograma Vivo" setores={setores} data={data} dataRH={dataRH} />
        <Hierarquia setores={setores} />
      </section>
      <section className="ov-p-pagina">
        <Cabecalho titulo="Lotação e equipes" setores={setores} data={data} dataRH={dataRH} />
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
          <span>
            A coluna “A preencher” mostra a diferença para o quadro previsto. “Vagas abertas” considera apenas
            as contratações registradas no organograma. Cada pessoa conta uma única vez.
          </span>
        </footer>
      </section>
    </div>,
    document.body
  );
}
export function Imprimir({ setores, dataRH }) {
  const [foto, imprimir] = useState(null);
  return (
    <>
      <button
        type="button"
        className="ov-btn"
        onClick={() => imprimir(foto ? null : { setores, dataRH })}
        aria-label={foto ? 'Fechar impressão' : 'Salvar em PDF'}
        title="Imprimir ou salvar o organograma em PDF"
      >
        <Printer />
        {foto ? 'Fechar impressão' : 'Salvar em PDF'}
      </button>
      {foto && <Documento setores={foto.setores} dataRH={foto.dataRH} finalizar={imprimir} />}
    </>
  );
}
