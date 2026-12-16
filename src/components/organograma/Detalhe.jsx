import { ResultadoPessoa, TotalSetor } from './IndicadoresCartoes.jsx';
import RemoverPessoa from './RemoverPessoa.jsx';
import { DadosRH, gestor } from './FichaSetor.jsx';
import { origem } from './cadastro.mjs';
import { rotuloEquipe } from './equipes-setor.mjs';
import { idsLideres } from './organograma-lideranca.mjs';
import { chefias, equipePorChefia, funcaoChefia } from './chefia.mjs';
import { Crown, Network, Star } from 'lucide-react';
import { Fragment, useState } from 'react';
import { estadoPessoa } from './estrutura.mjs';
import { caminhoSetor } from './vinculos.mjs';
import './hierarquia-detalhe.css';
import {
  ChevronRight,
  Pencil,
  UserPlus,
  UsersRound,
  UserSearch,
  TriangleAlert,
  ExternalLink,
} from 'lucide-react';
import { cores, formatar, serieMetrica, normalizar } from './organograma-motor.mjs';
export const quando = (iso) =>
  iso && Number.isFinite(Date.parse(iso))
    ? new Date(iso).toLocaleString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Sem dado';
export function Farol({ cor, texto }) {
  return (
    <span className={'ov-tag ov-' + cor}>
      <i />
      {texto || cores[cor]}
    </span>
  );
}
export function Iniciais({ nome, foto }) {
  const [erro, invalidar] = useState('');
  if (
    foto &&
    foto !== erro &&
    foto.length <= 300000 &&
    /^data:image\/(jpeg|webp|png);base64,[a-zA-Z0-9+/]+={0,2}$/.test(foto)
  ) {
    return (
      <span className="ov-ava ov-face" aria-hidden="true">
        <img src={foto} alt="" decoding="async" draggable={false} onError={() => invalidar(foto)} />
      </span>
    );
  }
  return (
    <span className="ov-ava" aria-hidden="true">
      {nome
        .trim()
        .split(/\s+/)
        .filter((p, i) => !i || !/^(?:d[ao]s?|de|e)$/i.test(p))
        .slice(0, 2)
        .map((p) => p[0])
        .join('')
        .toUpperCase()}
    </span>
  );
}
export function quadroDoSetor(s) {
  return (
    s.alvo +
    (s.alvo === 1 ? ' prevista · ' : ' previstas · ') +
    s.efetivo +
    (s.efetivo === 1 ? ' preenchida · ' : ' preenchidas · ') +
    (s.efetivo > s.alvo ? s.efetivo - s.alvo + ' acima do previsto' : s.faltam + ' a preencher')
  );
}

export function Lideranca({ s, compacta = false }) {
  const lideres = chefias(s);
  if (!lideres.length) return null;
  const grupos = ['CEO', 'Gerente', 'Líder']
    .map((funcao) => ({
      funcao,
      pessoas: lideres.filter((p) => funcaoChefia(s, p) === funcao),
    }))
    .filter((g) => g.pessoas.length);
  return (
    <span
      className={'ov-lideranca' + (compacta ? ' ov-lider-compacta' : '')}
      data-area={s.area}
      data-mista={grupos.length > 1}
    >
      {grupos.map(({ funcao, pessoas }) => {
        const Icone = funcao === 'Líder' ? Star : Crown;
        return (
          <span key={funcao} className="ov-nivel" data-gerente={funcao === 'Gerente'}>
            <span className="ov-lider-fotos">
              {(compacta ? pessoas.slice(0, 5) : pessoas).map((p) => (
                <Iniciais key={p.id} nome={p.nome} foto={p.foto} />
              ))}
            </span>
            <span className="ov-lider-nomes">
              <small>
                <Icone aria-hidden="true" />
                {pessoas.length === 1
                  ? s.id === 'diretoria' && pessoas[0].cargo === 'Diretor'
                    ? 'Diretor'
                    : funcao
                  : pessoas.length +
                    (funcao === 'Gerente' ? ' gerentes' : funcao === 'CEO' ? ' CEOs' : ' líderes')}
              </small>
              <strong title={pessoas.map((p) => p.nome).join(', ')}>
                {pessoas.map((p) => p.nome + (p.ausente ? ' (ausente)' : '')).join(' · ')}
              </strong>
            </span>
          </span>
        );
      })}
    </span>
  );
}

