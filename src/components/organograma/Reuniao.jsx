import { useEffect, useRef, useState } from 'react';
import {
  X,
  ShieldCheck,
  UsersRound,
  Eye,
  EyeOff,
  ChevronRight,
  Network,
  Presentation,
  CalendarClock,
  Crown,
  Star,
} from 'lucide-react';
import { Farol, Iniciais, quando } from './Detalhe.jsx';
import { IconeSetor } from './Setor.jsx';
import { cores, formatar, normalizar } from './organograma-motor.mjs';
import { equipePorChefia, funcaoChefia } from './chefia.mjs';
import './reuniao.css';

const ordem = ['vermelho', 'amarelo', 'verde', 'cinza'];
const risco = (s) => s.cor === 'vermelho' || s.cor === 'amarelo';
const quantidade = (n, nome, plural = nome + 's') => n + ' ' + (n === 1 ? nome : plural);
const filtros = {
  Todos: () => true,
  Prioridades: risco,
  'Sem cobertura': (s) => s.descobertos.length > 0,
  'Necessidade de pessoas': (s) => s.faltam > 0 || s.vagas.length > 0 || s.cap.sugerir,
};
function resumo(s) {
  if (!s.principal)
    return risco(s) ? 'Revisar a cobertura do setor' : quantidade(s.efetivo, 'pessoa') + ' no setor';
  if (s.principal.velha) return 'Dados desatualizados';
  const m = s.metricas.find((m) => m.id === s.principal.id);
  if (!m || m.unidade === 'R$' || s.id === 'financeiro' || m.valor == null)
    return 'Detalhes disponíveis na direção';
  return formatar(m.valor, m.unidade) + ' · ' + m.nome;
}
function estado(s) {
  if (s.cor === 'cinza' && s.principal) return s.principal.velha ? 'Desatualizado' : 'Sem limite';
  return cores[s.cor];
}
function equipeDaReuniao(s) {
  return equipePorChefia(s).map((p) => ({ p, funcao: funcaoChefia(s, p) }));
}
function SimboloChefia({ funcao }) {
  return funcao === 'Líder' ? <Star aria-hidden="true" /> : <Crown aria-hidden="true" />;
}
function Grupo({ s, foco, escolher, nomes }) {
  const equipe = nomes ? equipeDaReuniao(s) : [];
  const lideres = equipe.filter(({ funcao }) => funcao).map(({ p, funcao }) => funcao + ' · ' + p.nome);
  return (
    <button
      className="ov-show-item"
      aria-pressed={foco === s.id}
      data-area={s.area}
      onClick={() => escolher(s.id)}
      aria-label={'Destacar ' + s.nome}
      aria-description={lideres.join(', ') || undefined}
    >
      <span className="ov-show-name">
        <IconeSetor id={s.id} />
        <b>{s.nome}</b>
      </span>
      <span className="ov-show-pulse">
        <Farol cor={s.cor} texto={estado(s)} />
        <small>
          <UsersRound />
          {s.efetivo}/{s.alvo}
        </small>
      </span>
      <span className="ov-show-team">
        {equipe.slice(0, 5).map(({ p, funcao }) => (
          <span
            key={p.id}
            className={funcao ? 'ov-show-retrato ov-show-lider' : 'ov-show-retrato'}
            data-funcao={funcao || undefined}
            title={funcao ? funcao + ' · ' + p.nome : p.nome}
          >
            <Iniciais nome={p.nome} foto={p.foto} />
            {funcao && <SimboloChefia funcao={funcao} />}
          </span>
        ))}
        <small>
          {equipe.length > 5
            ? '+' + (equipe.length - 5)
            : !nomes || !s.efetivo
              ? quantidade(s.efetivo, 'pessoa')
              : ''}
        </small>
        <ChevronRight />
      </span>
    </button>
  );
}
export default function Reuniao({ setores, fontes, antigas, local, fechar }) {
  const ref = useRef(null),
    painel = useRef(null);
  const [filtro, filtrar] = useState('Todos');
  const [nomes, mostrar] = useState(true);
  const grupo = setores.filter(filtros[filtro]);
  const [selecionado, marcar] = useState('');
  const s =
    grupo.find((s) => s.id === selecionado) || ordem.map((c) => grupo.find((s) => s.cor === c)).find(Boolean);
  const pai = setores.find((p) => p.id === s?.pai);
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  function escolher(id) {
    marcar(id);
    const el = painel.current;
    if (el && ref.current.clientWidth < 900) el.scrollIntoView({ block: 'start', behavior: 'instant' });
  }
  const alternar = () => mostrar((v) => !v);
  const vagas = s?.vagas.reduce((n, v) => n + v.quantidade, 0) ?? 0;
  const count = grupo.reduce((n, k) => n + k.efetivo, 0);
  return (
    <dialog
      ref={ref}
      className="ov-show"
      aria-label="Modo reunião"
      onCancel={(e) => {
        e.preventDefault();
        fechar();
      }}
    >
      <div className="ov-show-content">
        <header>
          <div className="ov-show-brand">
            <span>
              <Network />
            </span>
            <div>
              <small>Impresilk · Modo reunião</small>
              <h2>Organograma Vivo</h2>
            </div>
          </div>
          <div className="ov-show-opt">
            <button onClick={alternar} aria-pressed={!nomes}>
              {nomes ? <EyeOff /> : <Eye />}
              {nomes ? 'Ocultar pessoas' : 'Mostrar pessoas'}
            </button>
            <button onClick={fechar} aria-label="Sair da reunião">
              <X />
              Sair
            </button>
          </div>
        </header>
        <div className="ov-show-bar">
          <div>
            {Object.entries(filtros).map(([nome, fn]) => (
              <button
                key={nome}
                aria-pressed={filtro === nome}
                onClick={() => {
                  filtrar(nome);
                  marcar('');
                }}
              >
                {nome} <b>{setores.filter(fn).length}</b>
              </button>
            ))}
          </div>
          <span>
            {quantidade(count, 'pessoa')} · {quantidade(grupo.length, 'setor', 'setores')}
          </span>
        </div>
        {grupo.length ? (
          <div className="ov-show-main">
            <div className="ov-show-grid">
              {grupo.map((g) => (
                <Grupo key={g.id} s={g} foco={s.id} escolher={escolher} nomes={nomes} />
              ))}
            </div>
            <aside ref={painel} data-area={s.area} aria-label="Setor em destaque" aria-live="polite">
              <div className="ov-show-name">
                <Presentation />
                <small>Em destaque</small>
              </div>
              <h2>{s.nome}</h2>
              {pai && <small>Responde a {pai.nome}</small>}
              <div className="ov-show-priority">
                <Farol cor={s.cor} texto={estado(s)} />
                <h3>{resumo(s)}</h3>
                {risco(s) && nomes && <p>{s.acao}</p>}
              </div>
              <div className="ov-show-kpis" role="group" aria-label="Quadro de pessoas">
                <div>
                  <b>{s.alvo}</b>
                  <small>Previstas</small>
                </div>
                <div>
                  <b>{s.efetivo}</b>
                  <small>Preenchidas</small>
                </div>
                <div>
                  <b>{s.faltam}</b>
                  <small>Livres</small>
                </div>
              </div>
              <div className="ov-show-situacao">
                <small>
                  Vagas abertas <b>{vagas}</b>
                </small>
                <small>
                  Sem cobertura <b>{s.descobertos.length}</b>
                </small>
              </div>
              {nomes && s.equipe.length > 0 && (
                <div className="ov-show-list">
                  {equipeDaReuniao(s).map(({ p, funcao }) => (
                    <div
                      key={p.id}
                      className={funcao ? 'ov-show-lider' : undefined}
                      data-funcao={funcao || undefined}
                    >
                      <Iniciais nome={p.nome} foto={p.foto} />
                      <span>
                        <b>{p.nome}</b>
                        <small>
                          {funcao && (
                            <strong>
                              <SimboloChefia funcao={funcao} /> {funcao}
                            </strong>
                          )}
                          {normalizar(p.cargo) !== normalizar(funcao) && p.cargo}
                          {p.ausente && ' · Ausente'}
                        </small>
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {!!s.necessarias.length && (
                <p>Competências a cobrir · {nomes ? s.necessarias.join(', ') : s.necessarias.length}</p>
              )}
              <button className="ov-show-back" onClick={() => ref.current.scrollTo({ top: 0 })}>
                Voltar aos setores
              </button>
            </aside>
          </div>
        ) : (
          <div className="ov-show-empty">Nenhum setor com esse filtro.</div>
        )}
        <footer>
          <span>
            <ShieldCheck />
            Valores e clientes ocultos
          </span>
          <span>
            <CalendarClock />
            {local ? 'Prévia local · ' : ''}
            {antigas.length ? 'Dados desatualizados · ' : ''}
            {fontes.map((f) => f.nome + ' ' + quando(f.em)).join(' · ')} · Brasília
          </span>
        </footer>
      </div>
    </dialog>
  );
}
