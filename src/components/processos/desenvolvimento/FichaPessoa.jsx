import { Fragment, useEffect, useRef, useState } from 'react';
import {
  ArrowDownRight, ArrowLeft, ArrowRight, ArrowUpRight, CalendarDays, Check, ChevronDown,
  ClipboardPlus, Download, FolderOpen, History, LockKeyhole, Minus, Pencil, Plus, Target, ZoomIn, X,
} from 'lucide-react';
import { CRITERIOS, PESOS_PADRAO } from '../../../../supabase/functions/_shared/consultoria-desenvolvimento.mjs';
import { Campo, Formulario } from './Ferramentas.jsx';
import { avaliacoesComparaveis, classificar, formatarHoras } from '../../../lib/calc/consultoria-indicadores.js';

const criterios = Object.entries(CRITERIOS);
const meses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const situacoes = { planejado: 'Planejado', andamento: 'Em andamento', concluido: 'Concluído' };
const periodos = { mes: 'Mês', semestre: 'Semestre', ano: 'Ano' };
const fuso = 'America/Sao_Paulo';
const diaAtual = () => new Date().toLocaleDateString('sv-SE', { timeZone: fuso });
const data = (s) => s ? s.slice(0, 10).split('-').reverse().join('/') : 'Sem data';
const quando = (s) => s ? new Date(s).toLocaleString('pt-BR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: fuso,
}) : 'Sem data';
export const temNota = Number.isFinite;
export const nota = (n) => temNota(n) ? n.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '—';

function Foto({ nome, foto, ampliar }) {
  const [falha, marcar] = useState(null);
  const visor = useRef(null);
  const iniciais = nome.trim().split(/\s+/).filter((_, i, nomes) => !i || i === nomes.length - 1)
    .map((s) => s[0]).join('').toLocaleUpperCase('pt-BR');
  const valida = foto && falha !== foto && /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(foto);
  const miniatura = (
    <span className="csp-foto" aria-hidden="true">
      {valida ? <img src={foto} loading="lazy" alt="" onError={() => marcar(foto)} /> : iniciais}
    </span>
  );
  if (!ampliar || !valida) return miniatura;
  return (
    <>
      <button type="button" className="csp-ampliar" aria-label={'Ampliar foto de ' + nome}
        title="Ampliar foto do RH" onClick={() => visor.current?.showModal()}>
        {miniatura}
        <ZoomIn size={19} aria-hidden="true" />
      </button>
      <dialog className="csp-retrato" ref={visor} aria-label={'Foto de ' + nome}>
        <div className="cs-flex">
          <strong>{nome}</strong>
          <button className="cs-btn" type="button" aria-label="Fechar foto" onClick={() => visor.current?.close()}>
            <X size={18} aria-hidden="true"/>
          </button>
        </div>
        <img src={foto} alt={'Retrato de ' + nome} />
      </dialog>
    </>
  );
}

export function Identidade({ p, gestor, ficha = false }) {
  const Nome = ficha ? 'h2' : 'strong';
  const Bloco = ficha ? 'div' : 'span';
  return (
    <Bloco className="csp-identidade">
      <Foto nome={p.nome} foto={gestor ? p.fotoDataUrl : null} ampliar={gestor && ficha} />
      <Bloco className="csp-papel">
        <Nome>{p.nome}</Nome>
        <span>{[p.cargo, p.area].filter(Boolean).join(' · ')}</span>
        {gestor && p.gestor && <span>Gestor · {p.gestor}</span>}
      </Bloco>
    </Bloco>
  );
}

export function Medida({ titulo, valor, percentual }) {
  return (
    <span className={'csp-medida' + (percentual ? ' csp-cobertura' : '')}>
      <span>{titulo}</span>
      <b>{nota(valor)}{percentual && temNota(valor) && '%'}</b>
      <span className="csp-trilho" aria-hidden="true">
        {temNota(valor) && <i style={{width: valor + '%'}} />}
      </span>
    </span>
  );
}

