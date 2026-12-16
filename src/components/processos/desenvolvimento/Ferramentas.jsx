import { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowRight, CalendarClock, Check, ChevronDown, CircleCheck, ClipboardList, Clock3,
  Download, ExternalLink, History, MessageSquareReply, PauseCircle, Plus, Search, X,
} from 'lucide-react';
import { formatarHoras } from '../../../lib/calc/consultoria-indicadores.js';
import './ferramentas.css';
import { useRascunho } from './rascunhos.js';

const fuso = 'America/Sao_Paulo';
const dataHora = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, dateStyle: 'short', timeStyle: 'short' });
const diaUtil = new Intl.DateTimeFormat('sv-SE', { timeZone: fuso });
const data = (iso) => iso?.split('-').reverse().join('/');
const buscaNormal = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const tituloOperacao = {
  ferramenta: 'Nova ferramenta',
  iniciar: 'Iniciar atividade',
  responder: 'Responder ferramenta',
  devolver: 'Registrar devolutiva',
  pausa: 'Registrar impedimento',
};
const salvarOperacao = {
  ferramenta: 'Disponibilizar ferramenta',
  iniciar: 'Confirmar início',
  responder: 'Enviar resposta',
  devolver: 'Enviar devolutiva',
  pausa: 'Salvar impedimento',
};

export const numero = (v) => Number.isFinite(v) ? v.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '—';
export const horario = (iso) => iso && Number.isFinite(Date.parse(iso)) ? dataHora.format(new Date(iso)) : '—';
export const Campo = ({ nome, children }) => <label className="csf-campo"><span>{nome}</span>{children}</label>;

// A versão é a que o usuário abriu. A atualização em outra aba não autoriza substituir o rascunho.
export function Formulario({ item, executar, ocupado, operacao, titulo, botao, fechar, montar, children }) {
  const [versao] = useState(item.versao);
  const marcarEdicao = useRascunho(operacao);
  const [erro, avisar] = useState('');
  const cabecalho = useRef(null);
  const trava = useRef(false);
  const mudou = versao !== item.versao;
  useEffect(() => { cabecalho.current?.focus(); }, []);
  async function enviar(evento) {
    evento.preventDefault();
    if (trava.current || ocupado || mudou) return;
    avisar('');
    const dados = montar(new FormData(evento.currentTarget));
    if (typeof dados === 'string') return avisar(dados);
    trava.current = true;
    try {
      const ok = await executar('desenvolvimento', { operacao, dados }, { versao });
      if (ok) fechar(true);
      else avisar('Não foi possível salvar. Seu rascunho continua aqui. Confira o aviso no topo da ficha.');
    } catch {
      avisar('Não foi possível confirmar a gravação. Verifique a conexão e atualize a ficha.');
    } finally {
      trava.current = false;
    }
  }
  return (
    <form className="cs-form csf-area csf-editor" aria-label={titulo} onChange={marcarEdicao} onSubmit={enviar}>
      <div className="csf-topo">
        <h3 ref={cabecalho} tabIndex={-1}>{titulo}</h3>
        <button type="button" className="csf-icone" aria-label="Fechar editor" disabled={ocupado} onClick={() => fechar(false)}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <fieldset disabled={ocupado} className="csf-blocos">
        {children}
      </fieldset>
      {mudou && <p className="csf-aviso" role="alert">A ficha foi atualizada durante a edição. Copie o que deseja manter e reabra o formulário para conferir os dados atuais.</p>}
      {erro && !mudou && <p className="csf-aviso" role="alert">{erro}</p>}
      <div className="csf-acoes">
        <button className="cs-btn cs-primary" disabled={ocupado || mudou}>
          <Check size={16} aria-hidden="true" />{ocupado ? 'Salvando…' : botao}
        </button>
        <button type="button" className="cs-btn" disabled={ocupado} onClick={() => fechar(false)}>Cancelar</button>
      </div>
    </form>
  );
}

