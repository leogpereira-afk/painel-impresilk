import RemoverPessoa from './RemoverPessoa.jsx';
import { rotuloEquipe } from './equipes-setor.mjs';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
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
import { cartao, malha, reconciliar, mover, dimensoes, aplicarMapa, realocar } from './mapa.mjs';
import { Card } from './Visoes.jsx';
import { Iniciais } from './Detalhe.jsx';
import Competencias from './Competencias.jsx';
import { conexoes } from './conexoes.mjs';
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
export function Mapa({ setores, estado, detalhar, aoSalvar, salvando, mudou, ir, podeOrganizar }) {
  const caixa = useRef(null),
    inicio = useRef(null);
  const [largura, medir] = useState(1150),
    [zoom, ampliar] = useState(null);
  const [erro, avisar] = useState(''),
    [arrasto, deslocar] = useState(null);
  const [pasta, gravar] = useState({ passos: [], indice: -1 });
  const [foco, selecionar] = useState('');
  const base = useMemo(() => malha(estado.setores), [estado]);
  const edicao = !!aoSalvar;
  const pan = useRef(null),
    ancora = useRef(null),
    iniciou = useRef(false);
  const rascunho = pasta.passos[pasta.indice];
  const mapa = useMemo(
    () => (rascunho ? reconciliar(estado.setores, rascunho) : base),
    [base, estado.setores, rascunho]
  );
  const caminhos = useMemo(
    () =>
      conexoes(
        estado.setores.filter((s) => s.ativo),
        mapa
      ),
    [estado.setores, mapa]
  );
  const alterado = Object.keys(base).some((id) => mapa[id].x !== base[id].x || mapa[id].y !== base[id].y);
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
    const raiz = setores.find((s) => !s.pai);
    if (!raiz || !mapa[raiz.id]) return;
    iniciou.current = true;
    const pos = mapa[raiz.id];
    caixa.current.scrollLeft = (pos.x + cartao.w / 2) * escala - largura / 2;
    caixa.current.scrollTop = Math.max(0, pos.y * escala - 25);
  }, [escala, largura, mapa, setores]);
  useEffect(() => {
    if (!ancora.current || !caixa.current) return;
    const { x, y } = ancora.current;
    caixa.current.scrollTo(x * escala - largura / 2, y * escala - caixa.current.clientHeight / 2);
    ancora.current = null;
  }, [escala, largura]);
  useEffect(() => {
    mudou?.(alterado);
    return () => mudou?.(false);
  }, [alterado, mudou]);
  useEffect(() => {
    if (!alterado) return;
    const aviso = (e) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', aviso);
    return () => window.removeEventListener('beforeunload', aviso);
  }, [alterado]);
  function aplicar(m) {
    if (m === mapa) return;
    const passos = [...pasta.passos.slice(0, pasta.indice + 1), m].slice(-40);
    gravar({ passos, indice: passos.length - 1 });
    avisar('');
  }
  function mexer(id, x, y) {
    const novo = mover(mapa, id, x, y);
    if (novo !== mapa) aplicar(novo);
    else if (Math.abs(x - mapa[id].x) + Math.abs(y - mapa[id].y) > 16)
      avisar('Espaço ocupado. Solte no centro de outro cartão para trocar de lugar.');
  }
  async function salvar(auto) {
    try {
      await aoSalvar(aplicarMapa(estado, auto ? null : mapa, agora()));
      gravar({ passos: [], indice: -1 });
      avisar('');
      mudou(false);
      ir(auto ? 'Organograma' : 'Meu mapa', true);
    } catch (e) {
      avisar(e.message);
    }
  }
  function comecar(ev, id) {
    if (salvando || !ev.isPrimary || ev.button !== 0) return;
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
  const apontar = (id) => {
    selecionar(id);
    if (!id || !mapa[id]) return;
    const pt = { x: mapa[id].x + cartao.w / 2, y: mapa[id].y + cartao.h / 2 };
    if (escala < 0.78) {
      ancora.current = pt;
      ampliar(0.85);
    } else
      caixa.current.scrollTo(pt.x * escala - largura / 2, pt.y * escala - caixa.current.clientHeight / 2);
    caixa.current.scrollIntoView({ block: 'nearest' });
  };
  const zoomPor = (delta) => {
    const valor = Math.min(1.45, Math.max(0.2, Math.round((escala + delta) * 100) / 100));
    if (valor === escala) return;
    const el = caixa.current;
    ancora.current = {
      x: Math.min(tam.width / 2 + el.scrollLeft / escala, (el.scrollLeft + largura / 2) / escala),
      y: Math.min(tam.height / 2 + el.scrollTop / escala, (el.scrollTop + el.clientHeight / 2) / escala),
    };
    ampliar(valor);
  };
  const comecarPan = (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('button, .ov-place')) return;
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

  const posZoom = Math.round(escala * 100);
  return (
    <div className="ov-map">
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
              ampliar(Math.min(1.1, largura / tam.width, (window.innerHeight * 0.8 - 6) / tam.height));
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
              className="ov-icon"
              title="Desfazer"
              aria-label="Desfazer"
              disabled={pasta.indice < 0 || salvando}
              onClick={() => gravar({ ...pasta, indice: pasta.indice - 1 })}
            >
              <Undo2 />
            </button>
            <button
              className="ov-icon"
              title="Refazer"
              aria-label="Refazer"
              disabled={pasta.indice + 1 === pasta.passos.length || salvando}
              onClick={() => gravar({ ...pasta, indice: pasta.indice + 1 })}
            >
              <Redo2 />
            </button>
            <button
              className="ov-btn"
              disabled={salvando}
              onClick={() => aplicar(malha(estado.setores, true))}
            >
              <RotateCcw />
              Alinhar
            </button>
            <button className="ov-primary" disabled={!alterado || salvando} onClick={() => salvar(false)}>
              <Check />
              {salvando ? 'Salvando…' : 'Salvar mapa'}
            </button>
          </div>
        ) : (
          <div className="ov-actions">
            <button className="ov-btn" onClick={() => ir('Organograma', true)}>
              <Network />
              Hierarquia
            </button>
            {podeOrganizar && (
              <button className="ov-btn" onClick={() => ir('Organizar', true)}>
                <Move />
                Organizar
              </button>
            )}
          </div>
        )}
      </div>
      {edicao && (
        <div className="ov-hint">
          <Move />
          <span>
            Arraste pelo topo ou use as setas. Solte sobre outro cartão para trocar posições sem mudar a
            hierarquia.
          </span>
          {alterado && <strong>Alterações não salvas</strong>}
        </div>
      )}
      {erro && (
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
            <svg className="ov-wires" width={tam.width} height={tam.height} aria-hidden="true">
              {setores.map(
                (s) =>
                  plano[s.pai] && (
                    <path
                      key={s.id}
                      d={
                        arrasto && (arrasto.id === s.pai || arrasto.id === s.id)
                          ? caminho(plano[s.pai], plano[s.id])
                          : caminhos[s.id]
                      }
                      className={s.id === foco || s.pai === foco ? 'ativo' : ''}
                    />
                  )
              )}
            </svg>
            {setores.map((s) => (
              <div
                key={s.id}
                className={
                  'ov-place' +
                  (foco === s.id ? ' ov-focus' : '') +
                  (arrasto?.id === s.id ? ' ov-floating' : '') +
                  (troca === s.id ? ' ov-trocar' : '')
                }
                data-area={s.area}
                data-cartao={s.id}
                style={{ width: cartao.w, height: cartao.h, left: plano[s.id].x, top: plano[s.id].y }}
              >
                <Card s={s} detalhar={detalhar} raiz={false} />
                {troca === s.id && <span className="ov-trocar-msg">Trocar de lugar</span>}
                {edicao && (
                  <button
                    type="button"
                    className="ov-grip"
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
                      if (!atalhos[e.key] || salvando) return;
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
                    <Move />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      {edicao && (
        <div className="ov-mapbar">
          <small role="status">
            {alterado
              ? 'Posições pendentes. Salve o mapa para usar este desenho.'
              : estado.setores.some((s) => s.posicao)
                ? 'Mapa personalizado salvo.'
                : 'Mapa automático · use Shift e as setas para pequenos ajustes.'}
          </small>
          {estado.setores.some((s) => s.posicao) && (
            <button
              className="ov-btn"
              disabled={salvando}
              onClick={() => {
                if (window.confirm('Restaurar as posições automáticas dos setores?')) salvar(true);
              }}
            >
              Restaurar hierarquia
            </button>
          )}
        </div>
      )}
    </div>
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

function Distribuicao({ estado, setores, aoSalvar, editar, salvando, somenteRH, alterarVisibilidade }) {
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
  async function transferir(setorId, antes, id = escolha) {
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
      await aoSalvar(realocar(estado, id, setorId, antes, agora()));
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
              ? 'Use o ícone de pessoa com sinal de menos para remover do organograma. O cadastro no RH é preservado.'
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
  const somenteRH = props.servico?.somenteRH;
  const secoes = {
    Posições: LayoutGrid,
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
            <button key={nome} aria-pressed={atual === nome} onClick={() => mudar(nome)}>
              <Icon />
              {nome}
            </button>
          ))}
        </div>
      </div>
      {atual === 'Posições' ? (
        <Mapa {...props} />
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
