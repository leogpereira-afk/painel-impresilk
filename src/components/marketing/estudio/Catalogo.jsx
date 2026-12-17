import {linkDeCampanha,paginas} from './links.js';
import { useState, useEffect, useRef } from 'react';
import { Image, Clapperboard, GalleryHorizontalEnd, CalendarDays, ArrowLeft, Plus, Copy, Instagram, Facebook } from 'lucide-react';
import { REDES, NOMES, ESTADOS, FORMATOS, ROTAS, PASSOS, TAREFA, pendencias, linkPublico, validarEditorial } from '../../../../supabase/functions/_shared/mkt-editorial.mjs';
import { indicadores } from '../../../../supabase/functions/_shared/mkt-comercial.mjs';
import { Campo, Ilustracao, Marca, Trilha, quando, busca, unicos } from './editorial-ui.jsx';
import { novaPeca, REPERTORIO, roteirosDoMes } from './editorial-piloto.js';

const ACOES = {Produção:'Iniciar produção', Aprovação:'Pedir aprovação', Aprovada:'Aprovar esta versão', Programada:'Programar tarefas', Suspensa:'Suspender', Encerrada:'Arquivar'};
const CAMPOS = {
  'Estratégia': [['titulo','Título'], ['pergunta','Pergunta de compra'], ['produto','Produto'], ['segmento','Público'], ['cidade','Região'], ['etapa','Etapa de compra'], ['objetivo','Objetivo',2], ['objecao','Objeção',2], ['hipotese','Hipótese e teste',3], ['edicao','Edição comercial'], ['responsavel','Responsável'], ['data','Dia da pauta','date']],
  'Roteiro': [['amostra','Obra, amostra e local autorizado',2], ['capa','Capa e texto na tela',2], ['duracao','Duração ou páginas'], ['arquivo','ID do arquivo no Drive'], ['revisaoArquivo','Revisão do arquivo'], ['autorizacao','Referência da liberação de imagem e marca'], ['audio','Liberação da trilha ou sem áudio'], ['acessibilidade','Legendas acessíveis',2], ['alternativa','Texto alternativo',2], ['roteiro','Cenas, enquadramento e fala em ordem',12]],
  'Atendimento': [['sugestao','Sugestão pública',3], ['privado','O que pedir em particular',3], ['equipe','Equipe de retorno']],
  'Avaliação': [['resultado','Leitura por canal, formato e data',3], ['aprendizado','O que aprendemos',3], ['proximaAcao','Próxima ação',2], ['revisarEm','Revisar em','date']],
};
const ABAS = ['Resumo','Estratégia','Roteiro','Redes','Distribuição','Atendimento','Avaliação'];
const icones = { Reel:Clapperboard, Foto:Image, Carrossel:GalleryHorizontalEnd, Story:Clapperboard };
function Grade({lista, abrir}) {
  return <div className="ed-grade">{lista.map(p=>{
    const Icone=icones[p.formato] || Image;
    return <button key={p.id} type="button" className="ed-card" onClick={()=>abrir(p.id)}>
      <div className="ed-capa"><Ilustracao p={p}/><span><Icone size={14}/>{p.formato}</span></div>
      <div className="ed-corpo"><div className="mk-row"><small><CalendarDays size={14}/>{p.data ? p.data.slice(8)+'/'+p.data.slice(5,7) : 'Sem data'}</small><Marca valor={p.status}/></div>
        <h4>{p.titulo}</h4><p>{p.produto || 'Produto a definir'} · {p.responsavel || 'Sem responsável'}</p>
      </div>
    </button>;
  })}</div>;
}

