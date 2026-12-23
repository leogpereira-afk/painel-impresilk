import {useEffect,useId,useMemo,useRef,useState} from 'react';
import {Check,ChevronLeft,ChevronRight,Plus,RotateCcw,X} from 'lucide-react';
import {SETORES,TIPOS,causa} from '../../supabase/functions/painel-pcp-comercial/retrabalho.mjs';
import {ETAPAS_PCP,momentoPcp,nomeVendedor} from '../lib/pcp-comercial.js';
import {resumirRetrabalhos} from '../lib/pcp-retrabalho.js';
import {CampoResponsavel,PessoasRetrabalho} from './PcpResponsavel.jsx';
import './PcpRetrabalho.css';
export {AtribuirResponsavel} from './PcpResponsavel.jsx';

const INICIAL={dias:30,vendedor:'',situacao:'',setor:'',tipoFalha:'',responsavelId:''};
const quantidade=(n,um,muitos)=>n+' '+(n===1?um:muitos);

export function FormularioRetrabalho({ordem,ordens=[],aoCancelar,aoConfirmar,salvando,erro,consultar,aoErroSessao,gestao}){
  const ref=useRef(null);
  const id=useId();
  const [escolhida,selecionar]=useState(()=>ordem?{...ordem}:null);
  const [setor,definirSetor]=useState('');
  const [tipoFalha,definirTipo]=useState(TIPOS[0]);
  const [responsavel,definirResponsavel]=useState();
  const [motivo,escrever]=useState('');
  const campos=causa({setor,tipoFalha,motivo});
  // Preserva a versão escolhida mesmo se a atualização automática substituir a fila.
  const atual=ordem||ordens.find(o=>o.id===escolhida?.id);
  const mudou=escolhida&&(!atual||atual.id!==escolhida.id||atual.versao!==escolhida.versao);
  const falta=!escolhida?'Escolha a O.S. que precisa de correção.':
    mudou?'A O.S. mudou. Feche e confira a etapa antes de continuar.':
    !setor?'Informe o setor. Se ainda não souber, escolha Em apuração.':
    responsavel===undefined?(gestao?'Escolha a ficha da pessoa ou marque Em apuração.':'Confirme o encaminhamento para apuração.'):
    !campos?'Escreva o que precisa ser corrigido.':'';
  useEffect(()=>{
    const dialogo=ref.current;
    dialogo.showModal();
    return ()=>dialogo.close();
  },[]);
  function enviar(e){
    e.preventDefault();
    if(!salvando&&!falta)aoConfirmar({...campos,responsavelId:responsavel?.id??null},escolhida);
  }
  return <dialog ref={ref} className="pcr-modal" aria-labelledby={id} onCancel={e=>{
    e.preventDefault();
    if(!salvando)aoCancelar();
  }}>
    <form onSubmit={enviar} aria-busy={salvando}>
      <header><span data-cor="5"><RotateCcw size={21} aria-hidden="true"/></span>
        <div><h2 id={id}>Registrar retrabalho</h2><p>A O.S. só muda de etapa ao confirmar.</p></div>
      </header>
      {!ordem&&<label>Ordem de serviço
        <select required value={escolhida?.id||''} disabled={salvando} onChange={e=>{
          const o=ordens.find(item=>String(item.id)===e.target.value);
          if(escolhida&&escolhida.id!==o?.id)definirResponsavel(undefined);
          selecionar(o?{...o}:null);
        }}>
          <option value="">Selecione a O.S.</option>
          {ordens.map(o=><option key={o.id} value={o.id}>{o.numero} · {o.cliente}</option>)}
        </select>
      </label>}
      {escolhida&&<div className="pcr-os">
        <b>O.S. {escolhida.numero} · {escolhida.cliente}</b>
        <span>{nomeVendedor(escolhida)} · {ETAPAS_PCP[escolhida.etapa]} → Retrabalho</span>
        {escolhida.pendencia&&<strong>{escolhida.pendencia}</strong>}
      </div>}
      <div className="pcr-campos">
        <label>Onde surgiu o problema?
          <select required aria-label="Setor de origem" value={setor} disabled={salvando} onChange={e=>definirSetor(e.target.value)}>
            <option value="">Selecione o setor</option>
            {SETORES.map(s=><option key={s}>{s}</option>)}
          </select>
        </label>
        <label><span>Tipo de falha <small>· opcional</small></span>
          <select aria-label="Tipo de falha" value={tipoFalha} disabled={salvando} onChange={e=>definirTipo(e.target.value)}>
            {TIPOS.map(t=><option key={t}>{t}</option>)}
          </select>
        </label>
      </div>
      {gestao?<CampoResponsavel consultar={consultar} aoErroSessao={aoErroSessao} escolha={responsavel}
        selecionar={definirResponsavel} salvando={salvando}/>:
        <label><span><input type="checkbox" required checked={responsavel===null} disabled={salvando}
          onChange={e=>definirResponsavel(e.target.checked?null:undefined)}/> Em apuração</span>
          <small>A gestão vai conferir a responsabilidade. Descreva a falha sem citar nomes.</small>
        </label>}
      <div>
        <label>Motivo do retrabalho
          <textarea required maxLength={500} rows={4} value={motivo} disabled={salvando} onChange={e=>escrever(e.target.value)}
            placeholder="Ex. A placa foi cortada 2 cm menor que a medida aprovada." aria-describedby={id+'-aviso'}/>
        </label>
        <div className="pcr-retorno">
          <span id={id+'-aviso'} aria-live="polite">{falta||'Pronto para registrar.'}</span>
          <span>{motivo.length} / 500</span>
        </div>
      </div>
      {erro&&<p role="alert">{erro}</p>}
      <footer>
        <button type="button" disabled={salvando} onClick={aoCancelar}>Cancelar</button>
        <button className="pcr-primary" type="submit" disabled={salvando||!!falta}>
          <Check size={17} aria-hidden="true"/>{salvando?'Registrando…':'Confirmar retrabalho'}
        </button>
      </footer>
    </form>
  </dialog>;
}

