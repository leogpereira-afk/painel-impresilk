import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight, CalendarDays, ChartColumnIncreasing, CheckCheck, ChevronRight,
  CircleAlert, Clock3, FileCheck2, ListChecks, Medal, MessagesSquare,
  Minus, Star, TrendingDown, TrendingUp, UsersRound, X,
} from 'lucide-react';
import { formatarHoras } from '../../../lib/calc/consultoria-indicadores.js';
import { resumoProcesso } from '../../../lib/calc/resumoProcesso.js';
import ResumoProcesso from '../ResumoProcesso.jsx';

const n = x => Number.isFinite(x) ? x.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '—';
const pts = x => Number.isFinite(x) ? (x > 0 ? '+' : '') + n(x) + ' pts' : 'Sem comparação';
const meses = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const mes = d => meses[+d.slice(5, 7) - 1] + '/' + d.slice(2, 4);
const data = d => d ? d.slice(0, 10).split('-').reverse().join('/') : 'Sem data';
const percentual = x => Number.isFinite(x) ? n(x) + '%' : '—';
const moeda = x => Number.isFinite(x) ? x.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—';
const plural = (valor, um, varios) => valor + ' ' + (valor === 1 ? um : varios);
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

function Indicador({ rotulo, valor, base, icone: Icone, tom, abrir, escala }) {
  const Tag = abrir ? 'button' : 'div';
  return (
    <Tag className={'cs-card cs-medida cs-tom-' + tom} onClick={abrir} type={abrir ? 'button' : undefined}>
      <span className="cs-flex">
        <span className="cs-marca"><Icone size={16} aria-hidden="true"/></span>
        <span>{rotulo}</span>
        {abrir && <ChevronRight size={15} aria-hidden="true"/>}
      </span>
      <strong>{valor}{escala && valor !== '—' && <small> {escala}</small>}</strong>
      <small>{base}</small>
    </Tag>
  );
}

function Medidas({ indicadores, ir }) {
  const { resumo: r, etapas: e } = indicadores;
  const abrir = id => ir && (() => ir(id));
  return (
    <div className="cs-medidas">
      <Indicador rotulo="Etapas validadas" valor={e.total ? e.concluidas + ' de ' + e.total : '—'}
        base={e.total ? n(e.progresso) + '% de progresso informado' : 'Plano de trabalho a definir'}
        icone={ListChecks} tom="indigo" abrir={abrir('etapas')}/>
      <Indicador rotulo="Nota da equipe" valor={n(r.media)} escala="/ 100"
        base={r.completos + ' de ' + r.total + ' com nota completa'} icone={UsersRound} tom="verde"
        abrir={abrir('desenvolvimento')}/>
      <Indicador rotulo="Comprometimento" valor={n(r.comprometimento)} escala="/ 100"
        base={plural(r.comprometimentoAvaliados ?? indicadores.pessoas.filter(p => p.comprometimento != null).length, 'pessoa avaliada', 'pessoas avaliadas')}
        icone={Star} tom="ouro" abrir={abrir('desenvolvimento')}/>
      <Indicador rotulo="Respostas no prazo" valor={percentual(r.taxaNoPrazo)}
        base={r.respondidas ? r.noPrazo + ' de ' + (r.noPrazo + r.foraPrazo) + ' respostas' : 'Nenhuma resposta registrada'}
        icone={Clock3} tom="azul" abrir={abrir('ferramentas')}/>
    </div>
  );
}

