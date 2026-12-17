import { useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ClipboardList, Pencil, RefreshCw } from 'lucide-react';
import { getSessao, podeAbrir } from '../../../lib/sessao.js';
import { useParamNavegavel } from '../../../hooks/useParamNavegavel.js';
import { dataCurta } from '../../../lib/format.js';
import { diaValido, semanaDe, somarDias } from '../../../lib/calc/marketing-canais.js';
import { chamarPlanejamento } from '../../../services/planejamento.js';
import { lerAgendaCampanhas } from '../../../services/agenda.js';
import { MarketingCtx } from '../contexto.js';
import { diaDaSemana, nomeDoMes } from '../derivar.js';
import {
  MARCOS, ROTEIRO, SETORES, agendaDoMes, dataTexto, datasDoMes,
  eventosDoPlano, janelaEdicao, lembretesComerciais, propostaMensal, resumirAno, resumoCarga,
} from './plano-modelo.js';
import EditorPlano from './plano-editor.jsx';
import './plano-estilos.css';

const VISOES = { mes: 'Mês', semana: 'Semana', lista: 'Lista' };
const GRUPOS = { todos: 'Todos os itens', peca: 'Pautas', marco: 'Etapas do plano', empresa: 'Calendário da empresa', edicao: 'Campanhas', rotina: 'Rotinas e ações' };
const SEM_ACESSO = 'Sem acesso';
const textoData = a => a.periodo === 'mes' ? 'Mês inteiro' : dataTexto(a.dataInicio);

function useFonte(chave, referencia, atualizar, tipo) {
  const [estado, setEstado] = useState(null);
  const escopo = chave && chave + ':' + referencia;
  useEffect(() => {
    if (!escopo) return;
    let ativo = true;
    const consulta = tipo === 'ano'
      ? chamarPlanejamento('listar', { ano: Number(referencia) }).then(r => resumirAno(r.itens, referencia))
      : lerAgendaCampanhas(referencia);
    consulta.then(itens => {
      if (ativo) setEstado({ escopo, itens, em: new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) });
    }).catch(erro => {
      if (!ativo) return;
      if ([401, 403].includes(erro.status)) setEstado({ escopo, itens: [], aviso: SEM_ACESSO });
      else setEstado(anterior => anterior?.escopo === escopo && anterior.em
        ? { ...anterior, aviso: 'Falha na atualização. Última leitura em ' + anterior.em }
        : { escopo, itens: [], aviso: 'Não foi possível consultar' });
    });
    return () => { ativo = false; };
  }, [escopo, referencia, atualizar, tipo]);
  if (!escopo) return { itens: [], aviso: SEM_ACESSO };
  return estado?.escopo === escopo ? estado : { itens: [], aviso: 'Consultando…' };
}

function Evento({ evento: e, abrirPeca, abrirMarco }) {
  const marketing = useContext(MarketingCtx);
  const props = { className: 'mp-evento mp-' + e.tipo, title: e.titulo + ' · ' + e.detalhe };
  const conteudo = <><small>{e.detalhe}</small><span>{e.titulo}</span></>;
  if (e.pecaId) return <button {...props} type="button" onClick={() => abrirPeca(e.pecaId)}>{conteudo}</button>;
  if (e.href) return <Link {...props} to={e.href}>{conteudo}</Link>;
  if (e.itens) return <details {...props}>
    <summary>{conteudo}</summary>
    {e.itens.map(item => <button type="button" key={item.id} onClick={() => marketing?.abrir({ tipo: 'item', id: item.id })}>{item.titulo}</button>)}
  </details>;
  if (e.acaoId) return <button type="button" {...props} onClick={() => marketing?.abrir({ tipo: 'acao', id: e.acaoId })}>{conteudo}</button>;
  if (e.trilhaId) return <button type="button" {...props} onClick={() => abrirMarco(e)}>{conteudo}</button>;
  return <div {...props}>{conteudo}</div>;
}

