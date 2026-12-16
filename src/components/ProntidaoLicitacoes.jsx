import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, CalendarClock, ChevronDown, CircleCheck, FileCheck2, HardHat, Building2, ScrollText, ListChecks, X } from 'lucide-react';
import { calcularProntidao, GRUPOS_PRONTIDAO } from '../lib/prontidao-licitacoes.mjs';
import { CATEGORIAS_KIT } from '../lib/painel-documentos-licitacoes.mjs';
import { dataValida } from '../lib/calc/documentos.js';
import './prontidao-licitacoes.css';

const icones = { todos: ListChecks, certidoes: ScrollText, seguranca: HardHat, atestados: FileCheck2, empresa: Building2 };
const nomes = { ...CATEGORIAS_KIT, prazos: 'Vencem em até 30 dias', todos: 'Geral' };
const vazio = [];
const textoAcao = i => {
  if (i.dispensado) return 'Não se aplica';
  if (i.motivo) return i.motivo;
  if (!i.grupo) return 'Classificar requisito';
  if (i.estado === 'semPrazo') return 'Sem vencimento';
  return i.prazo ? 'Programar renovação' : 'Em dia';
};
const nomeEdital = e => e.nome || e.edital || e.identificacao || 'Edital sem título';

function Barra({ id, valor, aberta, abrir }) {
  const Icone = icones[id];
  const { total, atendidos, pendentes, percentual, rotulo, incertos } = valor;
  const tom = percentual == null ? 'sem-base' : percentual === 100 ? 'ok' : id === 'todos' ? 'geral' : percentual >= 70 ? 'atencao' : 'critico';
  return <button type="button" className="lpr-barra" data-tom={tom} aria-expanded={aberta} onClick={abrir}>
    <span className="lpr-nome"><Icone size={15}/>{nomes[id]}</span>
    <span className="lpr-numeros"><strong>{rotulo}</strong>{total > 0 && <span>{atendidos}/{total}</span>}</span>
    <span className="lpr-trilho" aria-hidden="true"><span style={{ width: (percentual ?? 0) + '%' }}/></span>
    <span className="lpr-descricao">{incertos ? incertos + ' a conferir' : !total ? valor.itens.length ? 'Dispensa justificada' : 'Sem requisitos'
      : pendentes ? pendentes + (pendentes === 1 ? ' pendência' : ' pendências') : 'Sem pendências'}</span>
  </button>;
}

function Detalhe({ modelos, referencias, alterarReferencias, recorte, id, edital, editaisPorDocumento, aoVer, fechar, classificar, confirmar, confirmacoes }) {
  const [todos, setTodos] = useState(false);
  const mostrarTodos = todos || recorte.pendentes === 0;
  const itens = recorte.itens.filter(i => mostrarTodos || (!i.dispensado && (i.motivo || !i.grupo || i.conferir)));
  return <div className="lpr-detalhe">
    <div className="lpr-linha">
      <strong>{id === 'todos' ? 'Requisitos' : nomes[id]}</strong>
      {recorte.pendentes > 0 && <button onClick={() => setTodos(!todos)}>{todos ? 'Só pendências' : 'Mostrar todos'}</button>}
      <button className="lpr-fechar" aria-label="Fechar detalhes da prontidão" onClick={fechar}><X size={16}/></button>
    </div>
    <p>{edital ? 'Cada requisito usa a versão vinculada ao kit. Confira se o edital exige prazo adicional.'
      : 'A base inclui os documentos vinculados a Licitações e os requisitos adicionais marcados. Alertas por serviço só entram no cálculo quando exigidos no kit de um edital.'}</p>
    {!edital && id === 'todos' && !!modelos.length && <details className="lpr-modelos">
      <summary>Definir requisitos adicionais da empresa</summary>
      <p>Marque os documentos exigidos que ainda faltam no acervo. A seleção vale nesta sessão e não altera os editais.</p>
      <div>{modelos.map(i => <label key={i.id}>
        <input type="checkbox" checked={referencias.includes(i.id)} onChange={e => alterarReferencias(i.id,e.target.checked)}/> {i.nome}
      </label>)}</div>
    </details>}
    {!itens.length && <div className="lpr-vazio">{edital ? 'Confira o edital e cadastre os requisitos no kit.' : 'Nenhum registro confirmado neste grupo.'}
      <button onClick={() => aoVer()}>{edital ? 'Abrir kits por edital' : 'Abrir documentos'}<ArrowUpRight size={14}/></button></div>}
    <div className="lpr-rolagem">
      {itens.map(i => <div key={i.id} className="lpr-requisito" data-estado={i.estado}>
        <div><strong>{i.nome}</strong><small>{i.responsavel || 'A definir'}{i.prazo && ' · ' + i.prazo}{dataValida(i.validade) && ' · ' + i.validade.split('-').reverse().join('/')}</small></div>
        <div><b>{textoAcao(i)}</b>
          {i.detalhe && <small>{i.detalhe}</small>}
          {!edital && editaisPorDocumento.get(i.documentoId)?.map(e =>
            <small key={e.id}>Conferir versão no kit · {nomeEdital(e)}</small>)}
          {i.classificar && <select value={i.grupo || ''} aria-label={'Grupo de ' + i.nome} onChange={e => classificar(i.id, e.target.value)}>
            <option value="">Definir grupo</option>{GRUPOS_PRONTIDAO.map(g => <option key={g} value={g}>{nomes[g]}</option>)}</select>}
          {i.revisao && <label><input type="checkbox" checked={confirmacoes.has(i.revisao)} onChange={e => confirmar(i.revisao, e.target.checked)}/> Conferi a assinatura ou autenticação desta versão</label>}
        </div>
        <button onClick={() => aoVer(i)}>{edital ? 'Abrir kit' : i.modelo ? 'Abrir documentos' : 'Ver documento'}<ArrowUpRight size={14}/></button>
      </div>)}
    </div>
  </div>;
}

