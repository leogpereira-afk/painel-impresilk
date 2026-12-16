import { useMemo, useState } from 'react';
import {
  Archive, ArrowLeft, Bell, Building2, Check, ChevronDown, CircleAlert, CircleCheck, CircleX,
  Clock3, Copy, Download, ExternalLink, Eye, FileCheck2, FileMinus2, Files, FolderOpen, HardHat,
  Landmark, Link2, ListChecks, Paperclip, Pencil, Plus, RefreshCw, Search, ScrollText, X,
} from 'lucide-react';
import { ATALHOS_DRIVE_LICITACOES, CONTA_LICITACOES, textoContaLicitacoes } from '../lib/licitacoes-kit-habilitacao.mjs';
import { CATEGORIAS_KIT, FILTROS_KIT, painelDocumentos } from '../lib/painel-documentos-licitacoes.mjs';
import { impactoDocumentosLicitacoes } from '../lib/impacto-documentos-licitacoes.mjs';
import { dataValida } from '../lib/calc/documentos.js';
import { linkExibivelDocumento, rotuloLinkDocumento, textoBuscaDocumento } from '../lib/calc/documentos-licitacoes.js';
import { EMISSORES_KIT } from '../lib/emissores-licitacoes.mjs';
import './licitacoes-operacao.css';

const CAMPOS_CONTA = [
  ['banco', 'Banco', valor => valor.banco + ' (' + valor.codigo + ')'],
  ['agencia', 'Agência', valor => valor.agencia],
  ['conta', 'Conta corrente', valor => valor.conta],
];
const indicadores = [
  ['todos', 'Total', Files], ['regular', 'Regulares', CircleCheck], ['atencao', 'Até 30 dias', Clock3],
  ['vencido', 'Vencidos', CircleX], ['pendente', 'Pendentes', CircleAlert], ['semArquivo', 'Sem arquivo', FileMinus2],
];
const icones = { certidoes: ScrollText, seguranca: HardHat, atestados: FileCheck2, empresa: Building2 };
const data = valor => dataValida(valor) ? valor.split('-').reverse().join('/') : '—';

function prazo(dias) {
  if (!Number.isFinite(dias)) return '';
  if (dias === 0) return 'Vence hoje';
  if (dias === 1) return 'Vence amanhã';
  if (dias < 0) return 'Há ' + -dias + (dias === -1 ? ' dia' : ' dias');
  return 'Em ' + dias + ' dias';
}

const simular = import.meta.env?.MODE === 'review' && new URLSearchParams(globalThis.location?.search).get('mostra') === 'prontidao';
function Conta() {
  const conta = simular ? { banco:'Banco de demonstração', codigo:'000', agencia:'Exemplo', conta:'Exemplo' } : CONTA_LICITACOES;
  const [copiado, setCopiado] = useState('');
  async function copiar(valor, id) {
    try { await navigator.clipboard.writeText(valor); setCopiado(id); }
    catch { setCopiado('erro'); }
  }
  return <div className="ld-conta">
    {CAMPOS_CONTA.map(([id, nome, obter]) => <button key={id} onClick={() => copiar(obter(conta), id)}
      title={'Copiar ' + nome} aria-label={'Copiar ' + nome}>
      <span>{nome}</span><b>{obter(conta)}</b>{copiado === id ? <Check/> : <Copy/>}
    </button>)}
    <button className="ld-botao" onClick={() => copiar(textoContaLicitacoes(conta), 'tudo')}><Copy/>Copiar conta completa</button>
    <span role="status">{copiado && (copiado === 'erro' ? 'Selecione e copie os dados manualmente.' : 'Copiado')}</span>
  </div>;
}

function Impacto({ impacto, abrir }) {
  if (!impacto.disponivel) return <span>Não foi possível cruzar os editais e os documentos. Confira os kits por edital.</span>;
  return <div className="ld-impacto">
    <div><strong>{impacto.comKit} de {impacto.total} editais selecionados com requisitos cadastrados</strong>
      <button className="ld-botao" onClick={abrir}>Kits por edital</button></div>
    {impacto.afetadas.map(e => <div key={e.id}><b>{e.nome}{e.data && ' · ' + data(e.data)}</b>
      <ul>{e.motivos.map((m, i) => <li key={i}>{m.nome} · {m.motivo}</li>)}</ul></div>)}
    {impacto.semKit.map(e => <div key={e.id}>{e.nome} · Sem requisitos vinculados</div>)}
    {impacto.semAcompanhamento.map(e => <div key={e.id}>{e.nome} · Sem acompanhamento</div>)}
    <small>O cruzamento considera os requisitos registrados. Confira o edital antes do envio.</small>
  </div>;
}

