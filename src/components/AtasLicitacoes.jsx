import { useEffect, useMemo, useState } from 'react';
import { Archive, ArrowUpRight, ChevronDown, CircleCheck, ClipboardList, Clock3, Download, FilePlus2,
  FolderOpen, ListFilter, Pencil, Plus, Radio, RotateCcw, Search, X } from 'lucide-react';
import { podeAbrir } from '../lib/sessao.js';
import { formatarData, urlOficialSegura } from '../lib/licitacoes-pesquisa.mjs';
import {
  ARQUIVO, CONDICOES, ETAPAS, RESULTADOS, documentosParaAta, documentosVinculados, filtrarAtas, lista,
  novaAta, papelRegistrado, registrarAta, reunirAtas, saldoAta, situacaoAta,
} from '../lib/licitacoes-atas.mjs';
import { exemplosAtas } from '../review/atas-licitacoes.mjs';
import useCarteiraLocal from './useCarteiraLocal.js';
import FichaAtasLicitacoes from './FichaAtasLicitacoes.jsx';
import './licitacoes-atas.css';

const visoes = [
  ['oportunidades', 'Oportunidades', Radio], ['minhas', 'Minhas atas', ClipboardList], ['historico', 'Histórico', Archive],
];
const situacoes = { oportunidades: CONDICOES, minhas: ETAPAS, historico: { ...ARQUIVO, prazo: 'Prazo passado' } };
const iniciais = { busca: '', cidade: '', status: '', atencao: false };
const numero = n => n === '' || n == null ? '—' : Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 6 });
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 6 });
const data = d => d ? formatarData(d, d.length > 10) : 'A confirmar';
function baixarPdf(pdf) {
  const url = URL.createObjectURL(pdf);
  const a = document.createElement('a');
  a.href = url; a.download = 'comprovante-ata.pdf'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Fonte({ registro, acessoDocs }) {
  const link = urlOficialSegura(registro.url);
  return <div className="at-flex">
    {link && (registro.exemplo && new URL(link).hostname === 'example.org' ? <small>Fonte fictícia</small> :
      <a href={link} target="_blank" rel="noopener noreferrer">Abrir fonte <ArrowUpRight/></a>)}
    {registro.pdf && (acessoDocs ? <button onClick={() => baixarPdf(registro.pdf)}><Download/> Comprovante PDF</button> : <small>PDF restrito</small>)}
    {!registro.pdf && !link && <small>Fonte a confirmar</small>}
  </div>;
}

function Movimentos({ ata, hoje, prova }) {
  return <section className="at-movimentos">
    <h4>Itens e saldos</h4>
    <small>Preço registrado por unidade. Saldo calculado pela quantidade registrada menos os pedidos conferidos.</small>
    {ata.itens.map(item => {
      const saldo = saldoAta(item, hoje, ata.inicio);
      return <div className="at-movimento" key={item.id}>
        <span><strong>{item.codigo} · {item.produto}</strong>
          <small>{prova.confirmados.includes(item) ? 'Item comprovado' : 'Item a conferir'}</small></span>
        <span><small>Preço / {item.unidade}</small>{item.preco ? brl.format(item.preco) : '—'}</span>
        <span><small>Registrada</small>{numero(item.quantidade)} {item.unidade}</span>
        <span><small>Pedidos</small>{numero(item.pedidos)}</span>
        <span><small>Entregas</small>{numero(item.entregas)}</span>
        <span>{saldo ? <strong>Saldo de {numero(saldo.disponivel)} {item.unidade}</strong> : <strong className="at-aviso">Saldo não confirmado</strong>}
          <small>{saldo && 'A entregar ' + numero(saldo.aEntregar) + ' · '}{item.conferencia ? data(item.conferencia) : 'Sem conferência'}</small></span>
      </div>;
    })}
  </section>;
}

function Detalhe({ ata, situacao, hoje, gestao, editar, arquivar, recuperar }) {
  const { licitacoes, documentos, titulares, acessoDocs, aoDocumentos, aoPesquisar, pesquisa } = gestao;
  const edital = licitacoes.find(l => l.id === ata.licitacaoId);
  const acervo = documentosParaAta(documentos, titulares, ata.titularId);
  const docs = documentosVinculados(ata, acervo);
  const fonteRadar = ata.relatorioId && ata.relatorioId === pesquisa?.id && lista(pesquisa.oportunidades).some(i => i.id === ata.itemId);
  const campo = (rotulo, valor) => <div><dt>{rotulo}</dt><dd>{valor || 'Não informado'}</dd></div>;
  return <div className="at-detalhe">
    <dl>
      {campo('Órgão gerenciador', ata.orgao)}
      {campo('Processo', ata.processo)}
      {campo('Ata', ata.numero)}
      {campo('Responsável', ata.responsavel)}
      {campo('Município', ata.municipio)}
      {campo('Prazo de ingresso', data(ata.prazo))}
      {campo('Vigência', ata.inicio || ata.fim ? data(ata.inicio) + ' a ' + data(ata.fim) : '')}
      {campo('Origem', [ata.origem, ata.portal].filter(Boolean).join(' · '))}
      {ata.etapa !== 'oportunidade' && <>
        {campo('Entidade fornecedora', ata.entidade)}
        {campo('CNPJ', ata.cnpj)}
        {campo('Papel da empresa', ata.papel || ETAPAS[ata.etapa])}
        {campo('Participação', situacao.prova.confirmada ? 'Comprovada por conferência manual' : situacao.prova.motivo)}
      </>}
      {campo('Edital e resultado', edital ? edital.nome + ' · ' + (RESULTADOS[edital.status] || 'Em acompanhamento') : ata.licitacaoId ? 'Indisponível' : 'Sem vínculo')}
      {edital?.acompanhamento?.resultado && campo('Resultado registrado', edital.acompanhamento.resultado)}
      {campo('Documentos', !acervo ? acessoDocs ? 'Acervo indisponível' : 'Acesso restrito'
        : !lista(ata.documentosIds).length ? 'Sem vínculo' : <div className="at-flex">
          {docs.map(doc => aoDocumentos ? <button key={doc.id} onClick={() => aoDocumentos('', doc.id, ata.titularId)}>{doc.nome}<ArrowUpRight/></button>
            : <span key={doc.id}>{doc.nome}</span>)}
          {docs.length < lista(ata.documentosIds).length && 'Vínculo indisponível'}
        </div>)}
      {campo('Próxima ação', ata.proximaAcao)}
      {campo('Obrigações pendentes', ata.obrigacao || 'Nenhuma registrada')}
      {ata.compatibilidade && campo('Itens compatíveis', ata.compatibilidade)}
      {ata.motivo && campo('Motivo do arquivamento', ata.motivo)}
    </dl>
    {ata.condicao === 'formada' && ata.etapa === 'oportunidade' && <p className="at-aviso">A vigência da ata não confirma a possibilidade de ingresso. Consulte o órgão gerenciador.</p>}
    <div className="at-fonte">
      <span><strong>Comprovação {ata.dataProva && '· ' + data(ata.dataProva)}</strong>
        <small>{ata.evidencia || 'Referência a conferir'}{ata.cnpjProva && ' · CNPJ ' + ata.cnpjProva}{ata.itensProva && ' · Itens ' + ata.itensProva}</small></span>
      <Fonte registro={ata} acessoDocs={acessoDocs}/>
      {fonteRadar && aoPesquisar && <button onClick={() => aoPesquisar(ata.itemId)}>Ver no radar <ArrowUpRight/></button>}
      {edital && acessoDocs && aoDocumentos && <button onClick={() => aoDocumentos(edital.id)}><FolderOpen/> Kit do edital</button>}
    </div>
    {!!ata.itens.length && <Movimentos ata={ata} hoje={hoje} prova={situacao.prova}/>}
    <details>
      <summary>Histórico e aditivos ({lista(ata.historico).length})</summary>
      {lista(ata.aditivos).map(a => <div className="at-fonte" key={a.numero}>
        <strong>{data(a.data)} · Aditivo {a.numero}</strong>{a.descricao}
        {a.fim && <span>Vigência anterior até {data(a.fimAnterior)} · Nova data {data(a.fim)}</span>}
        <Fonte registro={a} acessoDocs={acessoDocs}/>
      </div>)}
      {lista(ata.historico).slice().reverse().map((h, i) => <p key={i}>{data(h.data)} · {h.evento}</p>)}
      {!lista(ata.historico).length && <p>Sem movimentações locais.</p>}
    </details>
    <div className="at-flex">
      {ata.arquivo === 'oculta' && <button className="at-primario" onClick={recuperar}><RotateCcw/> Recuperar</button>}
      {!ata.arquivo && <>
        <button className="at-primario" onClick={() => editar('editar')}><Pencil/> {ata.origem === 'Radar' ? 'Conferir e cadastrar' : 'Editar registro'}</button>
        {ata.etapa === 'oportunidade' && !situacao.arquivo && <button onClick={() => editar('interesse')}><Plus/> Registrar interesse</button>}
        {ata.numero && ata.etapa !== 'oportunidade' && <button onClick={() => editar('aditivo')}><FilePlus2/> Aditivo ou prorrogação</button>}
        <button className="at-fim" onClick={arquivar}><Archive/> {ata.etapa === 'oportunidade' ? 'Descartar' : 'Encerrar ou cancelar'}</button>
      </>}
    </div>
  </div>;
}

function Prazo({ ata, situacao: s }) {
  if (ata.arquivo) return <span className="at-prazo"><small>Arquivada em</small>{data(ata.arquivadaEm)}</span>;
  const dias = s.restante;
  const falta = dias === 0 ? 'Hoje' : dias === 1 ? 'Amanhã' : 'Em ' + dias + ' dias';
  return <span className="at-prazo" data-tom={dias < 0 ? 'erro' : s.venceLogo ? 'aviso' : ''}>
    <small>{s.usaPrazo ? 'Prazo' : ata.fim ? 'Vigência até' : 'Prazo'}{s.venceLogo && ' · ' + falta}</small>
    <strong>{data(s.usaPrazo ? ata.prazo : s.data)}</strong>
  </span>;
}

function Linha({ linha, aberta, alternar, ...props }) {
  const { ata, situacao: s } = linha;
  const minha = s.visao === 'minhas';
  const tom = s.arquivo ? 'neutro' : s.prova.confirmada ? 'ok' : s.chaveFiltro === 'incerta' || papelRegistrado(ata) ? 'aviso' : 'azul';
  const contexto = [ata.numero && 'Ata ' + ata.numero, ata.municipio, minha ? ata.responsavel : ata.portal].filter(Boolean).join(' · ');
  return <article className="at-linha" data-aberta={aberta}>
    <button className="at-resumo" aria-expanded={aberta} onClick={alternar}>
      <span className="at-nome"><strong>{ata.objeto}</strong><small>{contexto || ata.orgao}</small>
        {!minha && ata.compatibilidade && <small>{ata.compatibilidade}</small>}</span>
      <span className="at-estado"><span className="at-selo" data-tom={tom}>{s.status}</span>
        {minha && <small>{s.prova.confirmada ? <><CircleCheck/> Comprovada</> : 'Sem confirmação'}</small>}</span>
      <Prazo ata={ata} situacao={s}/>
      <span className="at-acao" data-tom={s.alerta ? 'erro' : ''}>
        <small>{s.arquivo ? 'Motivo' : s.alerta ? 'Pendência' : 'Próxima ação'}</small>
        {s.arquivo ? ata.motivo || (s.arquivo === 'prazo' ? 'Prazo de ingresso passado' : 'Fim da vigência') : s.proximo}
      </span>
      <ChevronDown className="at-seta"/>
    </button>
    {aberta && <Detalhe {...props} {...linha}/>}
  </article>;
}

function Arquivar({ ata, voltar, gravar, hoje }) {
  const oportunidade = ata.etapa === 'oportunidade';
  const [motivo, setMotivo] = useState('');
  const [arquivo, setArquivo] = useState(oportunidade ? 'oculta' : 'encerrada');
  return <form className="at-ficha" onSubmit={e => {
    e.preventDefault();
    gravar(registrarAta({ ...ata, motivo: motivo.trim(), arquivo, arquivadaEm: hoje }, ARQUIVO[arquivo] + ' · ' + motivo.trim(), hoje));
  }}>
    <h3>{ata.objeto}</h3>
    {!oportunidade && <label>Situação<select value={arquivo} onChange={e => setArquivo(e.target.value)}>
      <option value="encerrada">Encerrada</option><option value="cancelada">Cancelada</option>
    </select></label>}
    <label>Motivo<input required value={motivo} onChange={e => setMotivo(e.target.value)}/></label>
    <div className="at-flex"><button type="button" onClick={voltar}>Voltar</button>
      <button className="at-primario" disabled={!motivo.trim()} type="submit">{oportunidade ? 'Descartar oportunidade' : 'Mover para o histórico'}</button>
    </div>
  </form>;
}

function Radar({ pesquisa, erro, carregando }) {
  const consulta = pesquisa?.consultadoEm || pesquisa?.geradoEm;
  const incompleta = pesquisa?.cobertura?.parciais > 0 || pesquisa?.cobertura?.naoConsultados > 0;
  return <div className="at-radar" role={erro ? 'alert' : 'status'}>
    <Radio/><span>Radar · {consulta ? 'Última consulta em ' + data(consulta) : carregando ? 'Consultando…' : 'Sem consulta disponível'}
    {consulta && carregando && ' · Atualizando…'}
    {pesquisa?.antigo && ' · Relatório antigo'}
    {incompleta && ' · Cobertura parcial'}</span>
    {erro && <span className="at-erro">Falha na consulta. {typeof erro === 'string' ? erro : 'Confira a pesquisa.'}</span>}
  </div>;
}

export default function AtasLicitacoes(props) {
  const { sessao } = props;
  if (!sessao?.usuario || !podeAbrir('licitacoes', sessao)) return <p role="alert">Acesso a Licitações necessário.</p>;
  const chave = JSON.stringify([sessao.usuario, sessao.id, sessao.master, sessao.permissoes, sessao.vendedorId]);
  return <CarteiraAtas key={chave} {...props}/>;
}

function CarteiraAtas({ sessao, hoje, licitacoes = [], pesquisa, erroPesquisa, carregandoPesquisa,
  documentos, titulares, aoDocumentos, aoPesquisar }) {
  const exemplos = useMemo(() => import.meta.env.MODE === 'review' ?
    exemplosAtas(hoje, new URLSearchParams(globalThis.location?.search).get('cenario') === 'licitacoes-workspace') : [], [hoje]);
  const { itens, salvar, erro } = useCarteiraLocal('atas', sessao, exemplos);
  const [visao, setVisao] = useState('oportunidades');
  const [filtros, setFiltros] = useState(iniciais);
  const [aberta, setAberta] = useState('');
  const [ficha, setFicha] = useState(null);
  const [agora, setAgora] = useState(() => new Date().toISOString());
  useEffect(() => {
    const timer = setInterval(() => setAgora(new Date().toISOString()), 30000);
    return () => clearInterval(timer);
  }, []);
  const acessoDocs = podeAbrir('documentos', sessao);
  const gestao = { licitacoes: lista(licitacoes), pesquisa, acessoDocs, documentos: acessoDocs ? documentos : null,
    titulares: acessoDocs ? titulares : null, aoDocumentos, aoPesquisar };
  const registros = reunirAtas(itens, pesquisa, licitacoes);
  const linhas = registros.map(ata => ({ ata, situacao: situacaoAta(ata, hoje, agora) }));
  const grupo = linhas.filter(l => l.situacao.visao === visao);
  const confirmadas = linhas.filter(l => l.situacao.visao === 'minhas' && l.situacao.prova.confirmada).length;
  const filtradas = filtrarAtas(grupo, filtros).sort((a, b) => visao === 'historico' ?
    (b.ata.arquivadaEm || b.situacao.data).localeCompare(a.ata.arquivadaEm || a.situacao.data)
    : (a.situacao.data || '9999').localeCompare(b.situacao.data || '9999'));
  function mostrar(aba, id = '') { setVisao(aba); setAberta(id); setFiltros(iniciais); setFicha(null); }
  function gravar(ata) {
    const novos = itens.some(i => i.id === ata.id) ? itens.map(i => i.id === ata.id ? ata : i) : [...itens, ata];
    if (salvar(novos)) mostrar(situacaoAta(ata, hoje).visao, ata.id);
  }
  function editar(modo, ata) {
    setFicha({ modo, inicial: modo === 'interesse' ? { ...ata, etapa: 'interesse', conferido: false } : ata });
  }
  function filtro(chave, valor) { setFiltros({ ...filtros, [chave]: valor }); setAberta(''); }
  const voltar = () => setFicha(null);
  return <section className="at-painel" aria-label="Atas de registro de preços">
    {erro && <p className="at-erro" role="alert">{erro}</p>}
    {ficha ? (ficha.modo === 'arquivar' ? <Arquivar ata={ficha.inicial} {...{ voltar, gravar, hoje }}/> :
      <FichaAtasLicitacoes {...ficha} {...gestao} {...{ gravar, voltar, hoje }} existentes={registros}/>) : <>
      <div className="at-flex at-cabecalho">
        <h2>Atas de registro de preços</h2>
        <small>{itens.some(a => a.exemplo) ? 'Dados de demonstração' : 'Registros locais. Recarregar ou fechar a aba descarta as alterações.'}</small>
        <button className="at-primario at-fim" onClick={() => editar('novo', novaAta())}><Plus/> Novo registro</button>
      </div>
      <div className="at-abas">
        {visoes.map(([id, label, Icone]) => <button key={id} aria-pressed={visao === id} onClick={() => mostrar(id)}>
          <Icone/>{label}<b>{linhas.filter(l => l.situacao.visao === id).length}</b></button>)}
        <div className="at-confirmadas"><CircleCheck/>{confirmadas} {confirmadas === 1 ? 'participação comprovada' : 'participações comprovadas'}</div>
      </div>
      <div className="at-filtros">
        <label className="at-busca"><Search/><input aria-label="Buscar atas" type="search" placeholder="Objeto, órgão, processo ou item" value={filtros.busca} onChange={e => filtro('busca', e.target.value)}/></label>
        <select aria-label="Município" value={filtros.cidade} onChange={e => filtro('cidade', e.target.value)}>
          <option value="">Todos os municípios</option>
          {Array.from(new Set(grupo.map(l => l.ata.municipio).filter(Boolean))).sort().map(m => <option key={m}>{m}</option>)}
        </select>
        <select aria-label="Situação da ata" value={filtros.status} onChange={e => filtro('status', e.target.value)}>
          <option value="">Todas as situações</option>
          {Object.entries(situacoes[visao]).filter(([k]) => k !== 'oportunidade').map(([k, v]) => <option value={k} key={k}>{v}</option>)}
        </select>
        {visao !== 'historico' && <button aria-pressed={filtros.atencao} onClick={() => filtro('atencao', !filtros.atencao)}><ListFilter/> Atenção</button>}
        {Object.values(filtros).some(Boolean) && <button onClick={() => setFiltros(iniciais)}><X/> Limpar</button>}
      </div>
      {visao === 'oportunidades' && <Radar pesquisa={pesquisa} erro={erroPesquisa} carregando={carregandoPesquisa}/>}
      <div className="at-lista">
        {filtradas.map(l => <Linha key={l.ata.id} linha={l} hoje={hoje} gestao={gestao} aberta={aberta === l.ata.id}
          alternar={() => setAberta(aberta === l.ata.id ? '' : l.ata.id)}
          editar={modo => editar(modo, l.ata)} arquivar={() => editar('arquivar', l.ata)}
          recuperar={() => gravar(registrarAta({ ...l.ata, arquivo: '', motivo: '', arquivadaEm: '' }, 'Oportunidade recuperada', hoje))}/>)}
        {!filtradas.length && <div className="at-vazio"><Clock3/>{grupo.length ? 'Nenhum registro corresponde aos filtros.' :
          visao === 'oportunidades' ? 'Nenhuma oportunidade de registro de preços identificada.' :
          visao === 'minhas' ? 'Nenhuma participação registrada nesta sessão.' : 'Nenhum registro no histórico.'}</div>}
      </div>
    </>}
  </section>;
}
