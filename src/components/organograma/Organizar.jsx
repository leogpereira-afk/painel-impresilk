import { ResultadoPessoa, TotalSetor } from './IndicadoresCartoes.jsx';
import CartoesSetores from './Linhas.jsx';
import RemoverPessoa from './RemoverPessoa.jsx';
import { rotuloEquipe } from './equipes-setor.mjs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CircleCheck,
  CloudUpload,
  Link2,
  GraduationCap,
  LocateFixed,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Maximize,
  Network,
  GripVertical,
  ArrowRight,
  UsersRound,
  Camera,
  LayoutGrid,
  RotateCcw,
  Move,
  Plus,
  Pencil,
  Search,
  Crown,
  Star,
} from 'lucide-react';
import { normalizar } from './organograma-motor.mjs';
import { chefias, funcaoChefia, listaChefia, tituloChefias } from './chefia.mjs';
import { cartao, malha, mover, dimensoes, realocar } from './mapa.mjs';
import { Card } from './Visoes.jsx';
import { Iniciais } from './Detalhe.jsx';
import Competencias from './Competencias.jsx';
import { Linhas, Faixa } from './LigacoesMapa.jsx';
import { salvarMapa } from './vinculos.mjs';
import { salvarVinculo } from './multivinculos.mjs';
import { proposta, motivoEscolha, iniciarVinculo, porArraste } from './proposta-vinculo.mjs';
import { LegendaVinculos } from './LinhasAdicionais.jsx';
import {
  avancarMapa,
  voltarMapa,
  inicioMapa,
  fotoMapa,
  historicoDoMapa,
  restaurarPasso,
} from './edicao-mapa.mjs';
import FotosRH from './FotosRH.jsx';
import './organizar.css';

const agora = () => new Date().toISOString();
const atalhos = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
function caminho(p, q) {
  const a = p.x + cartao.w / 2,
    b = q.x + cartao.w / 2;
  const y = p.y + cartao.h,
    z = q.y;
  if (Math.abs(a - b) < 3) return 'M' + a + ' ' + y + ' V' + z;
  if (z > y) {
    const meio = (y + z) / 2;
    return 'M' + a + ' ' + y + ' V' + meio + ' H' + b + ' V' + z;
  }
  const sentido = Math.sign(b - a),
    l = p.x + (sentido > 0 ? cartao.w : 0),
    r = q.x + (sentido > 0 ? 0 : cartao.w);
  return 'M' + l + ' ' + (p.y + cartao.h / 2) + ' H' + (l + r) / 2 + ' V' + (q.y + cartao.h / 2) + ' H' + r;
}
function EstadoGravacao({ envio, servico }) {
  return (
    <span
      className="ov-auto-mapa"
      data-estado={envio?.erro ? 'erro' : envio ? 'enviando' : 'pronto'}
      role="status"
    >
      {envio ? <CloudUpload /> : <CircleCheck />}
      {envio?.erro
        ? 'Não salvo'
        : envio
          ? 'Salvando…'
          : servico?.nuvem
            ? 'Salvamento automático'
            : 'Edição local'}
    </span>
  );
}
const portas = {
  superior: [cartao.w / 2, 0],
  direita: [cartao.w, cartao.h / 2],
  inferior: [cartao.w / 2, cartao.h],
  esquerda: [0, cartao.h / 2],
};

