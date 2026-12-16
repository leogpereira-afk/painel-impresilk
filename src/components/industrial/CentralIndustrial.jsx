import {useState} from 'react';
import {ArrowUpRight,CalendarClock,ChevronRight,CircleAlert,Factory,Plus,RefreshCw,Sparkles,UserRoundCheck,UsersRound} from 'lucide-react';
import {atualizarPassaporte,integrarRH,avaliarTodos,alertasIndustriais,unidadeOk,unicos,nomeUnidade} from '../../lib/passaporte-industrial.mjs';
import {dataBR,SITUACOES} from '../../lib/licitacoes-industrias.mjs';
import JanelaFormulario from '../JanelaFormulario.jsx';
import {Industrial, Bloco, usePainel,Vazio} from './Elementos.jsx';
import {Matriz,Colaboradores,Alertas} from './Matriz.jsx';
import {Acesso,Unidade,Passaporte,Lote} from './Passaporte.jsx';
import {Treinamentos,Treino,Equipamentos,Equipamento} from './Registros.jsx';
import {Simulador,Equipes} from './Equipes.jsx';
import AssistenteIndustrial from './AssistenteIndustrial.jsx';
import useIndustrial,{demo} from './useIndustrial.js';
import './industrial.css';

const paginas=['Visão geral','Indústrias','Homologações','Colaboradores','Equipes','Treinamentos','Equipamentos','Oportunidades','Histórico'];
function Atalhos({u}) {
  const {pessoas,porPar,ir,abrir}=usePainel();
  const liberados=pessoas.filter(p=>porPar(p,u).liberado);
  return <div className="ip-box">
    <div className="ip-topo"><div><strong>Homologados nesta unidade · {liberados.length}</strong>
      <small>{liberados.map(p=>p.nome).join(', ')||'Nenhum acesso individual confirmado.'}</small></div>
      <div className="ip-acoes">
        <button className="ip-btn" onClick={()=>abrir('unidade',{u})}>Requisitos</button>
        <button className="ip-btn" onClick={()=>ir('Homologações',u.id)}>Ver acessos</button>
        <button className="ip-btn" onClick={()=>abrir('simulador',{unidadeId:u.id})}><UsersRound/>Simular equipe</button>
      </div></div></div>;
}
const formularios={
  passaporte:['Passaporte industrial',Passaporte], acesso:['Acesso à unidade',Acesso], lote:['Vincular colaboradores do RH',Lote],
  unidade:['Requisitos da indústria',Unidade], treino:['Treinamentos e registros',Treino], equipamento:['Equipamento',Equipamento],
  simulador:['Simulador de equipes',Simulador], assistente:['Assistente industrial',AssistenteIndustrial],
};

function Resumo() {
  const {pessoas,unidades,avaliacoes,alertas,equipes,hoje,ir}=usePainel();
  const ok=unidades.filter(u=>unidadeOk(u,hoje)).length;
  const ativos=new Set(avaliacoes.filter(a=>a.liberado).map(a=>a.pessoaId)).size;
  const proximos=alertas.filter(a=>a.dias>=0&&a.dias<=30).length;
  const blocos=[
    [Factory,ok,'Homologadas','de '+unidades.length+' unidades · '+unidades.filter(u=>u.status==='andamento').length+' em andamento','Indústrias'],
    [UserRoundCheck,ativos,'Com acesso','de '+pessoas.length+' colaboradores','Colaboradores'],
    [CalendarClock,proximos,'A vencer','Em 30 dias · '+alertas.filter(a=>a.dias<0).length+' vencidos','Vencimentos'],
    [CircleAlert,avaliacoes.filter(a=>a.status==='bloqueado').length,'Bloqueios','Ver impedimentos por pessoa','Homologações','bloqueado'],
    [UsersRound,equipes.filter(e=>e.fim>=hoje).length,'Equipes','Em curso ou planejadas','Equipes'],
  ];
  return <div className="ip-kpis">{blocos.map(([Icone,n,t,s,d,f])=><button key={t} onClick={()=>ir(d,'',f)}>
    <span><Icone/>{t}<ArrowUpRight/></span><b>{n}</b><small>{s}</small></button>)}</div>;
}