export function Evolucao({ p, compacto = false }) {
  const n = p.evolucao;
  if (!temNota(n)) {
    const texto = !temNota(p.nota) ? 'Sem dados' : p.avaliacoes.length < 2 ? '1ª avaliação' : 'Sem comparação';
    return compacto && !temNota(p.nota) ? null : <span className="csp-rotulo">{texto}</span>;
  }
  const Seta = n > 0 ? ArrowUpRight : n < 0 ? ArrowDownRight : Minus;
  return (
    <span className={'csp-delta ' + (n > 0 ? 'csp-gain' : n < 0 ? 'csp-loss' : '')}>
      <Seta size={compacto ? 15 : 20} aria-hidden="true" />
      <span>{n > 0 && '+'}{nota(n)} {Math.abs(n) === 1 ? 'pt' : 'pts'}</span>
    </span>
  );
}

function Resumo({ p }) {
  return (
    <dl className="csp-metricas">
      <div>
        <dt>Pontuação inicial</dt><dd>{nota(p.inicial)}</dd>
        <small>{data(p.avaliacoes[0]?.data)}{p.avaliacoes[0]?.cobertura < 100 && ' · parcial'}</small>
      </div>
      <div className="csp-atual">
        <dt>Pontuação atual</dt><dd>{nota(p.nota)}</dd>
        <small>
          {!temNota(p.nota) && p.avaliacoes.length ? 'Sem nota ponderada' :
            temNota(p.nota) && p.cobertura < 100 ? 'Resultado parcial' : p.classificacao}
        </small>
      </div>
      <div>
        <dt>Evolução</dt><dd><Evolucao p={p} /></dd>
        <small>{temNota(p.evolucao) ? 'Da primeira à última nota' : 'Exige duas avaliações completas com os mesmos pesos'}</small>
      </div>
      <div>
        <dt>Comprometimento</dt><dd>{nota(p.comprometimento)}</dd>
        <small>{classificar(p.comprometimento)}</small>
      </div>
      <div>
        <dt>Nível de entrega</dt><dd>{nota(p.notas.qualidade)}</dd>
        <small>{classificar(p.notas.qualidade)}</small>
      </div>
      <div>
        <dt>Cobertura</dt><dd>{p.avaliacoes.length ? nota(p.cobertura) + '%' : '—'}</dd>
        <small>Peso dos critérios avaliados</small>
      </div>
    </dl>
  );
}

const agrupar = (mes, periodo) => {
  if (periodo === 'ano') return mes.slice(0, 4);
  if (periodo === 'semestre') return mes.slice(0, 4) + (Number(mes.slice(5, 7)) <= 6 ? '-1' : '-2');
  return mes;
};
function rotulo(chave, periodo) {
  const [ano, n] = chave.split('-');
  if (periodo === 'mes') return meses[Number(n) - 1] + '/' + ano;
  return periodo === 'semestre' ? n + 'º semestre de ' + ano : ano;
}

// O eixo mantém dias e meses ausentes em branco. Para várias notas no mesmo dia,
// mostra a última e preserva todas as anteriores no histórico individual.
function serieDoPeriodo(p, periodo, chave) {
  if (periodo === 'mes') {
    const dias = new Map(p.avaliacoes.map((a) => [a.data, a]));
    const [ano, mes] = chave.split('-').map(Number);
    return Array.from({length: new Date(ano, mes, 0).getDate()}, (_, i) => {
      const dia = String(i + 1).padStart(2, '0');
      return { ...dias.get(chave + '-' + dia), rotulo: dia };
    });
  }
  const inicio = periodo === 'semestre' && chave.endsWith('-2') ? 6 : 0;
  const notas = new Map(p.mensal.map((m) => [m.mes, m]));
  return Array.from({length: periodo === 'ano' ? 12 : 6}, (_, i) => {
    const mes = inicio + i;
    return { ...notas.get(chave.slice(0, 4) + '-' + String(mes + 1).padStart(2, '0')), rotulo: meses[mes] };
  });
}

