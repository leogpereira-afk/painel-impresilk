import CartaoRH from './CartaoRH.jsx';
import { sugerida } from './cadastro.mjs';
import { listaChefia } from './chefia.mjs';
import { Fragment, useEffect, useRef, useState } from 'react';
import { idsLideres } from './organograma-lideranca.mjs';
import { Lideranca, quadroDoSetor } from './Detalhe.jsx';
import { IconeSetor } from './Setor.jsx';
import { estadoPessoa } from './estrutura.mjs';
import { simularAusencia } from './competencias.mjs';
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Clipboard,
  Clock3,
  Network,
  Move,
  Plus,
  Search,
  Settings2,
  Sparkles,
  UsersRound,
  ShieldAlert,
  FileClock,
  BriefcaseBusiness,
} from 'lucide-react';
import { cores } from './organograma-motor.mjs';
import { Farol, Iniciais, quando } from './Detalhe.jsx';
import { combina } from './estrutura.mjs';
import { responder } from './assistente.mjs';

export function Card({ s, detalhar, raiz, resumoGeral }) {
  const diretoria = raiz && s.id === 'diretoria' && s.cor === 'cinza' && resumoGeral;
  const ids = idsLideres(s);
  const equipe = s.equipe.filter((p) => !ids.includes(p.id));
  const comLider = ids.length > 0;
  const grupos = s.equipes?.length || 0;
  const quadro = quadroDoSetor(s);
  const status =
    s.cor === 'cinza' && s.principal ? (s.principal.velha ? 'Desatualizado' : 'Sem limite') : undefined;
  const subtitulo =
    s.principal || s.cor === 'vermelho'
      ? s.resumo
      : s.necessarias.length
        ? s.necessarias.length + ' competências a cobrir'
        : '';
  return (
    <button
      className={'ov-node' + (raiz ? ' ov-root' : '')}
      data-setor={s.id}
      data-area={s.area}
      data-farol={s.cor}
      onClick={() => detalhar(s)}
      aria-label={'Abrir ' + s.nome}
      aria-description={[quadro, comLider ? listaChefia(s) : '', status || cores[s.cor], subtitulo]
        .filter(Boolean)
        .join('. ')}
    >
      <span className="ov-spread ov-node-head">
        {!raiz && <IconeSetor id={s.id} />}
        <b>{s.nome}</b>
        <ChevronRight />
      </span>
      {comLider && <Lideranca s={s} compacta />}
      <span className="ov-spread ov-middle">
        {diretoria ? <span className="ov-overall">{resumoGeral}</span> : <Farol cor={s.cor} texto={status} />}
        {grupos > 0 && (
          <span className="ov-count">
            <Network />
            {grupos} {grupos === 1 ? 'equipe' : 'equipes'}
          </span>
        )}
        {s.descobertos.length > 0 && !raiz && (
          <span className="ov-shield" title="Posto sem substituto">
            <ShieldAlert /> {s.descobertos.length}
          </span>
        )}
      </span>
      {subtitulo && (
        <span className="ov-summary" title={subtitulo}>
          {subtitulo}
        </span>
      )}
      {(equipe.length > 0 || !s.efetivo) && (
        <span className="ov-members">
          {equipe.slice(0, 5).map((p) => (
            <span
              className={'ov-dot ov-' + p.cor}
              key={p.id}
              title={p.nome + ' · ' + p.cargo + ' · ' + (estadoPessoa(p) || cores[p.cor])}
            >
              <Iniciais nome={p.nome} foto={p.foto} />
            </span>
          ))}
          <small title={equipe.map((p) => p.nome).join(', ')}>
            {!equipe.length
              ? 'Sem equipe'
              : equipe.length > 5
                ? '+' + (equipe.length - 5)
                : equipe.map((p) => p.nome).join(', ')}
          </small>
        </span>
      )}
      <span className="ov-lotacao" title={quadro}>
        <span>
          <UsersRound /> Preenchidas{' '}
          <strong>
            {s.efetivo} de {s.alvo}
          </strong>
        </span>
        {s.faltam > 0 ? (
          <em>{s.faltam} a preencher</em>
        ) : s.efetivo > s.alvo ? (
          <em>{s.efetivo - s.alvo} acima</em>
        ) : null}
        <span className="ov-regua" aria-hidden="true">
          <i style={{ width: (s.alvo ? Math.min(100, (s.efetivo / s.alvo) * 100) : 0) + '%' }} />
        </span>
      </span>
      {(s.vagas.length > 0 || s.cap.sugerir) && (
        <span className="ov-flags">
          {s.vagas.length > 0 && <span>Vaga aberta · {s.vagas.reduce((a, b) => a + b.quantidade, 0)}</span>}
          {s.cap.sugerir && <span>Rever capacidade</span>}
        </span>
      )}
    </button>
  );
}
function TituloRamo({ pai, quantidade, detalhar }) {
  return (
    <div className="ov-parent">
      <button type="button" onClick={() => detalhar(pai)} aria-label={'Ver setor superior ' + pai.nome}>
        <Network aria-hidden="true" />
        {pai.nome}
        <span>{quantidade}</span>
      </button>
    </div>
  );
}