function Oportunidades() {
  const {unidades,ir}=usePainel();
  const lista=unidades.flatMap(u=>(u.oportunidades||[]).filter(o=>!o.retornoConcluido).map(o=>({u,o})))
    .sort((a,b)=>(a.o.prazoAcao||'9999').localeCompare(b.o.prazoAcao||'9999'));
  return <Bloco titulo="Oportunidades em aberto" sub="Confira os retornos por setor e registre novas oportunidades na ficha da indústria."
    acoes={<button className="ip-btn" onClick={()=>ir('Indústrias')}><Plus/>Selecionar indústria</button>}>
    {lista.map(({u,o})=><button key={u.id+'-'+o.id} className="ip-linha" onClick={()=>ir('Indústrias',u.id)}>
      <span><strong>{o.nome}</strong><small>{nomeUnidade(u)} · {o.setor}</small></span><small>{o.proximaAcao}</small><span>{o.responsavel}</span><small>{dataBR(o.prazoAcao)}</small><ChevronRight/></button>)}
    {!lista.length&&<Vazio>Sem retornos em aberto.</Vazio>}</Bloco>;
}

function Painel({estado,Carteira,...props}) {
  const {hoje}=props;
  const {base,salvar,gravando,erro,recarregar}=estado;
  const {unidades,equipamentos,equipes,custos}=base.dados;
  const pessoas=integrarRH(base.dados.pessoas,base.rh).filter(p=>p.ativo).sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'));
  const [pagina,selecionar]=useState('Visão geral'),[inicial,fixar]=useState('');
  const [janela,exibir]=useState(null),[filtro,filtrar]=useState('');
  const [salvo,avisar]=useState(false);
  const abrir=(tipo,props={})=>{if(!gravando){exibir({tipo,props});avisar(false);}};
  const fechar=()=>{if(!gravando)exibir(null);};
  const ir=(v,id='',f='')=>{if(!gravando){fechar();filtrar(f);fixar(id);selecionar(v);avisar(false);}};
  const avaliarAte=(fim=hoje,extras=[])=>avaliarTodos(pessoas,unidades,hoje,fim,extras);
  const avaliacoes=avaliarAte();
  const mapa=new Map(avaliacoes.map(a=>[a.pessoaId+'/'+a.unidadeId,a]));
  const porPar=(p,u)=>mapa.get(p.id+'/'+u.id);
  const alertas=alertasIndustriais({pessoas,unidades,equipamentos,hoje});
  const gravar=async(mudancas,motivo)=>{
    const ok=await salvar(mudancas,motivo);
    if(ok){exibir(null);avisar(true);}
    return ok;
  };
  const alterarPessoa=(id,patch,motivo,outras={})=>gravar({...outras,pessoas:atualizarPassaporte(base.dados.pessoas,id,patch)},motivo);
  const aoAdicionar=(id,codigos)=>salvar({unidades:unidades.map(u=>u.id===id?{...u,requisitos:unicos([...(u.requisitos||[]),...codigos])}:u)},'Requisitos conferidos no manual · '+id);
  const ctx={...estado,hoje,unidades,equipamentos,equipes,custos,pessoas,avaliacoes,alertas,porPar,abrir,ir,filtro,filtrar,fechar,gravar,alterarPessoa,podeEditar:base.podeEditar&&!base.rhIndisponivel};
  const [titulo,Conteudo]=formularios[janela?.tipo]||[];
  return <Industrial.Provider value={ctx}>
    <div className="ip-topo ip-header">
      <div><h2>Homologações industriais</h2><small aria-live="polite">{demo?'Prévia local · Dados fictícios nesta aba':'Carteira industrial · RH somente para consulta'} · {gravando?'Salvando…':(salvo?'Alterações salvas · ':'')+'Versão '+base.versao}</small></div>
      <div className="ip-acoes">
        {!demo&&<button className="ip-btn" disabled={gravando} onClick={recarregar}><RefreshCw/>Atualizar RH</button>}
        <button className="ip-btn" disabled={gravando} onClick={()=>abrir('assistente')}><Sparkles/>Assistente</button>
        <button className="ip-btn ip-primary" disabled={gravando} onClick={()=>abrir('simulador')}><UsersRound/>Montar equipe</button></div>
    </div>
    <nav className="ip-nav" aria-label="Gestão industrial">{paginas.map(v=><button key={v} aria-current={v===pagina?'page':undefined} onClick={()=>ir(v)}>{v}</button>)}
      <button aria-current={pagina==='Vencimentos'?'page':undefined} onClick={()=>ir('Vencimentos')}>Vencimentos</button></nav>
    {erro&&<div className="ip-erro" role="alert">{erro} <button className="ip-btn" onClick={recarregar}><RefreshCw/>Atualizar</button></div>}
    {pagina==='Visão geral'&&<><Resumo/>{unidades.length?<Matriz resumo/>:<Colaboradores/>}<Alertas/></>}
    {pagina==='Indústrias'&&<Carteira {...props} itens={unidades} salvar={novos=>gravar({unidades:novos},'Atualização da carteira industrial')} inicial={inicial} painelUnidade={Atalhos} erro={erro}/>}
    {pagina==='Homologações'&&(unidades.length?<Matriz inicial={inicial}/>:<Colaboradores/>)}
    {pagina==='Colaboradores'&&<Colaboradores/>}
    {pagina==='Vencimentos'&&<Alertas todos/>}
    {pagina==='Equipes'&&<Equipes/>}
    {pagina==='Treinamentos'&&<Treinamentos/>}
    {pagina==='Equipamentos'&&<Equipamentos/>}
    {pagina==='Oportunidades'&&<Oportunidades/>}
    {pagina==='Histórico'&&<Bloco titulo="Últimas alterações" sub="Histórico de versões da carteira industrial.">
      {base.historico.map(v=><div className="ip-linha" key={v.versao}><strong>Versão {v.versao}</strong><span>{v.motivo}</span><small>{v.autor}</small>
        <small>{new Date(v.salvoEm).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}</small></div>)}
      {!base.historico.length&&<Vazio>Nenhuma alteração registrada.</Vazio>}</Bloco>}
    {janela&&<JanelaFormulario key={janela.tipo} titulo={titulo} aoFechar={fechar} ocupado={gravando} consulta classe={'ip-drawer ip-'+janela.tipo}>
      {erro&&<div role="alert" className="ip-erro">{erro}</div>}
      <Conteudo {...janela.props} {...(janela.tipo==='assistente'?{unidades,pessoas,hoje,avaliacoes,custos,aoAdicionar,aoFechar:fechar,podeEditar:ctx.podeEditar,avaliarAte}:{})}/>
    </JanelaFormulario>}
  </Industrial.Provider>;
}

export default function CentralIndustrial(props) {
  const estado=useIndustrial(props.hoje);
  const {base,erro,recarregar}=estado;
  return <div className="ip-root">{!base ? <div className="ip-box" role="status">{erro||'Consultando carteira industrial…'}
    {erro&&<button className="ip-btn" onClick={recarregar}>Tentar novamente</button>}</div> :
    base.acessoRestrito||base.rhIndisponivel||!base.podeEditar ?
      <Bloco titulo="Indústrias" sub={base.rhIndisponivel?'RH indisponível. Acessos individuais e edição suspensos.':'Consulta por unidade. Passaportes restritos aos perfis autorizados.'}
        acoes={<button className="ip-btn" onClick={recarregar}>Atualizar</button>}>
        {base.dados.unidades.map(u=><div className="ip-linha" key={u.id}><strong>{nomeUnidade(u)}</strong><small>{SITUACOES[u.status]}</small>
          <span>{dataBR(u.validade)}</span>{u.vinculosCadastrados!=null&&<small>{u.vinculosCadastrados} vínculos</small>}</div>)}
        {!base.dados.unidades.length&&<Vazio>Sem unidades cadastradas.</Vazio>}</Bloco>
      :<Painel estado={estado} {...props}/>}</div>;
}