function Calendario({ eventos, mes, abrirPeca, abrirMarco, hoje }) {
  const [visao, setVisao] = useParamNavegavel('pcVisao', 'mes', Object.keys(VISOES), { replace: true });
  const [grupo, setGrupo] = useParamNavegavel('pcGrupo', 'todos', Object.keys(GRUPOS), { replace: true });
  const [semana, setSemana] = useParamNavegavel('pcSemana', '', diaValido, { replace: true });
  const dias = datasDoMes(mes);
  const semanas = [...new Set(dias.map(semanaDe))];
  const primeira = eventos.find(e => e.tipo === 'peca')?.data || dias[0];
  const ativa = semanas.includes(semana) ? semana : semanaDe(primeira);
  const filtro = eventos.filter(e => grupo === 'todos' || grupo === e.tipo);
  const semDia = filtro.filter(e => !e.data);
  const comData = filtro.filter(e => e.data && (visao !== 'semana' || semanaDe(e.data) === ativa));
  const visiveis = visao === 'mes' ? dias : dias.filter(d => visao === 'semana' ? semanaDe(d) === ativa : comData.some(e => e.data === d));
  const vazios = (new Date(mes + '-01T12:00:00Z').getUTCDay() + 6) % 7;
  const exibir = e => <Evento evento={e} key={e.id} abrirPeca={abrirPeca} abrirMarco={abrirMarco} />;
  return <section className="mk-box mp-grupo" aria-label="Calendário editorial">
    <header className="mk-row">
      <h3><CalendarDays size={18} aria-hidden /> Calendário editorial</h3>
      <div className="mk-row" aria-label="Visualização do calendário">
        {Object.entries(VISOES).map(([id, rotulo]) => <button key={id} className="mk-quiet" type="button" aria-pressed={visao === id} onClick={() => setVisao(id)}>{rotulo}</button>)}
        <select aria-label="Filtrar o calendário" value={grupo} onChange={e => setGrupo(e.target.value)}>
          {Object.entries(GRUPOS).map(([id, rotulo]) => <option key={id} value={id}>{rotulo}</option>)}
        </select>
      </div>
    </header>
    {visao === 'semana' && <div className="mk-row" aria-label="Semanas do mês">
      {semanas.map(s => <button type="button" key={s} className="mk-quiet" aria-pressed={s === ativa} onClick={() => setSemana(s)}>
        {dataCurta(s < dias[0] ? dias[0] : s)} a {dataCurta(somarDias(s, 6) > dias.at(-1) ? dias.at(-1) : somarDias(s, 6))}
      </button>)}
    </div>}
    {!comData.length ? <p className="mk-muted">Sem itens datados para esta seleção.</p> : <div className={'mp-dias mp-v-' + visao}>
      {visao === 'mes' && <>
        {['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map(d => <b className="mp-semana" key={d}>{d}</b>)}
        {Array.from({ length: vazios }, (_, i) => <i className="mp-vazio" key={i} />)}
      </>}
      {visiveis.map(d => {
        const itens = comData.filter(e => e.data === d);
        return <div key={d} className={'mp-dia' + (!itens.length ? ' mp-vazio' : '')}>
          <time dateTime={d} aria-current={d === hoje ? 'date' : undefined}>{visao === 'mes' ? d.slice(-2) : dataCurta(d)} <small>{diaDaSemana(d)}</small></time>
          <div>{itens.map(exibir)}</div>
        </div>;
      })}
    </div>}
    {!!semDia.length && <div className="mp-sem-dia">
      <h4>Referências do mês sem dia específico</h4>
      <div className="mk-fields">{semDia.map(exibir)}</div>
    </div>}
  </section>;
}

function abrirSecao(id) {
  const alvo = document.getElementById(id);
  alvo.open = true;
  alvo.querySelector("summary")?.focus();
  alvo.scrollIntoView({ block: "start" });
}

function Fontes({ mes, anual, campanhas, edicoes, recarregar }) {
  const ano = mes.slice(0, 4);
  const origem = nomeDoMes(mes);
  return <details id="mp-fontes" className="mk-box mp-detalhe">
    <summary>Calendário da empresa e campanhas · {ano}</summary>
    <section className="mp-grupo">
      <header className="mk-row">
        <h3>Planejamento anual</h3>
        <button type="button" onClick={recarregar} className="mk-quiet"><RefreshCw size={15} /> Atualizar agenda</button>
      </header>
      <p className="mk-muted">As ações internas e institucionais ficam como referência. O convite a expositores pertence à edição comercial.</p>
      {anual.aviso && <p role="status">{anual.aviso}</p>}
      {anual.em && <p>{anual.itens.length} ações disponíveis · {anual.em}</p>}
      {anual.itens.map(a => <Link key={a.id} className="mp-fonte" to={'/calendario-empresa?planejamento=1&ano=' + ano + '&acao=' + encodeURIComponent(a.id)}>
        <span>{String(a.mes).padStart(2, '0')} · {a.titulo}</span>
        <small>{a.grupo}</small><small>{a.preparacaoInicio && 'Preparo em ' + dataTexto(a.preparacaoInicio) + ' · '}{textoData(a)}</small>
      </Link>)}
      <h3>Edições comerciais</h3>
      <p className="mk-muted">A janela de vendas serve para conferir o período da edição. A montagem e a publicação têm datas próprias. Consulte metas e pedidos em Campanhas.</p>
      {edicoes.map(ed => <Link className="mp-fonte" key={ed.id} to={'/campanhas?campanha=' + encodeURIComponent(ed.id)}>
        <span>{ed.nome}</span><small>{ed.encerrada ? 'Encerrada' : 'Edição comercial'}</small>
        <small>{dataTexto(ed.desde)} a {dataTexto(ed.ate)}</small>
      </Link>)}
      {!edicoes.length && <p className="mk-muted">Sem edições disponíveis no recorte autorizado.</p>}
      <p className="mk-muted">Ações de Campanhas em {origem} · {campanhas.aviso || campanhas.itens.length + ' na agenda'}</p>
    </section>
  </details>;
}

function DetalhesPlano({ plano, pessoas, gestao, acoes, edicoes, editarTrilha }) {
  const pessoa = (pessoas || []).find(p => String(p.idPessoa) === plano.responsavel);
  return <details id="mp-detalhes" className="mk-box mp-detalhe">
    <summary>Estratégia, carga das equipes e prazos</summary>
    <section className="mp-grupo">
      <div className="mk-fields">
        {[
          ['Público', plano.publico], ['Pergunta de compra', plano.problema], ['Oferta', plano.oferta],
          ['Provas a conferir', plano.provas], ['Destino', plano.destino], ['Indicador', plano.indicador],
          ['Meta', plano.meta?.toLocaleString('pt-BR')], ['Responsável', pessoa?.nome || (plano.responsavel ? 'Verificar responsável' : '')],
          ...(gestao ? [['Verba aprovada', plano.verba?.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })]] : []),
          ['Revisão', plano.revisao], ['Fonte da sugestão', plano.fontes],
        ].map(([k, v]) => <div key={k}><b>{k}</b><p>{v || 'A definir'}</p></div>)}
      </div>
      <h3>Horas previstas e disponíveis</h3>
      <div className="mp-cargas">
        {Object.entries(SETORES).map(([k, nome]) => {
          const c = plano.cargas[k];
          return <div key={k}><b>{nome}</b><p>{c.demanda ?? '—'} h de {c.disponivel ?? '—'} h</p><strong>{resumoCarga(c)}</strong></div>;
        })}
      </div>
      <p className="mk-muted">A carga só orienta o planejamento. Confirme cada prazo com o PCP antes de comunicar uma data ao cliente.</p>
      {plano.trilhas.map(t => {
        const edicao = t.origem === 'campanhas' && edicoes.find(e => e.id === t.origemId);
        const acao = t.origem === 'planejamento' && acoes.find(a => a.id === t.origemId);
        const mudou = acao && ((acao.dataInicio || '') !== t.data || (acao.preparacaoInicio || '') !== t.preparacao);
        return <section key={t.id} className="mp-grupo">
          <header className="mk-row">
            <h3>{t.titulo} · {dataTexto(t.data)}</h3>
            {editarTrilha && <button type="button" className="mk-quiet" onClick={() => editarTrilha(t.id)}>Rever prazos</button>}
          </header>
          {edicao && <p>{edicao.nome} · {janelaEdicao(t.data, edicao) || 'Conferir janela de vendas'}</p>}
          {acao && <p>{acao.titulo} · {textoData(acao)}</p>}
          {mudou && <p className="mp-atencao">A data do plano difere do calendário. Confira o preparo e a distribuição antes de reagendar.</p>}
          {t.origemId && !acao && !edicao && <p className="mk-muted">Vínculo indisponível neste recorte. Revisar na origem.</p>}
          <div className="mp-prazos">{t.marcos.map(m => <div key={m.id}>
            <strong>{MARCOS[m.id]}</strong><span>{dataTexto(m.data)}</span>
            <small>{m.concluido ? 'Concluída' : m.manual ? 'Fixa' : m.id === 'objetivo' && t.preparacao ? 'Preparo definido' : 'D' + (m.deslocamento > 0 ? '+' : '') + (m.deslocamento || '')}{m.aprovado ? ' · aprovada' : ''}</small>
          </div>)}</div>
        </section>;
      })}
    </section>
  </details>;
}

