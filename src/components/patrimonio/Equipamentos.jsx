import {areaDoPainel} from '../../lib/rolagem-painel.js';
import {equipamentosComBens} from '../../lib/calc/area-bem.js';
import {usePessoasRH,comNomeRH} from './PessoasRH.jsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link,useNavigate,useSearchParams } from 'react-router-dom';
import { Car, Cog, Search, X, Printer, RefreshCw, ChevronLeft, ChevronRight, ArrowUpRight, Link2, Plus, Pencil, BookOpen, MapPin, Tag, UserRound, Wrench, SlidersHorizontal } from 'lucide-react';
import { listarEquipamentosPatrimonio,listarAtivos } from '../../services/ativos.js';
import { listarFotos } from '../../services/fotos.js';
import { galeriaFotosManual } from '../../lib/fotos-manuais.js';
import { SITUACOES } from '../../lib/calc/patrimonio.js';
import { podeAbrir } from '../../lib/sessao.js';
import { projetarEquipamentos, filtrarEquipamentos, vinculoDoEquipamento, bensParaFicha, GRUPOS_VEICULOS, grupoVeiculo, ordenarVeiculos } from '../../lib/calc/equipamentos-patrimonio.js';
import { textoAtualizacao } from '../../lib/calc/controles-patrimonio.js';
import {caminhoManutencao} from '../../lib/calc/navegacao-patrimonio.js';
import CadastroEquipamento from './CadastroEquipamento.jsx';
import useCRLVPatrimonio from '../../hooks/useCRLVPatrimonio.js';
import IndicadorCRLV from '../documentos/IndicadorCRLV.jsx';
import AnoVeiculo from './AnoVeiculo.jsx';
import './equipamentos.css';
import ManuaisMaquinas from './ManuaisMaquinas.jsx';
import {caminhoManualMaquina} from '../../lib/calc/manuais-maquinas.js';

const POR_PAGINA = 15;
const TIPOS = {
  veiculo: { titulo: 'Carros', singular: 'carro', identificacao: 'Placa', icone: Car },
  maquina: { titulo: 'Máquinas', singular: 'máquina', identificacao: 'Número de série', icone: Cog },
};
const rotuloVinculo = item => item.vinculo === 'conflito' ? 'Vínculo a conferir'
  : item.bem ? (item.codigo || 'Ficha vinculada') : 'Sem vínculo no inventário';


// A chave da capa inclui o bem e a revisão das fotos. Uma resposta atrasada
// nunca reaproveita a URL assinada em outro cartão ou depois de perder acesso.
function CapaMaquina({bemId, nome}) {
  const ref = useRef(null);
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!bemId) return;
    let vivo = true;
    const consultar = () => {
      listarFotos(bemId, 'inventario').then(fotos => {
        if (vivo) setUrl(galeriaFotosManual(null, fotos)[0]?.url || '');
      }).catch(() => { if (vivo) setUrl(''); });
    };
    let observador;
    if (typeof IntersectionObserver === 'undefined') consultar();
    else {
      observador = new IntersectionObserver(eventos => {
        if (!vivo || !eventos.some(e => e.isIntersecting)) return;
        observador.disconnect();
        consultar();
      }, {rootMargin: '100px'});
      observador.observe(ref.current);
    }
    return () => { vivo = false; observador?.disconnect(); };
  }, [bemId]);
  return <div className="pat-maq-capa" ref={ref}>
    {url ? <img src={url} alt={`Foto de ${nome} no patrimônio`} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setUrl('')}/>
      : <Cog size={44} strokeWidth={1.3} aria-hidden="true"/>}
  </div>;
}