function NovaFerramenta({ pessoas, etapas }) {
  const [unidade, definir] = useState('dias');
  const dias = unidade === 'dias';
  return (
    <>
      <div className="csf-dupla">
        <Campo nome="Participante">
          <select name="rhId" required defaultValue="">
            <option value="" disabled>Escolha uma pessoa</option>
            {pessoas.map((p) => <option value={p.rhId} key={p.rhId}>{[p.nome, p.area, p.cargo].filter(Boolean).join(' · ')}</option>)}
          </select>
        </Campo>
        <Campo nome="Etapa">
          <select name="etapaId">
            <option value="">Geral da consultoria</option>
            {etapas.map((e) => <option value={e.id} key={e.id}>{e.titulo}</option>)}
          </select>
        </Campo>
      </div>
      <Campo nome="Título da ferramenta">
        <input name="titulo" required maxLength={180} placeholder="Ex. Plano de delegação da equipe" />
      </Campo>
      <Campo nome="Instruções para o participante">
        <textarea name="descricao" rows={3} required maxLength={2000} placeholder="Descreva a tarefa e a evidência esperada." />
      </Campo>
      <Campo nome="Link do material (opcional)">
        <input type="url" name="link" maxLength={2000} placeholder="https://" />
      </Campo>
      <div className="csf-tripla">
        <Campo nome="Unidade dos prazos">
          <select name="unidade" value={unidade} onChange={(e) => definir(e.target.value)}>
            <option value="dias">Dias úteis</option>
            <option value="horas">Horas úteis</option>
          </select>
        </Campo>
        <Campo nome="Prazo para resposta">
          <input name="prazo" type="number" inputMode="decimal" required min="0.01" max={dias ? 365 : 2920} step="0.01" />
        </Campo>
        <Campo nome="Prazo para devolutiva">
          <input name="prazoRetorno" type="number" inputMode="decimal" required min="0.01" max={dias ? 365 : 2920} step="0.01" />
        </Campo>
      </div>
      <p className="cs-muted">A resposta conta a partir da liberação. A devolutiva conta a partir da resposta. Cada dia útil tem 8 horas, de segunda a sexta, das 9h às 17h de Brasília. Para descontar um feriado ou outro impedimento, registre uma pausa.</p>
    </>
  );
}

function EditorFerramenta({ operacao, ferramenta: f, item, indicadores, ...props }) {
  const [correcao, solicitar] = useState(false);
  const [inicio, iniciar] = useState('');
  function montar(campos) {
    const dados = Object.fromEntries(campos);
    if (operacao === 'ferramenta') {
      if (!dados.titulo.trim() || !dados.descricao.trim()) return 'Preencha o título e as instruções.';
      if (dados.link && !linkSeguro(dados.link)) return 'Informe um link HTTPS válido.';
      return { ...dados, prazo: Number(dados.prazo), prazoRetorno: Number(dados.prazoRetorno) };
    }
    if (operacao === 'devolver') Object.assign(dados, { nota: Number(dados.nota), correcao });
    return { ...dados, ferramentaId: f.id };
  }
  return (
    <Formulario {...props} item={item} operacao={operacao} montar={montar}
      titulo={tituloOperacao[operacao]} botao={salvarOperacao[operacao]}>
      {f && (
        <div className="csf-contexto">
          <strong>{f.titulo}</strong><span className="cs-muted">{f.nome}</span>
          {['iniciar', 'responder'].includes(operacao) && <Instrucoes f={f} />}
          {operacao === 'devolver' && <Resposta f={f} />}
        </div>
      )}
      {operacao === 'ferramenta' && <NovaFerramenta pessoas={indicadores.pessoas} etapas={item.etapas} />}
      {operacao === 'iniciar' && <p>Você está registrando o início da atividade de {f.nome}. O prazo de resposta termina em {horario(f.prazoEm)}.</p>}
      {operacao === 'responder' && (
        <>
          <Campo nome="Resposta">
            <textarea name="resposta" required rows={4} maxLength={3000} placeholder="Descreva o que foi feito e o resultado." />
          </Campo>
          <Campo nome="Evidência da resposta (opcional)">
            <textarea name="evidencia" rows={2} maxLength={2000} placeholder="Indique um arquivo, um link ou um exemplo da aplicação." />
          </Campo>
          <p className="cs-muted">A gestão verá a resposta e a evidência. Entre os consultores, apenas quem aplicou esta ferramenta poderá consultá-las.</p>
        </>
      )}
      {operacao === 'devolver' && (
        <>
          <Campo nome="Devolutiva ao participante">
            <textarea name="devolutiva" required rows={4} maxLength={2000} placeholder="Explique o que foi bem e oriente o próximo passo." />
          </Campo>
          <div className="csf-dupla">
            <Campo nome="Qualidade da entrega (0 a 100)">
              <input name="nota" type="number" required min="0" max="100" step="0.01" inputMode="decimal" />
            </Campo>
            <label className="csf-opcao">
              <input type="checkbox" checked={correcao} onChange={(e) => solicitar(e.target.checked)} />Solicitar correção
            </label>
          </div>
          <p className="cs-muted">{correcao ? 'A resposta atual ficará no histórico. O participante receberá um novo prazo para a correção.' : 'Ao enviar, esta entrega será concluída.'}</p>
        </>
      )}
      {operacao === 'pausa' && (
        <>
          <div className="csf-dupla">
            <Campo nome="Primeiro dia"><input name="inicio" type="date" min={diaUtil.format(new Date(f.disponivelEm))} value={inicio} required onChange={(e) => iniciar(e.target.value)} /></Campo>
            <Campo nome="Último dia"><input name="fim" type="date" min={inicio} required /></Campo>
          </div>
          <Campo nome="Motivo do impedimento">
            <textarea name="motivo" required maxLength={500} rows={2} />
          </Campo>
          <p className="cs-muted">O primeiro e o último dia contam na pausa. Selecione um intervalo sem sobreposição, a partir da disponibilização. O motivo é exclusivo da gestão.</p>
        </>
      )}
    </Formulario>
  );
}

