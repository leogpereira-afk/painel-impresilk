import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Database, Download, FileSpreadsheet, Import } from 'lucide-react';
import JanelaFormulario from './JanelaFormulario.jsx';
import { getSessao, podeAbrir } from '../lib/sessao.js';
import { normalizarNome } from '../lib/calc/marketing-csv.js';
import { cnpjLimpo, dataBR } from '../lib/licitacoes-industrias.mjs';
import { lerPlanilhaIndustrias, modeloCsvIndustrias, previaIndustrias, confirmarSelecao } from '../lib/importar-industrias.mjs';
import { consultarCarteiraIndustrias, podeImportarCarteira } from '../services/importar-industrias.js';
import './importar-industrias.css';

const modelo = 'data:text/csv;charset=utf-8,' + encodeURIComponent('\ufeff' + modeloCsvIndustrias);
const chave = s => JSON.stringify([s?.usuario, s?.id, s?.vendedorId, s?.master, s?.permissoes]);

function Linha({ linha, marcadas, alternar, salvando }) {
  const { registro: r, erro, aviso } = linha;
  const repetida = linha.repetidos?.some(id => id !== r.id && marcadas.has(id));
  const produtos = r.produtos || [], contatos = r.contatos || [];
  return <li className={erro ? 'imp-ind-erro' : ''}>
    <label>
      <input type="checkbox" checked={marcadas.has(r.id)} disabled={!!erro || repetida || salvando} onChange={() => alternar(r.id)} />
      <span>
        <strong>{r.nome || 'Sem nome'}{r.unidade && ' · ' + r.unidade}</strong>
        <small>{[linha.linha && 'Linha ' + linha.linha, r.cidade, r.cnpj && 'CNPJ ' + r.cnpj, r.clienteId && 'ID ' + r.clienteId].filter(Boolean).join(' · ')}</small>
      </span>
      <span>{r.origem}<small>{r.responsavel || 'Sem responsável'}</small></span>
    </label>
    {(erro || aviso) && <p>{erro || aviso}</p>}
    {!erro && <details>
      <summary>{contatos.length} {contatos.length === 1 ? 'contato' : 'contatos'} · {produtos.length} {produtos.length === 1 ? 'produto' : 'produtos'}{r.crmIds?.length ? ' · CRM com ' + r.crmIds.length + (r.crmIds.length === 1 ? ' oportunidade' : ' oportunidades') : ''}</summary>
      <div>{[r.segmento, r.proximaAcao].filter(Boolean).join(' · ')}</div>
      {contatos.map(c => <div key={c.id}>{[c.nome, c.cargo, c.area, c.telefone, c.whatsapp, c.email].filter(Boolean).join(' · ')}</div>)}
      {produtos.map(p => <div key={p.id}>{[p.nome, p.categoria, p.setor, p.estado === 'fornecido'
        ? `O.S. ${p.os} · ${dataBR(p.ultimaVenda)}${p.quantidade ? ' · Qtd. ' + p.quantidade : ''}` : 'Oportunidade'].filter(Boolean).join(' · ')}</div>)}
    </details>}
  </li>;
}