function CartaoMaquina({item, consulta, fotos, revisaoFotos, aoVerBem, aoEditar, carregando, aoAbrirManual}) {
  const nome = item.nome || 'Máquina sem nome';
  const bem = aoVerBem && item.bem;
  const situacao = bem && SITUACOES[bem.situacao];
  const idFoto = bem && (fotos === undefined || fotos?.[bem.id] > 0) ? bem.id : '';
  const navegar = useNavigate();
  const servicos = caminhoManutencao({item:item.id});
  function consultarServicos(e) {
    // Uma nova aba segue o link normal. Na aba atual a posição vem do clique.
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    e.preventDefault();
    const origemMaquinas = {...consulta, focoId:item.id, scrollY:Math.max(0,areaDoPainel().scrollTop)};
    navegar(servicos, {state:{origemMaquinas}});
  }
  return <article className="pat-maq-cartao" aria-label={nome}>
    <CapaMaquina key={`${idFoto}-${revisaoFotos}`} bemId={idFoto} nome={nome}/>
    <div className="pat-maq-info">
      <h3>{nome}</h3>
      {!item.somenteBem && <p>{[item.modelo, item.ano].filter(Boolean).join(' · ') || 'Modelo não informado'}
        {item.identificacao ? ` · Série ${item.identificacao}` : ' · Série não informada'}</p>}
      <div><MapPin size={14} aria-hidden="true"/>{item.setor || 'Setor não informado'}</div>
      <div><UserRound size={14} aria-hidden="true"/>{item.responsavel || 'Responsável não informado'}</div>
    </div>
    <footer className="pat-maq-rodape">
      <div className="pat-maq-atualizacao">
        <small>{item.somenteBem ? 'Bem do inventário · dados técnicos opcionais' : textoAtualizacao(item)}</small>
        {aoEditar && !item.somenteBem && <button type="button" className="pat-equip-manage" disabled={carregando}
          aria-label={`Editar cadastro de ${nome}`} onClick={() => aoEditar(item.id)}><Pencil size={14} aria-hidden="true"/>Editar</button>}
      </div>
      {aoVerBem && <div className="pat-maq-bem">
        {bem ? <button type="button" className="pat-equip-inventory" onClick={() => aoVerBem(bem)}
          aria-label={`Ver bem ${item.codigo || 'sem etiqueta'} de ${nome}`}><Tag size={14} aria-hidden="true"/>Ver bem · {item.codigo || 'Sem etiqueta'}</button>
          : <span className={item.vinculo === 'conflito' ? 'pat-equip-conflict' : 'pat-equip-unlinked'}>{rotuloVinculo(item)}</span>}
        {situacao && <span className={`pat-status pat-status-${bem.situacao}`}>{situacao.rotulo}</span>}
      </div>}
      <div className="pat-maq-acoes">
        <Link className="btn-outline" id={`pat-manual-${item.id}`} to={caminhoManualMaquina(item)}
          onClick={e => aoAbrirManual(e, item.id)} aria-label={`Ver manual de ${nome}`}><BookOpen size={16} aria-hidden="true"/>Ver manual</Link>
        {aoEditar && (item.somenteBem
          ? bem && <button type="button" className="btn-primary" onClick={() => aoVerBem(bem)}>Completar dados técnicos</button>
          : <Link className="btn-primary" id={`pat-manutencoes-${item.id}`} to={servicos} onClick={consultarServicos}
              aria-label={`Ver manutenções de ${nome}`}><Wrench size={16} aria-hidden="true"/>Ver manutenções</Link>)}
      </div>
    </footer>
  </article>;
}