export function Arvore({ setores, detalhar, filtro: set, filtrar, verMapa, comRH, destacarId }) {
  const No = comRH ? CartaoRH : Card;
  const arvore = useRef(null);
  const ultimo = useRef(null);
  useEffect(() => {
    const anterior = ultimo.current;
    if (!destacarId) {
      anterior?.focus({ preventScroll: true });
      ultimo.current = null;
      return;
    }
    const alvo = arvore.current.querySelector('[data-setor="' + CSS.escape(destacarId) + '"]');
    // Um filtro pode ocultar o destino. Mantenha a busca e o último cartão visível.
    if (!alvo) return;
    ultimo.current = alvo;
    alvo.dataset.localizado = 'sim';
    if (anterior && anterior !== alvo) alvo.scrollIntoView({ block: 'center', inline: 'nearest' });
    return () => {
      delete alvo.dataset.localizado;
    };
  }, [destacarId]);
  const [q, buscar] = useState(''),
    [lista, trocar] = useState(false);
  const filtrados = setores.filter(
    (s) =>
      combina(s, q) &&
      (!set ||
        s.cor === set ||
        (set === 'postos' && s.descobertos.length > 0) ||
        (set === 'vazio' && !s.efetivo) ||
        (set === 'proposta' && s.equipe.some(sugerida)))
  );
  const busca = !!(q || set || lista);
  const nivel = (pais, prof = 0) => {
    const filhos = setores.filter((s) => pais.some((p) => s.pai === p.id));
    if (!filhos.length) return null;
    const grupos = pais.map((p) => [p, filhos.filter((f) => f.pai === p.id)]).filter(([, g]) => g.length);
    // Mantém o ramo com um único cartão na primeira coluna. A árvore genérica
    // assume os demais casos, inclusive quando a Direção reorganiza os setores.
    if (comRH && prof === 1 && grupos.length === 2 && grupos[0][1].length === 1) {
      return (
        <div className="rh-ramos">
          <div className="rh-grid ov-ramos-ligados">
            {grupos.map(([pai, grupo]) => (
              <Fragment key={pai.id}>
                <TituloRamo pai={pai} quantidade={grupo.length} detalhar={detalhar} />
                {grupo.map((s) => (
                  <CartaoRH key={s.id} s={s} detalhar={detalhar} />
                ))}
              </Fragment>
            ))}
          </div>
          {nivel(filhos, prof + 1)}
        </div>
      );
    }
    return (
      <div
        className={'ov-level ' + (prof ? 'ov-lower' : '')}
        style={{ '--cols': Math.min(filhos.length, 4) }}
      >
        {grupos.map(([pai, g]) => (
          <div className="ov-group" key={pai.id} style={{ '--peso': Math.min(g.length, 4) }}>
            {(prof > 0 || pais.length > 1) && (
              <TituloRamo pai={pai} quantidade={g.length} detalhar={detalhar} />
            )}
            <div className="ov-branch" style={{ '--cols': Math.min(g.length, 4) }}>
              {g.map((s) => (
                <No key={s.id} s={s} detalhar={detalhar} />
              ))}
            </div>
          </div>
        ))}
        {nivel(filhos, prof + 1)}
      </div>
    );
  };
  const raizes = setores.filter((s) => !s.pai);
  const totalCritico = setores.filter((s) => s.cor === 'vermelho').length;
  const resumoGeral = totalCritico
    ? totalCritico + (totalCritico === 1 ? ' setor crítico' : ' setores críticos')
    : setores.length + ' setores';
  return (
    <section className="ov-canvas" ref={arvore}>
      <div className="ov-tools">
        <label className="ov-search">
          <Search />
          <input
            type="search"
            placeholder="Buscar setor, equipe, pessoa ou competência"
            aria-label="Buscar setor, pessoa ou competência"
            value={q}
            onChange={(e) => buscar(e.target.value)}
          />
        </label>
        <select aria-label="Filtrar por farol" value={set} onChange={(e) => filtrar(e.target.value)}>
          <option value="">Todos os setores</option>
          {Object.entries(cores).map(([k, n]) => (
            <option key={k} value={k}>
              {n}
            </option>
          ))}
          <option value="postos">Posto sem cobertura</option>
          {comRH && <option value="proposta">Com proposta de setor</option>}
          <option value="vazio">Sem pessoa vinculada</option>
        </select>
        <button className="ov-btn ov-layout" onClick={verMapa}>
          <Move />
          Mapa livre
        </button>
        <button className="ov-btn" aria-pressed={lista} onClick={() => trocar(!lista)}>
          {lista ? 'Ver hierarquia' : 'Ver em lista'}
        </button>
      </div>
      {busca ? (
        <div className="ov-list">
          {filtrados.map((s) => (
            <button
              key={s.id}
              className="ov-line ov-linecard"
              onClick={() => detalhar(s)}
              data-area={s.area}
              data-setor={s.id}
            >
              <span>
                <b>{s.nome}</b>
                {idsLideres(s).length > 0 && <small className="ov-lider-lista">{listaChefia(s)}</small>}
                <small>
                  {s.equipe
                    .filter((p) => !idsLideres(s).includes(p.id))
                    .map((p) => p.nome)
                    .join(', ') || (!s.efetivo ? 'Sem equipe' : '')}
                </small>
                {s.equipes?.length > 0 && <small>{s.equipes.map((g) => g.nome).join(' · ')}</small>}
                <small>{quadroDoSetor(s)}</small>
              </span>
              <span>{comRH && s.cor === 'cinza' && !s.principal ? s.efetivo + ' no quadro' : s.resumo}</span>
              {(!comRH || s.cor !== 'cinza' || s.principal) && <Farol cor={s.cor} />}
              <ChevronRight />
            </button>
          ))}
          {!filtrados.length && <p>Nenhum setor encontrado.</p>}
          <button
            className="ov-btn"
            onClick={() => {
              filtrar('');
              buscar('');
              trocar(false);
            }}
          >
            Voltar ao organograma
          </button>
        </div>
      ) : (
        <div className="ov-tree">
          <div className="ov-roots">
            {raizes.map((s) => (
              <No key={s.id} s={s} raiz={raizes.length === 1} resumoGeral={resumoGeral} detalhar={detalhar} />
            ))}
          </div>
          {nivel(raizes)}
        </div>
      )}
      <div className="ov-legend">
        <span>
          <UsersRound /> Posições preenchidas de um total previsto
        </span>
        <span>
          <ShieldAlert /> Posto único sem substituto disponível
        </span>
        {comRH && <span>Previsão inicial igual à lotação da proposta</span>}
        <span>Sem dado · sem medição disponível</span>
        <span>Sem limite · falta configurar o farol</span>
      </div>
    </section>
  );
}
export function Vagas({ setores, editar, estado }) {
  const abertas = setores.flatMap((s) => s.vagas.map((v) => ({ ...v, setor: s.nome })));
  return (
    <section className="ov-sheet">
      <div className="ov-spread">
        <h2>Quadro de vagas</h2>
        {editar && (
          <button className="ov-btn ov-primary" onClick={() => editar('vagas')}>
            <Plus />
            Abrir vaga
          </button>
        )}
      </div>
      <div className="ov-simple">
        {abertas.map((v) => (
          <button className="ov-job" key={v.id} onClick={() => editar?.('vagas', v)} disabled={!editar}>
            <div className="ov-spread">
              <strong>
                {v.quantidade} × {v.cargo}
              </strong>
              <Farol
                cor={v.urgencia === 'Imediata' ? 'vermelho' : v.urgencia === 'Alta' ? 'amarelo' : 'verde'}
                texto={v.urgencia}
              />
            </div>
            <b>{v.setor}</b>
            <p>{v.motivo}</p>
            <small>{editar ? 'Editar ou encerrar' : 'Aberta'}</small>
          </button>
        ))}
      </div>
      {!abertas.length && (
        <p className="ov-empty">Nenhuma vaga aberta. Registre a necessidade de pessoas por setor.</p>
      )}
      <h3>Quadro previsto e capacidade</h3>
      {setores.map((s) => (
        <div className="ov-line" key={s.id}>
          <span>
            <b>{s.nome}</b>
            <small>
              {quadroDoSetor(s)} · {s.vagas.reduce((n, v) => n + v.quantidade, 0)} em vagas abertas
            </small>
            {s.cap.sugerir && <small>{s.cap.motivo}</small>}
          </span>
          {editar && (
            <button
              className="ov-btn"
              aria-label={'Ajustar quadro de ' + s.nome}
              onClick={() => editar('setores', s)}
            >
              Ajustar quadro
            </button>
          )}
          {editar && (
            <button className="ov-btn" onClick={() => editar('vagas', { setorId: s.id })}>
              <Plus />
              Vaga
            </button>
          )}
        </div>
      ))}
      <details>
        <summary>Vagas encerradas</summary>
        {estado.vagas
          .filter((v) => !v.aberta)
          .map((v) => (
            <p key={v.id}>
              {v.quantidade} × {v.cargo} · {estado.setores.find((s) => s.id === v.setorId)?.nome}
            </p>
          ))}
      </details>
    </section>
  );
}
function Ensaio({ setores }) {
  const [id, selecionar] = useState('');
  const r = simularAusencia(setores, id);
  const nomes = (lista) => lista.map((p) => p.nome).join(', ');
  return (
    <div className="ov-ensaio">
      <div className="ov-spread">
        <div>
          <h3>Simular uma ausência</h3>
          <small>Veja o impacto sem alterar a equipe nem gerar alertas.</small>
        </div>
        <select
          aria-label="Simular ausência de"
          value={r ? id : ''}
          onChange={(e) => selecionar(e.target.value)}
        >
          <option value="">Escolha uma pessoa</option>
          {setores.map((s) => {
            const disponiveis = s.equipe.filter((p) => !p.ausente);
            return (
              disponiveis.length > 0 && (
                <optgroup key={s.id} label={s.nome}>
                  {disponiveis.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </optgroup>
              )
            );
          })}
        </select>
      </div>
      {r && (
        <div role="status">
          <div className="ov-sim-grid">
            <div>
              <small>Equipe presente · {r.setor.nome}</small>
              <strong>
                {r.presentes.length} de {r.setor.equipe.length}
              </strong>
              <small>
                {nomes(r.mesmoCargo)
                  ? 'No mesmo cargo · ' + nomes(r.mesmoCargo)
                  : 'Sem outra pessoa no mesmo cargo'}
              </small>
            </div>
            <div>
              <small>Substitutos disponíveis</small>
              <strong>{nomes(r.substitutos) || 'Nenhum indicado'}</strong>
              <small>
                {r.dependentes.length
                  ? 'Perderiam a única opção de cobertura · ' +
                    r.dependentes.map((p) => p.nome + ' (' + p.setor + ')').join(', ')
                  : 'Nenhum outro posto depende só dessa pessoa'}
              </small>
            </div>
            <div>
              <small>Competências que ficariam sem cobertura</small>
              <strong>
                {!r.setor.skills.length
                  ? 'Sem requisitos registrados'
                  : r.perdidas.join(', ') || 'Nenhuma perda nova'}
              </strong>
              <small>Considera os registros do próprio setor.</small>
            </div>
          </div>
          <button className="ov-btn" onClick={() => selecionar('')}>
            Encerrar simulação
          </button>
        </div>
      )}
    </div>
  );
}

export function Cobertura({ setores, editar, soDescobertos }) {
  const [criticos, trocar] = useState(soDescobertos);
  return (
    <section className="ov-sheet">
      <div className="ov-spread">
        <h2>Mapa de cobertura</h2>
        <label className="ov-check">
          <input type="checkbox" checked={criticos} onChange={(e) => trocar(e.target.checked)} />
          Só postos únicos descobertos
        </label>
      </div>
      <p>
        Um posto é um cargo dentro de um setor. O vermelho indica uma pessoa no cargo sem substituto
        disponível.
      </p>
      <Ensaio setores={setores} />
      {criticos && !setores.some((s) => s.descobertos.length) && (
        <p className="ov-empty">Nenhum posto único descoberto.</p>
      )}
      {setores.map((s) => {
        const equipe = s.equipe.filter((p) => !criticos || p.descoberto);
        if (!equipe.length) return null;
        return (
          <div key={s.id}>
            <h3>{s.nome}</h3>
            {equipe.map((p) => (
              <div className="ov-cover" key={p.id}>
                <span className="ov-cover-person">
                  <Iniciais nome={p.nome} foto={p.foto} />
                  <span>
                    <b>{p.nome}</b>
                    <small>
                      {p.cargo}
                      {p.ausente ? ' · Ausente' : ''}
                    </small>
                  </span>
                </span>
                <span className={p.descoberto ? 'ov-vermelho' : ''}>
                  {p.backups.map((b) => b.nome + (b.ausente ? ' (ausente)' : '')).join(', ') ||
                    'Sem substituto'}
                  <small>{p.skills.join(' · ') || 'Competências não informadas'}</small>
                </span>
                {editar && (
                  <button className="ov-btn" onClick={() => editar('cobertura', p)}>
                    Definir substitutos
                  </button>
                )}
              </div>
            ))}
          </div>
        );
      })}
    </section>
  );
}
export function Historico({ estado }) {
  return (
    <section className="ov-sheet">
      <h2>Histórico de mudanças</h2>
      <p>Alterações do organograma em horário de Brasília.</p>
      {estado.historico.map((h, i) => (
        <div key={i} className="ov-line">
          <FileClock />
          <span>{h.acao}</span>
          <small>{quando(h.em)}</small>
        </div>
      ))}
      {!estado.historico.length && <p className="ov-empty">Nenhuma alteração registrada.</p>}
    </section>
  );
}
function Mensagem({ texto }) {
  const [estado, mudar] = useState('');
  return (
    <article className="ov-job">
      <pre>{texto}</pre>
      <button
        className="ov-btn"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(texto);
            mudar('Copiado');
          } catch {
            mudar('Selecione e copie o texto acima');
          }
        }}
      >
        {estado === 'Copiado' ? <Check /> : <Clipboard />}
        {estado || 'Copiar para WhatsApp'}
      </button>
    </article>
  );
}
export function Alertas({ alertas, local, editar }) {
  return (
    <section className="ov-sheet">
      <div className="ov-spread">
        <h2>Alertas da direção</h2>
        {editar && (
          <button className="ov-btn" onClick={() => editar('parametros')}>
            <Settings2 />
            Parâmetros
          </button>
        )}
      </div>
      <p>
        <Clock3 size={15} /> Resumo às 07h30 · críticos das 08h às 18h30 · dias úteis em Brasília. Amarelos
        entram após dois dias úteis consecutivos.
      </p>
      <p className="ov-info">
        {local
          ? 'Simulação local. As mensagens são preparadas ao abrir ou atualizar esta prévia.'
          : 'Mensagens disponíveis para a direção.'}{' '}
        O envio externo está desativado.
      </p>
      {!alertas.length && <p className="ov-empty">Nenhum alerta gerado neste horário.</p>}
      <div className="ov-simple">
        {[...alertas]
          .sort((a, b) => Date.parse(b.em) - Date.parse(a.em))
          .map((a) => (
            <div key={a.id}>
              <small>
                {quando(a.em)} ·{' '}
                {a.tipo === 'resumo' ? 'Resumo diário' : a.tipo === 'vermelho' ? 'Crítico' : 'Atenção'}
              </small>
              <Mensagem texto={a.texto} />
            </div>
          ))}
      </div>
    </section>
  );
}
const sugestoes = [
  'Onde estão os problemas?',
  'Onde falta gente?',
  'Quem está sem substituto?',
  'Quais competências faltam?',
  'O que falta integrar?',
];
export function Assistente({ setores, detalhar, memoria }) {
  const [gravacao, avisar] = useState('');
  function ler() {
    if (!memoria) return [];
    try {
      const dados = JSON.parse(localStorage.getItem(memoria) || '[]');
      return Array.isArray(dados)
        ? dados.filter((a) => typeof a?.frase === 'string' && typeof a?.id === 'string').slice(-50)
        : [];
    } catch {
      return [];
    }
  }
  function guardar(limpar = false) {
    if (!memoria) {
      aprender(
        limpar
          ? []
          : [...treino.filter((a) => a.frase !== ultima), { id: resposta.id, frase: ultima }].slice(-50)
      );
      avisar(limpar ? 'Exemplos removidos.' : 'Exemplo válido enquanto o assistente estiver aberto.');
      return;
    }
    try {
      if (limpar) {
        localStorage.removeItem(memoria);
        aprender([]);
        avisar('Exemplos removidos deste navegador.');
        return;
      }
      const novos = [...ler().filter((a) => a.frase !== ultima), { id: resposta.id, frase: ultima }].slice(
        -50
      );
      localStorage.setItem(memoria, JSON.stringify(novos));
      aprender(novos);
      avisar('Exemplo salvo neste navegador.');
    } catch {
      avisar('O navegador não conseguiu salvar o ajuste.');
    }
  }
  const [q, perguntar] = useState(''),
    [ultima, enviar] = useState(sugestoes[0]);
  const [treino, aprender] = useState(ler);
  const resposta = responder(ultima, setores, treino);
  return (
    <div className="ov-ai">
      <p>
        O assistente local interpreta sua pergunta e consulta os números e competências registrados. Nenhuma
        pergunta é enviada a serviços externos.
      </p>
      <form
        className="ov-spread"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) {
            enviar(q);
            perguntar('');
            avisar('');
          }
        }}
      >
        <input
          type="text"
          maxLength={250}
          value={q}
          onChange={(e) => perguntar(e.target.value)}
          placeholder="Pergunte sobre a operação"
          aria-label="Pergunta"
        />
        <button className="ov-primary" aria-label="Perguntar">
          <ArrowUpRight />
        </button>
      </form>
      <div className="ov-flags">
        {sugestoes.map((t) => (
          <button
            key={t}
            onClick={() => {
              enviar(t);
              avisar('');
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <h3>
        <Sparkles size={17} /> {ultima}
      </h3>
      <div aria-live="polite">
        {resposta.resultados.map((r) => (
          <button
            className="ov-row"
            key={r.setor}
            onClick={() => detalhar(setores.find((s) => s.id === r.setor))}
          >
            <span>
              <b>{r.nome}</b>
              <small>{r.detalhe}</small>
            </span>
            <ChevronRight />
          </button>
        ))}
        {!resposta.resultados.length && <p>{resposta.vazio}</p>}
      </div>
      <details>
        <summary>Ajustar a interpretação</summary>
        <p>
          Ajuste o tema desta pergunta.{' '}
          {memoria
            ? 'Guarde até 50 exemplos neste navegador.'
            : 'Os exemplos valem enquanto o assistente estiver aberto.'}
        </p>
        <select
          aria-label="Intenção da pergunta"
          value={resposta.id || ''}
          onChange={(e) => aprender([...treino, { id: e.target.value, frase: ultima }])}
        >
          <option value="" disabled>
            Escolha um tema
          </option>
          {['risco', 'demanda', 'cobertura', 'skills', 'dados'].map((v, i) => (
            <option key={v} value={v}>
              {sugestoes[i]}
            </option>
          ))}
        </select>
        <div className="ov-actions">
          <button className="ov-btn" disabled={!resposta.id} onClick={() => guardar()}>
            Salvar exemplo
          </button>
          <button className="ov-btn" onClick={() => guardar(true)}>
            Esquecer exemplos
          </button>
        </div>
        <p role="status">{gravacao}</p>
      </details>
    </div>
  );
}
export function Estrutura({ editar, setores, somenteRH }) {
  return (
    <div className="ov-form">
      <div className="ov-columns">
        {!somenteRH && (
          <button className="ov-btn ov-primary" onClick={() => editar('pessoas')}>
            <Plus />
            Nova pessoa
          </button>
        )}
        <button className="ov-btn" onClick={() => editar('setores')}>
          <Plus />
          Novo setor
        </button>
      </div>
      <p>
        Selecione o setor para ajustar a hierarquia, o quadro previsto e as competências necessárias.{' '}
        {somenteRH
          ? 'A equipe vem do RH. Selecione uma pessoa para ajustar setor, competências e presença.'
          : 'Selecione a pessoa para definir cargo, competências, presença e transferência.'}
      </p>
      {setores.map((s) => (
        <div key={s.id}>
          <button className="ov-row" onClick={() => editar('setores', s)}>
            <BriefcaseBusiness />
            <span>
              <b>{s.nome}</b>
              <small>
                {s.efetivo} de {s.alvo} previstos
              </small>
            </span>
            <ChevronRight />
          </button>
          {s.equipe.map((p) => (
            <button className="ov-row" key={p.id} onClick={() => editar('pessoas', p)}>
              <Iniciais nome={p.nome} foto={p.foto} />
              <span>
                {p.nome}
                <small>
                  {p.cargo} · {p.skills.length} competências
                </small>
              </span>
              <ChevronRight />
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
