import {useId,useMemo,useRef,useState} from 'react';
import {ArrowDownToLine,BookOpen,Building2,ChevronDown,ChevronRight,FileText,FolderOpen,Pencil,Search,Users,X} from 'lucide-react';
import {agruparDiarios,buscarNoDiario,diasDoDiario,diaUtilAtual,documentoDiario} from '../lib/diario-rotinas.mjs';
import {gerarPdfDiario,nomePdfDiario} from '../lib/diario-pdf.mjs';
import {baixar,baixarPainel,montarPainel} from './diario-arquivos.js';
import {loadPDFLogo} from '../lib/chapas-vendas/pdf.mjs';
import logoImpresilk from '../assets/brand/logo-color.png';

const setorId=grupo=>'setor:'+grupo.id;
const primeiraSelecao=grupo=>grupo.rotina?setorId(grupo):grupo.pessoas[0]?.id;
const quantidade=n=>n+' '+(n===1?'pessoa':'pessoas');
const iniciais=nome=>nome.trim().split(/\s+/).slice(0,2).map(n=>n[0]).join('');

function QuadroDeRotina({secao}) {
  if (secao.formato==='etapas') {
    return <ol className="db-etapas" aria-label={secao.titulo}>
      {secao.linhas.map(({celulas},i)=><li key={i}>
        <h4>{celulas[0]}</h4><p>{celulas[1]}</p>
      </li>)}
    </ol>;
  }
  return <table className="db-quadro" aria-label={secao.titulo} data-colunas={secao.colunas.length}>
    <colgroup>{secao.colunas.map(nome=><col key={nome}/>)}</colgroup>
    <thead><tr>{secao.colunas.map(nome=><th scope="col" key={nome}>{nome}</th>)}</tr></thead>
    <tbody>{secao.linhas.map(({celulas},i)=><tr key={i}>
      <th scope="row">{celulas[0]}</th>
      {celulas.slice(1).map((texto,j)=><td key={j}>
        <span aria-hidden="true" className="db-quadro-rotulo">{secao.colunas[j+1]}</span>{texto}
      </td>)}
    </tr>)}</tbody>
  </table>;
}