export default function EquipamentosPatrimonio({ tipo, sessao, bens = [], setores = [], aoVerBem, aoMudarVinculo, vinculos=null, erroVinculos, aoTentarVinculos, retornoConsulta=null, fotos, revisaoFotos=0 }) {
  const [params,setParams]=useSearchParams();
  const [form,setForm]=useState(null);
  const meta = TIPOS[tipo], Icone = meta.icone;
  const {pessoas, carregando:carregandoPessoas}=usePessoasRH();
  const maquinas = tipo === 'maquina';
  const podeVerBem = !!aoVerBem && podeAbrir('inventario-valores');
  const inicial = maquinas ? retornoConsulta : null;
  const tipoAnterior = useRef(tipo);
  const restaurar = useRef(inicial && {alvo:`pat-manutencoes-${inicial.focoId}`, scrollY:inicial.scrollY});
  const buscaRef = useRef(null);
  const cadastroRef = useRef(null);
  const [ativos, setAtivos] = useState(null), [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false), [busca, setBusca] = useState(inicial?.busca || ''), [mensagem, setMensagem] = useState('');
  const [vinculo, setVinculo] = useState(podeVerBem && inicial?.vinculo || 'todos'), [pagina, setPagina] = useState(inicial?.pagina || 1), [relatorio, setRelatorio] = useState(null);
  const crlvDoVeiculo = useCRLVPatrimonio({ tipo, ativos, sessao, carregando, erro });
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [grupo, setGrupo] = useState('todos');
  // O retorno já inicializou a lista e o foco. Descartar o estado dessa entrada
  // impede que um recarregamento recupere uma busca que o usuário já limpou.
  useEffect(() => {
    if (inicial) setParams(params, {replace:true, state:null, preventScrollReset:true});
  }, [inicial,params,setParams]);
  const pedido = useRef(0);
  const gerenciar = podeAbrir('manutencoes');
  const cadastro=params.get('cadastro'),fichaId=params.get('ficha'),itemId=params.get('item');
  const limparPedido=()=>setParams(p=>{const n=new URLSearchParams(p);n.delete('cadastro');n.delete('ficha');return n;},{replace:true});
  const fecharFormulario=()=>{setForm(null);limparPedido();};
  const novo=()=>{setErro('');setForm({cadastroId:crypto.randomUUID(),tipo,nome:'',especificacao:{}});};
  const editar=async id=>{setErro('');setCarregando(true);try{const lista=await listarAtivos();const item=lista.find(i=>i.id===id&&i.tipo===tipo);if(!item)throw new Error('Ficha indisponível para edição. Confira o cadastro e suas permissões.');setForm(item);}catch(e){setErro(e.message);}finally{setCarregando(false);}};
  useEffect(()=>{setForm(null);if(!gerenciar)return;if(cadastro==='novo'){setForm({cadastroId:crypto.randomUUID(),tipo,nome:'',especificacao:{}});}else if(fichaId){let vivo=true;listarAtivos().then(lista=>{if(!vivo)return;const item=lista.find(i=>i.id===fichaId&&i.tipo===tipo);if(item)setForm(item);else setErro('Ficha indisponível para edição.');}).catch(e=>{if(vivo)setErro(e.message);});return()=>{vivo=false;};}},[tipo,cadastro,fichaId,gerenciar]);
  const carregar = useCallback(async () => {
    const numero = ++pedido.current;
    setCarregando(true);setErro('');
    try {
      const dados = await listarEquipamentosPatrimonio();
      if (pedido.current === numero) setAtivos(dados);
    } catch (e) {
      if (pedido.current === numero) setErro(e.message);
    } finally {
      if (pedido.current === numero) setCarregando(false);
    }
  }, []);
  useEffect(() => { carregar(); const ref = pedido; return () => { ref.current++; }; }, [carregar]);
  useEffect(() => {
    if (tipoAnterior.current === tipo) return;
    tipoAnterior.current = tipo;
    restaurar.current = null;
    setBusca(''); setVinculo('todos'); setGrupo('todos'); setPagina(1); setRelatorio(null);
  }, [tipo]);

  const equipamentos = useMemo(() => {
    const visiveis = maquinas && !podeVerBem ? [] : bens;
    const fichas = projetarEquipamentos((ativos || []).map(i=>comNomeRH(i,pessoas)), visiveis, setores);
    return equipamentosComBens(fichas, aoVerBem ? visiveis : [], setores, vinculos, tipo);
  }, [ativos, bens, setores, pessoas, vinculos, tipo, aoVerBem, maquinas, podeVerBem]);
  const todos = equipamentos.filter(item => item.tipo === tipo);
  const lista = useMemo(() => {
    const filtrados = filtrarEquipamentos(equipamentos, { tipo, busca, vinculo }).filter(item=>(!itemId||item.id===itemId) && (maquinas || grupo==='todos' || grupoVeiculo(item)===grupo));
    return maquinas ? filtrados : ordenarVeiculos(filtrados);
  }, [equipamentos, tipo, busca, vinculo,itemId,maquinas,grupo]);
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA)), atual = Math.min(pagina, paginas);
  const recorte = lista.slice((atual - 1) * POR_PAGINA, atual * POR_PAGINA);
  const comFiltro = Boolean(busca.trim()) || vinculo !== 'todos' || Boolean(itemId) || grupo !== 'todos';
  const limpar = () => { setBusca('');setVinculo('todos');setGrupo('todos');setPagina(1);if(itemId)setParams(p=>{const n=new URLSearchParams(p);n.delete('item');return n;},{replace:true}); };
  const abrirRelatorio = () => setRelatorio({
    itens: lista, busca: busca.trim(), filtro: vinculo === 'todos' ? 'Todos' : vinculo === 'vinculado' ? 'Com ficha no inventário' : 'Sem vínculo confirmado',
    grupo: maquinas ? '' : grupo==='todos' ? 'Todos os tipos' : GRUPOS_VEICULOS[grupo],
    em: new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
  });

  const manualAberto = maquinas && params.has('manual');
  const guardarPosicao = (e, manualId) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    restaurar.current = {alvo:e.currentTarget.id, scrollY:areaDoPainel().scrollTop, itemId, manualId};
  };
  const voltarDaCentral = () => setParams(p => {
    const n = new URLSearchParams(p);
    n.delete('manual');
    if (restaurar.current?.itemId) n.set('item',restaurar.current.itemId);
    return n;
  });
  useEffect(() => {
    if (!maquinas || manualAberto || relatorio || !form) return;
    cadastroRef.current?.focus();
  }, [maquinas, manualAberto, relatorio, form]);
  useEffect(() => {
    if (!maquinas || manualAberto || relatorio || !restaurar.current || !ativos || carregando) return;
    if ((podeVerBem && !vinculos && !erroVinculos) || (busca && carregandoPessoas)) return;
    const destino = restaurar.current;
    const quadro = requestAnimationFrame(() => {
      restaurar.current = null;
      const alvo = document.getElementById(destino.alvo) || buscaRef.current;
      alvo?.focus({preventScroll:true});
      areaDoPainel().scrollTo({top:destino.scrollY || 0, behavior:'instant'});
    });
    return () => cancelAnimationFrame(quadro);
  }, [maquinas, manualAberto, relatorio, ativos, carregando, podeVerBem, vinculos, erroVinculos, busca, carregandoPessoas]);

  if(manualAberto) {
    return <ManuaisMaquinas aoVerBem={podeVerBem?ref=>{const bem=bens.find(b=>b.id===ref.id);if(bem)aoVerBem(bem);}:undefined}
      aoVoltar={voltarDaCentral} diretoDaMaquina={restaurar.current?.manualId === params.get('manual')}/>;
  }

  if (relatorio) return <div className="pat-print pat-controle-relatorio pat-equip-report">
    <div className="sem-impressao pat-print-toolbar">
      <button className="btn-ghost" onClick={() => setRelatorio(null)}><ChevronLeft size={18}/>Voltar</button>
      <button className="btn-primary" onClick={() => window.print()}><Printer size={18}/>Imprimir / salvar PDF</button>
      <p>Escolha “Salvar como PDF” na impressão. O relatório inclui todos os registros da busca e do filtro.</p>
    </div>
    <header className="pat-report-title"><span>IMPRESILK · PATRIMÔNIO</span><h1>{meta.titulo}</h1><p>Base compartilhada com Manutenções · {relatorio.itens.length} {relatorio.itens.length === 1 ? 'registro' : 'registros'}</p><p>Emitido em {relatorio.em} · Filtro: {relatorio.filtro}{relatorio.grupo ? ` · ${relatorio.grupo}` : ''}{relatorio.busca ? ` · Busca: ${relatorio.busca}` : ''}</p></header>
    <div className="pat-table-wrap"><table className="pat-table pat-equip-table"><thead><tr><th>Equipamento / atualização</th><th>{meta.identificacao} / modelo</th><th>Setor</th><th>Responsável</th><th>Inventário</th></tr></thead>
      <tbody>{relatorio.itens.map(item => <tr key={item.id}><td><strong>{item.nome || 'Sem nome'}</strong>
        {!maquinas && <AnoVeiculo ano={item.especificacao?.ano}/>}
        {!maquinas && <IndicadorCRLV situacao={crlvDoVeiculo(item)} impressao/>}
        <small>{textoAtualizacao(item)}</small></td><td>{item.identificacao || 'Não informado'}<small>{[item.modelo, maquinas && item.ano].filter(Boolean).join(' · ') || 'Modelo não informado'}</small></td><td>{item.setor || 'Não informado'}</td><td>{item.responsavel || 'Não informado'}</td><td>{rotuloVinculo(item)}{item.bem?.situacao === 'baixado' && <small>Baixado no inventário</small>}</td></tr>)}</tbody>
    </table></div>
  </div>;

  return <section className={`pat-equipamentos${maquinas ? ' pat-maquinas' : ''}`} aria-label={meta.titulo}>
    <div className="pat-list-heading">
      <div className="pat-equip-title"><span aria-hidden="true"><Icone size={23}/></span><div><h2>{meta.titulo}{maquinas && ativos && <span>{lista.length}</span>}</h2>{!maquinas && <p>Frota organizada por motos, carros e caminhões.</p>}</div></div>
      <div className="pat-actions">
        {maquinas && <Link id="pat-central-manuais" className="btn-outline" to={caminhoManualMaquina()} onClick={e => guardarPosicao(e)}><BookOpen size={17} aria-hidden="true"/>Central de manuais</Link>}
        <button className="btn-ghost" onClick={carregar} disabled={carregando} aria-label={`Atualizar ${meta.titulo.toLowerCase()}`} title="Atualizar cadastros"><RefreshCw size={17}/></button>
        <button className="btn-outline" onClick={abrirRelatorio} disabled={!lista.length || carregando || !!erro}><Printer size={17}/>Salvar PDF</button>
        {gerenciar && <button className="btn-primary" onClick={novo} disabled={carregando}><Plus size={17}/>Cadastrar {meta.singular}</button>}
      </div>
    </div>
    {form&&<div ref={cadastroRef} tabIndex={-1} className="pat-equip-form"><CadastroEquipamento key={form.id||form.cadastroId} inicial={form} setores={setores} bensLivres={bensParaFicha(bens,ativos||[],form.id||form.cadastroId)} bemAtual={form.id?vinculoDoEquipamento(form,bens).bem:null} aoFechar={fecharFormulario} aoConcluir={async()=>{fecharFormulario();setMensagem('');await carregar();aoMudarVinculo?.();}} aoDesvincular={async()=>{fecharFormulario();await carregar();aoMudarVinculo?.();setMensagem('Vínculo desfeito. O bem e a ficha continuam cadastrados.');}}/></div>}
    {!maquinas && <p className="pat-equip-shared"><Link2 size={16} aria-hidden="true"/><span><strong>Um cadastro por equipamento.</strong> Bens do inventário aparecem aqui ao escolher a área. Complete os dados técnicos no próprio bem quando precisar de manutenção.</span></p>}
    {!maquinas && <div className="pat-frota-tipos" role="group" aria-label="Tipo de veículo">{[['todos','Todos'],...Object.entries(GRUPOS_VEICULOS)].map(([id,rotulo]) => {
      const quantidade=id==='todos'?todos.length:todos.filter(item=>grupoVeiculo(item)===id).length;
      if(id==='conferir' && !quantidade)return null;
      return <button key={id} type="button" className="btn-outline" aria-pressed={grupo===id} onClick={()=>{setGrupo(id);setPagina(1);}}>{rotulo}<span>{quantidade}</span></button>;
    })}</div>}
    <div className={`pat-equip-tools${maquinas && !podeVerBem ? ' pat-maq-so-busca' : ''}`}>
      <div className="pat-search"><Search size={18} aria-hidden="true"/><input ref={buscaRef} className="input" aria-label={`Buscar ${meta.titulo.toLowerCase()}`} placeholder={tipo === 'veiculo' ? 'Nome, placa, modelo, setor ou responsável…' : podeVerBem ? 'Nome, modelo, série, etiqueta, setor ou responsável…' : 'Nome, modelo, série, setor ou responsável…'} value={busca} onChange={e => { setBusca(e.target.value);setPagina(1); }}/>{busca && <button type="button" aria-label="Limpar busca" onClick={() => { setBusca('');setPagina(1); }}><X size={16}/></button>}</div>
      {maquinas && podeVerBem && <button type="button" className="btn-outline pat-maq-filtros" aria-expanded={filtrosAbertos}
        aria-controls="pat-maq-vinculo" data-ativo={vinculo !== 'todos'} onClick={() => setFiltrosAbertos(abertos => !abertos)}>
        <SlidersHorizontal size={16} aria-hidden="true"/>Filtros{vinculo !== 'todos' && <span className="sr-only"> ativos</span>}
      </button>}
      {(!maquinas || podeVerBem) && <label id={maquinas ? 'pat-maq-vinculo' : undefined}><span className={maquinas ? 'sr-only' : undefined}>Vínculo com o inventário</span><select className="input" value={vinculo} onChange={e => { setVinculo(e.target.value);setPagina(1); }}><option value="todos">{maquinas?'Todos os vínculos':'Todos'}</option><option value="vinculado">{maquinas?'Com bem vinculado':'Com ficha no inventário'}</option><option value="sem-vinculo">Sem vínculo confirmado</option></select></label>}
    </div>
    <div className={maquinas && ativos && !comFiltro ? 'sr-only' : 'pat-equip-count'} aria-live="polite"><span>{ativos === null ? 'Consultando a base compartilhada…' : `${lista.length} de ${todos.length} ${todos.length === 1 ? meta.singular : meta.titulo.toLowerCase()}`}</span>{comFiltro && <button type="button" onClick={limpar}>Limpar filtros</button>}</div>
    {erroVinculos&&<p className="pat-notice is-error" role="alert">A lista dos bens do inventário não foi confirmada. <button className="btn-ghost" onClick={aoTentarVinculos}>Atualizar bens</button></p>}{aoVerBem&&!vinculos&&!erroVinculos&&<p role="status">Conferindo bens do inventário…</p>}
    {mensagem && <p className="pat-notice" role="status">{mensagem}</p>}
    {erro && <p className="pat-notice is-error" role="alert">{erro}<button className="btn-ghost" onClick={carregar} disabled={carregando}>Tentar novamente</button></p>}
    {ativos === null ? <p role="status">{carregando ? 'Carregando equipamentos…' : 'Não foi possível consultar os equipamentos.'}</p> : !lista.length ? <div className="pat-empty"><Icone size={28}/><h3>{comFiltro ? 'Nenhum equipamento encontrado' : `Nenhum ${meta.singular} cadastrado`}</h3><p>{comFiltro ? 'Tente outro nome, identificação ou filtro.' : `Os registros de ${meta.titulo.toLowerCase()} aparecerão aqui após o cadastro.`}</p>{comFiltro && <button className="btn-outline" onClick={limpar}>Ver todos</button>}</div> : <>
      {maquinas ? <div className="pat-maq-grade">{recorte.map(item =>
        <CartaoMaquina key={item.id} item={item} consulta={{busca, vinculo, pagina:atual}} fotos={fotos} revisaoFotos={revisaoFotos}
          aoVerBem={podeVerBem ? aoVerBem : null} aoEditar={gerenciar ? editar : null} carregando={carregando} aoAbrirManual={guardarPosicao}/>
      )}</div> : <div className="pat-table-wrap"><table className="pat-table pat-equip-table"><thead><tr><th>Equipamento</th><th>{meta.identificacao} / modelo</th><th>Setor</th><th>Responsável</th><th>Inventário</th>{gerenciar && <th>Manutenção</th>}</tr></thead>
        <tbody>{recorte.map((item,index) => [
          (index===0 || grupoVeiculo(recorte[index-1])!==grupoVeiculo(item)) && <tr key={`grupo-${grupoVeiculo(item)}`} className="pat-frota-grupo"><th colSpan={gerenciar?6:5} scope="rowgroup">{GRUPOS_VEICULOS[grupoVeiculo(item)]}</th></tr>,
          <tr key={item.id}>
          <td data-label="Equipamento"><strong className="pat-equip-name">{item.nome || 'Sem nome'}</strong>
            <AnoVeiculo ano={item.especificacao?.ano}/>
            <IndicadorCRLV situacao={crlvDoVeiculo(item)}/>
            <small className="pat-updated">{item.somenteBem?"Bem do inventário · dados técnicos opcionais":textoAtualizacao(item)}</small></td>
          <td data-label={`${meta.identificacao} / modelo`}><strong>{item.identificacao || 'Não informado'}</strong><small>{item.modelo || 'Modelo não informado'}</small></td>
          <td data-label="Setor">{item.setor || 'Não informado'}</td><td data-label="Responsável">{item.responsavel || 'Não informado'}</td>
          <td data-label="Inventário">{item.bem && aoVerBem ? <button className="pat-equip-inventory" onClick={() => aoVerBem(item.bem)} aria-label={`Ver ficha de ${item.nome} no inventário`}><Link2 size={14}/>{rotuloVinculo(item)}</button> : <span className={item.vinculo === 'conflito' ? 'pat-equip-conflict' : 'pat-equip-unlinked'}>{rotuloVinculo(item)}</span>}{item.bem?.situacao === 'baixado' && <small>Baixado no inventário</small>}</td>
          {gerenciar && <td data-label="Manutenção">{item.somenteBem?<button className="btn-outline" onClick={()=>aoVerBem?.(item.bem)}>Completar dados técnicos</button>:<><button className="btn-ghost" aria-label={`Editar cadastro de ${item.nome}`} onClick={()=>editar(item.id)} disabled={carregando}><Pencil size={14}/>Editar</button><Link className="pat-equip-manage" to={caminhoManutencao({item:item.id})} aria-label={`Abrir ${item.nome} em Manutenções`}>Abrir ficha<ArrowUpRight size={15}/></Link></>}</td>}
        </tr>])}</tbody>
      </table></div>}
      <div className="pat-pagination"><span>{(atual - 1) * POR_PAGINA + 1}–{Math.min(atual * POR_PAGINA, lista.length)} de {lista.length}</span><div><button className="btn-outline" disabled={atual === 1} onClick={() => setPagina(atual - 1)} aria-label="Página anterior"><ChevronLeft size={17}/></button><span>{atual} / {paginas}</span><button className="btn-outline" disabled={atual === paginas} onClick={() => setPagina(atual + 1)} aria-label="Próxima página"><ChevronRight size={17}/></button></div></div>
    </>}
  </section>;
}