function HistoricoGrafico({ p }) {
  const [periodo, definir] = useState('semestre');
  const [referencia, marcar] = useState('');
  // Ao trocar a escala, continue no mesmo mês ou no último mês observado do intervalo.
  const mesesComNotas = p.mensal.map((m) => m.mes).reverse();
  const opcoes = [...new Set(mesesComNotas.map((m) => agrupar(m, periodo)))];
  const chave = mesesComNotas.includes(referencia) ? agrupar(referencia, periodo) : opcoes[0];
  const serie = chave ? serieDoPeriodo(p, periodo, chave) : [];
  const pontos = serie.map((a, i) => ({...a, x: (i + 0.5) * 100 / serie.length, y: 100 - a.nota, i}))
    .filter((a) => temNota(a.nota));
  return (
    <section className="cs-card csp-historico-grafico">
      <div className="csp-barra">
        <h3>Evolução da pontuação</h3>
        {!!opcoes.length && (
          <select aria-label="Período do gráfico" value={chave}
            onChange={(e) => marcar(mesesComNotas.find((m) => agrupar(m, periodo) === e.target.value))}>
            {opcoes.map((c) => <option value={c} key={c}>{rotulo(c, periodo)}</option>)}
          </select>
        )}
      </div>
      {!opcoes.length ? <p className="csp-vazio">A primeira avaliação inicia o gráfico.</p> : (
        <>
          <div className="csp-periodos" role="group" aria-label="Agrupar pontuação">
            {Object.entries(periodos).map(([id, titulo]) =>
              <button key={id} type="button" aria-pressed={periodo === id}
                onClick={() => definir(id)}>{titulo}</button>)}
          </div>
          {!pontos.length ? <p className="csp-vazio">Não há notas com peso neste período.</p> : <>
            <div className={'csp-plot csp-plot-' + periodo} role="img" aria-label={rotulo(chave, periodo) + '. ' +
              pontos.map((a) => a.rotulo + ', nota ' + nota(a.nota) + (a.cobertura < 100 ? ' parcial' : '')).join('. ')}>
              {[100, 75, 50, 25, 0].map((n) =>
                <span key={n} className="csp-guia" style={{top: (100 - n) + '%'}}><span>{n}</span></span>)}
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                {pontos.map((ponto, i) => {
                  const anterior = pontos[i - 1];
                  return anterior && ponto.i === anterior.i + 1 && avaliacoesComparaveis(anterior, ponto) && (
                    <line key={ponto.i} x1={anterior.x} y1={anterior.y} x2={ponto.x} y2={ponto.y}
                      vectorEffect="non-scaling-stroke" strokeWidth="2.25" stroke="currentColor" />
                  );
                })}
              </svg>
              {pontos.map((a) => {
                const estilo = { left: a.x + '%', top: a.y + '%' };
                return (
                  <Fragment key={a.i}>
                    <span className={'csp-ponto' + (a.cobertura < 100 ? ' csp-incompleta' : '')}
                      style={estilo} title={a.rotulo + ' · ' + nota(a.nota)} />
                    {periodo === 'semestre' && pontos.length > 1 && <strong style={estilo}>{nota(a.nota)}</strong>}
                    {pontos.length === 1 && <b style={estilo} className={a.x < 50 ? '' : 'csp-direita'}>{nota(a.nota)}</b>}
                  </Fragment>
                );
              })}
              <div className="csp-eixo">
                {serie.map((a, i) => (periodo !== 'mes' || [0, 7, 14, 21, serie.length - 1].includes(i)) &&
                  <span key={a.rotulo} style={{left: (i + 0.5) * 100 / serie.length + '%'}}>{a.rotulo}</span>)}
              </div>
            </div>
            <p className="cs-muted">Última nota por {periodo === 'mes' ? 'dia' : 'mês'}. Círculos vazados indicam cobertura parcial. A linha liga apenas notas completas e consecutivas com os mesmos pesos.</p>
            <details className="csp-dados-grafico">
              <summary>Ver valores do gráfico</summary>
              <ul>{pontos.map((a) => (
                <li key={a.i}><b>{periodo === 'mes' ? data(a.data) : rotulo(a.mes, 'mes')}</b>
                  <span>{nota(a.nota)} pts</span><span>Cobertura de {nota(a.cobertura)}%</span></li>
              ))}</ul>
            </details>
          </>}
        </>
      )}
    </section>
  );
}