export function Mapa({
  setores,
  estado,
  detalhar,
  aoAutomatico,
  salvando,
  envio,
  ir,
  podeOrganizar,
  destacarId,
  servico,
  campos,
  No,
  gerenciar,
  abrirVinculos,
  aoMoverPrivado,
  zoomInicial,
  aoZoom,
  enquadramento,
}) {
  const caixa = useRef(null),
    inicio = useRef(null);
  const [largura, medir] = useState(1150),
    [zoom, ampliar] = useState(zoomInicial > 0 ? zoomInicial : null);
  const edicao = !!aoAutomatico;
  const Cartao = edicao ? Card : No || Card;
  const estrutura = edicao ? estado.setores : setores;
  const rotulos = edicao || campos?.rotulos !== false;
  const [erro, avisar] = useState(''),
    [arrasto, deslocar] = useState(null);
  const [passos, gravar] = useState(inicioMapa);
  const pasta = useMemo(() => historicoDoMapa(passos, estrutura), [passos, estrutura]);
  const [foco, selecionar] = useState('');
  const [sobre, realcar] = useState('');
  const [voltas, lembrar] = useState([]);
  const [modo, definirModo] = useState(null);
  const [puxando, tracar] = useState(null);
  const elo = useRef(null);
  const mapa = useMemo(() => malha(estrutura), [estrutura]);
  const pan = useRef(null),
    ancora = useRef(null),
    iniciou = useRef(false);
  const escolhendo = modo?.tipo === 'destino' || modo?.tipo === 'origem';
  const ativo = puxando?.id || modo?.id || arrasto?.id || sobre || foco;
  const destinoArrasto = puxando?.destino;
  const motivoArrasto =
    destinoArrasto &&
    motivoEscolha(estrutura, porArraste(estrutura, puxando.id, destinoArrasto), destinoArrasto);
  const bloqueado = salvando || !!envio?.erro;
  const editarLigacao = edicao && !bloqueado;
  const tam = dimensoes(mapa);
  const escala = zoom ?? Math.min(1.1, Math.max(largura < 700 ? 0.72 : 0.6, largura / tam.width));
  useEffect(() => {
    const el = caixa.current;
    const obs = new ResizeObserver(() => medir(el.clientWidth));
    obs.observe(el);
    medir(el.clientWidth);
    return () => obs.disconnect();
  }, []);
  useEffect(() => {
    if (!caixa.current || iniciou.current || caixa.current.clientWidth !== largura) return;
    if (!edicao && enquadramento) {
      caixa.current.scrollTo(enquadramento.x, enquadramento.y);
      iniciou.current = true;
      return;
    }
    const raiz = setores.find((s) => !mapa[s.pai]);
    if (!raiz || !mapa[raiz.id]) return;
    iniciou.current = true;
    const pos = mapa[raiz.id];
    caixa.current.scrollLeft = (pos.x + cartao.w / 2) * escala - largura / 2;
    caixa.current.scrollTop = Math.max(0, pos.y * escala - 25);
  }, [escala, largura, mapa, setores, edicao, enquadramento]);
  useEffect(() => {
    if (!ancora.current || !caixa.current) return;
    const { x, y } = ancora.current;
    caixa.current.scrollTo(x * escala - largura / 2, y * escala - caixa.current.clientHeight / 2);
    ancora.current = null;
  }, [escala, largura]);
  // Não reaproveitar a prévia se a atualização do RH removeu uma das pontas.
  useEffect(() => {
    if (!modo?.id) return;
    const origem = setores.find((s) => s.id === modo.id);
    if (
      !origem ||
      (modo.anterior && !mapa[modo.anterior.destinoId]) ||
      (modo.pai && !mapa[modo.pai]) ||
      (modo.tipo === 'linha' && !origem.pai)
    ) {
      definirModo(null);
      avisar('Os setores foram atualizados. Escolha novamente a ligação.');
    }
  }, [modo, setores, mapa]);
  function mudar(proximo) {
    definirModo(proximo);
    realcar('');
    avisar('');
    if (proximo?.id) selecionar(proximo.id);
  }
  useEffect(() => {
    if (!modo && !arrasto && !puxando) return;
    function cancelar(e) {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      inicio.current = null;
      elo.current = null;
      tracar(null);
      deslocar(null);
      mudar(null);
    }
    window.addEventListener('keydown', cancelar);
    return () => window.removeEventListener('keydown', cancelar);
  }, [modo, arrasto, puxando]);
  function aplicar(m, pais = {}, automatico = false) {
    try {
      const novo = salvarMapa(estado, automatico ? null : m, pais, agora());
      const proximo = avancarMapa(pasta, fotoMapa(novo.setores));
      aoAutomatico(novo);
      gravar(proximo);
      mudar(null);
    } catch (e) {
      avisar(e.message);
    }
  }
  function mudarPasso(delta) {
    const proximo = voltarMapa(pasta, delta);
    if (proximo === pasta) return;
    try {
      aoAutomatico(restaurarPasso(estado, proximo.passos[proximo.indice], delta, agora()));
      gravar(proximo);
      mudar(null);
    } catch (e) {
      avisar(e.message);
    }
  }
  function alinhar(automatico = false) {
    const novo = malha(setores, true);
    if (!automatico && setores.every(({ id }) => mapa[id].x === novo[id].x && mapa[id].y === novo[id].y)) {
      avisar('Os cartões já estão alinhados.');
      return;
    }
    aplicar(novo, {}, automatico);
  }
  function escolher(destino, idArraste) {
    if (!editarLigacao) return;
    if (!idArraste && !modo?.id) return mudar(iniciarVinculo(estrutura.find((s) => s.id === destino)));
    const base = idArraste ? porArraste(estrutura, idArraste, destino) : modo;
    const motivo = motivoEscolha(estrutura, base, destino);
    if (motivo) {
      mudar(base);
      avisar(motivo);
      return;
    }
    mudar({ ...base, tipo: 'previa', pai: destino });
  }
  function confirmar() {
    if (!editarLigacao || modo?.tipo !== 'previa') return;
    const motivo = motivoEscolha(estrutura, modo);
    if (motivo) return avisar(motivo);
    try {
      const novo = salvarVinculo(estado, proposta(modo), modo.anterior, agora());
      const proximo = avancarMapa(pasta, fotoMapa(novo.setores));
      aoAutomatico(novo);
      gravar(proximo);
      mudar(null);
      selecionar(modo.id);
    } catch (e) {
      avisar(e.message);
    }
  }
  function pegarElo(e, id, face) {
    if (!editarLigacao || e.button !== 0 || !e.isPrimary) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    elo.current = { id, face, x: e.clientX, y: e.clientY, pointer: e.pointerId };
  }
  function puxarElo(e, soltar = false) {
    const f = elo.current;
    if (!f || f.pointer !== e.pointerId) return;
    if (soltar) elo.current = null;
    if (!f.movido && Math.hypot(e.clientX - f.x, e.clientY - f.y) < 5) {
      if (soltar)
        mudar(f.face ? iniciarVinculo(estrutura.find((s) => s.id === f.id)) : { tipo: 'lista', id: f.id });
      return;
    }
    f.movido = true;
    const painel = caixa.current;
    const alvo = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-cartao]');
    const id = alvo && painel.contains(alvo) ? alvo.dataset.cartao : '';
    if (soltar) {
      tracar(null);
      if (id && id !== f.id) escolher(id, f.id);
      else mudar(null);
      return;
    }
    const rect = painel.getBoundingClientRect();
    painel.scrollBy(
      e.clientX > rect.right - 35 ? 14 : e.clientX < rect.left + 35 ? -14 : 0,
      e.clientY > rect.bottom - 30 ? 12 : e.clientY < rect.top + 30 ? -12 : 0
    );
    const origem = painel.querySelector('.ov-paper').getBoundingClientRect();
    tracar({
      id: f.id,
      face: f.face,
      destino: id,
      x: (e.clientX - origem.left) / escala,
      y: (e.clientY - origem.top) / escala,
    });
  }
  function soltarElo() {
    elo.current = null;
    tracar(null);
  }
  function mexer(id, x, y) {
    const novo = mover(mapa, id, x, y);
    if (novo !== mapa) {
      if (edicao) aplicar(novo);
      else {
        avisar('');
        aoMoverPrivado?.(novo);
      }
    } else if (Math.abs(x - mapa[id].x) + Math.abs(y - mapa[id].y) > 16)
      avisar('Espaço ocupado. Solte no centro de outro cartão para trocar de lugar.');
  }
  function comecar(ev, id) {
    if (modo || bloqueado || !ev.isPrimary || ev.button !== 0) return;
    ev.preventDefault();
    ev.currentTarget.setPointerCapture(ev.pointerId);
    selecionar(id);
    inicio.current = {
      id,
      px: ev.clientX,
      py: ev.clientY,
      sx: caixa.current.scrollLeft,
      sy: caixa.current.scrollTop,
      escala,
      ...mapa[id],
    };
  }
  function arrastar(ev, soltar = false) {
    const f = inicio.current;
    if (!f || !ev.currentTarget.hasPointerCapture(ev.pointerId)) return;
    const pt = caixa.current,
      rect = pt.getBoundingClientRect();
    if (!soltar) {
      pt.scrollBy(
        ev.clientX > rect.right - 35 ? 14 : ev.clientX < rect.left + 35 ? -14 : 0,
        ev.clientY > rect.bottom - 30 ? 12 : ev.clientY < rect.top + 30 ? -12 : 0
      );
    }
    const x = Math.max(0, f.x + (ev.clientX - f.px + pt.scrollLeft - f.sx) / f.escala);
    const y = Math.max(0, f.y + (ev.clientY - f.py + pt.scrollTop - f.sy) / f.escala);
    if (soltar) {
      inicio.current = null;
      deslocar(null);
      mexer(f.id, x, y);
    } else deslocar({ id: f.id, x, y });
  }
  const plano = arrasto ? { ...mapa, [arrasto.id]: arrasto } : mapa;
  const centralizar = useCallback(
    (id) => {
      const el = caixa.current;
      if (!el || !mapa[id]) return;
      const offset = Math.max(0, (largura - tam.width * escala) / 2);
      el.scrollTo(
        offset + (mapa[id].x + cartao.w / 2) * escala - largura / 2,
        (mapa[id].y + cartao.h / 2) * escala - el.clientHeight / 2
      );
    },
    [mapa, largura, tam.width, escala]
  );
  const apontar = (id, guardar = true) => {
    if (guardar && ativo && id !== ativo && mapa[ativo]) lembrar((v) => [...v, ativo].slice(-20));
    realcar('');
    selecionar(id);
    if (!id || !mapa[id]) return;
    centralizar(id);
    caixa.current.scrollIntoView({ block: 'nearest' });
  };
  const iniciouVinculos = useRef('');
  useEffect(() => {
    if (
      edicao &&
      abrirVinculos &&
      iniciouVinculos.current !== abrirVinculos &&
      mapa[abrirVinculos] &&
      caixa.current?.clientWidth === largura
    ) {
      iniciouVinculos.current = abrirVinculos;
      centralizar(abrirVinculos);
      mudar({ tipo: 'lista', id: abrirVinculos });
    }
    if (!abrirVinculos) iniciouVinculos.current = '';
  }, [edicao, abrirVinculos, mapa, largura, centralizar]);
  const ultimoDetalhe = useRef('');
  useEffect(() => {
    if (destacarId && destacarId !== ultimoDetalhe.current && mapa[destacarId]) {
      selecionar(destacarId);
      realcar('');
      centralizar(destacarId);
    }
    ultimoDetalhe.current = destacarId;
  }, [destacarId, mapa, centralizar]);
  const voltar = voltas.length
    ? () => {
        lembrar((v) => v.slice(0, -1));
        apontar(voltas.at(-1), false);
      }
    : null;
  const zoomPor = (delta) => {
    const valor = Math.min(1.45, Math.max(0.2, Math.round((escala + delta) * 100) / 100));
    if (valor === escala) return;
    const el = caixa.current;
    ancora.current = {
      x: Math.min(tam.width / 2 + el.scrollLeft / escala, (el.scrollLeft + largura / 2) / escala),
      y: Math.min(tam.height / 2 + el.scrollTop / escala, (el.scrollTop + el.clientHeight / 2) / escala),
    };
    ampliar(valor);
    aoZoom?.(valor);
  };
  const comecarPan = (e) => {
    if (
      e.pointerType !== 'mouse' ||
      e.button !== 0 ||
      e.target.closest('button, .ov-place, [data-elo], [data-elo-extra]')
    )
      return;
    const el = caixa.current,
      box = el.getBoundingClientRect();
    if (e.clientX >= box.left + el.clientWidth || e.clientY >= box.top + el.clientHeight) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    el.dataset.pan = 'sim';
    pan.current = { x: e.clientX + el.scrollLeft, y: e.clientY + el.scrollTop, id: e.pointerId };
  };
  const encerrarPan = () => {
    pan.current = null;
    if (caixa.current) delete caixa.current.dataset.pan;
  };
  const alvo = arrasto ? mover(mapa, arrasto.id, arrasto.x, arrasto.y) : mapa;
  const troca = arrasto && Object.keys(mapa).find((id) => id !== arrasto.id && alvo[id] !== mapa[id]);

  const ocupado = bloqueado || !!modo || !!arrasto || !!puxando;
  const posZoom = Math.round(escala * 100);
  return (
    <div className="ov-map" data-conectando={escolhendo ? 'sim' : undefined}>
      <div className="ov-mapbar">
        <div className="ov-map-zoom">
          <button aria-label="Reduzir" title="Reduzir" onClick={() => zoomPor(-0.1)}>
            <ZoomOut />
          </button>
          <button aria-label="Tamanho real" onClick={() => zoomPor(1 - escala)}>
            {posZoom}%
          </button>
          <button aria-label="Ampliar" title="Ampliar" onClick={() => zoomPor(0.1)}>
            <ZoomIn />
          </button>
          <button
            aria-label="Encaixar mapa"
            title="Encaixar mapa"
            onClick={() => {
              ancora.current = null;
              const valor = Math.min(1.1, largura / tam.width, (window.innerHeight * 0.8 - 6) / tam.height);
              ampliar(valor);
              aoZoom?.(valor);
              caixa.current.scrollTo(0, 0);
            }}
          >
            <Maximize />
          </button>
        </div>
        <label className="ov-locar">
          <LocateFixed />
          <select
            aria-label="Localizar setor"
            value={mapa[foco] ? foco : ''}
            onChange={(e) => apontar(e.target.value)}
          >
            <option value="">Localizar setor</option>
            {setores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
          </select>
        </label>
        {edicao ? (
          <div className="ov-actions">
            <button
              className="ov-btn ov-vx-iniciar"
              aria-pressed={escolhendo || modo?.tipo === 'previa'}
              disabled={bloqueado}
              onClick={() => mudar(escolhendo || modo?.tipo === 'previa' ? null : { tipo: 'origem' })}
            >
              <Link2 />
              Conectar setores
            </button>
            <button
              className="ov-icon"
              title="Desfazer"
              aria-label="Desfazer"
              disabled={pasta.indice <= pasta.minimo || ocupado}
              onClick={() => mudarPasso(-1)}
            >
              <Undo2 />
            </button>
            <button
              className="ov-icon"
              title="Refazer"
              aria-label="Refazer"
              disabled={pasta.indice + 1 === pasta.passos.length || ocupado}
              onClick={() => mudarPasso(1)}
            >
              <Redo2 />
            </button>
            <button className="ov-btn" disabled={ocupado} onClick={() => alinhar()}>
              <RotateCcw />
              Alinhar
            </button>
            <EstadoGravacao envio={envio} servico={servico} />
          </div>
        ) : (
          (!campos || podeOrganizar) && (
            <div className="ov-actions">
              {!campos && (
                <button className="ov-btn" onClick={() => ir('Organograma', true)}>
                  <Network />
                  Hierarquia
                </button>
              )}
              {podeOrganizar && (
                <button className="ov-btn" onClick={() => ir('Organizar', true)}>
                  <Move />
                  Organizar
                </button>
              )}
            </div>
          )
        )}
      </div>
      {(edicao || campos?.legenda !== false) && <LegendaVinculos setores={setores} />}
      <Faixa
        modo={modo}
        estrutura={estrutura}
        rotulos={rotulos}
        setores={setores}
        foco={ativo}
        edicao={editarLigacao}
        mudar={mudar}
        escolher={escolher}
        apontar={apontar}
        voltar={voltar}
        confirmar={confirmar}
        aviso={erro}
      />
      {erro && !escolhendo && (
        <p className="ov-warn" role="alert">
          {erro}
        </p>
      )}
      <div
        className="ov-map-scroll"
        ref={caixa}
        onPointerDown={comecarPan}
        onPointerMove={(ev) => {
          if (pan.current?.id === ev.pointerId)
            caixa.current.scrollTo(pan.current.x - ev.clientX, pan.current.y - ev.clientY);
        }}
        onPointerUp={encerrarPan}
        onPointerCancel={encerrarPan}
        onLostPointerCapture={encerrarPan}
      >
        <div
          style={{
            height: (tam.height + (edicao ? 105 : 0)) * escala,
            overflow: 'clip',
            width: Math.max(largura, tam.width * escala),
            position: 'relative',
          }}
        >
          <div
            className="ov-paper"
            style={{
              ...tam,
              transform: 'scale(' + escala + ')',
              left: Math.max(0, (largura - tam.width * escala) / 2),
            }}
          >
            <Linhas
              setores={setores}
              mapa={mapa}
              tam={tam}
              foco={ativo}
              modo={modo}
              mudar={mudar}
              arrasto={arrasto}
              puxando={puxando}
              caminho={caminho}
              rotulos={rotulos}
            />
            {setores.map((s) => (
              <div
                key={s.id}
                className={
                  'ov-place' +
                  (ativo === s.id ? ' ov-focus' : '') +
                  (destinoArrasto === s.id && motivoArrasto
                    ? ' ov-vx-invalido'
                    : modo?.pai === s.id || destinoArrasto === s.id
                      ? ' ov-vx-destino'
                      : '') +
                  (arrasto?.id === s.id ? ' ov-floating' : '') +
                  (troca === s.id ? ' ov-trocar' : '')
                }
                data-area={s.area}
                data-cartao={s.id}
                onPointerEnter={(e) => {
                  if (e.pointerType === 'mouse' && !modo && !arrasto && !puxando) realcar(s.id);
                }}
                onPointerLeave={() => {
                  realcar('');
                }}
                onFocus={() => {
                  if (!modo) {
                    realcar('');
                    selecionar(s.id);
                  }
                }}
                onMouseDown={(e) => {
                  if (!modo && e.button === 0) selecionar(s.id);
                }}
                style={{ width: cartao.w, height: cartao.h, left: plano[s.id].x, top: plano[s.id].y }}
              >
                <div className="ov-vx-face" inert={modo && modo.tipo !== 'linha' ? '' : undefined}>
                  <Cartao
                    campos={campos}
                    s={s}
                    detalhar={(s) => {
                      mudar(null);
                      detalhar(s);
                    }}
                    raiz={false}
                  />
                </div>
                {troca === s.id && <span className="ov-trocar-msg">Trocar de lugar</span>}
                {(edicao || aoMoverPrivado) && (
                  <button
                    type="button"
                    className="ov-grip"
                    disabled={!!modo || bloqueado}
                    aria-label={'Mover ' + s.nome}
                    title={'Mover ' + s.nome}
                    onPointerDown={(e) => comecar(e, s.id)}
                    onPointerMove={(e) => arrastar(e)}
                    onPointerUp={(e) => arrastar(e, true)}
                    onPointerCancel={() => {
                      inicio.current = null;
                      deslocar(null);
                    }}
                    onLostPointerCapture={() => {
                      inicio.current = null;
                      deslocar(null);
                    }}
                    onKeyDown={(e) => {
                      if (!atalhos[e.key] || bloqueado) return;
                      e.preventDefault();
                      selecionar(s.id);
                      const [px, py] = atalhos[e.key];
                      mexer(
                        s.id,
                        mapa[s.id].x + px * (e.shiftKey ? 8 : cartao.dx),
                        mapa[s.id].y + py * (e.shiftKey ? 8 : cartao.dy)
                      );
                    }}
                  >
                    <GripVertical />
                    <span>{s.nome}</span>
                  </button>
                )}
                {edicao && (
                  <button
                    type="button"
                    className="ov-vx-elo"
                    title="Gerenciar vínculos"
                    aria-label={'Gerenciar vínculos de ' + s.nome}
                    disabled={!!modo || bloqueado}
                    onPointerDown={(e) => pegarElo(e, s.id)}
                    onPointerMove={(e) => puxarElo(e)}
                    onPointerUp={(e) => puxarElo(e, true)}
                    onLostPointerCapture={soltarElo}
                    onPointerCancel={soltarElo}
                    onClick={(e) => {
                      if (e.detail === 0) mudar({ tipo: 'lista', id: s.id });
                    }}
                  >
                    <Link2 />
                  </button>
                )}
                {!edicao && gerenciar && (
                  <button
                    type="button"
                    className="ov-vx-elo"
                    title="Gerenciar vínculos"
                    aria-label={'Gerenciar vínculos de ' + s.nome}
                    onClick={() => gerenciar(s)}
                  >
                    <Link2 />
                  </button>
                )}
                {edicao &&
                  !modo &&
                  Object.entries(portas).map(([nome, face]) => (
                    <button
                      type="button"
                      className="ov-vl-porta"
                      key={nome}
                      data-face={nome}
                      tabIndex={-1}
                      aria-label={'Adicionar vínculo de ' + s.nome + ' pela face ' + nome}
                      title="Adicionar vínculo"
                      disabled={bloqueado}
                      style={{ left: face[0], top: face[1] }}
                      onPointerDown={(e) => pegarElo(e, s.id, face)}
                      onPointerMove={(e) => puxarElo(e)}
                      onPointerUp={(e) => puxarElo(e, true)}
                      onLostPointerCapture={soltarElo}
                      onPointerCancel={soltarElo}
                      onClick={(e) => {
                        if (!e.detail) mudar(iniciarVinculo(s));
                      }}
                    />
                  ))}
                {escolhendo && (
                  <EscolherCartao modo={modo} setor={s} setores={estrutura} escolher={escolher} />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      {edicao && (
        <div className="ov-mapbar">
          <small role="status">
            Arraste pelo título ou use as setas. Shift permite ajustes menores.
            {servico?.nuvem && ' Ao soltar o cartão ou confirmar uma ligação, o Supabase salva a mudança.'}
          </small>
          {estado.setores.some((s) => s.posicao) && (
            <button className="ov-btn" disabled={ocupado} onClick={() => alinhar(true)}>
              Restaurar posições
            </button>
          )}
        </div>
      )}
    </div>
  );
}
function EscolherCartao({ modo, setor, setores, escolher }) {
  const motivo = modo.id && motivoEscolha(setores, modo, setor.id);
  const atual = setores.find((s) => s.id === modo.id);
  const nome = !modo.id
    ? 'Escolher origem '
    : modo.relacao === 'lateral'
      ? 'Escolher parceiro '
      : 'Escolher superior ';
  return (
    <button
      className="ov-vx-alvo"
      type="button"
      aria-label={nome + setor.nome}
      aria-disabled={!!motivo}
      aria-description={motivo || undefined}
      title={motivo || nome + setor.nome}
      onClick={() => escolher(setor.id)}
    >
      {modo.id === setor.id ? (
        <span>Origem</span>
      ) : atual?.pai === setor.id ? (
        <span>Superior atual</span>
      ) : motivo ? null : (
        <Link2 />
      )}
    </button>
  );
}
function GestaoEquipe({ s, editar, salvando }) {
  const lideres = chefias(s).map((p) => ({ p, funcao: funcaoChefia(s, p) }));
  return (
    <div className="ov-gestao-equipe">
      <button
        type="button"
        className="ov-editar-lideranca"
        disabled={salvando}
        aria-label={'Editar liderança de ' + s.nome}
        aria-description={listaChefia(s) || 'Sem liderança definida'}
        title={lideres.length ? tituloChefias(s) : 'Definir liderança'}
        onClick={() => editar('setores', s)}
      >
        {lideres.length ? (
          <span>
            {lideres.map(({ p, funcao }) => {
              const Icone = funcao === 'Líder' ? Star : Crown;
              return (
                <span key={p.id} className="ov-gestao-chefia" data-funcao={funcao}>
                  <Icone aria-hidden="true" />
                  <span>
                    <b>{funcao}</b> · {p.nome}
                  </span>
                </span>
              );
            })}
          </span>
        ) : (
          <>
            <Star aria-hidden="true" />
            <span>Definir liderança</span>
          </>
        )}
        <Pencil aria-hidden="true" />
      </button>
      <button
        type="button"
        disabled={salvando}
        aria-label={'Organizar equipes de ' + s.nome}
        onClick={() => editar('equipes', s)}
      >
        <UsersRound aria-hidden="true" />
        Organizar equipes
      </button>
    </div>
  );
}

function membrosVisiveis(s, busca) {
  const termo = normalizar(busca);
  return s.equipe
    .map((p) => ({
      p,
      funcao: funcaoChefia(s, p),
      grupo: s.equipes?.find((e) => e.membros.includes(p.id))?.nome,
    }))
    .filter(({ p, funcao, grupo }) =>
      normalizar([p.nome, p.cargo, grupo, funcao, ...p.skills].join(' ')).includes(termo)
    );
}

function Distribuicao({ estado, setores, aoAutomatico, editar, salvando, somenteRH, alterarVisibilidade }) {
  const [escolha, marcar] = useState(''),
    [q, busca] = useState(''),
    [destino, definir] = useState(''),
    [erro, avisar] = useState('');
  const [sobre, realcar] = useState('');
  const pessoa = estado.pessoas.find((p) => p.ativo && p.id === escolha);
  function selecionar(id) {
    marcar(id);
    definir('');
    avisar('');
  }
  function transferir(setorId, antes, id = escolha) {
    const p = estado.pessoas.find((p) => p.ativo && p.id === id);
    realcar('');
    if (!p || id === antes) return;
    const mudar = p.setorId !== setorId;
    if (
      mudar &&
      !window.confirm(
        'Mover ' +
          p.nome +
          ' para ' +
          setores.find((s) => s.id === setorId).nome +
          '? O cargo e as competências permanecem. A liderança, a equipe interna, as substituições e o vínculo comercial anteriores serão removidos do cadastro da pessoa no organograma.'
      )
    )
      return;
    try {
      aoAutomatico(realocar(estado, id, setorId, antes, agora()));
      selecionar('');
    } catch (e) {
      avisar(e.message);
    }
  }
  return (
    <div className="ov-dist">
      <div className="ov-mapbar">
        <label className="ov-search">
          <Search />
          <input
            value={q}
            placeholder="Pessoa, equipe, cargo, função ou competência"
            aria-label="Buscar na equipe"
            type="search"
            onChange={(e) => busca(e.target.value)}
          />
        </label>
        <div className="ov-actions">
          <button className="ov-btn" onClick={() => editar('setores')}>
            <Plus />
            Novo setor
          </button>
          {!somenteRH && (
            <button className="ov-primary" onClick={() => editar('pessoas')}>
              <Plus />
              Nova pessoa
            </button>
          )}
        </div>
      </div>
      <div className="ov-hint">
        {pessoa ? (
          <>
            <b>{pessoa.nome}</b>
            <select aria-label="Destino da pessoa" value={destino} onChange={(e) => definir(e.target.value)}>
              <option value="">Escolha o novo setor</option>
              {setores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nome}
                </option>
              ))}
            </select>
            <button
              className="ov-primary"
              disabled={!destino || salvando}
              onClick={() => transferir(destino)}
            >
              <ArrowRight />
              {destino === pessoa.setorId ? 'Mover para o fim' : 'Mover pessoa'}
            </button>
            <button className="ov-btn" onClick={() => selecionar('')}>
              Cancelar
            </button>
          </>
        ) : (
          <>
            Arraste pessoas entre setores ou selecione uma pessoa para escolher o destino.{' '}
            {somenteRH
              ? 'Use o ícone de pessoa com sinal de menos para inativar no organograma. O cadastro no RH é preservado.'
              : 'Use o lápis para editar cargo e competências.'}
          </>
        )}
      </div>
      {erro && <p role="alert">{erro}</p>}
      <div className="ov-departamentos">
        {setores.map((s) => (
          <section
            key={s.id}
            data-area={s.area}
            className={sobre === s.id ? 'ov-alvo' : ''}
            onDragOver={(e) => {
              if (escolha) {
                e.preventDefault();
                realcar(s.id);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (escolha && !salvando) transferir(s.id, '');
            }}
          >
            <div className="ov-spread">
              <button onClick={() => editar('setores', s)}>
                <b>{s.nome}</b>
                <Pencil />
              </button>
              <small>
                {s.efetivo} / {s.alvo}
              </small>
            </div>
            <TotalSetor setor={s} />
            <GestaoEquipe s={s} editar={editar} salvando={salvando} />
            {membrosVisiveis(s, q).map(({ p, funcao, grupo }) => (
              <div
                className="ov-worker"
                aria-selected={p.id === escolha}
                key={p.id}
                draggable={!salvando}
                onDragStart={(ev) => {
                  ev.dataTransfer.setData('text/plain', 'mover-pessoa');
                  ev.dataTransfer.effectAllowed = 'move';
                  selecionar(p.id);
                }}
                onDragEnd={() => realcar('')}
                onDrop={(ev) => {
                  ev.preventDefault();
                  ev.stopPropagation();
                  if (escolha && !salvando) transferir(s.id, p.id);
                }}
              >
                <button
                  type="button"
                  aria-pressed={p.id === escolha}
                  onClick={() => selecionar(p.id === escolha ? '' : p.id)}
                >
                  <GripVertical />
                  <Iniciais nome={p.nome} foto={p.foto} />
                  <span>
                    {p.nome}
                    {funcao && (
                      <b className="ov-selo-lider" data-funcao={funcao}>
                        {funcao}
                      </b>
                    )}
                    <small>
                      {[normalizar(p.cargo) !== normalizar(funcao) && p.cargo, grupo && rotuloEquipe(grupo)]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                    <ResultadoPessoa id={p.rhId} />
                  </span>
                </button>
                <button aria-label={'Editar ' + p.nome} onClick={() => editar('pessoas', p)}>
                  <Pencil />
                </button>
                <RemoverPessoa
                  pessoa={p}
                  alterar={alterarVisibilidade}
                  compacto
                  aoRemover={() => selecionar('')}
                />
              </div>
            ))}
            {!somenteRH && (
              <button className="ov-add" onClick={() => editar('pessoas', { setorId: s.id })}>
                <Plus />
                Adicionar
              </button>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
export function Organizar({ secao, mudar, ...props }) {
  const [origem, vincular] = useState(props.abrirVinculos);
  function irPara(nome, setorId) {
    vincular(setorId);
    mudar(nome);
  }
  const somenteRH = props.servico?.somenteRH;
  const secoes = {
    Cartões: LayoutGrid,
    'Mapa livre': Network,
    Equipes: UsersRound,
    ...(!somenteRH && { 'Fotos do RH': Camera }),
    Competências: GraduationCap,
  };
  const atual = somenteRH && !Object.hasOwn(secoes, secao) ? 'Equipes' : secao;
  return (
    <section className="ov-canvas ov-estudio">
      <div className="ov-mapbar">
        <div>
          <h2>Organizar</h2>
          <small>Estrutura da equipe</small>
        </div>
        <div className="ov-seg">
          {Object.entries(secoes).map(([nome, Icon]) => (
            <button key={nome} aria-pressed={atual === nome} onClick={() => irPara(nome)}>
              <Icon />
              {nome}
            </button>
          ))}
        </div>
      </div>
      {atual === 'Cartões' ? (
        <CartoesSetores {...props} gerenciarVinculos={(id) => irPara('Mapa livre', id)}>
          <EstadoGravacao envio={props.envio} servico={props.servico} />
        </CartoesSetores>
      ) : atual === 'Mapa livre' ? (
        <Mapa {...props} abrirVinculos={origem} />
      ) : atual === 'Equipes' ? (
        <Distribuicao {...props} somenteRH={somenteRH} />
      ) : atual === 'Competências' ? (
        <Competencias {...props} somenteRH={somenteRH} />
      ) : (
        !somenteRH && <FotosRH {...props} />
      )}
    </section>
  );
}