// Nada de linhas contínuas em meses sem medição. O eixo vertical vai sempre de 0 a 100.
function Serie({ indicadores, reuniao = false }) {
  const { mensal, resumo: r } = indicadores;
  const [periodo, escolher] = useState(6);
  const [selecionado, mudar] = useState(null);
  const referencia = hoje().slice(0, 7);
  const inicio = new Date(referencia + '-01T12:00:00Z');
  inicio.setUTCMonth(inicio.getUTCMonth() - periodo + 1);
  const amostra = Array.from({ length: periodo }, (_, i) => {
    const d = new Date(inicio);
    d.setUTCMonth(d.getUTCMonth() + i);
    const chave = d.toISOString().slice(0, 7);
    return mensal.find(m => m.mes === chave) || { mes: chave, nota: null, completos: 0, parciais: 0 };
  });
  const emFoco = amostra.find(m => m.mes === selecionado) ||
    amostra.filter(m => m.completos || m.parciais).at(-1) || amostra.at(-1);
  const Icone = r.evolucao > 0 ? TrendingUp : r.evolucao < 0 ? TrendingDown : Minus;
  const algum = amostra.some(m => m.completos || m.parciais);
  return (
    <section className="cs-card cs-serie">
      <header className="cs-titulo">
        <div><span className="cs-kicker">Desenvolvimento</span><h2>Evolução da equipe</h2></div>
        <div role="group" aria-label="Meses do gráfico" className="cs-periodo">
          {[6, 12].map(p => <button type="button" key={p} aria-pressed={p === periodo}
            onClick={() => { escolher(p); mudar(null); }}>{p} meses</button>)}
        </div>
      </header>
      {r.evolucao != null && (
        <div className="cs-delta">
          <span className={r.evolucao < 0 ? 'cs-queda' : ''}><Icone size={16}/>{pts(r.evolucao)}</span>
          <small>De {n(r.inicialComparavel)} para {n(r.atualComparavel)} · {plural(r.comparaveis, 'pessoa comparável', 'pessoas comparáveis')} desde a avaliação inicial</small>
        </div>
      )}
      {algum ? <>
        <div className={'cs-grafico' + (periodo === 12 ? ' cs-ano' : '')} role="group" aria-label="Notas completas por mês, de zero a cem">
          <div className="cs-eixo" aria-hidden="true">{[100, 75, 50, 25, 0].map(v => <span key={v}>{v}</span>)}</div>
          <div className="cs-barras">
            {amostra.map(m => (
              <button type="button" key={m.mes} aria-pressed={emFoco.mes === m.mes}
                onClick={() => mudar(m.mes)}
                aria-label={mes(m.mes) + ' · ' + (m.nota == null ? 'sem média completa' : n(m.nota) + ' pontos, ' + plural(m.completos, 'pessoa', 'pessoas'))}>
                <span className="cs-haste" style={{ height: (m.nota ?? 0) + '%' }} data-vazio={m.nota == null}>
                  <b>{n(m.nota)}</b>
                </span>
                <span className="cs-legenda">{mes(m.mes).slice(0, 3)}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="cs-amostra" aria-live="polite">
          <strong>{mes(emFoco.mes)}</strong>
          <span>{emFoco.nota == null ? 'Sem nota completa' : n(emFoco.nota) + ' pontos · ' + plural(emFoco.completos, 'avaliação completa', 'avaliações completas')}</span>
          {emFoco.parciais > 0 && <span>{plural(emFoco.parciais, 'parcial', 'parciais')} fora da média</span>}
        </div>
      </> : (
        <div className="cs-vazio">
          <ChartColumnIncreasing size={28}/>
          <strong>Ainda não há notas neste período.</strong>
          <p>Registre uma avaliação na ficha da pessoa para acompanhar a evolução.</p>
        </div>
      )}
      {!reuniao && <details className="cs-explicar">
        <summary>Como ler as notas</summary>
        <p>As barras usam a última avaliação de cada pessoa no mês, com todos os critérios de peso positivo. O número de participantes pode variar. O destaque compara a primeira e a última avaliação de cada pessoa quando ambas são completas e os pesos coincidem.</p>
        <p>Hoje há {plural(r.parciais, 'avaliação parcial', 'avaliações parciais')} e {plural(r.total - r.avaliados, 'pessoa sem nota', 'pessoas sem nota')}. Uma nota zero registrada entra no cálculo.</p>
      </details>}
    </section>
  );
}

function Entregas({ indicadores, ir }) {
  const { resumo: r, ferramentas } = indicadores;
  const numeros = [
    ['Respondidas', r.respondidas, 'verde'], [r.encerrado ? 'Sem resposta' : 'Pendentes no prazo', Math.max(0, r.pendentes - r.atrasadas), 'azul'],
    ['Respostas em atraso', r.atrasadas, 'ouro'],
  ];
  return (
    <section className="cs-card cs-entregas">
      <header className="cs-titulo">
        <div><span className="cs-kicker">Ferramentas</span><h2>Respostas e devolutivas</h2></div>
        {ir && <button type="button" className="cs-link" onClick={() => ir('ferramentas')}>Ver todas <ArrowRight size={15}/></button>}
      </header>
      {ferramentas.length ? <>
        <div className="cs-distribuicao" aria-hidden="true">
          {numeros.map(([rotulo, valor, cor]) => valor > 0 && <i key={rotulo} className={'cs-tom-' + cor} style={{ flex: valor }}/>)}
        </div>
        <dl>{numeros.map(([titulo, valor, cor]) => (
          <div key={titulo} className={'cs-tom-' + cor}><dt><i/>{titulo}</dt><dd>{valor}</dd></div>
        ))}</dl>
        <div className="cs-tempos">
          <div><span>Resposta da equipe</span><strong>{formatarHoras(r.mediaResposta)}</strong></div>
          <div><span>Retorno do consultor</span><strong>{formatarHoras(r.mediaRetorno)}</strong></div>
        </div>
        <p className="cs-muted">Média em horas úteis · {plural(r.retornosAtrasados, 'devolutiva atrasada', 'devolutivas atrasadas')}</p>
      </> : <div className="cs-vazio">
        <MessagesSquare size={28}/><strong>Nenhuma ferramenta aplicada.</strong>
        <p>Defina a atividade, a pessoa e os prazos para medir o tempo de resposta.</p>
      </div>}
    </section>
  );
}

function Alertas({ lista, ir }) {
  const [todos, abrir] = useState(false);
  const pendencias = lista.filter(a => a.tipo !== 'destaque');
  const destaques = lista.filter(a => a.tipo === 'destaque');
  const linhas = [...pendencias, ...destaques];
  return (
    <section className="cs-card cs-alertas">
      <header className="cs-titulo">
        <div>
          <span className="cs-kicker">Acompanhamento</span>
          <h2>Pontos de atenção da Direção</h2>
        </div>
        {linhas.length > 4 && <button type="button" className="cs-link" aria-expanded={todos}
          onClick={() => abrir(!todos)}>{todos ? 'Mostrar menos' : 'Ver todos (' + linhas.length + ')'}</button>}
      </header>
      {!linhas.length && <p className="cs-muted">Nenhum alerta com os registros disponíveis.</p>}
      <ul>{linhas.slice(0, todos ? undefined : 4).map((a, i) => {
        const positivo = a.tipo === 'destaque';
        const Icone = positivo ? Medal : CircleAlert;
        return (
          <li key={i}>
            <button type="button" onClick={() => ir(a.aba, a.ferramentaId || a.etapaId || a.rhId || '')}>
              <span className={'cs-marca cs-tom-' + (positivo ? 'verde' : 'ouro')}><Icone size={17}/></span>
              <span><strong>{a.titulo}</strong><small>{a.texto}</small></span>
              <span className="cs-link">{a.acao} <ChevronRight size={16}/></span>
            </button>
          </li>
        );
      })}</ul>
    </section>
  );
}

function Servico({ indicadores, ir }) {
  const { etapas: e, resumo: r, servico, retorno } = indicadores;
  const linhas = [
    ['Consultoria', n(servico.nota), '/ 100', servico.nota == null ? 'Avaliar serviço' : n(servico.cobertura) + '% dos critérios', 'gestao', 'servico'],
    ['Etapas', n(e.mediaQualidade), '/ 10', e.total ? e.avaliadas + ' de ' + e.total + ' avaliadas' : 'Sem etapas', 'etapas'],
    ['Ferramentas', n(r.qualidade), '/ 100', plural(r.qualidadeAvaliadas ?? r.devolvidas, 'nota registrada', 'notas registradas'), 'ferramentas'],
    ['Retorno financeiro', percentual(retorno.roi), '', retorno.investimento == null ? 'Registrar investimento' : 'Investimento de ' + moeda(retorno.investimento), 'gestao', 'retorno'],
  ];
  return (
    <section className="cs-card cs-servico">
      <header className="cs-titulo">
        <div><span className="cs-kicker">Avaliação da gestão</span><h2>Qualidade e retorno</h2></div>
        <FileCheck2 size={23}/>
      </header>
      {linhas.map(([titulo, valor, escala, detalhe, destino, id]) =>
        <button type="button" key={titulo} onClick={() => ir(destino, id)}>
          <span>{titulo}<small>{detalhe}</small></span><strong>{valor} {valor !== '—' && <small>{escala}</small>}</strong>
          <ChevronRight size={15}/>
        </button>
      )}
      <p className="cs-muted">A avaliação do serviço fica separada da nota das pessoas.</p>
    </section>
  );
}

function Proximas({ item, editar, ir, ocupado }) {
  const { proxima, validar, atrasadas, bloqueadas, encerrado } = resumoProcesso(item, hoje());
  if (encerrado) return <p className="cs-aviso">Consultoria encerrada. O histórico continua disponível.</p>;
  if (!item.etapas.length) {
    return (
      <section className="cs-card cs-preparar">
        <span className="cs-marca cs-tom-indigo"><ListChecks size={21}/></span>
        <div><h2>Defina as etapas do trabalho</h2>
          <p>{editar ? 'Comece com o modelo de liderança de dez etapas ou monte o seu plano. Revise as datas e os responsáveis antes de salvar.' :
            'O cronograma aparecerá aqui quando as etapas forem cadastradas.'}</p></div>
        {editar && <button className="cs-btn cs-primary" type="button" onClick={() => editar(true)} disabled={ocupado}>Montar plano <ArrowRight size={15}/></button>}
      </section>
    );
  }
  const relevantes = [atrasadas, validar, bloqueadas, proxima ? [proxima] : []];
  const etapa = relevantes.find(xs => xs.length)?.[0];
  if (!etapa) return null;
  return (
    <button type="button" className="cs-card cs-proxima" onClick={() => ir('etapas', etapa.id)} disabled={ocupado}>
      <CalendarDays size={19} aria-hidden="true"/>
      <span><b>{atrasadas.length ? 'Prazo vencido' : validar.length ? 'Aguardando validação' : bloqueadas.length ? 'Etapa bloqueada' : 'Próxima etapa'}</b>
        {' · '}{etapa.titulo}{etapa.prazo && ' · ' + data(etapa.prazo)}
      </span>
      <span className="cs-link">Ver etapa <ArrowRight size={15}/></span>
    </button>
  );
}

export function ReuniaoConsultoria({ fechar, indicadores, item }) {
  const ref = useRef(null);
  useEffect(() => {
    const modal = ref.current;
    modal.showModal();
    return () => modal.close();
  }, []);
  return (
    <dialog ref={ref} className="cs-reuniao" aria-label="Visão para reunião"
      onCancel={e => { e.preventDefault(); fechar(); }}>
      <header className="cs-titulo">
        <div><span className="cs-kicker">Impresilk · Visão para reunião</span><h2>{item.titulo}</h2></div>
        <button type="button" className="cs-btn" onClick={fechar}><X size={17}/> Sair da reunião</button>
      </header>
      <Medidas indicadores={indicadores}/>
      <div className="cs-dupla">
        <Serie indicadores={indicadores} reuniao/>
        <Entregas indicadores={indicadores}/>
      </div>
      <p className="cs-muted">Dados agregados da consultoria em {data(hoje())}. Notas individuais, comentários e valores financeiros ficam fora desta visualização.</p>
    </dialog>
  );
}

export default function PainelConsultoria({ item, indicadores, permissoes, ir, editar, ocupado }) {
  if (!permissoes.gerir) {
    return (
      <>
        <div className="cs-card cs-flex">
          <button type="button" className="cs-btn" onClick={() => ir('desenvolvimento')}>
            <UsersRound size={16}/> {item.convidado ? 'Participantes autorizados' : 'Meu desenvolvimento'}
          </button>
          <button className="cs-btn cs-primary" type="button" onClick={() => ir('ferramentas')}>
            <CheckCheck size={16}/> Ferramentas ({indicadores.ferramentas.length})
          </button>
        </div>
        <ResumoProcesso item={item} ir={ir}/>
      </>
    );
  }
  const r = indicadores.resumo;
  return (
    <div className="cs-painel">
      {permissoes.usoPercentual >= 80 &&
        <p className="cs-aviso" role="status">A ficha já ocupa {n(permissoes.usoPercentual)}% da capacidade. Planeje a próxima fase em outra ficha e preserve o histórico atual.</p>}
      <Proximas item={item} editar={editar} ir={ir} ocupado={ocupado}/>
      <Medidas indicadores={indicadores} ir={ir}/>
      <div className="cs-dupla">
        <Serie indicadores={indicadores}/>
        <Entregas indicadores={indicadores} ir={ir}/>
      </div>
      <div className="cs-dupla">
        <Alertas lista={indicadores.alertas} ir={ir}/>
        <Servico indicadores={indicadores} ir={ir}/>
      </div>
      <details className="cs-card cs-historico">
        <summary>Implantação e cronograma{r.acoes > 0 && ' · ' + r.implantadas + ' de ' + r.acoes + (r.acoes === 1 ? ' ação implantada' : ' ações implantadas')}</summary>
        <ResumoProcesso item={item} ir={ir}/>
      </details>
    </div>
  );
}