export default function Plano({ dados, salvar, mes, setMes, editar, gestao, ocupado, navegar, painel = {}, pessoas, hoje, comercial, previa }) {
  const [editor, setEditor] = useState(null);
  const [atualizar, setAtualizar] = useState(0);
  const sessao = getSessao();
  const chave = sessao && JSON.stringify([sessao.usuario, sessao.master, sessao.permissoes, sessao.vendedorId, painel.papel, gestao]);
  const podeAno = podeAbrir('calendario-empresa', sessao);
  const podeCampanhas = (!previa || comercial !== false) && podeAbrir('campanhas', sessao);
  const ano = mes.slice(0, 4);
  const anual = useFonte(podeAno && chave, ano, atualizar, 'ano');
  const campanhas = useFonte(podeAno && podeCampanhas && chave, mes, atualizar, 'campanhas');
  useEffect(() => {
    const renovar = () => setAtualizar(n => n + 1);
    window.addEventListener('planejamento-atualizado', renovar);
    return () => window.removeEventListener('planejamento-atualizado', renovar);
  }, []);
  const edicoes = podeCampanhas ? (dados.edicoes || []).filter(e => String(e.ano) === ano) : [];
  const agenda = agendaDoMes(anual.itens, campanhas.itens, mes);
  const salvo = dados.planos?.[mes];
  const plano = salvo || propostaMensal(mes);
  const eventos = eventosDoPlano({ mes, pecas: dados.pecas || [], planos: dados.planos || {}, agenda, painel, folgas: plano.folgas });
  const pautas = eventos.filter(e => e.pecaId);
  const lembretes = lembretesComerciais(mes, anual.itens);
  const pendencias = [
    !plano.responsavel && 'responsável', plano.meta == null && 'meta', gestao && plano.verba == null && 'verba',
    plano.trilhas.some(t => !t.data) && 'datas', !plano.pcp && 'confirmação do PCP',
  ].filter(Boolean);
  const direcionar = e => {
    if (e.mesPlano !== mes) { setMes(e.mesPlano); return; }
    if (editar) setEditor(e.trilhaId);
    else abrirSecao('mp-detalhes');
  };
  return <div className="mk-list mp-plano">
    <section className="mk-box mp-grupo">
      <header className="mk-row">
        <h2 aria-live="polite" className="mk-title">{nomeDoMes(mes)}</h2>
        {editar && <button type="button" className="mk-primary" disabled={ocupado} onClick={() => setEditor('')}><Pencil size={15} /> Editar plano</button>}
      </header>
      <div className="mk-row">
        <h3>{plano.produto || 'Foco a definir'}</h3>
        <span className="mk-tag">{salvo ? 'Plano salvo' : 'Sugestão para revisão'}</span>
        <span className="mk-tag">{pautas.length} pautas</span>
      </div>
      <p>{plano.objetivo}</p>
      <p className="mk-muted"><b>Acompanhar</b> · {plano.indicador || 'Indicador a definir'} · {plano.publico || 'Público a definir'}</p>
      <div className="mk-row">{Object.entries(SETORES).map(([k, nome]) => <span key={k} className="mp-carga">{nome} · {resumoCarga(plano.cargas[k])}</span>)}</div>
      {pendencias.length > 0 && <p className="mp-atencao">A confirmar · {pendencias.join(', ')}. Consulte o PCP antes de oferecer prazo ou vaga.</p>}
      {lembretes.map(l => <p key={l.nome} className="mk-muted"><b>{l.nome}</b> · {l.detalhe}</p>)}
      {agenda.length > 0 && <p className="mk-muted">Na agenda · {agenda.slice(0, 3).map(e => e.detalhe + ' / ' + e.titulo).join(' · ')}</p>}
      {[anual, campanhas].some(f => f.aviso && f.aviso !== 'Consultando…') && <p role="status" className="mk-muted">
        {anual.aviso && 'Planejamento · ' + anual.aviso + '. '}{campanhas.aviso && 'Campanhas · ' + campanhas.aviso + '. '}Consulte o detalhe em Calendário da empresa e campanhas.
      </p>}
      <div className="mk-row">
        <button type="button" className="mp-atalho" onClick={() => abrirSecao('mp-detalhes')}>Estratégia e prazos</button>
        <button type="button" className="mp-atalho" onClick={() => abrirSecao('mp-fontes')}>Agenda e campanhas</button>
        <button type="button" className="mp-atalho" onClick={() => abrirSecao('mp-roteiro')}>Roteiro dos 12 meses</button>
      </div>
    </section>
    <Calendario mes={mes} eventos={eventos} hoje={hoje} abrirPeca={id => navegar('catalogo', id)} abrirMarco={direcionar} />
    <DetalhesPlano plano={plano} pessoas={pessoas} gestao={gestao} edicoes={edicoes} acoes={anual.itens} editarTrilha={editar ? setEditor : null} />
    <Fontes mes={mes} anual={anual} campanhas={campanhas} edicoes={edicoes} recarregar={() => setAtualizar(n => n + 1)} />
    <details id="mp-roteiro" className="mk-box mp-detalhe">
      <summary>Roteiro dos 12 meses · {ano}</summary>
      <div className="mp-grupo">
        <p className="mk-muted">Sugestões editoriais sujeitas ao calendário de cada ano. Confirme as datas na origem antes de definir os marcos.</p>
        {ROTEIRO.map((_, i) => {
          const chave = ano + '-' + String(i + 1).padStart(2, '0');
          const p = dados.planos?.[chave] || propostaMensal(chave);
          return <button key={chave} className="mp-anual" type="button" aria-pressed={chave === mes} onClick={() => { setMes(chave); document.querySelector('.mp-plano')?.scrollIntoView(); }}>
            <b>{nomeDoMes(chave).split(' ')[0]}</b><span>{p.produto}</span><small>{p.objetivo}</small>
          </button>;
        })}
        {ano === '2027' && <p className="mk-muted"><ClipboardList size={15} aria-hidden /> Sugestão para 3 de julho · mostrar obras autorizadas nos 170 anos de Montes Claros. Confira a programação da cidade antes de citar qualquer evento.</p>}
      </div>
    </details>
    {editar && editor !== null && <EditorPlano key={mes} plano={plano} gestao={gestao} pessoas={pessoas} edicoes={edicoes.filter(e => !e.encerrada)}
      acoes={anual.itens} ocupado={ocupado} trilhaInicial={editor} fechar={() => setEditor(null)}
      confirmar={p => salvar({ planos: { ...dados.planos, [mes]: p } })} />}
  </div>;
}