export default function ProntidaoLicitacoes({ acervo, editais, erroEditais, editalInicial, aoDocumentos, naAbaDocumentos }) {
  const { base, permitido, hoje, atualizar } = acervo;
  const [aberta, setAberta] = useState(() => !globalThis.matchMedia?.('(max-width: 640px)').matches);
  const [categoria, setCategoria] = useState('');
  const [escolha, setEscolha] = useState('');
  const [empresa, setEmpresa] = useState('');
  const [prazos, setPrazos] = useState({});
  const [listas, setListas] = useState({});
  const [classificacoes, setClassificacoes] = useState({});
  const [confirmacoes, setConfirmacoes] = useState(new Set());
  const opcoes = base?.titulares || vazio;
  const titularId = opcoes.length === 1 ? opcoes[0].id : empresa;
  useEffect(() => {
    if (editalInicial) { setEscolha(editalInicial); setCategoria(''); }
  }, [editalInicial]);
  const referencias = listas[titularId] || vazio;
  const alterarReferencias = (id, marcada) => setListas(listasAtuais => {
    const filtradas = (listasAtuais[titularId] || vazio).filter(item => item !== id);
    return { ...listasAtuais, [titularId]: marcada ? [...filtradas, id] : filtradas };
  });
  const editalId = escolha || editalInicial;
  const edital = editalId && editalId !== 'geral' ? editais?.find(e => e.id === editalId) : null;
  const prazoEdital = edital && !edital.origemPesquisa?.pendente && dataValida(edital.validade) ? edital.validade : '';
  const dataExigida = prazos[editalId] > prazoEdital ? prazos[editalId] : prazoEdital;
  const pronto = useMemo(() => {
    if (!base?.documentos || !titularId || !opcoes.some(t => t.id === titularId)) return null;
    return calcularProntidao({ ...base, hoje, edital, titularId, dataExigida, referencias, classificacoes, confirmacoes });
  }, [base, hoje, edital, titularId, opcoes, dataExigida, referencias, classificacoes, confirmacoes]);
  const editaisPorDocumento = useMemo(() => {
    const mapa = new Map();
    if (edital || !titularId || erroEditais) return mapa;
    const porId = new Map((editais || []).map(e => [e.id,e]));
    for (const k of base?.kits || []) {
      const alvo = porId.get(k.licitacaoId);
      if (k.estado === 'lixeira' || k.titularId !== titularId || !alvo || !['participar','avaliar','enviada'].includes(alvo.status)) continue;
      for (const r of k.requisitos || []) {
        if (r.restrito || r.dispensado || !r.documentoId) continue;
        if (!mapa.has(r.documentoId)) mapa.set(r.documentoId, []);
        const lista = mapa.get(r.documentoId);
        if (!lista.includes(alvo)) lista.push(alvo);
      }
    }
    return mapa;
  }, [base, editais, edital, erroEditais, titularId]);
  if (!permitido) return null;
  const prazosCurtos = (pronto?.todos.itens || []).filter(i => i.prazo && i.prazo !== 'Vencido' && !i.dispensado)
    .sort((a,b) => a.validade.localeCompare(b.validade));
  const selecaoInvalida = editalId && editalId !== 'geral' && !edital;
  const falha = base?.erro || (edital && erroEditais ? 'Não foi possível conferir os editais.' : '') || (edital && !Array.isArray(base?.kits) && base?.documentos ? 'Kits indisponíveis. Atualize a consulta.' : '');
  const aviso = falha || (!base ? 'Conferindo documentos…' : selecaoInvalida ? editais ? 'Edital indisponível.' : 'Buscando edital…' :
    !pronto ? opcoes.length ? 'Selecione a empresa para conferir a documentação.' : 'Cadastre a empresa na aba Documentos para começar.' : '');
  const abrir = item => {
    setCategoria('');
    aoDocumentos(edital?.id || '', item?.documentoId || '', titularId, item?.modelo ? item.nome : '');
  };
  const marcar = (id, valor) => setConfirmacoes(antigas => {
    const novas = new Set(antigas);
    if (valor) novas.add(id); else novas.delete(id);
    return novas;
  });
  return <section className="lpr-prontidao" aria-label="Prontidão documental">
    <div className="lpr-topo">
      <button type="button" className="lpr-titulo" onClick={() => setAberta(!aberta)} aria-expanded={aberta}>
        <ChevronDown size={15}/>Prontidão documental
        {!aberta && !aviso && <b>{pronto.todos.rotulo}</b>}
      </button>
      {aberta && !aviso && !!prazosCurtos.length && <button className="lpr-vencimentos" type="button"
        aria-expanded={categoria === 'prazos'} onClick={() => setCategoria(categoria === 'prazos' ? '' : 'prazos')}>
        <CalendarClock size={14}/>{prazosCurtos.length} a vencer em até 30 dias</button>}
      {opcoes.length > 1 && <select aria-label="Empresa da prontidão" value={titularId} onChange={e => { setEmpresa(e.target.value); setCategoria(''); }}>
        <option value="">Escolha a empresa</option>{opcoes.map(t => <option key={t.id} value={t.id}>{t.nome}</option>)}
      </select>}
      {edital && aberta && <label className="lpr-prazo">Exigir validade até<input type="date" min={prazoEdital || undefined}
        value={dataExigida} onChange={e => { const valor = e.target.value; setPrazos(p => ({ ...p, [edital.id]: valor >= prazoEdital ? valor : '' })); }}/></label>}
      <select aria-label="Base da prontidão" value={editalId || 'geral'} onChange={e => { setEscolha(e.target.value); setCategoria(''); }}>
        <option value="geral">Geral · {opcoes.find(t => t.id === titularId)?.nome || 'Empresa'}</option>
        {selecaoInvalida && <option value={editalId}>Edital indisponível</option>}
        {erroEditais ? <option disabled>Consulta de editais indisponível</option> : !!editais?.length && <optgroup label="Por edital">
          {editais.map(e => <option key={e.id} value={e.id}>{nomeEdital(e)}</option>)}
        </optgroup>}
      </select>
    </div>
    {aberta && (aviso ? <div className="lpr-vazio" role="status">{aviso}
      {falha && !naAbaDocumentos && <button onClick={atualizar}>Tentar novamente</button>}</div> : <>
      <div className="lpr-barras">{['todos', ...GRUPOS_PRONTIDAO].map(id => <Barra key={id} id={id} valor={pronto[id]}
        aberta={categoria === id} abrir={() => setCategoria(categoria === id ? '' : id)}/>)}</div>
      {pronto.todos.percentual === 100 && <p className="lpr-ok"><CircleCheck size={15}/> Documentação pronta para conferência</p>}
      {!categoria && !pronto.todos.itens.length && <div className="lpr-vazio">{edital ? 'Edital sem requisitos cadastrados para esta empresa.' : 'Sem documentos vinculados a Licitações.'}
        <button onClick={() => abrir()}>{edital ? 'Abrir kits por edital' : 'Abrir documentos'}<ArrowUpRight size={14}/></button></div>}
      {categoria && <Detalhe key={categoria} editaisPorDocumento={editaisPorDocumento}
        modelos={pronto.modelos} referencias={referencias} alterarReferencias={alterarReferencias}
        recorte={categoria === 'prazos' ? { itens: prazosCurtos, pendentes: 0 } : pronto[categoria]} id={categoria} edital={edital} aoVer={abrir}
        fechar={() => setCategoria('')} classificar={(id, g) => setClassificacoes(atual => ({ ...atual, [id]: g }))}
        confirmar={marcar} confirmacoes={confirmacoes}/>}
    </>)}
  </section>;
}