function DestinoSite({p,rede,usar}){
 const [pagina,escolher]=useState(237);
 const url=linkDeCampanha(p,rede,pagina);
 return <details><summary>Montar link para o site</summary>
  <div className="mk-list">
   <label>Página de destino<select value={pagina} onChange={e=>escolher(+e.target.value)}>
    {paginas.map(([nome],i)=><option key={nome} value={237+i}>{nome}</option>)}
   </select></label>
   <p className="mk-muted">Use em um destino clicável. Um clique na bio sem referência da pauta identifica apenas o canal. Para Reel ou feed, combine uma referência no atendimento.</p>
   {url?<><output className="ed-aviso">{url}</output><button type="button" className="mk-quiet" onClick={()=>usar(url)}>Usar como destino</button></>:<small>Informe o mês da pauta.</small>}
  </div>
 </details>;
}

function Redes({p, alterar, pode}) {
  const [ativa,setAtiva] = useState('instagram');
  return <div className="mk-list">
    <div className="mk-row ed-rede-tabs">{REDES.map(c=><button className={ativa===c?'mk-primary':'mk-quiet'} aria-pressed={ativa===c} key={c} onClick={()=>setAtiva(c)}>{NOMES[c]}</button>)}</div>
    <div className="ed-dupla">{REDES.map(c=>{
      const d=p[c], ig=c==='instagram', Icone=ig?Instagram:Facebook;
      const set=(k,v)=>alterar({[c]:{...d,[k]:v}, ...(ig && k==='formato'?{formato:v}:{})});
      return <div key={c} className={'ed-rede ' + (c===ativa?'ed-ativa':'')}>
        <div className="mk-row"><Icone size={19}/><strong>{NOMES[c]}</strong><Marca valor={d.status || 'A preparar'}/></div>
        <div className="ed-amostra"><Ilustracao p={p}/><div><small>{d.formato} · {d.recorte || 'Recorte a definir'}</small><h4>{p.capa || p.titulo}</h4><p>{d.legenda || 'A legenda aparecerá aqui.'}</p><b>{d.chamada}</b></div></div>
        <fieldset disabled={!pode || d.status==='Confirmada'} className="mk-list">
          <Campo nome="Legenda" valor={d.legenda} alterar={v=>set('legenda',v)} linhas={5} maxLength={3500}/>
          <div className="mk-fields">
            <Campo nome="Formato" valor={d.formato} alterar={v=>set('formato',v)} opcoes={FORMATOS}/>
            <Campo nome="Distribuição" valor={d.rota} alterar={v=>set('rota',v)} opcoes={ROTAS[c]}/>
            {[['conta',ig?'ID da conta profissional':'ID da Página'],['recorte','Recorte'],['chamada','Chamada'],['origem','Referência de origem'],['destino','Destino'],['horario','Data e hora · Brasília']].map(([k,nome])=>
              <Campo key={k} nome={nome} tipo={k==='horario'?'datetime-local':'text'} valor={d[k]} alterar={v=>set(k,v)}/>)}
          </div>
          {pode&&d.status!=='Confirmada'&&<DestinoSite p={p} rede={c} usar={url=>set('destino',url)}/>}
        </fieldset>
      </div>;
    })}</div>
    <p className="mk-muted">Confirme os IDs da empresa no canal oficial. A ilustração ajuda a planejar a capa. A mídia original permanece no Drive.</p>
  </div>;
}