function Historico({ doc, baixar, ocupado }) {
  const anexos = (lista, versao) => lista.map(a => <button className="ld-botao" key={a.id}
    disabled={ocupado} onClick={() => baixar(doc, versao, a.id)}><Download/>{a.nome}</button>);
  return <div className="ld-historico">
    {!!doc.anexos?.length && <div>{anexos(doc.anexos)}</div>}
    <b>Histórico de versões</b>
    {!doc.versoes?.length && <span>Sem versões anteriores.</span>}
    {[...(doc.versoes || [])].reverse().map(v => <div key={v.id}>
      <span>{v.arquivo?.nome || 'Versão registrada'} · Emissão {data(v.emissao)} · {v.semVencimento ? 'Sem vencimento' : 'Vencimento ' + data(v.validade)}</span>
      {v.observacao && <span>{v.observacao}</span>}
      {v.anexos?.length ? anexos(v.anexos, v.id) : v.arquivo && <button className="ld-botao" disabled={ocupado} onClick={() => baixar(doc, v.id)}><Download/>Baixar versão</button>}
    </div>)}
  </div>;
}

function LinhaDocumento({ item, editais, empresa, acoes }) {
  const [aberto, setAberto] = useState(false);
  const { documento: doc, nome, statusKit, driveId, situacao, nomeResponsavel } = item;
  const { ocupado, aoNovo, aoEditar, aoVisualizar, aoBaixar, aoVincular } = acoes;
  const link = linkExibivelDocumento(doc?.linkOficial);
  const emissor = EMISSORES_KIT[item.id];
  const Icone = icones[item.categoria];
  const abrir = () => setAberto(valor => !valor);
  const edicao = () => doc ? aoEditar(doc) : aoNovo(nome, empresa);
  const acao = doc ? 'Editar ' + nome : 'Anexar ' + nome;
  const detalhes = 'Detalhes e histórico de ' + nome;
  const prazoTexto = item.rotulo === 'Conferir datas' && situacao.dias < 0 ? '' : prazo(situacao.dias);
  const condicional = item.servico && !item.temArquivo && !item.alerta && ['Sem arquivo', 'Pendente'].includes(item.rotulo);
  const mostrarNorma = item.norma && !nome.toUpperCase().replace(/[\s._‐‑–-]+/g, '').includes(item.norma.replace('-', ''));
  return <article className="ld-item" data-estado={condicional ? 'servico' : statusKit}>
    <div className="ld-grade">
      <button className="ld-nome" aria-expanded={aberto} onClick={abrir}>
        <span className="ld-simbolo"><Icone/></span>
        <span><b>{mostrarNorma && item.norma + ' · '}{nome}</b><small>
          {item.prioridade ? <><em>Prioritário</em> · {item.prioridade}</> : item.servico || doc?.orgaoEmissor || CATEGORIAS_KIT[item.categoria]}
          <span className="ld-mobile"> · {nomeResponsavel}</span>
          {acoes.variasEmpresas && doc && <span> · {doc.titularNome || acoes.empresas.find(t => t.id === doc.titularId)?.nome || 'Sem empresa'}</span>}
          {!!editais.length && <em> · Ver impacto</em>}</small></span>
      </button>
      <div className="ld-estado"><span className="ld-selo" title={item.servico || (!doc ? situacao.rotulo : undefined)}>{condicional ? 'Por serviço' : item.rotulo}</span></div>
      <div className="ld-data"><small>Emissão</small>{data(doc?.emissao)}</div>
      <div className="ld-data ld-vencimento"><small>Vencimento</small>{doc?.semVencimento && !doc.validade ? 'Sem prazo' : data(doc?.validade)}
        {prazoTexto && <em className={item.alerta ? 'ld-alerta' : ''}>{prazoTexto}</em>}</div>
      <div className="ld-responsavel"><small>Responsável</small>{nomeResponsavel}</div>
      <div className="ld-acoes">
        {doc?.temArquivo ? <>
          <button disabled={ocupado} aria-label={'Visualizar ' + nome} title="Visualizar" onClick={() => aoVisualizar(doc)}><Eye/></button>
          <button disabled={ocupado} aria-label={'Baixar ' + nome} title="Baixar" onClick={() => aoBaixar(doc)}><Download/></button>
        </> : driveId ? <>
          <a href={link} target="_blank" rel="noopener noreferrer" aria-label={'Visualizar ' + nome + ' no Drive'} title="Visualizar no Drive"><Eye/></a>
          <a href={'https://drive.google.com/uc?export=download&id=' + driveId} target="_blank" rel="noopener noreferrer" aria-label={'Baixar ' + nome + ' pelo Drive'} title="Baixar pelo Drive"><Download/></a>
        </> : <>
          {link && <a href={link} target="_blank" rel="noopener noreferrer" title={rotuloLinkDocumento(link)} aria-label={rotuloLinkDocumento(link) + ' · ' + nome}><FolderOpen/></a>}
          <button className="ld-anexar" disabled={ocupado} onClick={edicao} aria-label={'Anexar ' + nome}><Paperclip/>Anexar</button>
        </>}
        {item.temArquivo && <button disabled={ocupado} title="Editar" aria-label={acao} onClick={edicao}><Pencil/></button>}
        <button className="ld-expandir" aria-label={detalhes} title="Detalhes e histórico" aria-expanded={aberto} onClick={abrir}><ChevronDown/></button>
      </div>
    </div>
    {aberto && <div className="ld-detalhes">
      <div className="ld-info">
        <span>{CATEGORIAS_KIT[item.categoria]} · {doc?.orgaoEmissor || 'Emissor não informado'} · {nomeResponsavel}</span>
        {doc?.observacao && <p>{doc.observacao}</p>}
        {item.servico && <p>Verifique a atividade, o contrato e o edital. Se houver exigência, vincule a comprovação ao kit específico.</p>}
        {!doc && !item.servico && <p>{situacao.rotulo}. Confira se o edital exige esse item.</p>}
        {doc && !item.temArquivo && <p>{link ? 'Há um link de consulta, mas falta vincular o arquivo individual.' : 'Sem arquivo vinculado.'}</p>}
        {item.rotulo === 'Conferir datas' && <p>{situacao.rotulo}</p>}
        {editais.map((e, i) => <p key={i}><b>{e.nome}</b> · {e.motivo}</p>)}
      </div>
      <div className="ld-links">
        {doc && <button className="ld-botao" disabled={ocupado} onClick={() => aoEditar(doc, true)}><RefreshCw/>Renovar</button>}
        {doc && <button className="ld-botao" disabled={ocupado} onClick={edicao}><Pencil/>Editar</button>}
        {!doc && <button className="ld-botao" disabled={ocupado} onClick={aoVincular}><Link2/>Vincular existente</button>}
        {link && <a href={link} target="_blank" rel="noopener noreferrer"><ExternalLink/>{rotuloLinkDocumento(link)}</a>}
        {emissor && emissor !== link && <a href={emissor} target="_blank" rel="noopener noreferrer"><ExternalLink/>Portal do emissor</a>}
      </div>
      {doc && <Historico doc={doc} baixar={aoBaixar} ocupado={ocupado}/>}
    </div>}
  </article>;
}