function eixo(i, raio) {
  const angulo = (2 * Math.PI * i) / criterios.length;
  return [112 + raio * Math.sin(angulo), 112 - raio * Math.cos(angulo)];
}

function Competencias({ p }) {
  const ultima = p.avaliacoes.at(-1);
  const pesos = ultima?.pesos || {};
  const eixos = criterios.map(([k, titulo], i) => {
    const n = p.notas?.[k];
    return { k, titulo, n, fim: eixo(i, 88), letra: eixo(i, 102), ponto: temNota(n) ? eixo(i, 88 * n / 100) : null };
  });
  const completo = eixos.every((a) => a.ponto);
  return (
    <section className="cs-card csp-radar">
      <h3>Competências</h3>
      <p className="cs-muted">{ultima ? 'Avaliação de ' + data(ultima.data) + ' · escala de 0 a 100' : 'Aguardando a primeira avaliação.'}</p>
      <div className="csp-radar-grid">
        <svg viewBox="0 0 224 224" aria-hidden="true">
          {[88, 66, 44, 22].map((raio) => <polygon key={raio} className="csp-teia"
            points={eixos.map((_, i) => eixo(i, raio).join(',')).join(' ')} />)}
          {eixos.map((a) => <line key={a.k} x1={112} y1={112} x2={a.fim[0]} y2={a.fim[1]} className="csp-teia" />)}
          {completo && <polygon className="csp-poligono" points={eixos.map((a) => a.ponto.join(',')).join(' ')} />}
          {eixos.map(({k, ponto, letra}, i) => (
            <g key={k}>
              <text x={letra[0]} y={letra[1]} textAnchor="middle" dy=".34em">{i + 1}</text>
              {ponto && <>
                {!completo && <line x1={112} y1={112} x2={ponto[0]} y2={ponto[1]} stroke="currentColor" strokeWidth="2.5" />}
                <circle cx={ponto[0]} cy={ponto[1]} r="4" />
              </>}
            </g>
          ))}
        </svg>
        <ol>{eixos.map(({k, titulo, n}, i) => (
          <li key={k}><span aria-hidden="true">{i + 1}</span><span>{titulo}</span>
            <strong>{nota(n)}</strong>
          </li>
        ))}</ol>
      </div>
      <p className="cs-muted">{completo ? 'Cada eixo mostra a nota do critério, sem aplicar o peso.' : 'O traço indica um critério sem nota. Só os critérios avaliados entram no cálculo.'}</p>
      {ultima && (
        <details className="csp-dados-grafico">
          <summary>Como a nota foi calculada</summary>
          <p className="cs-muted">A soma das notas multiplicadas pelos pesos é dividida pela soma dos pesos avaliados.</p>
          <p className="cs-muted">O nível de entrega vem da qualidade das entregas na última avaliação. O comprometimento é avaliado separadamente. Uma nota parcial fica sem classificação geral.</p>
          <p className="cs-muted">As faixas começam em 90 para excelência, 80 para alto desempenho, 70 para desenvolvimento e 50 para acompanhamento. Abaixo de 50, recomenda-se um plano de ação.</p>
          <ul>{criterios.map(([k, titulo]) => (
            <li key={k}>{titulo}<span>{temNota(pesos[k]) ? nota(pesos[k]) + '%' : 'Peso indisponível'}</span></li>
          ))}</ul>
        </details>
      )}
    </section>
  );
}
const textos = (form, campos) => Object.fromEntries(campos.map((campo) => [campo, (form.get(campo) || '').trim()]));