function linkSeguro(s) {
  if (!s) return '';
  try {
    const url = new URL(s);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

function Instrucoes({ f }) {
  const link = linkSeguro(f.link);
  return (
    <div className="csf-texto">
      <p>{f.descricao}</p>
      {link && <a className="csf-link" href={link} target="_blank" rel="noopener noreferrer">
        <ExternalLink size={15} aria-hidden="true" />Abrir material
      </a>}
      {f.emCorrecao && <p className="csf-aviso">Correção solicitada · {f.historico?.at(-1)?.devolutiva}</p>}
    </div>
  );
}

function Resposta({ f }) {
  return (
    <div className="csf-texto">
      {f.respostaEm && <p><strong>Resposta</strong> · {f.resposta}</p>}
      {f.evidencia && <p><strong>Evidência</strong> · {f.evidencia}</p>}
      {f.devolutivaEm && <p><strong>Devolutiva</strong> · {f.devolutiva}</p>}
      {f.nota != null && <p><strong>Qualidade</strong> · {numero(f.nota)}/100</p>}
    </div>
  );
}

function LinhaTempo({ f }) {
  const marcos = [
    ['Disponibilização', f.disponivelEm, null, f.historico?.length ? null : f.autor],
    ['Início', f.inicioEm, null, f.iniciadoPor?.autor],
    ['Resposta', f.respostaEm, f.horasResposta, f.respondidoPor?.autor],
    ['Devolutiva', f.devolutivaEm, f.horasRetorno, f.devolvidoPor?.autor],
  ];
  return (
    <dl className="csf-marcos">
      {marcos.map(([nome, em, horas, autor]) => (
        <div key={nome} className={em ? 'csf-realizado' : ''}>
          <dt>{nome}</dt><dd>{horario(em)}</dd>
          {em && autor && <dd className="cs-muted">{autor}</dd>}
          {horas != null && <dd className="cs-muted">{formatarHoras(horas)} em horário útil</dd>}
        </div>
      ))}
    </dl>
  );
}

function Detalhes({ f, gerir }) {
  const prazo = (n) => numero(n) + (f.unidade === 'dias' ? n === 1 ? ' dia útil' : ' dias úteis' : n === 1 ? ' hora útil' : ' horas úteis');
  return (
    <div className="csf-detalhes">
      <Instrucoes f={f} />
      <LinhaTempo f={f} />
      <div className="csf-prazos">
        <span>Resposta · {prazo(f.prazo)} · até {horario(f.prazoEm)}</span>
        <span>Devolutiva · {prazo(f.prazoRetorno)}{f.limiteRetorno ? ' · até ' + horario(f.limiteRetorno) : ' após a resposta'}</span>
      </div>
      <Resposta f={f} />
      {!!f.pausas?.length && (
        <div className="csf-texto">
          <strong>Períodos descontados</strong>
          {f.pausas.map((p, i) => <p key={i}>{data(p.inicio)} a {data(p.fim)}{gerir && p.motivo ? ' · ' + p.motivo : ''}</p>)}
        </div>
      )}
      {!!f.historico?.length && (
        <details className="csf-historico">
          <summary><History size={15} aria-hidden="true" />Ciclos anteriores ({f.historico.length})</summary>
          {[...f.historico].reverse().map((ciclo, i) => (
            <article key={i}><strong>Ciclo {f.historico.length - i}</strong>
              <LinhaTempo f={ciclo} /><Resposta f={ciclo} />
            </article>
          ))}
        </details>
      )}
    </div>
  );
}

function LinhaFerramenta({ f, etapa, permissoes, aberto, alterar, ocupado, concluida, editar }) {
  const id = useId();
  const responder = permissoes.responder && (permissoes.gerir || f.rhId === permissoes.meuRhId);
  const acao = concluida || f.devolutivaEm
    ? null
    : !f.respostaEm && responder
      ? f.inicioEm ? ['responder', 'Responder'] : ['iniciar', 'Iniciar']
      : f.respostaEm && permissoes.avaliar ? ['devolver', 'Dar devolutiva'] : null;
  const fim = f.devolutivaEm || (f.respostaEm ? f.limiteRetorno : f.prazoEm);
  const tom = f.devolutivaEm ? 'ok' : f.atrasada || f.retornoAtrasado ? 'atraso' : f.emCorrecao ? 'alerta' : 'info';
  return (
    <article className={'csf-linha' + (aberto ? ' csf-aberta' : '')}>
      <div className="csf-linha-topo">
        <button type="button" className="csf-resumo" aria-expanded={aberto} aria-controls={id} onClick={alterar}>
          <span>
            <strong>{f.titulo}</strong>
            <span className="cs-muted">{[f.nome, etapa?.titulo].filter(Boolean).join(' · ')}</span>
          </span>
          <span>
            <span className={'csf-selo csf-' + tom}>{f.status}</span>
            <span className="cs-muted">{f.devolutivaEm ? 'Concluída em ' : 'Até '}{horario(fim)}</span>
          </span>
          <ChevronDown aria-hidden="true" size={18} />
        </button>
        {acao ? (
          <button type="button" className="cs-btn" disabled={ocupado} onClick={() => editar(acao[0], f)}>
            {acao[1]}<ArrowRight size={15} aria-hidden="true" />
          </button>
        ) : f.respostaEm && (
          <div className="csf-resultado cs-muted">
            <span>Resposta <strong>{formatarHoras(f.horasResposta)}</strong></span>
            {f.nota != null && <span>Qualidade <strong>{numero(f.nota)}/100</strong></span>}
          </div>
        )}
      </div>
      <div hidden={!aberto} id={id}>
        {aberto && <Detalhes f={f} gerir={permissoes.gerir} />}
        {permissoes.gerir && !concluida && !f.devolutivaEm && (
          <button type="button" className="csf-link csf-pausa" disabled={ocupado} onClick={() => editar('pausa', f)}>
            <PauseCircle size={16} aria-hidden="true" />Registrar impedimento
          </button>
        )}
      </div>
    </article>
  );
}

const filas = [
  ['resposta', 'A responder', Clock3, (f) => !f.respostaEm],
  ['retorno', 'Aguardando devolutiva', MessageSquareReply, (f) => f.respostaEm && !f.devolutivaEm],
  ['atraso', 'Com atraso', CalendarClock, (f) => f.atrasada || f.retornoAtrasado],
  ['fim', 'Concluídas', CircleCheck, (f) => f.devolutivaEm],
];

export default function Ferramentas({ item, indicadores, permissoes, executar, ocupado, selecionado, relatorio, ativo = true }) {
  const [editor, definir] = useState(null);
  const [aberto, expandir] = useState(selecionado);
  const [fila, filtrar] = useState('');
  const [busca, pesquisar] = useState('');
  const area = useRef(null);
  const disparador = useRef(null);
  const { ferramentas, pessoas, resumo } = indicadores;
  const terminado = ['cancelada', 'concluida'].includes(item.situacao);
  const podeCriar = permissoes.avaliar && !terminado;
  const etapas = new Map(item.etapas.map((e) => [e.id, e]));
  const q = buscaNormal(busca);
  const resultado = ferramentas.filter((f) => !q || buscaNormal([f.titulo, f.nome, etapas.get(f.etapaId)?.titulo].join(' ')).includes(q));
  const recorte = filas.find(([id]) => id === fila);
  const lista = recorte ? resultado.filter(recorte[3]) : resultado;
  // Primeiro as pendências com prazo mais próximo, depois as devolutivas mais recentes.
  const prioridade = (f) => Date.parse(f.respostaEm ? f.limiteRetorno : f.prazoEm);
  lista.sort((a, b) => {
    if (a.devolutivaEm && b.devolutivaEm) return Date.parse(b.devolutivaEm) - Date.parse(a.devolutivaEm);
    if (a.devolutivaEm || b.devolutivaEm) return a.devolutivaEm ? 1 : -1;
    return prioridade(a) - prioridade(b);
  });

  function limpar() { pesquisar(''); filtrar(''); }
  useEffect(() => {
    if (!ativo || !selecionado) return;
    limpar();
    expandir(selecionado);
    const raf = requestAnimationFrame(() => area.current?.querySelector('.csf-aberta .csf-resumo')?.focus());
    return () => cancelAnimationFrame(raf);
  }, [ativo, selecionado]);

  function editar(operacao, ferramenta) {
    disparador.current = document.activeElement;
    definir({ operacao, ferramenta });
  }
  function fechar(salvo) {
    if (salvo) {
      limpar();
      expandir(editor.ferramenta?.id || '');
    }
    definir(null);
    requestAnimationFrame(() => {
      const origem = disparador.current;
      const alvo = !salvo && origem?.isConnected && !origem.disabled ? origem
        : area.current?.querySelector('.csf-aberta .csf-resumo') || area.current?.querySelector('.csf-topo h2');
      alvo?.focus();
    });
  }

  return (
    <section className="csf-area cs-card" ref={area} aria-label="Ferramentas e respostas">
      <div className="csf-topo">
        <div>
          <h2 tabIndex={-1}>Ferramentas e respostas</h2>
          <p className="cs-muted">Horários de Brasília · segunda a sexta, das 9h às 17h</p>
        </div>
        <div className="csf-acoes">
          {relatorio && <button type="button" className="cs-btn" disabled={ocupado} onClick={() => relatorio('ferramentas')}>
            <Download size={16} aria-hidden="true" />Baixar PDF
          </button>}
          {podeCriar && !!pessoas.length && !editor && (
            <button type="button" className="cs-btn cs-primary" disabled={ocupado} onClick={() => editar('ferramenta')}>
              <Plus size={16} aria-hidden="true" />Nova ferramenta
            </button>
          )}
        </div>
      </div>
      {editor && <EditorFerramenta {...editor} item={item} indicadores={indicadores} executar={executar} ocupado={ocupado} fechar={fechar} />}
      {!ferramentas.length ? (
        !editor && <div className="csf-vazio">
          <ClipboardList size={25} aria-hidden="true" />
          <strong>Nenhuma ferramenta disponível</strong>
          <p>{!pessoas.length ? 'Nenhuma pessoa disponível para este acesso.' : podeCriar ? 'Adicione a primeira atividade e combine os prazos de resposta e de devolutiva.' : 'As atividades liberadas para este acesso aparecerão aqui.'}</p>
        </div>
      ) : (
        <>
          <div className="csf-medias">
            <strong>Tempo médio em horas úteis</strong>
            <span>Resposta do participante <b>{formatarHoras(resumo.mediaResposta)}</b></span>
            <span>Devolutiva ao participante <b>{formatarHoras(resumo.mediaRetorno)}</b></span>
          </div>
          <div className="csf-filas" role="group" aria-label="Filtrar por situação">
            {filas.map(([id, nome, Icone, conferir]) => (
              <button type="button" key={id} aria-pressed={fila === id} onClick={() => filtrar(fila === id ? '' : id)}>
                <Icone size={18} aria-hidden="true" />
                <span>{nome}</span><strong>{resultado.filter(conferir).length}</strong>
              </button>
            ))}
          </div>
          <div className="csf-topo">
            <div className="csf-acoes">
              <span className="cs-muted" role="status">{lista.length} de {ferramentas.length} · {recorte?.[1] || 'Todas'}</span>
              {(fila || busca) && <button type="button" className="csf-link" onClick={limpar}>Limpar filtros</button>}
            </div>
            <label className="csf-busca">
              <Search size={16} aria-hidden="true" />
              <input type="search" placeholder="Buscar ferramenta, pessoa ou etapa" value={busca} onChange={(e) => pesquisar(e.target.value)} aria-label="Buscar ferramenta, pessoa ou etapa" />
            </label>
          </div>
          <div className="csf-lista">
            {!lista.length && <div className="csf-vazio">Nenhuma ferramenta corresponde a este filtro.</div>}
            {lista.map((f) => (
              <LinhaFerramenta key={f.id} f={f} etapa={etapas.get(f.etapaId)}
                permissoes={permissoes} ocupado={ocupado || !!editor} concluida={terminado} editar={editar}
                aberto={aberto === f.id} alterar={() => expandir(aberto === f.id ? '' : f.id)} />
            ))}
          </div>
          <small className="cs-muted">O filtro de atraso inclui respostas e devolutivas pendentes. As médias usam o ciclo atual de cada ferramenta deste acesso, sem contar os períodos de pausa.</small>
        </>
      )}
    </section>
  );
}