function Distribuicao({p, operar, pode, previa}) {
  const [campos,setCampos]=useState({});
  return <div className="mk-list">
    <p className="ed-aviso">Acompanhamento manual. Antes de registrar, verifique a conta e a publicação no aplicativo. Estas tarefas não enviam conteúdo.</p>
    <div className="ed-dupla">{REDES.map(c=>{
      const d=p[c], bloqueio=c==='facebook' && p.instagram.status!=='Confirmada';
      const campo=(k,nome,tipo='text')=><Campo nome={nome} tipo={tipo} valor={campos[c]?.[k]} alterar={v=>setCampos({...campos,[c]:{...campos[c],[k]:v}})}/>;
      return <section className="ed-rede" key={c}>
        <div className="mk-row"><b>{NOMES[c]}</b><Marca valor={d.status || 'A preparar'}/></div>
        <p>{d.rota} · {d.formato} · {quando(d.horario)}<br/>Conta {d.conta||'a confirmar'} · V{d.versao || p.versao}</p>
        {d.motivo && <p className="ed-aviso">{d.motivo}</p>}
        {d.status==='Confirmada' ? <>
          <p>ID {d.remoto} · {quando(d.publicadoEm)}</p>
          {previa ? <small>Comprovante simulado · {d.url}</small> : <a href={d.url} target="_blank" rel="noreferrer">Abrir publicação ↗</a>}
        </> : bloqueio ? <p className="mk-muted">Aguarde a confirmação no Instagram. Se a Meta já replicou, registre o ID do Facebook sem refazer o envio.</p>
          : p.status!=='Programada' ? <p className="mk-muted">Programe a versão aprovada para habilitar a conferência.</p> : <>
            {d.rota!=='Manual' && <p className="ed-aviso">Associe o registro que já existe no canal. Evite outra publicação.</p>}
            {d.status==='A conferir' && <p>Consulte a rede antes de repetir. Registre falha apenas se tiver confirmado que a publicação não saiu.</p>}
            <fieldset className="mk-list" disabled={!pode}>
              {campo('remoto','ID da publicação')}{campo('url','Link público da publicação','url')}{campo('publicadoEm','Horário real · Brasília','datetime-local')}
              {campo('motivo','Justificativa para falha ou conferência')}
              <div className="mk-row">{(TAREFA[d.status]||[]).filter(s=>s!=='Processando'||d.rota==='Manual').map(s=>
                <button type="button" key={s} className={s==='Confirmada'?'mk-primary':'mk-quiet'} onClick={()=>operar({[c]:{...d,...campos[c],status:s}})}>{{Confirmada:'Confirmar publicação', Processando:'Em processamento',Agendada:'Reprogramar tarefa', Falhou:'Registrar falha'}[s]||s}</button>)}</div>
            </fieldset>
          </>}
      </section>;
    })}</div>
  </div>;
}
function Resumo({p,alterarAba}) {
  const revisao=p.revisoes?.at(-1);
  return <div className="mk-list">
    <div className="ed-resumo">
      <div><Ilustracao p={p}/><small>Ilustração de referência</small></div>
      <div><p className="mk-muted">{p.produto} · {p.formato} · {quando(p.data)}</p>
        <h3>{p.pergunta || p.titulo}</h3><p>{p.objetivo || 'Defina a pergunta de compra e o objetivo.'}</p>
        <p>{p.segmento || 'Público a definir'} · {p.cidade || 'Região a definir'}</p>
        <p><b>{p.responsavel || 'Sem responsável'}</b>{revisao && ' · Última aprovação V'+revisao.versao+' por '+revisao.quem}</p>
      </div>
    </div>
    <div className="ed-dupla">{REDES.map(c=><button key={c} className="ed-rede ed-abrir" onClick={()=>alterarAba('Redes')}>
      <div className="mk-row"><strong>{NOMES[c]}</strong><Marca valor={p[c].status || 'A preparar'}/></div>
      <p>{p[c].legenda || 'Preparar a legenda'}</p><small>{p[c].chamada} · {quando(p[c].horario)}</small>
    </button>)}</div>
    <details className="ed-detalhe" open><summary>Roteiro · {p.duracao || 'duração a definir'}</summary><p className="ed-texto">{p.roteiro || 'Prepare as cenas, as falas e os enquadramentos.'}</p></details>
    {p.revisoes?.map((v,i)=><details className="ed-detalhe" key={i}><summary>Aprovação V{v.versao} · {v.quem} · {quando(v.em)}</summary>
      <p>Arquivo {v.ficha.arquivo} · Revisão {v.ficha.revisaoArquivo} · {v.ficha.autorizacao}</p>
      {REDES.map(c=><p key={c}>{NOMES[c]} · {v.ficha[c].conta} · {quando(v.ficha[c].horario)}<br/>{v.ficha[c].legenda}</p>)}
    </details>)}
    <Trilha item={p}/>
  </div>;
}