export default function OperacaoLicitacoes({
  documentos = [], pessoas = [], titulares = [], hoje, licitacoes, kits, gruposInteresse,
  secao = 'documentos', foco, aoMudarSecao, carregando, desatualizado, aoAtualizar, aoBaixarKit, ...acoes
}) {
  const [aba, setAba] = useState('todos');
  const [filtro, setFiltro] = useState('todos');
  const [busca, setBusca] = useState(() => foco?.modelo || documentos.find(d => d.id === foco?.documentoId)?.nome || '');
  const [empresa, setEmpresa] = useState(foco?.titularId || '');
  const [alvo, setAlvo] = useState(foco?.documentoId || '');
  const [painel, setPainel] = useState('');
  const empresaId = titulares.some(t => t.id === empresa) ? empresa : '';
  const itens = useMemo(() => painelDocumentos(documentos.filter(d => !empresaId || d.titularId === empresaId),
    hoje, pessoas), [documentos, hoje, pessoas, empresaId]);
  const impacto = useMemo(() => impactoDocumentosLicitacoes({ licitacoes, kits, documentos, hoje, gruposInteresse }),
    [licitacoes, kits, documentos, hoje, gruposInteresse]);
  const alertas = itens.filter(i => i.alerta).sort((a, b) => a.situacao.dias - b.situacao.dias);
  const termo = textoBuscaDocumento(busca);
  const recorte = itens.filter(i => (!alvo || i.documento?.id === alvo) && (aba === 'todos' || i.categoria === aba) && i.termo.includes(termo));
  const grupo = recorte.filter(i => !i.servico);
  const visiveis = grupo.filter(FILTROS_KIT[filtro]);
  const porServico = recorte.filter(i => i.servico && FILTROS_KIT[filtro](i));
  const filtrado = !!termo || filtro !== 'todos' || aba !== 'todos';
  const mudar = id => setPainel(anterior => anterior === id ? '' : id);
  const limpar = () => { setAlvo(''); setBusca(''); setAba('todos'); setFiltro('todos'); };
  const abrirKits = () => { setPainel(''); aoMudarSecao('kits'); };
  const ocupacao = acoes.ocupado || carregando;
  const impactos = impacto.afetadas.length + impacto.semKit.length + impacto.semAcompanhamento.length;

  const legenda = <div className="ld-grade ld-legenda" aria-hidden="true"><span>Documento</span><span>Situação</span><span>Emissão</span><span>Vencimento</span><span>Responsável</span><span>Ações</span></div>;
  const linha = item => <LinhaDocumento key={item.id + ':' + (item.documento?.id || '')} item={item}
    acoes={{ ...acoes, variasEmpresas: titulares.length > 1 && !empresaId, empresas: titulares }}
    empresa={empresaId} editais={impacto.porDocumento.get(item.documento?.id) || []}/>;

  if (secao !== 'documentos') return <div className="ld-painel ld-voltar">
    <button className="ld-botao" onClick={() => aoMudarSecao('documentos')}><ArrowLeft/>Voltar a Documentos</button>
  </div>;

  return <section className="ld-painel" aria-label="Documentos de licitações">
    <header className="ld-topo">
      <h2>Documentos</h2>
      <div className="ld-atalhos">
        <button aria-label="Conta bancária" aria-expanded={painel === 'conta'} onClick={() => mudar('conta')}><Landmark/><span>Conta<span className="ld-ext"> bancária</span></span><ChevronDown/></button>
        <button aria-label="Google Drive" aria-expanded={painel === 'drive'} onClick={() => mudar('drive')}><FolderOpen/><span><span className="ld-ext">Google </span>Drive</span><ChevronDown/></button>
      </div>
      <div className="ld-comandos">
        <button className="ld-botao" onClick={abrirKits}><ListChecks/>Kits por edital</button>
        <button className="ld-botao" disabled={ocupacao || desatualizado} onClick={() => mudar('zip')} aria-expanded={painel === 'zip'}><Archive/>Baixar kit</button>
        <button className="ld-botao ld-principal" onClick={() => acoes.aoNovo('', empresaId)} disabled={acoes.ocupado}><Plus/>Novo documento</button>
      </div>
    </header>
    <div hidden={painel !== 'conta'} className="ld-extra"><Conta/></div>
    <div hidden={painel !== 'drive'} className="ld-extra ld-links">
      {simular ? <span>Os atalhos privados do Drive ficam desativados nesta demonstração.</span> : ATALHOS_DRIVE_LICITACOES.map(a => <a key={a.id} href={a.url} target="_blank" rel="noopener noreferrer"><ExternalLink/>{a.rotulo}</a>)}
    </div>
    {painel === 'zip' && <div className="ld-extra ld-pacote">
      <span>O kit geral inclui os anexos válidos da empresa e um índice de pendências. Requisitos por serviço ficam fora do ZIP geral. Os filtros de busca não alteram o ZIP. Baixe os arquivos do Drive separadamente.</span>
      {titulares.length > 1 && !empresaId ? <b>Selecione uma empresa abaixo.</b> :
        <button className="ld-botao" disabled={ocupacao || desatualizado} onClick={() => { setPainel(''); aoBaixarKit(itens); }}><Download/>Gerar ZIP</button>}
    </div>}

    <div className="ld-indicadores" role="group" aria-label="Filtrar por situação">
      {indicadores.map(([id, titulo, Icone]) => <button key={id} data-estado={id} aria-pressed={filtro === id}
        title={({ regular: 'Em dia ou sem vencimento, com arquivo individual', atencao: 'Vencem de hoje até 30 dias', semArquivo: 'Inclui pendências sem arquivo individual', todos: 'Documentos gerais, sem os alertas por serviço' })[id]}
        onClick={() => setFiltro(filtro === id ? 'todos' : id)}>
        <Icone/><strong>{grupo.filter(FILTROS_KIT[id]).length}</strong><span>{titulo}</span>
      </button>)}
    </div>
    <div className="ld-lista">
      <div className="ld-abas" role="group" aria-label="Tipos de documento">
        {Object.entries(CATEGORIAS_KIT).map(([id, nome]) => <button key={id} aria-pressed={aba === id} onClick={() => setAba(id)}>{nome}</button>)}
      </div>
      <div className="ld-barra">
        <label className="ld-busca"><Search/><input type="search" aria-label="Buscar no kit" placeholder="Buscar documento, órgão ou responsável" value={busca} onChange={e => { setAlvo(''); setBusca(e.target.value); }}/></label>
        {titulares.length > 1 && <select aria-label="Empresa do kit" value={empresaId} onChange={e => { setAlvo(''); setEmpresa(e.target.value); }}><option value="">Todas as empresas</option>{titulares.map(t => <option key={t.id} value={t.id}>{t.nome}</option>)}</select>}
        <div className="ld-util">
          <button aria-expanded={painel === 'prazos'} onClick={() => mudar('prazos')}><Bell/>Alertas <b>{alertas.length}</b></button>
          <button aria-expanded={painel === 'impacto'} onClick={() => mudar('impacto')}><ListChecks/>Impacto nos editais {impacto.disponivel && <b>{impactos}</b>}</button>
          <button onClick={() => aoMudarSecao('acervo')} title="Cadastrar empresas e gerenciar vínculos"><Files/>Acervo</button>
          <button disabled={ocupacao} onClick={aoAtualizar} aria-label="Atualizar painel" title="Atualizar painel"><RefreshCw/></button>
        </div>
      </div>
      {painel === 'prazos' && <div className="ld-extra ld-prazos">
        <strong>Vencidos e próximos vencimentos · {data(hoje)} em Brasília</strong>
        {!alertas.length && <span>Nenhum vencimento registrado nos próximos 30 dias ou em atraso.</span>}
        {alertas.map(i => <button key={i.id} onClick={() => { limpar(); setBusca(i.nome); setPainel(''); }}>
          <b>{i.alerta}</b><span>{i.nome}{i.servico && ' · Por serviço'}</span>{data(i.documento.validade)}
        </button>)}
      </div>}
      {painel === 'impacto' && <div className="ld-extra"><Impacto impacto={impacto} abrir={abrirKits}/></div>}
      {filtrado && <div className="ld-recorte"><span role="status">{visiveis.length} de {itens.filter(i => !i.servico).length} documentos gerais{!!porServico.length && <> · {porServico.length} por serviço</>}</span>
        <button onClick={limpar}><X/>Limpar filtros</button></div>}
      {!!porServico.length && <details className="ld-servicos" key={termo + alvo + filtro} open={!!termo || !!alvo || !visiveis.length}>
        <summary><Bell/><strong>Requisitos conforme o serviço</strong><span>{porServico.length}</span><ChevronDown/></summary>
        <p>Esses alertas ficam fora do percentual e do ZIP geral. Se a atividade ou o contrato exigir, inclua a comprovação no kit do edital.</p>
        {legenda}
        {porServico.map(linha)}
      </details>}
      {!!visiveis.length && legenda}
      {visiveis.map(linha)}
      {!visiveis.length && !porServico.length && <div className="ld-vazio">Nenhum documento encontrado. <button onClick={limpar}>Limpar filtros</button></div>}
      <footer className="ld-rodape">
        <span>Itens de referência · Confirme as exigências de cada edital. Os filtros de prazo e arquivo podem se sobrepor.</span>
        <button onClick={acoes.aoVincular} disabled={acoes.ocupado}><Link2/>Vincular documento existente</button>
      </footer>
    </div>
  </section>;
}
