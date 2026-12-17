import {useState} from 'react';
import {Plus, Search, ArrowUpRight, Save, X, CheckCheck} from 'lucide-react';
import {Link} from 'react-router-dom';
import {reais, dataCurta, canal, opcoesCanal, passo, origem} from './base.js';

function ProjetosERP({titulo,itens,ids,alterar,impedidos}){
 const [busca,setBusca]=useState('');
 const grupo=itens.filter(i=>!ids.includes(i.id)&&!i.cancelada&&[i.numero,i.id,i.cliente].join(' ').toLowerCase().includes(busca.toLowerCase()));
 return <div className="mk-erp">
   <strong>{titulo}</strong>
   <div className="mk-row">{ids.map(id=>{
     const o=itens.find(x=>x.id===id);
     return <button type="button" key={id} className="mk-tag" onClick={()=>alterar(ids.filter(x=>x!==id))}>
       {o?o.numero+' · '+(o.cancelada?'Cancelada':reais(o.valor)):id+' · conferir'} <X size={14}/></button>;
   })}</div>
   <label>Buscar {titulo.toLowerCase()} <input value={busca} placeholder="Número ou referência" onChange={e=>setBusca(e.target.value)}/></label>
   <div className="mk-picker">{grupo.slice(0,8).map(o=><button type="button" disabled={impedidos.has(o.id)} key={o.id} onClick={()=>{alterar([...ids,o.id]);setBusca('');}}>
    <span>{o.numero||o.id} {o.cliente||''} · {o.data?dataCurta(o.data):o.situacao}</span><b>{impedidos.has(o.id)?'Já vinculado':reais(o.valor)}</b></button>)}
    {!grupo.length&&<small>Nenhum outro registro localizado.</small>}{grupo.length>8&&<small>Mostrando 8 de {grupo.length}. Refine a busca.</small>}
   </div>
 </div>;
}