function Tendencia({ s, m, dia }) {
  const [n, setN] = useState(7);
  const serie = serieMetrica(s.historico, m.id, dia, n),
    reais = serie.filter((pt) => Number.isFinite(pt.valor));
  const max = Math.max(1, ...reais.map((pt) => pt.valor)),
    delta = reais.length >= 2 ? reais.at(-1).valor - reais[0].valor : null;
  const dataCurta = (pt) => pt.dia.split('-').reverse().slice(0, 2).join('/');
  const legenda = (v) => formatar(v, m.unidade);
  return (
    <section className="ov-trend">
      <div className="ov-spread">
        <b>Tendência</b>
        <div className="ov-seg">
          {[7, 30].map((i) => (
            <button type="button" key={i} aria-pressed={i === n} onClick={() => setN(i)}>
              {i} dias
            </button>
          ))}
        </div>
      </div>
      {reais.length >= 2 ? (
        <>
          <div className="ov-chart">
            {serie.map((pt) => (
              <span key={pt.dia} title={pt.dia + ' · ' + legenda(pt.valor)}>
                {Number.isFinite(pt.valor) && (
                  <i style={{ height: Math.max(2, (100 * pt.valor) / max) + '%' }} />
                )}
              </span>
            ))}
          </div>
          <div className="ov-spread">
            <small>
              {reais.length} de {n} dias com registro
            </small>
            <small>
              Variação de {dataCurta(reais[0])} a {dataCurta(reais.at(-1))} · {delta > 0 ? '+' : ''}
              {m.unidade === '%' ? formatar(delta) + ' p.p.' : legenda(delta)}
            </small>
          </div>
          <details>
            <summary>Ver valores diários</summary>
            {serie.map((pt) => (
              <div className="ov-spread" key={pt.dia}>
                {pt.dia.split('-').reverse().join('/')}
                <b>{legenda(pt.valor)}</b>
              </div>
            ))}
          </details>
        </>
      ) : (
        <p>
          Sem histórico suficiente. Há {reais.length} de {n} dias com dados válidos.
        </p>
      )}
    </section>
  );
}
function Itens({ m }) {
  const [q, setQ] = useState(''),
    [n, setN] = useState(8),
    [selecionado, selecionar] = useState(null);
  const linhas = m.itens.filter((i) =>
    normalizar([i.id, i.titulo, i.detalhe].join(' ')).includes(normalizar(q))
  );
  if (!m.itens.length)
    return (
      <p>{m.valor === 0 ? 'Nenhum item nesta medição.' : 'Sem itens individuais disponíveis nesta fonte.'}</p>
    );
  return (
    <div className="ov-itens">
      <div className="ov-spread">
        <b>Itens de origem</b>
        <small>{linhas.length} identificados</small>
      </div>
      {m.itens.length > 6 && (
        <input
          type="search"
          aria-label="Localizar item"
          placeholder="Localizar pelo número ou detalhe"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      )}
      {linhas.slice(0, n).map((i, k) => (
        <div className="ov-item" key={i.id + ':' + k}>
          <button
            className="ov-row"
            aria-expanded={selecionado === i}
            onClick={() => selecionar(selecionado === i ? null : i)}
          >
            <span>
              <b>{i.titulo}</b>
              <small>{i.detalhe}</small>
            </span>
            <ChevronRight />
          </button>
          {selecionado === i && (
            <div className="ov-box">
              <b>{m.nome}</b>
              <p>
                Referência {i.id} · {i.detalhe}
              </p>
              {i.id && import.meta.env.MODE === 'privado' && (
                <div>
                  <a
                    href={'#' + new URLSearchParams({ ficha: i.id, indicador: m.id, origem: m.fonte })}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Abrir ficha no organograma <ExternalLink />
                  </a>
                </div>
              )}
              {['abertos', 'cargaComercial', 'orcVencidos'].includes(m.id) &&
              /^[a-z0-9_-]{1,72}$/i.test(i.id) ? (
                <a
                  href={import.meta.env.BASE_URL + 'comercial?orcamento=' + encodeURIComponent(i.id)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Ver orçamento no Comercial <ExternalLink />
                </a>
              ) : /^https:\/\/(?:www\.)?(?:impresilk\.com\.br|leogpereira-afk\.github\.io)\//.test(
                  i.url || ''
                ) || /^\/[a-z]/.test(i.url || '') ? (
                <a
                  href={i.url.startsWith('/') ? import.meta.env.BASE_URL + i.url.slice(1) : i.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Abrir na origem <ExternalLink size={14} />
                </a>
              ) : (
                <small>Sem endereço direto no sistema de origem.</small>
              )}
            </div>
          )}
        </div>
      ))}
      {linhas.length > n && (
        <button className="ov-btn" onClick={() => setN(n + 20)}>
          Mostrar mais itens
        </button>
      )}
    </div>
  );
}
function Medidas({ s, metricas, dia, fontes }) {
  const [indicador, selecionar] = useState(s.principal?.id);
  const m = metricas.find((i) => i.id === indicador) || metricas[0];
  if (!m) return <p>Sem dado operacional para este setor. Acompanhe as equipes vinculadas.</p>;
  const fonte = fontes.find((f) => f.id === m.fonte);
  return (
    <>
      <div className="ov-metrics">
        {metricas.map((i) => (
          <button key={i.id} aria-pressed={i === m} onClick={() => selecionar(i.id)}>
            <small>{i.nome}</small>
            <strong className={'ov-' + i.cor}>{formatar(i.valor, i.unidade)}</strong>
            {i.velha && <small>Dados desatualizados</small>}
          </button>
        ))}
      </div>
      <div className="ov-box">
        <div className="ov-spread">
          <b>{m.nome}</b>
          <Farol
            cor={m.cor}
            texto={
              m.cor === 'cinza' && m.valor != null ? (m.velha ? 'Desatualizado' : 'Sem limite') : undefined
            }
          />
        </div>
        {m.nota && <p>{m.nota}</p>}
        {m.limite && (
          <small>
            {['amarelo', 'vermelho']
              .filter((c) => Number.isFinite(m.limite[c]))
              .map((c) => cores[c] + ' acima de ' + formatar(m.limite[c], m.unidade))
              .join(' · ')}
          </small>
        )}
        <small>
          {fonte?.nome || 'Origem indisponível'} · {quando(fonte?.em)} · Brasília
        </small>
        {m.cor !== 'cinza' && m.cor !== 'verde' && (
          <p>{m.acao || 'Confira as ocorrências com a pessoa responsável pelo setor.'}</p>
        )}
      </div>
      <Tendencia s={s} m={m} dia={dia} />
      <Itens key={m.id} m={m} />
    </>
  );
}
function HierarquiaSetor({ s, setores, detalhar, mapaPendente }) {
  const caminho = caminhoSetor(setores, s.id);
  const superior = caminho.at(-2);
  const filhos = setores.filter((setor) => setor.pai === s.id);
  return (
    <nav className="ov-relacoes" aria-label="Hierarquia do setor">
      {mapaPendente && (
        <small role="status">Há mudanças pendentes no mapa. Aguarde a confirmação do salvamento.</small>
      )}
      <div className="ov-relacoes-trilha">
        <Network aria-hidden="true" />
        {caminho.map((item, i) => (
          <Fragment key={item.id}>
            {!!i && <ChevronRight aria-hidden="true" />}
            {item.id === s.id ? (
              <strong aria-current="location">{item.nome}</strong>
            ) : (
              <button type="button" onClick={() => detalhar(item)}>
                {item.nome}
              </button>
            )}
          </Fragment>
        ))}
      </div>
      <small>
        {superior ? 'Responde a ' + superior.nome : 'Sem setor superior'}
        {' · '}
        {!filhos.length
          ? 'Sem subordinados diretos'
          : filhos.length === 1
            ? '1 setor subordinado'
            : filhos.length + ' setores subordinados'}
      </small>
      {filhos.length > 0 && (
        <div className="ov-relacoes-filhos" role="group" aria-label="Setores subordinados diretos">
          {filhos.map((filho) => (
            <button type="button" key={filho.id} onClick={() => detalhar(filho)}>
              {filho.nome} <ChevronRight aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </nav>
  );
}

export function Detalhe({
  resultados,
  s,
  dia,
  fontes,
  editar,
  abrir,
  setores,
  detalhar,
  cadastro,
  somenteRH,
  mapaPendente,
  alterarVisibilidade,
}) {
  const ficha = (p) => cadastro?.pessoas.find((v) => v.id === p.rhId);
  const [aba, setAba] = useState(cadastro ? 'Pessoas' : 'Indicadores');
  const [idPessoa, setPessoa] = useState('');
  const pessoa = s.equipe.find((p) => p.id === idPessoa);
  const cap = s.cap;
  const ids = idsLideres(s);
  const ordenados = equipePorChefia(s);
  const grupos = s.equipes || [];
  const avulsos = s.equipe.filter((p) => !grupos.some((g) => g.membros.includes(p.id)));
  return (
    <>
      <HierarquiaSetor s={s} setores={setores} detalhar={detalhar} mapaPendente={mapaPendente} />
      <div className="ov-spread">
        <Farol
          cor={s.cor}
          texto={
            s.cor === 'cinza' && !s.principal && cadastro
              ? 'Farol sem avaliação'
              : s.cor === 'cinza' && s.principal
                ? s.principal.velha
                  ? 'Desatualizado'
                  : 'Sem limite'
                : undefined
          }
        />
        {editar && (
          <button className="ov-btn" onClick={() => editar('setores', s)}>
            <Crown />
            {ids.length ? 'Editar liderança' : 'Definir liderança'}
          </button>
        )}
        {editar && (
          <button
            className="ov-icon"
            title="Editar setor"
            aria-label="Editar setor"
            onClick={() => editar('setores', s)}
          >
            <Pencil />
          </button>
        )}
      </div>
      <Lideranca s={s} />
      <TotalSetor setor={s} />
      <div className="ov-editor-totais">
        <span>
          Previstas <b>{s.alvo}</b>
        </span>
        <span>
          Preenchidas <b>{s.efetivo}</b>
        </span>
        <span>
          {s.efetivo > s.alvo ? 'Acima do previsto' : 'A preencher'} <b>{Math.abs(s.alvo - s.efetivo)}</b>
        </span>
      </div>
      {(editar || grupos.length > 0) && (
        <div className="ov-spread ov-grupo-atalho">
          <small>
            {grupos.length === 1
              ? '1 equipe'
              : grupos.length
                ? grupos.length + ' equipes'
                : 'Distribuição da equipe'}
          </small>
          {editar && (
            <button className="ov-btn" onClick={() => editar('equipes', s)}>
              <Network />
              Organizar equipes
            </button>
          )}
        </div>
      )}
      {grupos.length > 0 && (
        <div className="ov-grupos">
          {[
            ...grupos,
            ...(avulsos.length ? [{ id: '', nome: 'Sem equipe', membros: avulsos.map((p) => p.id) }] : []),
          ].map((g) => (
            <div key={g.id}>
              <b>
                {g.id ? rotuloEquipe(g.nome) : g.nome} · {g.membros.length}
              </b>
              <small>
                {s.equipe
                  .filter((p) => g.membros.includes(p.id))
                  .map((p) => p.nome)
                  .join(', ') || 'Sem integrantes'}
              </small>
            </div>
          ))}
        </div>
      )}
      <div className="ov-mini">
        <span>
          Presentes
          <b>
            {s.equipe.filter((p) => !p.ausente).length} de {s.efetivo}
          </b>
        </span>
        <span>
          Carga total<b>{s.desatualizado ? 'Desatualizada' : formatar(s.carga)}</b>
        </span>
        <span>
          Por pessoa<b>{formatar(s.media)}</b>
        </span>
      </div>
      {cap.sugerir && <div className="ov-warn">{cap.motivo}</div>}
      <div className="ov-seg ov-stretch">
        {['Indicadores', 'Pessoas', 'Capacidade'].map((a) => (
          <button aria-pressed={aba === a} key={a} onClick={() => setAba(a)}>
            {a}
          </button>
        ))}
      </div>
      {aba === 'Indicadores' && s.id === 'diretoria' && (
        <>
          <h3>Prioridades da direção</h3>
          <small>
            Os sinais abaixo pertencem aos setores. Eles não avaliam o desempenho individual da direção.
          </small>
          {['vermelho', 'amarelo', 'verde', 'cinza'].flatMap((c) =>
            setores
              .filter((x) => x.id !== s.id && x.cor === c)
              .map((x) => (
                <button className="ov-row" key={x.id} onClick={() => detalhar(x)}>
                  <span>
                    <b>{x.nome}</b>
                    <small>{x.resumo}</small>
                  </span>
                  <Farol
                    cor={x.cor}
                    texto={
                      x.cor === 'cinza' && x.principal
                        ? x.principal.velha
                          ? 'Desatualizado'
                          : 'Sem limite'
                        : undefined
                    }
                  />
                  <ChevronRight />
                </button>
              ))
          )}
        </>
      )}
      {aba === 'Indicadores' && s.id !== 'diretoria' && (
        <Medidas s={s} metricas={s.metricas} dia={dia} fontes={fontes} />
      )}
      {aba === 'Pessoas' && (
        <>
          <div className="ov-spread">
            <b>Equipe · {s.efetivo}</b>
            {resultados && s.efetivo > 0 && (
              <button type="button" className="ov-btn" onClick={() => resultados(s.id)}>
                Custos e resultados <ChevronRight />
              </button>
            )}
            {editar && !somenteRH && (
              <button className="ov-btn" onClick={() => editar('pessoas', { setorId: s.id })}>
                <UserPlus />
                Nova pessoa
              </button>
            )}
          </div>
          {!s.efetivo && (
            <div className="rh-ficha">
              Nenhuma pessoa vinculada. Para mover alguém do quadro, abra Organizar e escolha Equipes.
            </div>
          )}
          {ordenados.map((p) => (
            <Fragment key={p.id}>
              <button
                className="ov-row"
                aria-pressed={p === pessoa}
                onClick={() => setPessoa(p === pessoa ? '' : p.id)}
              >
                <Iniciais nome={p.nome} foto={p.foto} />
                <span>
                  <b>{p.nome}</b>
                  {ids.includes(p.id) && <small className="ov-lider-lista">{funcaoChefia(s, p)}</small>}
                  <small>
                    {p.cargo} {p.ausente || p.carga != null ? ' · ' : ''}
                    {p.ausente
                      ? 'Ausente'
                      : s.desatualizado && p.carga != null
                        ? 'Carga desatualizada'
                        : p.carga == null
                          ? ''
                          : 'Carga ' + formatar(p.carga)}
                  </small>
                  {ficha(p) && (
                    <small className="rh-origem">
                      {origem(p)} · {ficha(p).gestor != null ? 'Gestor · ' : ''}
                      {gestor(cadastro, ficha(p))}
                    </small>
                  )}
                  {ficha(p) && !ficha(p).empresa && (
                    <small className="rh-pendente">Empresa não informada</small>
                  )}
                  <ResultadoPessoa id={p.rhId} />
                </span>
                {(!cadastro || p.cor !== 'cinza') && <Farol cor={p.cor} texto={estadoPessoa(p)} />}
                <ChevronRight />
              </button>
              {p === pessoa && (
                <div className="ov-box">
                  <div className="ov-spread">
                    <b>{pessoa.nome}</b>
                    {editar && (
                      <button className="ov-btn" onClick={() => editar('pessoas', pessoa)}>
                        <Pencil />
                        Editar pessoa
                      </button>
                    )}
                  </div>
                  <RemoverPessoa
                    pessoa={pessoa}
                    alterar={alterarVisibilidade}
                    aoRemover={() => setPessoa('')}
                  />
                  <DadosRH p={pessoa} cadastro={cadastro} />
                  <p>Competências · {pessoa.skills.join(', ') || 'Não informadas'}</p>
                  <p>
                    Substituição ·{' '}
                    {pessoa.backups.map((b) => b.nome + (b.ausente ? ' (ausente)' : '')).join(', ') ||
                      'Não definida'}
                  </p>
                  {editar && (
                    <button className="ov-btn" onClick={() => editar('cobertura', pessoa)}>
                      Definir substitutos
                    </button>
                  )}
                  {pessoa.metricas.map((m) => (
                    <div className="ov-line" key={m.id}>
                      <span>{m.nome}</span>
                      <b>
                        {formatar(m.valor, m.unidade)}
                        {m.velha && m.valor != null && <small>Dados desatualizados</small>}
                      </b>
                    </div>
                  ))}
                  {pessoa.metricas
                    .filter((m) => m.itens.length)
                    .map((m) => (
                      <details key={m.id}>
                        <summary>
                          {m.nome} · {m.itens.length} itens{m.velha && ' · Dados desatualizados'}
                        </summary>
                        <Itens m={m} />
                      </details>
                    ))}
                </div>
              )}
            </Fragment>
          ))}
          <small>
            Indicadores individuais exigem um vínculo com a fonte. A média do setor não é atribuída às
            pessoas.
          </small>
          <button className="ov-btn" onClick={() => abrir('Cobertura')}>
            <UsersRound />
            Mapa de cobertura
          </button>
        </>
      )}
      {aba === 'Capacidade' && (
        <>
          <div className="ov-box">
            <b>Necessidade de pessoas</b>
            <p>{quadroDoSetor(s)}</p>
            {s.vagas.map((v) => (
              <button key={v.id} className="ov-row" disabled={!editar} onClick={() => editar('vagas', v)}>
                {v.quantidade} × {v.cargo} · {v.urgencia}
              </button>
            ))}
            {editar && (
              <button className="ov-btn" onClick={() => editar('vagas', { setorId: s.id })}>
                <UserSearch />
                Abrir vaga
              </button>
            )}
          </div>
          <div className="ov-box">
            <b>Carga por pessoa</b>
            <p>
              {s.metricas.find((m) => m.carga)?.nome || 'Sem fila identificada'} ·{' '}
              {s.carga == null
                ? 'Sem dado'
                : s.desatualizado
                  ? 'Dados desatualizados'
                  : formatar(s.carga) + ' itens para ' + s.efetivo + ' pessoas'}
            </p>
            <p>
              Média de 90 dias · {formatar(cap.media)}. {cap.dias} de {cap.esperados} dias úteis com registro.
            </p>
            <p>
              O painel sugere reforço quando os 5 dias úteis mais recentes superam em mais de 30% a média dos
              90 dias anteriores.
            </p>
            {cap.cinco?.map((d, i) => (
              <div className="ov-line" key={d}>
                <span>{d.split('-').reverse().join('/')}</span>
                <b>{formatar(cap.serie[i])}</b>
              </div>
            ))}
          </div>
          <div className="ov-box">
            <b>Competências necessárias</b>
            <p>{s.skills.join(', ') || 'Nenhuma competência informada.'}</p>
            {!!s.necessarias.length && (
              <p className="ov-warn">Sem cobertura registrada · {s.necessarias.join(', ')}</p>
            )}
            {s.descobertos.map((p) => (
              <div className="ov-line ov-vermelho" key={p.id}>
                <TriangleAlert /> {p.nome} · posto sem substituto
              </div>
            ))}
            {editar && (
              <button className="ov-btn" onClick={() => editar('setores', s)}>
                Editar quadro e competências
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
}