function Avaliacao({item,props}) {
  const {base, dados, comercial, painel, mes} = props;
  const k = comercial && base && dados.oportunidades ? indicadores(dados.oportunidades,base,mes,{pecaId:item.id}) : null;
  return <div className="mk-list">
    <div className="ed-dupla">
      {REDES.map(c=>{
        const entrega=item[c];
        const canalId=painel?.canais?.find(x=>x.codigo===c)?.id;
        const linhas=canalId&&entrega.url ? painel.publicacoes.filter(x=>x.canalId===canalId&&!x.retiradaEm&&linkPublico(x.url,c)===entrega.url) : [];
        const post=linhas.length===1?linhas[0]:null;
        return <section key={c} className="ed-rede">
          <b>{NOMES[c]} · {entrega.formato}</b>
          {post?<><div className="mk-row">
            {[['alcance','Alcance'],['impressoes','Impressões'],['engajamento','Interações'],['cliques','Cliques']].map(([campo,titulo])=>
              <span className="mk-tag" key={campo}>{titulo} · {post[campo] == null ? 'sem medição' : post[campo].toLocaleString('pt-BR')}</span>)}
          </div><small>Registro por link · {post.fonte||'fonte a conferir'} · {quando(post.coletadoEm || post.atualizadoEm)}</small>
          {c==='instagram'&&<small>Os números podem incluir impulsionamento.</small>}</>
          :<small>{linhas.length>1?'Há mais de um registro para este link. Confira a origem.':entrega.url?'Sem medição para o link confirmado.':'Aguardando confirmação da entrega.'}</small>}
        </section>;
      })}
    </div>
    {k&&<div className="mk-row">
      <strong>{mes}{k.parcial?' · período parcial':''}</strong>
      <span className="mk-tag">Orçamentos qualificados · {base.falhaOrcamentos?'a conferir':k.qualificados}</span>
      <span className="mk-tag">O.S. atribuídas · {k.vendas??'sem base'}</span>
    </div>}
  </div>;
}