function novaAvaliacao(form, rhId) {
  const dados = textos(form, ['data', 'etapaId', 'evidencia', 'feedback', 'fortes', 'melhorar']);
  const notas = {};
  for (const [k, titulo] of criterios) {
    const valor = form.get(k).trim();
    if (valor && (!/^\d{1,3}([.,]\d{1,2})?$/.test(valor) || Number(valor.replace(',', '.')) > 100))
      return 'Confira a nota em ' + titulo + '. Use um número de 0 a 100 com até duas casas decimais.';
    notas[k] = valor ? Number(valor.replace(',', '.')) : null;
  }
  if (!Object.values(notas).some(temNota)) return 'Preencha pelo menos um critério.';
  if (!dados.evidencia) return 'Registre uma evidência da avaliação.';
  return { ...dados, notas, rhId };
}

function Avaliar({ item, pessoa, permissoes, ...resto }) {
  const gestor = permissoes.gerir;
  const pesos = gestor ? (item.desenvolvimento?.pesos || PESOS_PADRAO) : null;
  return (
    <Formulario {...resto} item={item} titulo={'Avaliar ' + pessoa.nome} botao="Salvar avaliação"
      operacao="avaliacao" montar={(form) => novaAvaliacao(form, pessoa.rhId)}>
      <div className="csp-dupla">
        <Campo nome="Data da avaliação">
          <input type="date" name="data" max={diaAtual()} defaultValue={diaAtual()} required />
        </Campo>
        <Campo nome="Etapa da consultoria">
          <select name="etapaId" defaultValue="">
            <option value="">Avaliação geral</option>
            {item.etapas.map((e) => <option key={e.id} value={e.id}>{e.titulo}</option>)}
          </select>
        </Campo>
      </div>
      <fieldset className="csp-notas">
        <legend>Notas de 0 a 100</legend>
        <p className="cs-muted">Avalie pelo menos um critério. Deixe em branco o que não observou. Zero conta como nota.</p>
        <div>{criterios.map(([k, titulo]) => (
          <label key={k}>
            <span>{titulo}{pesos && <small>Peso de {nota(pesos[k])}%</small>}</span>
            <input name={k} type="text" inputMode="decimal" maxLength={6} aria-label={titulo} placeholder="—" />
          </label>
        ))}</div>
      </fieldset>
      <Campo nome="Evidência da avaliação (obrigatória)">
        <textarea name="evidencia" rows={2} required maxLength={2000} placeholder="Qual entrega ou comportamento sustenta as notas?" />
      </Campo>
      <div className="csp-dupla">
        <Campo nome="Pontos fortes"><textarea name="fortes" rows={2} maxLength={1000} /></Campo>
        <Campo nome="Pontos a desenvolver"><textarea name="melhorar" rows={2} maxLength={1000} /></Campo>
      </div>
      <Campo nome={gestor ? 'Feedback da gestão (privado)' : 'Feedback para a pessoa'}>
        <textarea name="feedback" rows={2} maxLength={2000} />
      </Campo>
      <p className="cs-muted csp-acesso">
        <LockKeyhole size={15} aria-hidden="true" />
        {gestor ? 'Só a gestão vê o feedback privado. A pessoa pode consultar as notas, evidências e pontos de desenvolvimento.'
          : 'A pessoa e a gestão podem consultar as notas, evidências e o feedback desta avaliação.'}
      </p>
    </Formulario>
  );
}