export default function RotinasDiario({dados,id,selecionar,busy,editar,baixarItem}){
  const grupos=useMemo(()=>agruparDiarios(dados.pessoas,dados.rotinasSetor),[dados.pessoas,dados.rotinasSetor]);
  const [expandido,expandir]=useState(false),[periodo,escolherPeriodo]=useState(diaUtilAtual);
  const [recolhido,recolher]=useState(''),[silk,abrirSilk]=useState(false);
  const [menuAberto,abrirMenu]=useState(false);
  const [busca,buscar]=useState('');
  const resultados=buscarNoDiario(grupos,busca);
  const leitura=useRef(null),menu=useRef(null),campoBusca=useRef(null);
  const idRoteiro=useId();
  const preferido=dados.direcao?'':dados.pessoas[0]?.id;
  const ativo=id||preferido;
  const grupo=grupos.find(g=>setorId(g)===ativo||g.pessoas.some(p=>p.id===ativo))
    || grupos.find(g=>g.rotina) || grupos[0];
  const pessoa=grupo?.pessoas.find(p=>p.id===ativo) || (!grupo?.rotina?grupo?.pessoas[0]:null);
  const html=useMemo(()=>silk&&pessoa?montarPainel([pessoa]):'',[pessoa,silk]);
  if(!grupo)return <p className="db-empty">Sua rotina ainda não foi cadastrada.</p>;
  const doc=documentoDiario(grupo,pessoa,periodo,expandido);

  function escolha(novo,focar=false){
    abrirSilk(false);selecionar(novo);buscar('');
    if(focar){
      const origem=document.activeElement;
      recolher('');abrirMenu(false);
      requestAnimationFrame(()=>{
        if(document.activeElement!==document.body && document.activeElement!==origem)return;
        leitura.current?.focus({preventScroll:true});
        leitura.current?.scrollIntoView({block:'start'});
      });
    }
  }
  function irParaEtapa(evento){
    const titulo=document.getElementById(evento.target.value);
    titulo?.focus({preventScroll:true});
    titulo?.scrollIntoView({block:'start'});
  }
  function trocarGrupo(g){
    if(g.id===grupo.id){recolher(recolhido===g.id?'':g.id);return;}
    recolher('');escolha(primeiraSelecao(g));
  }
  function salvarPdf(todoSetor=false){
    const docs=todoSetor?[...(grupo.rotina?[documentoDiario(grupo,null,periodo,expandido)]:[]),
      ...grupo.pessoas.map(p=>documentoDiario(grupo,p,periodo,expandido))]:[doc];
    const temPeriodo=Boolean(pessoa)||(todoSetor&&grupo.pessoas.length>0);
    const intervalo=temPeriodo?(periodo==='semana'?'semana':diasDoDiario[Number(periodo)]):'';
    const nome=nomePdfDiario(todoSetor?'setor-'+grupo.nome:doc.titulo,expandido,intervalo);
    baixarItem(async()=>{
      const logo=await loadPDFLogo(logoImpresilk);
      baixar(gerarPdfDiario(docs,expandido,logo),nome);
    },'o PDF');
  }
  return <div className="db-layout">
    <nav className="db-diretorio" aria-label="Setores e pessoas" ref={menu} tabIndex={-1}>
      <div className="db-dir-head"><h2>Setores</h2><span>{grupos.length}</span></div>
      <button className="db-menu-mobile" aria-expanded={menuAberto} aria-controls="db-grupos" onClick={()=>abrirMenu(!menuAberto)}>
        <FolderOpen size={17}/><span>Setores e pessoas <strong>{grupo.nome}</strong></span><ChevronDown size={16}/>
      </button>
      <div id="db-grupos" className="db-grupos" data-aberto={menuAberto}>
      {(grupos.length>1 || grupo.pessoas.length+(grupo.rotina?1:0)>1)&&<div className="db-busca">
        <Search size={16} aria-hidden="true"/>
        <input ref={campoBusca} type="search" aria-label="Buscar setor ou pessoa" placeholder="Buscar setor ou pessoa" value={busca} onChange={e=>buscar(e.target.value)}/>
        {busca&&<button type="button" aria-label="Limpar busca" onClick={()=>{buscar('');campoBusca.current?.focus();}}><X size={15}/></button>}
      </div>}
      {busca.trim()?<div className="db-resultados" aria-label="Resultados da busca" role="group">
        {resultados.length===0?<p role="status">Nenhum setor ou pessoa encontrado.</p>:resultados.map(item=>
          <button key={item.id} onClick={()=>escolha(item.id,true)}><span><strong>{item.nome}</strong><small>{item.detalhe}</small></span><ChevronRight size={15} aria-hidden="true"/></button>)}
      </div>:grupos.map(g=>{
        const aberto=g.id===grupo.id&&recolhido!==g.id,painel='db-grupo-'+encodeURIComponent(g.id);
        return <div className="db-grupo" key={g.id}><button className="db-grupo-btn" aria-expanded={aberto} aria-controls={painel} onClick={()=>trocarGrupo(g)}>
          {aberto?<FolderOpen size={17}/>:<Building2 size={17}/>}<strong>{g.nome}</strong>
          <span className="db-num" aria-label={g.pessoas.length?quantidade(g.pessoas.length):'Rotina do setor'}>{g.pessoas.length||'Rotina'}</span>
          {aberto?<ChevronDown size={15}/>:<ChevronRight size={15}/>}</button>
          <div id={painel} hidden={!aberto} className="db-membros">
            {g.rotina&&<button className="db-membro" aria-current={g.id===grupo.id&&!pessoa?'page':undefined} onClick={()=>escolha(setorId(g),true)}><FileText size={15}/> Rotina do setor</button>}
            {g.pessoas.map(p=><button className="db-membro" key={p.id} aria-current={p.id===pessoa?.id?'page':undefined} onClick={()=>escolha(p.id,true)}>
              <span className="db-inicial" aria-hidden="true">{iniciais(p.nome)}</span>{p.nome}</button>)}
          </div></div>;
      })}</div>
    </nav>
    <section className="db-leitura" aria-label="Rotina selecionada">
      <div className="db-leitura-cab"><div><h2 ref={leitura} tabIndex={-1}>{doc.titulo}</h2><p>{doc.subtitulo}</p></div>
        <button className="db-pdf" disabled={busy} onClick={()=>salvarPdf()}><ArrowDownToLine size={16}/> Salvar em PDF</button>
      </div>
      <div className="db-leitura-nav"><div className="db-modos" role="group" aria-label="Visualização da rotina">
        <button aria-pressed={!expandido} onClick={()=>expandir(false)}>Resumido</button>
        <button aria-pressed={expandido} onClick={()=>expandir(true)}>Expandido</button>
      </div>{doc.secoes.length>1&&<div className="db-periodo db-salto"><label htmlFor={idRoteiro+'-salto'}>Ir para</label>
        <select id={idRoteiro+'-salto'} value="" onChange={irParaEtapa}>
        <option value="" disabled>Escolher etapa</option>{doc.secoes.map((sec,i)=><option key={i} value={idRoteiro+'-'+i}>{sec.titulo}</option>)}
      </select></div>}{pessoa&&<label className="db-periodo">Período<select value={periodo} onChange={e=>escolherPeriodo(e.target.value)}>
        {diasDoDiario.map((dia,i)=><option key={dia} value={i}>{dia}</option>)}<option value="semana">Semana completa</option></select></label>}</div>
      {dados.direcao&&pessoa&&!pessoa.rhId&&<p className="db-status">Rascunho da direção. Vincule o cadastro do RH para liberar o acesso individual.</p>}
      <div className="db-roteiro">{doc.secoes.map((sec,i)=><section className="db-bloco" key={sec.titulo}>
        <h3 id={idRoteiro+'-'+i} tabIndex={-1}>{sec.titulo}</h3>
        {sec.colunas?<QuadroDeRotina secao={sec}/>:sec.linhas.length?<ul className={pessoa?'db-horarios':'db-tarefas'}>{sec.linhas.map((l,i)=><li key={i}>{pessoa&&<span className="db-hora">{l.hora}</span>}<span>{l.texto}</span></li>)}</ul>:<p>Sem atividade programada.</p>}
        {sec.nota&&<p className="db-nota">{sec.nota}</p>}
        {sec.ocultas>0&&<button className="db-mais" onClick={()=>expandir(true)}>Ver mais {sec.ocultas} {sec.ocultas===1?'atividade':'atividades'} <ChevronRight size={14}/></button>}
      </section>)}</div>
      <div className="db-rodape">
        {pessoa&&dados.direcao&&<button disabled={busy} onClick={()=>editar(pessoa)}><Pencil size={15}/> Editar rotina</button>}
        {pessoa&&<button disabled={busy} onClick={()=>baixarItem(()=>baixarPainel([pessoa]),'o painel individual')}><ArrowDownToLine size={15}/> Baixar painel individual</button>}
        {dados.direcao&&grupo.pessoas.length+(grupo.rotina?1:0)>1&&<button disabled={busy} onClick={()=>salvarPdf(true)}><Users size={15}/> PDF do setor</button>}
        {pessoa&&<button aria-expanded={silk} onClick={()=>abrirSilk(!silk)}><BookOpen size={15}/>{silk?'Fechar painel com o Silk':'Abrir painel com o Silk'}</button>}
        <button className="db-voltar-menu" onClick={()=>{abrirMenu(true);menu.current?.querySelector('.db-menu-mobile')?.focus();menu.current?.scrollIntoView({block:'start'});}}>Escolher setor ou pessoa</button>
      </div>
      {silk&&html&&<iframe className="db-frame" title={'Painel ilustrado de '+pessoa.nome} sandbox="allow-scripts allow-modals" srcDoc={html}/>}
    </section>
  </div>;
}