function Janela({ empresas, onImportar, sessao, demonstracao, fechar }) {
  const comercial = podeImportarCarteira(sessao);
  const [carteira, setCarteira] = useState(comercial);
  const [fonte, setFonte] = useState(null), [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false), [salvando, setSalvando] = useState(false);
  const [busca, setBusca] = useState(''), [marcadas, setMarcadas] = useState(new Set());
  const [limite, setLimite] = useState(25);
  const controle = useRef(null), enviando = useRef(false);
  useEffect(() => () => controle.current?.abort(), []);
  const previa = useMemo(() => previaIndustrias(fonte?.linhas || [], empresas), [fonte, empresas]);
  const visiveis = useMemo(() => {
    const termo = normalizarNome(busca);
    const doc = cnpjLimpo(termo);
    return previa.filter(({ registro: r }) => !termo || (doc && r.cnpj?.includes(doc)) ||
      normalizarNome([r.nome, r.unidade, r.cidade, r.clienteId, r.responsavel].join(' ')).includes(termo));
  }, [previa, busca]);
  const exibidas = visiveis.slice(0, limite);
  function reiniciar() {
    controle.current?.abort();
    setOcupado(false); setFonte(null); setErro(''); setMarcadas(new Set()); setBusca(''); setLimite(25);
  }
  async function consultar(arquivo) {
    reiniciar();
    const ctl = new AbortController();
    controle.current = ctl;
    setOcupado(true);
    try {
      if (chave(sessao) !== chave(getSessao())) throw Error('A sessão mudou. Abra a importação novamente.');
      const dados = carteira ? await consultarCarteiraIndustrias(sessao, demonstracao, ctl.signal) : await lerPlanilhaIndustrias(arquivo);
      if (ctl.signal.aborted) return;
      if (chave(sessao) !== chave(getSessao())) throw Error('A sessão mudou. Abra a importação novamente.');
      setFonte(dados);
    } catch (e) {
      if (!ctl.signal.aborted) setErro(e.message);
    } finally {
      if (!ctl.signal.aborted) setOcupado(false);
    }
  }
  function alternar(id) {
    const novas = new Set(marcadas);
    if (novas.has(id)) novas.delete(id);
    else novas.add(id);
    setMarcadas(novas);
  }
  async function confirmar() {
    if (enviando.current) return;
    try {
      if (chave(sessao) !== chave(getSessao()) || (carteira && !podeImportarCarteira(sessao))) throw Error('A sessão mudou. Abra a importação novamente.');
      const registros = confirmarSelecao(previa, marcadas);
      enviando.current = true;
      setSalvando(true); setErro('');
      if (await onImportar(registros) === false) throw Error('Importação não concluída. Confira o cadastro.');
      fechar();
    } catch (e) {
      setErro(e.message);
    } finally { enviando.current = false; setSalvando(false); }
  }
  const quantidade = (valor, singular, plural) => valor + ' ' + (valor === 1 ? singular : plural);
  return <JanelaFormulario titulo="Importar indústrias" ocupado={salvando} aoFechar={fechar} classe="imp-ind">
    <div className="imp-ind-acoes">
      <button type="button" className="btn-outline" disabled={salvando || !comercial} aria-pressed={carteira} onClick={() => { if (!carteira) { reiniciar(); setCarteira(true); } }}><Database size={16}/> Carteira comercial</button>
      <button type="button" className="btn-outline" disabled={salvando} aria-pressed={!carteira} onClick={() => { if (carteira) { reiniciar(); setCarteira(false); } }}><FileSpreadsheet size={16}/> Planilha</button>
    </div>
    {!comercial && <p>Acesso restrito ao Comercial. A importação de planilhas continua disponível.</p>}
    <p className="imp-ind-demo">{demonstracao ? 'Demonstração local · sem envio ao servidor.' : 'Confira os vínculos. A confirmação salva a importação na carteira industrial.'}</p>
    {carteira ? <div className="imp-ind-acoes">
      <span>Clientes do Mubisys, CRM, O.S. e catálogo da carteira autorizada.</span>
      <button type="button" className="btn-outline" disabled={ocupado || salvando} onClick={() => consultar()}>{fonte ? 'Atualizar consulta' : 'Consultar carteira'}</button>
    </div> : <>
      <p>Use Nome e CNPJ ou ID cliente. Até 2.000 unidades em CSV ou na primeira aba do XLSX, com até 2 MB.</p>
      <div className="imp-ind-acoes">
        <input type="file" aria-label="Planilha de indústrias" accept=".csv,.xlsx" disabled={salvando} onChange={e => {
          const arquivo = e.target.files?.[0];
          if (arquivo) consultar(arquivo); else reiniciar();
        }}/>
        <a download="modelo-industrias.csv" className="btn-outline" href={modelo}><Download size={16}/> Baixar modelo</a>
      </div>
    </>}
    {ocupado && <p role="status">Preparando prévia…</p>}
    {erro && <p role="alert">{erro}</p>}
    {fonte && <>
      {fonte.datas && <p>Última atualização · {Object.entries(fonte.datas).map(([nome, d]) => nome + ' ' + (d ? dataBR(d) : 'sem data')).join(' · ')}</p>}
      {fonte.avisos.map(a => <p key={a}>{a}</p>)}
      {!previa.length ? <p role="status">Nenhuma unidade disponível nesta fonte.</p> : <>
        <div className="imp-ind-acoes">
          <strong role="status">{quantidade(previa.length,'unidade','unidades')} · {quantidade(previa.filter(l => l.erro).length,'bloqueada','bloqueadas')} · {quantidade(previa.filter(l => l.repetidos).length,'repetida','repetidas')}</strong>
          <input className="input" type="search" aria-label="Buscar na prévia" placeholder="Nome, CNPJ, ID ou cidade" value={busca} onChange={e => { setBusca(e.target.value); setLimite(25); }}/>
        </div>
        <div className="imp-ind-acoes">
          <button className="btn-ghost" type="button" disabled={salvando} onClick={() => setMarcadas(new Set([...marcadas, ...exibidas.filter(l => !l.erro && !l.repetidos).map(l => l.registro.id)]))}>Marcar visíveis sem duplicidade</button>
          <button className="btn-ghost" type="button" disabled={!marcadas.size || salvando} onClick={() => setMarcadas(new Set())}>Limpar seleção</button>
        </div>
        {!exibidas.length && <p>Nenhum resultado para esta busca.</p>}
        <ul>{exibidas.map(l => <Linha key={l.registro.id} linha={l} marcadas={marcadas} alternar={alternar} salvando={salvando}/>)}</ul>
        {limite < visiveis.length && <button type="button" className="btn-outline" onClick={() => setLimite(limite + 25)}>Mostrar mais</button>}
        <footer className="imp-ind-acoes">
          <span>As novas fichas começam em andamento.</span>
          <button type="button" className="btn-primary" disabled={salvando || !marcadas.size} onClick={confirmar}>{salvando ? 'Importando…' : `Confirmar importação (${marcadas.size})`}</button>
        </footer>
      </>}
    </>}
  </JanelaFormulario>;
}

export default function ImportarIndustrias({ empresas = [], onImportar, sessao, demonstracao = false, disabled = false }) {
  const [aberta, setAberta] = useState(false);
  if (!sessao || !podeAbrir('licitacoes', sessao)) return null;
  return <>
    <button className="btn-outline" type="button" disabled={disabled} onClick={() => setAberta(true)}><Import size={16}/> Importar</button>
    {aberta && !disabled && createPortal(<Janela key={chave(sessao)} empresas={empresas} onImportar={onImportar} sessao={sessao} demonstracao={demonstracao} fechar={() => setAberta(false)}/>, document.body)}
  </>;
}