function Ficha({inicial,aoFechar,dados,painel,base,ocupado,salvar}){
 const [o,mudar]=useState(inicial);
 const canais=opcoesCanal(painel);
 const campo=(k,tipo='text')=>({value:o[k]??'',type:tipo,onChange:e=>mudar({...o,[k]:e.target.value})});
 const texto=(k,nome,t='text',hint='')=><label>{nome}<input {...campo(k,t)} placeholder={hint} /></label>;
 const selecao=(k,nome,items)=><label>{nome}<select aria-label={nome} {...campo(k)}>{items.map(([id,txt])=><option key={id} value={id}>{txt}</option>)}</select></label>;
 const reservados=k=>new Set(dados.oportunidades.filter(a=>a.id!==o.id).flatMap(a=>a[k]));
 const r=dados.respostas.find(x=>x.id===o.respostaId);
 const enviar=async e=>{
  e.preventDefault();
  const patch={oportunidades:[o,...dados.oportunidades.filter(x=>x.id!==o.id)]};
  if(r && r.status==='Encaminhado' && o.aceiteEm)patch.respostas=dados.respostas.map(x=>x===r?{...x,status:'Aceito pelo Comercial'}:x);
  if(await salvar(patch))aoFechar();
 };
 return <form className="mk-box mk-list" onSubmit={enviar}>
  <div className="mk-split"><h2 className="mk-title">Ficha da oportunidade</h2><button type="button" className="mk-quiet" onClick={aoFechar}><X size={16}/> Fechar</button></div>
  <p className="mk-muted">Conecte o projeto à origem e aos registros do ERP. Use uma referência interna, sem telefone, e-mail ou dados pessoais.</p>
  <details className="mk-notice"><summary>Quando um orçamento entra no indicador? · Regra 1</summary>
   Uma conversa comprovada vira pedido após o aceite comercial e o preenchimento dos dados da etapa 2. Vincule a proposta do ERP e confirme a data do primeiro envio. Uma nova revisão do mesmo projeto não aumenta a contagem. A venda depende da aprovação de uma O.S. válida.</details>
  <fieldset disabled={ocupado} className="mk-list">
   <legend>01 · Entrada e origem</legend>
   <div className="mk-fields">
    {texto('projeto','Nome do projeto')}{texto('entrada','Entrada','date')}
    {selecao('tipoEntrada','Evidência de entrada',[['interesse','Clique ou interesse'],['mensagem','Mensagem recebida'],['ligacao_atendida','Ligação atendida'],['formulario','Formulário recebido'],['presencial','Presencial']])}
    {texto('contato','Referência do contato','text','ID da oportunidade no CRM')}
    {selecao('canalEntrada','Contato recebido em',canais.map(c=>[c,canal(c)]))}
    {selecao('canal','Origem principal',canais.map(c=>[c,canal(c)]))}
    {selecao('origem','Como foi identificada?',[['desconhecida','A identificar'],['rastreada','Rastreada'],['declarada','Informada pelo cliente'],['confirmada','Confirmada pela equipe'],['conflitante','Fontes em conflito']])}
    {texto('evidencia','Evidência de origem','text','Código da peça ou confirmação do cliente')}
    {selecao('pecaId','Publicação de referência',[['','Sem peça identificada'],...dados.pecas.filter(p=>p.status==='Publicada'||p.id===o.pecaId||['instagram','facebook'].some(c=>p[c]?.status==='Confirmada')).map(p=>[p.id,p.titulo])])}
    {selecao('acaoId','Ação do Marketing',[['','Sem ação vinculada'],...painel.acoes.map(p=>[p.id,p.nome])])}
    {selecao('campanhaId','Edição comercial',[['','Sem edição'],...dados.edicoes.map(p=>[p.id,p.nome])])}
    {texto('campanhaAdsId','ID da campanha de mídia')}
   </div>
   <div className="mk-muted">Outros canais que ajudaram na venda</div><div className="mk-row">{canais.filter(c=>c!==o.canal && c!=='desconhecida').map(c=>
    <label className="mk-check" key={c}><input type="checkbox" checked={o.assistencias.includes(c)} onChange={e=>mudar({...o,assistencias:e.target.checked?[...o.assistencias,c]:o.assistencias.filter(x=>x!==c)})}/>{canal(c)}</label>)}</div>
  </fieldset>
  <fieldset className="mk-list" disabled={ocupado}>
   <legend>02 · Qualificação do pedido</legend>
   <div className="mk-fields">{texto('produto','Produto')}{texto('cidade','Cidade de execução')}{texto('escopo','O que será feito?')}{texto('dimensoes','Medidas, quantidade ou vistoria')}{texto('prazo','Prazo solicitado')}{texto('responsavel','Quem assumiu o atendimento?')}{texto('proximoPasso','Próximo passo')}{texto('aceiteEm','Aceite do Comercial','date')}</div>
  </fieldset>
  <fieldset className="mk-list" disabled={ocupado}>
   <legend>03 · Propostas e venda</legend>
   <p className="mk-muted">Vincule somente revisões do mesmo projeto. O cadastro do orçamento não confirma envio. Verifique cliente e pedido antes de associar a O.S.</p>
   <div className="mk-fields">
    <ProjetosERP titulo="Orçamentos" itens={base.orcamentos} ids={o.orcamentoIds} impedidos={reservados('orcamentoIds')} alterar={ids=>{
      const idsAcao=base.orcamentos.find(p=>ids.includes(p.id)&&p.acaoId)?.acaoId;
      mudar({...o,orcamentoIds:ids,acaoId:idsAcao||o.acaoId,...(!ids.length?{envioConfirmadoEm:''}:{})});
    }}/>
    <ProjetosERP titulo="Ordens de serviço" itens={base.ordens} ids={o.ordemIds} impedidos={reservados('ordemIds')} alterar={ids=>mudar({...o,ordemIds:ids})}/>
    {texto('envioConfirmadoEm','Primeiro envio confirmado','date')}{texto('motivoPerda','Motivo de perda, se houver')}
   </div>
   {o.envioPor&&<small>Envio registrado por {o.envioPor}.</small>}
  </fieldset>
  {!!inicial.historico?.length&&<details><summary>Alterações da oportunidade · {inicial.historico.length}</summary>
   {[...inicial.historico].reverse().map((e,i)=><div className="mk-box" key={i}><b>{dataCurta(e.em)} · {e.por}</b>
    <p>{canal(e.canal)} · {e.origem} · {e.propostas.length} propostas · {e.ordens.length} O.S.</p>
    <small>Aceite {dataCurta(e.aceite)} · Envio {dataCurta(e.envio)}</small></div>)}
  </details>}
  <div className="mk-row"><button className="mk-primary" disabled={ocupado}><Save size={16}/> Salvar oportunidade</button><button type="button" className="mk-quiet" onClick={aoFechar}>Cancelar</button></div>
 </form>;
}