function Ficha({item, sair, copiar, props}) {
  const {dados,editar,gestao,ocupado,previa,salvar,navegar,pessoas}=props;
  const [rascunho,setRascunho]=useState(null), [motivo,setMotivo]=useState(''), [erro,setErro]=useState('');
  const [aba,setAba]=useState(item.versao?'Resumo':'Estratégia');
  const topo=useRef(null), aviso=useRef(null), trava=useRef(false);
  const p=rascunho || item, nova=!item.versao;
  const alterar=patch=>setRascunho({...p,...patch});
  const pode=editar&&!ocupado&&p.status!=='Encerrada';
  const mutavel=pode&&p.status!=='Publicada'&&!REDES.some(c=>['Processando','A conferir'].includes(p[c].status));
  const faltam=pendencias(p);
  const respostas=dados.respostas.filter(r=>r.pecaId===p.id);
  const pedidos=dados.oportunidades?.filter(o=>o.pecaId===p.id);
  useEffect(()=>{ topo.current?.focus(); },[]);
  useEffect(()=>{ if(erro) aviso.current?.focus(); },[erro]);
  async function gravar(patch={}) {
    if(!pode || trava.current) return;
    const proposta={...p,...patch};
    const lista=nova ? [...dados.pecas,proposta] : dados.pecas.map(x=>x.id===p.id?proposta:x);
    try {
      trava.current=true;
      setErro('');
      validarEditorial('pecas',lista,dados.pecas,{gestao});
      if(!await salvar({pecas:lista})) {setErro('A gravação não foi confirmada. Confira o aviso do painel.');return;}
      setRascunho(null);setMotivo('');
      if(nova) sair(p.id);
      if(patch.status==='Programada') setAba('Distribuição');
    } catch(e) {setErro(e.message);} finally {trava.current=false;}
  }
  const checar=()=>!rascunho||window.confirm('Descartar alterações ainda não salvas?');
  const ligada=REDES.find(c=>p[c].status==='Confirmada');
  return <section className="mk-box mk-list ed-root">
    <div className="mk-row">
      <button className="mk-quiet" disabled={ocupado} onClick={()=>checar()&&sair()}><ArrowLeft size={16}/> Catálogo</button>
      <Marca valor={p.status}/><b>V{p.versao || 1}</b>
      {editar&&!nova&&<button className="mk-quiet" disabled={ocupado} onClick={()=>checar()&&copiar(item)}><Copy size={15}/> Duplicar</button>}
    </div>
    <h2 tabIndex={-1} ref={topo} className="mk-title">{p.titulo}</h2>
    <div className="mk-row ed-tabs">{ABAS.map(a=><button key={a} type="button" aria-pressed={aba===a} className={aba===a?'mk-primary':'mk-quiet'} onClick={()=>setAba(a)}>{a}</button>)}</div>
    {erro&&<p role="alert" ref={aviso} tabIndex={-1} className="ed-aviso">{erro}</p>}
    {p.motivo&&<p className="ed-aviso">{p.motivo}</p>}
    {aba==='Resumo'&&<Resumo p={p} alterarAba={setAba}/>}
    {aba==='Redes'&&<Redes p={p} alterar={alterar} pode={mutavel}/>}
    {aba==='Distribuição'&&<Distribuicao p={p} operar={gravar} pode={pode&&!rascunho} previa={previa}/>}
    {aba==='Atendimento'&&<>
      <p>Comentários em público, detalhes do projeto no privado. Confirme o prazo desejado. O PCP valida a execução.</p>
      {ligada&&<div className="mk-row">{respostas.map(r=><button key={r.id} className="mk-quiet" onClick={()=>checar()&&navegar('respostas',r.id)}>{NOMES[r.canal]} · {r.intencao}</button>)}
        {editar&&<button className="mk-primary" onClick={()=>checar()&&navegar('respostas','peca:'+p.id)}>Registrar contato</button>}</div>}
    </>}
    {aba==='Avaliação'&&<><Avaliacao item={item} props={props}/><div className="ed-aviso">{respostas.length} atendimentos · {pedidos ? pedidos.length+' oportunidades vinculadas' : 'Detalhes comerciais restritos'}. Revise os pedidos e as O.S. nos resultados em 7 e 30 dias. Registre períodos equivalentes.</div></>}
    {CAMPOS[aba]&&<fieldset className="mk-fields" disabled={aba==='Avaliação'?!pode:!mutavel}>
      {aba==='Estratégia' && !!dados.edicoes?.length && <Campo nome="Vincular à edição comercial" valor={p.edicaoId}
        alterar={id=>alterar({edicaoId:id})} opcoes={dados.edicoes.map(e=>({value:e.id,label:[e.nome,e.ano].filter(Boolean).join(' · ')}))} vazio="Sem vínculo"/>}
      {CAMPOS[aba].map(([k,nome,t])=><div key={k} className={k==='roteiro'?'ed-largo':''}>
        <Campo nome={nome} tipo={t==='date'?'date':'text'} linhas={typeof t==='number'?t:null} valor={p[k]} alterar={v=>alterar({[k]:v})}
          list={k==='responsavel'?'ed-equipe':undefined}/>
      </div>)}
      <datalist id="ed-equipe">{(pessoas || []).map(x=><option key={x.idPessoa} value={x.nome}/>)}</datalist>
    </fieldset>}
    {pode&&<div className="ed-botoes mk-list">
      {faltam.length>0&&p.status!=='Publicada'&&<details className="ed-detalhe"><summary>Para aprovação · {faltam.length} pendências</summary><p>{faltam.join(' · ')}</p></details>}
      {rascunho && ['Aprovação','Aprovada','Programada'].includes(item.status) && <p className="ed-aviso">Alterar a ficha editorial exige nova aprovação. A versão anterior fica no histórico. Entregas já confirmadas serão preservadas.</p>}
      {nova||rascunho ? <div className="mk-row">
        <button className="mk-primary" onClick={()=>gravar()}>{nova?'Salvar ideia':'Salvar alterações'}</button>
        {!nova&&<button className="mk-quiet" onClick={()=>{setRascunho(null);setErro('');}}>Descartar alterações</button>}
      </div>:<>
        {['Produção','Aprovação','Aprovada','Programada'].includes(p.status)&&<Campo nome="Motivo para devolver ou suspender" valor={motivo} alterar={setMotivo} maxLength={300}/>}
        <div className="mk-row">{(PASSOS[p.status]||[]).filter(()=>p.status!=='Aprovação'||gestao).map((s,i)=>
          <button className={i===0&&s!=='Suspensa'?'mk-primary':'mk-quiet'} key={s} onClick={()=>gravar({status:s,motivo})}>
            {s==='Produção'&&p.status==='Aprovação'?'Devolver à produção':ACOES[s]}
          </button>)}
          {p.status==='Aprovação'&&!gestao&&<small>Aguardando revisão da gestão.</small>}
          {p.status==='Programada'&&aba!=='Distribuição'&&<button className="mk-primary" onClick={()=>setAba('Distribuição')}>Conferir entregas</button>}
        </div>
      </>}
    </div>}
  </section>;
}

