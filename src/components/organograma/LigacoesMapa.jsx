import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Link2,
  Link2Off,
  MousePointer2,
  Search,
  X,
} from 'lucide-react';
import { normalizar } from './organograma-motor.mjs';
import { caminhoSetor, motivoVinculo } from './vinculos.mjs';
import { conexoes } from './conexoes.mjs';
import { cartao } from './mapa.mjs';
import './ligacoes-mapa.css';

function BuscaSetor({ setores, origem, escolher }) {
  const [busca, buscar] = useState('');
  const [aberta, abrir] = useState(false);
  const lista = setores
    .filter((s) => normalizar(s.nome).includes(normalizar(busca)))
    .map((s) => ({
      ...s,
      motivo: origem ? motivoVinculo(setores, origem.id, s.id) : '',
    }))
    .sort((a, b) => Number(!!a.motivo) - Number(!!b.motivo) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const nome = origem ? 'Buscar superior' : 'Buscar setor de origem';
  return (
    <div
      className="ov-vx-busca"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) abrir(false);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        const itens = [...e.currentTarget.querySelectorAll('input,button:not(:disabled)')];
        itens[itens.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
      }}
    >
      <Search />
      <input
        type="search"
        placeholder={nome}
        aria-label={nome}
        value={busca}
        autoComplete="off"
        onFocus={() => abrir(true)}
        onClick={() => abrir(true)}
        onChange={(e) => {
          buscar(e.target.value);
          abrir(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && aberta && lista[0] && !lista[0].motivo) {
            e.preventDefault();
            escolher(lista[0].id);
          }
        }}
      />
      {aberta && (
        <div className="ov-vx-opcoes">
          {!lista.length && <small>Nenhum setor encontrado.</small>}
          {lista.map((s) => (
            <button key={s.id} disabled={!!s.motivo} onClick={() => escolher(s.id)}>
              {s.nome}
              {s.motivo && <small>{s.motivo}</small>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function tipoDestino(modo, origem, setores) {
  if (modo?.tipo !== 'destino' || !origem) return '';
  if (setores.some((s) => !motivoVinculo(setores, origem.id, s.id))) return '';
  return origem.pai
    ? 'Sem outro superior disponível. Você pode remover o vínculo.'
    : 'Nenhum superior disponível. Os demais setores já estão abaixo deste.';
}

export function Faixa({
  modo,
  setores,
  foco,
  edicao,
  pendencias,
  mudar,
  escolher,
  apontar,
  voltar,
  confirmar,
  aviso,
  alterado,
  simulacao,
}) {
  const porId = new Map(setores.map((s) => [s.id, s]));
  const origem = porId.get(modo?.id);
  const superior = porId.get(origem?.pai);
  const destino = porId.get(modo?.pai);
  const semDestino = tipoDestino(modo, origem, setores);
  const trilha = caminhoSetor(setores, foco);
  const tipo = modo?.tipo;
  const acao = useRef(null);
  useEffect(() => {
    if (!tipo) return;
    const el = acao.current;
    el.focus({ preventScroll: true });
    const pos = el.getBoundingClientRect();
    if (pos.top < 0 || pos.bottom > window.innerHeight) el.scrollIntoView({ block: 'start' });
  }, [tipo, modo?.id]);
  const remover = () => escolher('', origem.id);
  const link = (s) => (
    <button
      key={s.id}
      className="ov-vx-pulo"
      onClick={() => {
        mudar(null);
        apontar(s.id);
      }}
    >
      {s.nome}
    </button>
  );
  return (
    <div
      ref={acao}
      className="ov-vx-faixa"
      data-etapa={tipo || 'livre'}
      tabIndex={-1}
      aria-label="Ligações entre setores"
      role="group"
    >
      {!modo && (
        <>
          {voltar && (
            <button
              className="ov-vx-voltar"
              onClick={voltar}
              title="Voltar ao setor anterior"
              aria-label="Voltar ao setor anterior"
            >
              <ArrowLeft />
            </button>
          )}
          {trilha.length ? (
            <nav className="ov-vx-caminho" aria-label="Caminho do setor">
              {trilha.map((s, i) => (
                <span key={s.id}>
                  {i > 0 && <ChevronRight />}
                  {link(s)}
                </span>
              ))}
            </nav>
          ) : (
            <span className="ov-vx-dica">
              <MousePointer2 />
              {edicao
                ? 'Mova pelo título. Clique no elo ou arraste-o até o setor superior.'
                : 'Selecione uma linha para ver os setores ligados.'}
            </span>
          )}
          {alterado && (
            <details className="ov-vx-pendencias">
              <summary>
                {pendencias.total} {pendencias.total === 1 ? 'alteração' : 'alterações'}
                <span className="ov-vx-pendente"> {pendencias.total === 1 ? 'pendente' : 'pendentes'}</span>
              </summary>
              <div>
                <strong>Alterações não salvas</strong>
                {pendencias.vinculos.map((p, i) => (
                  <p key={i}>
                    <b>{p.nome}</b>
                    <br />
                    {p.antes} → {p.depois}
                  </p>
                ))}
                {pendencias.posicoes.length > 0 && (
                  <p>
                    <b>Posições</b>
                    <br />
                    {pendencias.posicoes.join(', ')}
                  </p>
                )}
                {simulacao && <small>Salvar aplica as mudanças somente nesta aba.</small>}
              </div>
            </details>
          )}
        </>
      )}
      {tipo === 'linha' && origem && superior && (
        <>
          {modo.ids.length > 1 && (
            <label className="ov-vx-multiplas">
              <span>{modo.ids.length} ligações neste trecho</span>
              <select
                className="ov-vx-trecho"
                aria-label="Ligações neste trecho"
                value={origem.id}
                onChange={(e) => mudar({ ...modo, id: e.target.value })}
              >
                {modo.ids.map((id) => {
                  const s = porId.get(id);
                  return (
                    s && (
                      <option key={id} value={id}>
                        {s.nome} → {porId.get(s.pai)?.nome}
                      </option>
                    )
                  );
                })}
              </select>
            </label>
          )}
          <div className="ov-vx-relacao">
            {link(origem)}
            <span>responde a</span>
            {link(superior)}
          </div>
          {edicao && (
            <>
              <button className="ov-btn" onClick={() => mudar({ tipo: 'destino', id: origem.id })}>
                <Link2 />
                Trocar superior
              </button>
              <button className="ov-vx-soltar" onClick={remover}>
                <Link2Off />
                Remover vínculo
              </button>
            </>
          )}
        </>
      )}
      {(tipo === 'origem' || tipo === 'destino') && (
        <>
          <div className="ov-vx-titulo" aria-live="polite">
            <b>{origem ? 'A quem ' + origem.nome + ' deve responder?' : 'Qual setor você quer conectar?'}</b>
            <small>
              {aviso ||
                semDestino ||
                (origem
                  ? 'Superior atual · ' + (superior?.nome || 'Nenhum')
                  : 'Selecione um cartão ou busque pelo nome.')}
            </small>
          </div>
          <BuscaSetor key={origem?.id || 'busca'} setores={setores} origem={origem} escolher={escolher} />
          {superior && (
            <button className="ov-vx-soltar" onClick={remover}>
              <Link2Off />
              Remover vínculo
            </button>
          )}
        </>
      )}
      {tipo === 'previa' && origem && (
        <>
          <div className="ov-vx-titulo" aria-live="polite">
            <b>
              {origem.nome}
              {destino
                ? ' passará a responder ao setor ' + destino.nome + '.'
                : ' ficará no topo, sem superior.'}
            </b>
            <small>
              Superior atual · {superior?.nome || 'Nenhum'} <ArrowRight /> {destino?.nome || 'Sem superior'} ·
              Equipe e subordinados mantidos
            </small>
          </div>
          <button className="ov-btn" onClick={() => mudar({ tipo: 'destino', id: origem.id })}>
            Trocar destino
          </button>
          <button className="ov-primary" onClick={confirmar}>
            <Check />
            Confirmar
          </button>
        </>
      )}
      {modo && (
        <button className="ov-vx-cancelar" onClick={() => mudar(null)}>
          <X />
          {tipo === 'linha' ? 'Fechar' : 'Cancelar'}
        </button>
      )}
    </div>
  );
}

export function Linhas({ setores, mapa, tam, foco, modo, mudar, arrasto, puxando, caminho }) {
  const previa = modo?.tipo === 'previa';
  const atual = modo?.id || foco;
  const destinos = useMemo(() => conexoes(setores, mapa), [setores, mapa]);
  const proposta = useMemo(
    () =>
      previa && modo.pai
        ? conexoes(
            setores.map((s) => (s.id === modo.id ? { ...s, pai: modo.pai } : s)),
            mapa
          )[modo.id]
        : '',
    [previa, modo, mapa, setores]
  );
  const ativos = setores.filter((s) => destinos[s.id]);
  const origem = puxando && mapa[puxando.id];
  const visual = (s) => {
    const tocado = arrasto && (arrasto.id === s.id || arrasto.id === s.pai);
    const filho = arrasto?.id === s.id ? arrasto : mapa[s.id];
    const pai = arrasto?.id === s.pai ? arrasto : mapa[s.pai];
    const classe =
      previa && s.id === modo.id
        ? 'ov-vx-antiga'
        : s.id === atual || s.pai === atual
          ? 'ativo'
          : atual
            ? 'ov-vx-tenue'
            : '';
    return (
      <path
        key={s.id}
        data-linha={s.id}
        d={tocado ? caminho(pai, filho) : destinos[s.id]}
        className={classe}
      />
    );
  };
  const selecionavel = !arrasto && !puxando && (!modo || modo.tipo === 'linha');
  return (
    <svg
      className="ov-wires"
      width={tam.width}
      height={tam.height}
      role="group"
      aria-label="Ligações no mapa"
    >
      {ativos.filter((s) => s.id !== atual && s.pai !== atual).map(visual)}
      {ativos.filter((s) => s.id === atual || s.pai === atual).map(visual)}
      {proposta && <path d={proposta} className="ov-vx-proposta" />}
      {origem && (
        <path
          d={'M' + (origem.x + cartao.w - 20) + ' ' + (origem.y + 19) + ' L' + puxando.x + ' ' + puxando.y}
          className="ov-vx-proposta"
        />
      )}
      {selecionavel &&
        ativos.map((s) => {
          const abrir = (ids) => mudar({ tipo: 'linha', id: s.id, ids });
          return (
            <path
              key={s.id}
              d={destinos[s.id]}
              data-elo={s.id}
              className="ov-vx-toque"
              role="button"
              tabIndex={0}
              aria-label={s.nome + ' responde a ' + setores.find((p) => p.id === s.pai)?.nome}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  abrir([s.id]);
                }
              }}
              onClick={(e) => {
                // Várias linhas podem ocupar o mesmo trecho. Não escolher silenciosamente a última.
                const ids = document
                  .elementsFromPoint(e.clientX, e.clientY)
                  .filter((el) => el.ownerSVGElement === e.currentTarget.ownerSVGElement && el.dataset.elo)
                  .map((el) => el.dataset.elo);
                abrir([...new Set([s.id, ...ids])]);
              }}
            />
          );
        })}
    </svg>
  );
}