export default function Comercial(props){
 const {dados,base,navegar,mes,foco,hoje,editar}=props;
 const [q,buscar]=useState('');
 const [filtro,filtrar]=useState(['origem','pendentes'].includes(foco)?foco:'mes');
 const [limite,mais]=useState(24);
 const [buscaOs,filtrarOs]=useState('');
 const [limiteOs,maisOs]=useState(24);
 const projetos=dados.oportunidades||[];
 const criar=(r,os)=>({id:crypto.randomUUID(),projeto:r?dados.pecas.find(p=>p.id===r.pecaId)?.titulo:'',respostaId:r?.id||'',pecaId:r?.pecaId||'',
  produto:dados.pecas.find(p=>p.id===r?.pecaId)?.produto||'',responsavel:r?.responsavel||'',entrada:r?.entrada?.slice(0,10)||os?.data||hoje,
  canal:r?.canal||'desconhecida',canalEntrada:r?.canal||'whatsapp',tipoEntrada:r?'mensagem':'interesse',contato:r?.id||'',
  origem:r?'rastreada':'desconhecida',evidencia:r?'Registro de atendimento '+r.id:'',assistencias:[],orcamentoIds:[],ordemIds:os?[os.id]:[]});
 const [aberta,abrir]=useState(()=>{
   if(!foco||!editar)return null;
   const r=dados.respostas.find(x=>x.id===foco);
   return projetos.find(p=>p.respostaId===foco||p.id===foco)||(r?criar(r):null);
 });
 if(!base)return <div className="mk-box"><h2 className="mk-title">Encaminhamentos ao Comercial</h2><p className="mk-muted">A conciliação com o ERP exige acesso da Direção. Acompanhe os pedidos encaminhados pela fila de respostas.</p><button className="mk-quiet" onClick={()=>navegar('respostas')}>Ver atendimentos</button></div>;
 if(aberta)return <Ficha {...props} inicial={aberta} aoFechar={()=>abrir(null)}/>;
 const ids=new Map(projetos.flatMap(p=>p.ordemIds.map(id=>[id,p])));
 const pendentes=base.ordens.filter(x=>!x.cancelada&&x.data?.startsWith(mes)&&origem(ids.get(x.id))==='desconhecida');
 const ordensPorId=new Map(base.ordens.map(x=>[x.id,x]));
 const encontradas=pendentes.filter(x=>String(x.numero||x.id).toLowerCase().includes(buscaOs.trim().toLowerCase())).sort((a,b)=>b.data.localeCompare(a.data));
 const orcs=new Map(base.orcamentos.map(x=>[x.id,x]));
 const lista=projetos.filter(o=>(filtro==='todos'||(filtro==='mes'?[o.entrada,o.envioConfirmadoEm,...o.ordemIds.map(id=>ordensPorId.get(id)?.data)].some(d=>d?.startsWith(mes)):filtro==='origem'?origem(o)==='desconhecida':o.entrada?.startsWith(mes)&&!o.envioConfirmadoEm&&o.aceiteEm&&!o.motivoPerda))&&[o.projeto,o.produto,o.cidade,o.responsavel,o.contato,...o.ordemIds.map(id=>ordensPorId.get(id)?.numero),...o.orcamentoIds.map(id=>orcs.get(id)?.numero)].join(' ').toLowerCase().includes(q.toLowerCase()));
 return <div className="mk-list"><div className="mk-box mk-list">
  <div className="mk-split"><div><h2 className="mk-title">Oportunidades comerciais</h2><p className="mk-muted">Da primeira conversa à O.S. aprovada</p></div>
   <div className="mk-row"><Link className="mk-quiet" to="/orcamentos/mesa">Orçamentos <ArrowUpRight size={14}/></Link>
    {editar&&<button className="mk-primary" onClick={()=>abrir(criar())}><Plus size={16}/>Nova oportunidade</button>}</div></div>
  <div className="mk-fields"><label><span className="mk-row"><Search size={14}/> Buscar projeto</span><input value={q} onChange={e=>buscar(e.target.value)} placeholder="Projeto, produto, cidade, orçamento ou O.S."/></label>
   <label>Mostrar<select value={filtro} onChange={e=>filtrar(e.target.value)}><option value="mes">Com movimento no mês</option><option value="todos">Todos os meses</option><option value="origem">Origem a identificar</option><option value="pendentes">Aceitos sem envio informado</option></select></label></div>
  <details open={foco==='origem'||(!!pendentes.length&&!projetos.length)}><summary>{pendentes.length} O.S. com origem a conferir neste mês</summary>
   {!!pendentes.length&&<label className="mk-os-busca">Localizar O.S. por número<input type="search" value={buscaOs} onChange={e=>{filtrarOs(e.target.value);maisOs(24);}}/></label>}
   <div className="mk-picker">{encontradas.slice(0,limiteOs).map(x=><button key={x.id} disabled={!editar} onClick={()=>abrir(ids.get(x.id)||criar(null,x))}>
    <span>{x.numero} · {dataCurta(x.data)} · {reais(x.valor)}</span><span>Conferir origem</span></button>)}</div>
   {encontradas.length>limiteOs&&<button className="mk-quiet" onClick={()=>maisOs(n=>n+24)}>Mostrar mais ordens · {limiteOs} de {encontradas.length}</button>}
   {buscaOs&&!encontradas.length&&<p className="mk-muted">Nenhuma ordem pendente com esse número no mês.</p>}
  </details>
  {lista.slice(0,limite).map(o=><button className="mk-project" type="button" key={o.id} onClick={()=>abrir(o)}>
    <span><strong>{o.projeto}</strong><small>{o.cidade||'Cidade a confirmar'} · {o.responsavel||'Sem responsável'}</small></span>
    <span>{canal(origem(o))}<small>{o.orcamentoIds.map(id=>orcs.get(id)?.numero).filter(Boolean).join(' / ')||'Sem orçamento'}</small></span>
    <span><b className="mk-tag">{passo(o,base)}</b><small>{o.proximoPasso||dataCurta(o.entrada)}</small></span><ArrowUpRight size={17}/>
  </button>)}
  {lista.length>limite&&<button className="mk-quiet" onClick={()=>mais(limite+24)}>Mostrar mais</button>}
  {!lista.length&&<p className="mk-muted">{projetos.length?'Nenhum projeto nesta consulta.':'Ainda não há projetos vinculados. Abra uma O.S. acima para conferir a origem ou registre uma nova oportunidade.'}</p>}
  <div className="mk-row mk-muted"><CheckCheck size={16}/> O envio é confirmado pela equipe. As aprovações e os descontos vêm do ERP.</div>
 </div></div>;
}