function ImportarPautas({props, fechar}) {
  const {mes,dados,ocupado,salvar,previa}=props;
  const opcoes=roteirosDoMes(mes,dados.pecas,dados.planos[mes]?.folgas || []);
  const disponiveis=opcoes.filter(p=>!p.existe);
  const [ignorar,setIgnorar]=useState([]);
  const incluir=disponiveis.filter(p=>!ignorar.includes(p.id));
  async function importar() {
    if (!incluir.length || ocupado) return;
    const novas=incluir.map(({existe,...p})=>p);
    if (await salvar({pecas:[...dados.pecas,...novas]})) fechar();
  }
  return <section className="ed-detalhe mk-list">
    <h3 className="mk-title">Revisar as 16 pautas · {mes}</h3>
    <p>Confira as datas úteis sugeridas e as folgas do plano. As novas ideias ficam sem conta, arquivo, aprovação ou horário. Nada será publicado.</p>
    <div className="mk-row">
      <span className="mk-tag">{opcoes.length-disponiveis.length} já cadastradas</span>
      {!!disponiveis.length&&<button className="mk-quiet" disabled={ocupado} onClick={()=>setIgnorar(incluir.length?disponiveis.map(p=>p.id):[])}>{incluir.length?'Desmarcar todas':'Marcar todas'}</button>}
    </div>
    <div className="ed-dupla">{opcoes.map(p=><label key={p.id} className="ed-check">
      <input type="checkbox" checked={!p.existe&&!ignorar.includes(p.id)} disabled={p.existe||ocupado} onChange={e=>setIgnorar(e.target.checked?ignorar.filter(id=>id!==p.id):[...ignorar,p.id])}/>
      <span>{quando(p.data)} · {p.formato} · {p.titulo}{p.existe?' · Já cadastrada':''}</span>
    </label>)}</div>
    <div className="mk-row">
      <button className="mk-primary" disabled={ocupado||!incluir.length} onClick={importar}>{previa?'Simular importação':'Adicionar ao catálogo'} · {incluir.length}</button>
      <button className="mk-quiet" disabled={ocupado} onClick={fechar}>Fechar</button>
    </div>
  </section>;
}