function Grafico({titulo,itens,selecionado,selecionar,cor}){
  const soma=itens.reduce((n,item)=>n+item.total,0);
  return <section className="pc-sheet pcr-grafico" data-cor={cor}>
    <header><h2>{titulo}</h2><small>{quantidade(soma,'registro','registros')}</small></header>
    {itens.map(({nome,total})=>{
      const ativo=selecionado===nome;
      return <button key={nome} type="button" aria-pressed={ativo} onClick={()=>selecionar(ativo?'':nome)}>
        <span>{ativo&&<Check size={14} aria-hidden="true"/>} {nome}</span>
        <span className="pcr-trilha"><i style={{width:(100*total/itens[0].total)+'%'}}/></span>
        <b>{total}</b><small>{Math.round(100*total/soma)}%</small>
      </button>;
    })}
    {!soma&&<p className="pc-empty">Sem registros neste filtro.</p>}
  </section>;
}

function ListaMotivos({entradas,abrirOrdem}){
  const [pagina,ir]=useState(1);
  const total=entradas.length;
  const paginas=Math.max(1,Math.ceil(total/4));
  const atual=Math.min(pagina,paginas);
  const inicio=(atual-1)*4;
  return <section className="pc-sheet pcr-lista">
    <header><h2>Motivos registrados</h2><b aria-live="polite">{quantidade(total,'ocorrência','ocorrências')}</b></header>
    {!total?<div className="pc-empty">Nenhum retrabalho neste recorte.</div>:<>
      <div className="pcr-linha pcr-colunas" aria-hidden="true">
        <span>O.S.</span><span>Cliente e vendedor</span><span>Setor e falha</span><span>Motivo</span><span>Situação</span>
      </div>
      {entradas.slice(inicio,inicio+4).map(o=>
        <button className="pcr-linha" key={o.id+'-'+o.em} type="button" onClick={()=>abrirOrdem(o.id,o)}>
          <span><b>{o.numero}</b><small title={momentoPcp(o.em)}>{momentoPcp(o.em).slice(0,5)}</small></span>
          <span><strong>{o.cliente}</strong><small>{nomeVendedor(o)}</small></span>
          <span><strong>{o.setor}</strong><small>{o.tipoFalha}</small></span>
          <span className="pcr-motivo">{o.motivo}<small>{o.responsavel?'Responsável · '+o.responsavel.nome+' · Ficha '+o.responsavel.id:'Responsabilidade em apuração'}</small></span>
          <span className="pcr-situacao" data-cor={o.emRetrabalho?5:6}>{o.emRetrabalho?'Em retrabalho':'Saiu da etapa'}</span>
          <ChevronRight size={16} aria-hidden="true"/>
        </button>)}
      <footer className="pc-footer">
        <span>{inicio+1}–{Math.min(inicio+4,total)} de {total}</span>
        <div className="pc-index">
          <button type="button" aria-label="Ocorrências anteriores" onClick={()=>ir(atual-1)} disabled={atual<=1}><ChevronLeft size={17}/></button>
          <span>{atual} / {paginas}</span>
          <button type="button" aria-label="Próximas ocorrências" onClick={()=>ir(atual+1)} disabled={atual>=paginas}><ChevronRight size={17}/></button>
        </div>
      </footer>
    </>}
  </section>;
}