function EditarPlano({ pessoa, plano, ...resto }) {
  const [situacao, definir] = useState(plano?.situacao || 'planejado');
  function montar(form) {
    const campos = textos(form, ['meta', 'acao', 'responsavel', 'prazo', 'situacao', 'evidencia']);
    if (!campos.meta || !campos.acao || !campos.responsavel) return 'Informe a meta, a ação e o responsável.';
    if (campos.situacao === 'concluido' && !campos.evidencia) return 'Inclua a evidência da conclusão.';
    return { ...campos, rhId: pessoa.rhId, pdiId: plano?.pdiId || '' };
  }
  return (
    <Formulario {...resto} titulo={(plano ? 'Atualizar PDI de ' : 'Criar PDI de ') + pessoa.nome}
      botao={plano ? 'Salvar revisão' : 'Salvar PDI'} operacao="pdi" montar={montar}>
      <Campo nome="Meta">
        <input name="meta" defaultValue={plano?.meta} required maxLength={500} placeholder="Qual resultado a pessoa quer alcançar?" />
      </Campo>
      <Campo nome="Ação combinada">
        <textarea name="acao" defaultValue={plano?.acao} required rows={2} maxLength={1000} placeholder="O que será feito para chegar à meta?" />
      </Campo>
      <div className="csp-tripla">
        <Campo nome="Responsável">
          <input name="responsavel" defaultValue={plano?.responsavel || pessoa.nome} required maxLength={180} />
        </Campo>
        <Campo nome="Prazo"><input type="date" name="prazo" defaultValue={plano?.prazo} required /></Campo>
        <Campo nome="Progresso">
          <select name="situacao" value={situacao} onChange={(e) => definir(e.target.value)}>
            {Object.entries(situacoes).map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
          </select>
        </Campo>
      </div>
      <Campo nome={situacao === 'concluido' ? 'Evidência da conclusão (obrigatória)' : 'Evidência de progresso'}>
        <textarea name="evidencia" defaultValue={plano?.evidencia} rows={2} required={situacao === 'concluido'} maxLength={2000} />
      </Campo>
      <p className="cs-muted">A pessoa acompanha o plano e as revisões na própria ficha.</p>
    </Formulario>
  );
}

function Revisao({ plano, anterior }) {
  return (
    <div className="csp-revisao">
      {anterior && <b>{plano.meta} · {situacoes[plano.situacao]}</b>}
      <p>{plano.acao}</p>
      <div className="csp-meta">
        <span>{plano.responsavel}</span>
        <span><CalendarDays size={14} aria-hidden="true" />Até {data(plano.prazo)}</span>
      </div>
      {plano.evidencia && <p className="csp-prova">{plano.evidencia}</p>}
      <small className="cs-muted">{plano.autor} · {quando(plano.em)}</small>
    </div>
  );
}

function Planos({ p, editar, bloqueado, abrir }) {
  const hoje = diaAtual();
  return (
    <section className="cs-card csp-planos">
      <div className="csp-barra">
        <h3>Plano de desenvolvimento individual</h3>
        {editar && <button type="button" className="cs-btn" disabled={bloqueado} onClick={() => abrir(null)}>
          <Plus size={16} aria-hidden="true" />Novo PDI
        </button>}
      </div>
      {!p.pdis.length && <p className="cs-muted">Nenhuma meta registrada para esta pessoa.</p>}
      {p.pdis.map((plano) => {
        const concluido = plano.situacao === 'concluido';
        const atrasado = !concluido && plano.prazo < hoje;
        const anteriores = plano.revisoes.filter((r) => r.id !== plano.id).reverse();
        return (
          <article key={plano.pdiId} className="csp-plano">
            <div className="csp-barra">
              <h4><Target size={18} aria-hidden="true" />{plano.meta}</h4>
              <span className={'csp-tag' + (concluido ? ' csp-gain' : atrasado ? ' csp-loss' : '')}>
                {concluido && <Check size={15} aria-hidden="true" />}{situacoes[plano.situacao]}{atrasado && ' · prazo vencido'}
              </span>
            </div>
            <Revisao plano={plano} />
            <div className="csp-barra">
              {!!anteriores.length && (
                <details>
                  <summary>Revisões anteriores ({anteriores.length})</summary>
                  {anteriores.map((r) => <Revisao key={r.id} plano={r} anterior />)}
                </details>
              )}
              {editar && <button type="button" className="cs-btn" disabled={bloqueado} onClick={() => abrir(plano)}>
                <Pencil size={14} aria-hidden="true" />Atualizar PDI
              </button>}
            </div>
          </article>
        );
      })}
    </section>
  );
}

function Historico({ p, etapas, gestor }) {
  return (
    <section className="cs-card csp-historico">
      <h3>Histórico de avaliações <span>{p.avaliacoes.length}</span></h3>
      {!p.avaliacoes.length && <p className="cs-muted">Nenhuma avaliação registrada.</p>}
      {[...p.avaliacoes].reverse().map((a) => {
        const consultor = a.origem === 'consultor';
        const etapa = etapas.find((e) => e.id === a.etapaId);
        return (
          <details key={a.id}>
            <summary>
              <span><b>{data(a.data)}</b><small>{consultor ? 'Consultoria' : 'Gestão'} · {a.autor}</small>
                {a.etapaId && <small>{etapa?.titulo || 'Etapa anterior'}</small>}</span>
              <span><b>{nota(a.nota)}{temNota(a.nota) && ' pts'}</b><small>Cobertura de {nota(a.cobertura)}%</small></span>
              <ChevronDown size={17} aria-hidden="true" />
            </summary>
            <div className="csp-registro">
              <div className="csp-retorno">
                {a.evidencia && <p><b>Evidência</b>{a.evidencia}</p>}
                {a.fortes && <p><b>Pontos fortes</b>{a.fortes}</p>}
                {a.melhorar && <p><b>Pontos a desenvolver</b>{a.melhorar}</p>}
                {(gestor || consultor) && a.feedback &&
                  <p><b>{consultor ? 'Feedback da consultoria' : 'Feedback da gestão · privado'}</b>{a.feedback}</p>}
                <small className="cs-muted"><History size={14} aria-hidden="true" />Registro de {quando(a.em)}</small>
              </div>
              <table>
                <thead><tr><th scope="col">Critério</th><th scope="col">Peso</th><th scope="col">Nota</th></tr></thead>
                <tbody>{criterios.map(([k, titulo]) => (
                  <tr key={k}><th scope="row">{titulo}</th><td>{nota(a.pesos[k])}%</td><td>{nota(a.notas[k])}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </details>
        );
      })}
    </section>
  );
}

function Compromissos({ p, ir }) {
  return (
    <section className="cs-card csp-compromissos">
      <h3>Compromissos e ferramentas</h3>
      {!p.ferramentas.length ? <p className="cs-muted">Nenhuma ferramenta atribuída.</p> : (
        <>
          <dl>
            <div><dt>Respondidas</dt><dd>{p.respondidas} de {p.ferramentas.length}</dd></div>
            <div><dt>Respostas no prazo</dt><dd>{temNota(p.taxaNoPrazo) ? nota(p.taxaNoPrazo) + '%' : '—'}</dd></div>
            <div><dt>Resposta média</dt><dd>{formatarHoras(p.mediaResposta)}</dd></div>
            <div><dt>Devolutiva média</dt><dd>{formatarHoras(p.mediaRetorno)}</dd></div>
          </dl>
          <p className="cs-muted">Médias em horas úteis. Os prazos ficam separados da nota de comprometimento.
            {temNota(p.qualidade) && <> Qualidade média de {nota(p.qualidade)} em {p.qualidadeAvaliadas} {p.qualidadeAvaliadas === 1 ? 'ferramenta avaliada' : 'ferramentas avaliadas'}.</>}
          </p>
          {p.ferramentas.map((f) => (
            <button key={f.id} type="button" onClick={() => ir('ferramentas', f.id)}>
              <span>
                <b>{f.titulo}</b>
                <small>{f.devolutivaEm ? 'Devolutiva em ' + quando(f.devolutivaEm) :
                  f.respostaEm ? 'Devolutiva até ' + quando(f.limiteRetorno) : 'Resposta até ' + quando(f.prazoEm)}</small>
              </span>
              <span className={f.atrasada || f.retornoAtrasado ? 'csp-alerta' : ''}>{f.status}</span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          ))}
        </>
      )}
    </section>
  );
}

export default function FichaPessoa({ item, pessoa: p, permissoes, executar, ocupado, ir, relatorio, voltar }) {
  const [editor, editar] = useState(null);
  const [aviso, informar] = useState('');
  const titulo = useRef(null);
  const origem = useRef(null);
  const gestao = permissoes.gerir;
  const propria = permissoes.meuRhId === p.rhId && permissoes.responder;
  const podeAvaliar = permissoes.avaliar && item.situacao !== 'cancelada';
  const bloqueado = ocupado || !!editor;
  const pasta = gestao && item.desenvolvimento?.pastas?.find((v) => v.tipo === 'pessoa' && v.refId === p.rhId);
  const drive = pasta && /^https:\/\/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/[A-Za-z0-9_-]+\/?(?:[?#].*)?$/.test(pasta.url);
  useEffect(() => { titulo.current?.focus(); }, [p.rhId]);
  if (!gestao && !permissoes.avaliar && !propria) return null;
  function abrir(operacao, plano) {
    origem.current = document.activeElement;
    informar('');
    editar({ operacao, plano });
  }
  function fechar(sucesso) {
    informar(!sucesso ? '' : editor.operacao === 'avaliacao' ? 'Avaliação salva no histórico.' : 'Plano de desenvolvimento salvo.');
    editar(null);
    requestAnimationFrame(() => origem.current?.focus());
  }
  const form = { item, pessoa: p, executar, ocupado, fechar };
  return (
    <article className="csp-ficha">
      <section className="cs-card csp-perfil" ref={titulo} tabIndex={-1} aria-label={'Ficha de ' + p.nome}>
        {voltar && <button className="csp-voltar" type="button" disabled={ocupado}
          onClick={voltar}>
          <ArrowLeft size={16} aria-hidden="true" />Voltar aos participantes
        </button>}
        <div className="csp-barra">
          <Identidade p={p} gestor={gestao} ficha />
          <div className="csp-acoes">
            {drive && <a className="cs-btn" href={pasta.url} target="_blank" rel="noopener noreferrer">
              <FolderOpen size={16} aria-hidden="true" />Pasta no Drive
            </a>}
            {relatorio && <button type="button" className="cs-btn" disabled={ocupado} onClick={() => relatorio('individual', p.rhId)}>
              <Download size={16} aria-hidden="true" />PDF individual
            </button>}
            {podeAvaliar && <button type="button" className="cs-btn cs-primary" disabled={bloqueado}
              onClick={() => abrir('avaliacao')}>
              <ClipboardPlus size={16} aria-hidden="true" />Nova avaliação
            </button>}
          </div>
        </div>
        <Resumo p={p} />
        {aviso && <p role="status" className="csp-sucesso">{aviso}</p>}
      </section>
      {editor && podeAvaliar && (
        <div className="csp-edicao">
          {editor.operacao === 'avaliacao'
            ? <Avaliar {...form} permissoes={permissoes} />
            : gestao && <EditarPlano {...form} plano={editor.plano} />}
        </div>
      )}
      <div className="csp-graficos">
        <HistoricoGrafico p={p} />
        <Competencias p={p} />
      </div>
      <div className="csp-corpo">
        <Historico p={p} etapas={item.etapas} gestor={gestao} />
        {(gestao || propria) && <Planos p={p} editar={gestao && podeAvaliar} bloqueado={bloqueado}
          abrir={(plano) => abrir('pdi', plano)} />}
      </div>
      <Compromissos p={p} ir={ir} />
    </article>
  );
}