export default function Catalogo(props) {
  const {dados,mes,editar,foco,navegar,previa}=props;
  const [nova,setNova]=useState(null), [f,setF]=useState({}), [etapas,setEtapas]=useState(false);
  const [importar,setImportar]=useState(false);
  const sel=nova || dados.pecas.find(p=>p.id===foco);
  const abrir=id=>{setNova(null);navegar('catalogo',id||'');};
  if(sel) return <Ficha key={sel.id} item={sel} sair={abrir} copiar={p=>setNova(novaPeca(mes,null,p))} props={props}/>;
  const filtro=(k,nome,opcoes)=><Campo nome={nome} opcoes={opcoes} vazio={opcoes?'Todos':undefined} valor={f[k]} tipo={opcoes?'text':'search'} alterar={v=>setF({...f,[k]:v})}/>;
  const base=dados.pecas.filter(p=>f.todos||(p.data?.slice(0,7)||p.mes||mes)===mes);
  const lista=base.filter(p=>(!f.q||busca([p.titulo,p.produto,p.segmento,p.cidade,p.edicao,p.pergunta,p.responsavel,p.formato,p.status].join(' ')).includes(busca(f.q)))&&['formato','status','responsavel'].every(k=>!f[k]||p[k]===f[k])).sort((a,b)=>(a.data||'z').localeCompare(b.data||'z'));
  return <section className="mk-box mk-list ed-root">
    <div className="mk-row"><h2 className="mk-title">Catálogo de publicações</h2><span className="mk-tag">{lista.length} de {base.length}</span>
      {editar&&<button className="mk-primary" onClick={()=>setNova(novaPeca(mes))}><Plus size={16}/> Nova pauta</button>}
      {editar&&<button className="mk-quiet" aria-expanded={importar} onClick={()=>setImportar(!importar)}>Importar 16 pautas</button>}
      <button className="mk-quiet" aria-pressed={etapas} onClick={()=>setEtapas(!etapas)}>{etapas?'Ver grade':'Por etapa'}</button>
    </div>
    <p className="mk-muted">Uma ideia, duas entregas. As capas são ilustrações de referência. {previa?'Dados de demonstração.':''}</p>
    {editar&&importar&&<ImportarPautas props={props} fechar={()=>{setImportar(false);setF({});}}/>}
    <div className="ed-filtros">
      {filtro('q','Buscar título, pergunta, cidade ou público')}
      {filtro('formato','Formato',FORMATOS)}{filtro('status','Etapa',ESTADOS)}
      {filtro('responsavel','Responsável',unicos(base.map(p=>p.responsavel)))}
    </div>
    <div className="mk-row">
      <label className="ed-check"><input type="checkbox" checked={!!f.todos} onChange={e=>setF({...f,todos:e.target.checked})}/> Todos os meses</label>
      {FORMATOS.map(k=><span key={k} className="mk-tag">{k} · {lista.filter(p=>p.formato===k).length}</span>)}
      {Object.values(f).some(Boolean)&&<button className="mk-quiet" onClick={()=>setF({})}>Limpar filtros</button>}
    </div>
    <details className="ed-detalhe"><summary>Roteiros para novos projetos e Stories</summary>
      <p>Nos Stories, alterne pergunta, enquete, bastidor, evidência visual e contato. Se a equipe estiver ausente, indique o próximo atendimento. Registre a hora da leitura antes de expirar.</p>
      <div className="ed-dupla">{REPERTORIO.map(m=><div className="ed-rede" key={m[0]}><b>{m[0]} · {m[1]}</b><p>{m[2]}</p><small>Em particular · {m[3]}</small>
        {editar&&<button className="mk-quiet" onClick={()=>setNova(novaPeca(mes,m))}>Usar roteiro</button>}</div>)}</div>
    </details>
    {!lista.length?<p>Nenhuma pauta neste recorte. Confira o mês ou selecione um roteiro acima.</p>:etapas?ESTADOS.map(e=>{
      const grupo=lista.filter(p=>p.status===e);
      return grupo.length?<section className="mk-list" key={e}><h3>{e} · {grupo.length}</h3><Grade lista={grupo} abrir={abrir}/></section>:null;
    }):<Grade lista={lista} abrir={abrir}/>}
  </section>;
}