export function PainelRetrabalho({consultar,abrirOrdem,registrar,aoErroSessao,revisao}){
  const [dados,guardar]=useState(null);
  const [erro,falhou]=useState(false);
  const [rodada,repetir]=useState(0);
  const [filtro,filtrar]=useState(INICIAL);
  useEffect(()=>{
    const ctrl=new AbortController();
    falhou(false);
    consultar({action:'retrabalhos'},ctrl.signal).then(d=>{
      if(ctrl.signal.aborted)return;
      if(!Array.isArray(d?.ocorrencias)||!Number.isFinite(Date.parse(d.consultadoEm)))throw Error('Consulta incompleta.');
      guardar(d);
    }).catch(e=>{
      if(ctrl.signal.aborted)return;
      guardar(null);
      if(e?.status===401||e?.status===403)aoErroSessao(e);
      else falhou(true);
    });
    return ()=>ctrl.abort();
  },[consultar,aoErroSessao,revisao,rodada]);
  const vendedores=useMemo(()=>Array.from(new Set(dados?.ocorrencias.map(nomeVendedor))).sort((a,b)=>a.localeCompare(b,'pt-BR')),[dados]);
  const r=useMemo(()=>dados&&resumirRetrabalhos(dados,filtro),[dados,filtro]);
  if(erro)return <div className="pc-sheet pc-empty" role="alert">Não foi possível atualizar os retrabalhos.
    <button type="button" onClick={()=>repetir(n=>n+1)}>Tentar novamente</button>
  </div>;
  if(!r)return <div className="pc-sheet pc-empty" role="status">Consultando retrabalhos…</div>;
  const mudar=(campo,valor)=>filtrar(f=>({...f,[campo]:valor}));
  const filtrado=Object.keys(INICIAL).some(k=>filtro[k]!==INICIAL[k]);
  return <div className="pcr-painel">
    <header><h1>Retrabalhos</h1><small>Entradas de {momentoPcp(r.desde)} a {momentoPcp(r.ate)}</small></header>
    <div className="pcr-filtros">
      <select aria-label="Período de entrada" value={filtro.dias} onChange={e=>mudar('dias',Number(e.target.value))}>
        <option value="1">Hoje</option>
        {[7,30,90].map(n=><option key={n} value={n}>Últimos {n} dias</option>)}
      </select>
      <select aria-label="Vendedor da O.S." value={filtro.vendedor} onChange={e=>mudar('vendedor',e.target.value)}>
        <option value="">Todos os vendedores</option>
        {filtro.vendedor&&!vendedores.includes(filtro.vendedor)&&<option>{filtro.vendedor}</option>}
        {vendedores.map(v=><option key={v}>{v}</option>)}
      </select>
      <select aria-label="Situação do retrabalho" value={filtro.situacao} onChange={e=>mudar('situacao',e.target.value)}>
        <option value="">Todas as situações</option>
        <option value="aberto">Em retrabalho</option>
        <option value="saiu">Já saíram da etapa</option>
      </select>
      {registrar&&<button type="button" className="pcr-primary" onClick={()=>registrar()}>
        <Plus size={16} aria-hidden="true"/> Registrar retrabalho
      </button>}
    </div>
    <PessoasRetrabalho resumo={r} selecionado={filtro.responsavelId} selecionar={v=>mudar('responsavelId',v)}/>
    <div className="pcr-totais pc-sheet" aria-live="polite">
      <div data-cor="0"><b>{r.entradas.length}</b>{r.entradas.length===1?'Ocorrência':'Ocorrências'}</div>
      <div data-cor="2"><b>{r.distintas}</b>{r.distintas===1?'O.S. distinta':'O.S. distintas'}</div>
      <div data-cor="5"><b>{r.abertas}</b>Em retrabalho</div>
      <div><b>{r.saidas}</b>{r.saidas===1?'Já saiu da etapa':'Já saíram da etapa'}</div>
    </div>
    {r.semRegistro.length>0&&<details className="pcr-legado pc-sheet">
      <summary>{quantidade(r.semRegistro.length,'entrada sem motivo registrado','entradas sem motivo registrado')} · fora dos indicadores</summary>
      <p>Inclui ordens sem data de entrada conhecida. Selecione uma O.S. para consultar o histórico.</p>
      {r.semRegistro.map(o=><button key={o.id+'-'+o.em} type="button" onClick={()=>abrirOrdem(o.id,o)}>
        O.S. {o.numero} · {o.cliente} · {o.em?momentoPcp(o.em):'Sem data'} · {o.emRetrabalho?'Em retrabalho':'Saiu da etapa'}
      </button>)}
    </details>}
    {filtrado&&<div className="pcr-selecao">
      {['setor','tipoFalha'].map(k=>filtro[k]&&<button key={k} type="button" onClick={()=>mudar(k,'')}
        aria-label={'Remover filtro de '+filtro[k]}>{filtro[k]}<X size={14}/></button>)}
      <button type="button" onClick={()=>filtrar(INICIAL)}>Limpar filtros</button>
    </div>}
    <div className="pcr-graficos">
      <Grafico titulo="Onde surgiu o problema?" itens={r.setores} selecionado={filtro.setor} selecionar={v=>mudar('setor',v)} cor="0"/>
      <Grafico titulo="Tipo de falha" itens={r.falhas} selecionado={filtro.tipoFalha} selecionar={v=>mudar('tipoFalha',v)} cor="4"/>
    </div>
    <ListaMotivos key={JSON.stringify(filtro)} entradas={r.entradas} abrirOrdem={abrirOrdem}/>
    <small>Cada entrada registrada conta uma ocorrência. Movimentações desfeitas ficam fora dos totais.</small>
  </div>;
}
