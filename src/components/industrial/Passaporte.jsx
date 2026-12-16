import {useState} from 'react';
import {BadgeCheck, ChevronRight, IdCard, Plus} from 'lucide-react';
import {passaporteVazio, NORMAS, ESTADOS, SITUACAO, SERVICOS, nomeUnidade, requisitos, avaliar, vigente, unicos, unidadeOk} from '../../lib/passaporte-industrial.mjs';
import {dataBR, SITUACOES} from '../../lib/licitacoes-industrias.mjs';
import {Busca, Campo, contem, Escolha, Exportar, Form, Pessoa, Prova, Selo, usePainel, Vazio} from './Elementos.jsx';

export const nomesCodigos=Object.fromEntries(Object.entries(NORMAS).map(([k,v])=>[k,k+' · '+v]));
export const opcoesUnidades=us=>Object.fromEntries(us.map(u=>[u.id,nomeUnidade(u)]));
const protocolo=(p,u)=>p.habilitacoes.find(h=>h.unidadeId===u.id);
const vazio=id=>({unidadeId:id,validade:'',integracao:'',comprovante:'',status:'pendente',servicos:[],observacao:''});
export function Passaporte({p}) {
  const {unidades,abrir,porPar,hoje}=usePainel();
  const acessos=unidades.map(u=>({u,a:porPar(p,u),h:protocolo(p,u)}));
  const ativas=acessos.filter(({a})=>a.liberado);
  const datas=ativas.map(({a})=>a.validade).sort();
  const linhas=[['Nome',p.nome,'Função',p.cargo],['Setor',p.setor,'Consulta',dataBR(hoje)],
    ['Unidade','Conferência','Validade limite','Serviços registrados','Pendências'],
    ...acessos.map(({a,u,h})=>[nomeUnidade(u),ESTADOS[a.status],a.liberado?dataBR(a.validade):'',h?.servicos.join(', '),a.motivos.join(', ')]),
    ['Requisito','Emissão','Vencimento','Conferência'],...p.treinamentos.map(t=>[t.nome,dataBR(t.emissao),t.semVencimento?'Sem vencimento':dataBR(t.validade),vigente(t,hoje)?'Vigente':'Revisar']),
    ['Consulta documental. Confirme a autorização do cliente e da SST para o serviço.']];
  return <div className="ip-stack">
    <div className="ip-pass">
      <div className="ip-topo"><span><IdCard/> IMPRESILK</span><small>Consulta em {dataBR(hoje)}</small></div>
      <Pessoa grande p={p} sub={[p.cargo,p.setor].filter(Boolean).join(' · ')}/>
      <div className="ip-topo"><span><BadgeCheck/>{ativas.length} de {unidades.length} unidades liberadas</span>
        {datas.length>0&&<small>Primeiro limite em {dataBR(datas[0])}</small>}</div>
    </div>
    <div className="ip-topo"><div className="ip-acoes">{p.competencias.map(c=><span className="ip-chip" key={c}>{c}</span>)}</div>
      <Exportar titulo={'Passaporte industrial · '+p.nome} linhas={linhas}/></div>
    <small>Conferência documental por unidade. A autorização de trabalho depende da validação do serviço pela SST e pelo cliente.</small>
    <h3>Acessos por unidade</h3>
    {!unidades.length&&<small>Cadastre uma indústria para vincular o acesso. Você já pode registrar treinamentos neste passaporte.</small>}
    <div>{acessos.map(({u,h,a})=><button key={u.id} className="ip-linha" onClick={()=>abrir('acesso',{p,u})}>
      <span><strong>{nomeUnidade(u)}</strong><small>{a.liberado?'Até '+dataBR(a.validade)+' · '+h.servicos.join(', '):a.motivos.join(' · ')}</small>
        {u.restricoes&&<small>{u.restricoes}</small>}{h?.observacao&&<small>{h.observacao}</small>}</span><Selo status={a.status}/><ChevronRight/></button>)}</div>
    <div className="ip-topo"><h3>Comprovantes e treinamentos</h3><button className="ip-btn" onClick={()=>abrir('treino',{p})}><Plus/>Registrar</button></div>
    <div>{p.treinamentos.map(t=><button key={t.id} className="ip-linha" onClick={()=>abrir('treino',{p,item:t})}>
      <span><strong>{t.nome}</strong><small>{NORMAS[t.nome]} · Emissão {dataBR(t.emissao)}</small></span>
      <Selo status={!vigente(t,hoje)?'bloqueado':t.validade&&Date.parse(t.validade)-Date.parse(hoje)<=30*86400000?'renovar':'liberado'}>
        {t.semVencimento?'Sem vencimento':dataBR(t.validade)}</Selo><ChevronRight/></button>)}</div>
  </div>;
}

export function Acesso({p,u}) {
  const {hoje,abrir,alterarPessoa,base}=usePainel();
  const [h,editar]=useState(protocolo(p,u)||vazio(u.id));
  const set=(campo,valor)=>editar({...h,[campo]:valor});
  const habilitacoes=[...p.habilitacoes.filter(a=>a.unidadeId!==u.id),h];
  const a=avaliar({...p,habilitacoes},u,hoje);
  const aprovado=h.status==='aprovado';
  const historico=base.historico.filter(v=>v.motivo.endsWith(' · '+p.id+' / '+u.id));
  return <Form invalido={aprovado&&!h.servicos.length} confirmar={()=>alterarPessoa(p.id,{habilitacoes},'Acesso '+SITUACAO[h.status].toLowerCase()+' · '+p.id+' / '+u.id)}>
    <div className="ip-topo"><Pessoa p={p}/><button type="button" className="ip-btn" onClick={()=>abrir('passaporte',{p})}><IdCard/>Passaporte</button></div>
    <div className="ip-box"><div className="ip-topo"><h3>{nomeUnidade(u)}</h3><Selo status={a.status}/></div>
      <small>Empresa · {unidadeOk(u,hoje)?'Homologada até '+dataBR(u.validade):'Conferir homologação'}</small>
      {u.restricoes&&<small>{u.restricoes}</small>}
      {a.motivos.length?<ul>{a.motivos.map(m=><li key={m}>{m}</li>)}</ul>:<small>Registros válidos até {dataBR(a.validade)}</small>}
      <div className="ip-acoes">{requisitos(u).map(k=><Selo key={k} status={a.faltantes.includes(k)?'bloqueado':'liberado'}>{k}</Selo>)}</div>
    </div>
    {a.faltantes.length>0&&<div className="ip-acoes">{a.faltantes.map(c=><button type="button" key={c} className="ip-btn" onClick={()=>abrir('treino',{p,item:p.treinamentos.find(t=>t.nome===c),codigo:c})}>Conferir {c}<ChevronRight/></button>)}</div>}
    <Campo label="Decisão do cliente" valor={h.status} opcoes={SITUACAO} mudar={v=>set('status',v)}/>
    {h.status!=='na'&&<>
      <div className="ip-dupla"><Campo label="Integração" type="date" required={aprovado} max={hoje} valor={h.integracao} mudar={v=>set('integracao',v)}/>
        <Campo label="Validade do acesso" type="date" required={aprovado} min={h.integracao} valor={h.validade} mudar={v=>set('validade',v)}/></div>
      <Campo label="Protocolo ou link privado do cliente" required={aprovado} valor={h.comprovante} mudar={v=>set('comprovante',v.trimStart())}/>
      <Prova valor={h.comprovante}/>
      <Escolha label="Serviços autorizados" itens={Object.fromEntries(Object.keys(SERVICOS).map(k=>[k,k]))} valor={h.servicos} mudar={v=>set('servicos',v)}/>
      {aprovado&&!h.servicos.length&&<small>Indique ao menos um serviço autorizado pelo cliente.</small>}
    </>}
    <Campo label="Restrições ou ação pendente" placeholder="Sem dados médicos ou pessoais" maxLength={300} valor={h.observacao} mudar={v=>set('observacao',v)}/>
    {aprovado&&<label className="ip-tick"><input type="checkbox" required/>Conferi o comprovante de aprovação individual desta unidade.</label>}
    {!!historico.length&&<details><summary>Últimas alterações</summary>{historico.map(v=><small key={v.versao}>{dataBR(v.salvoEm)} · {v.motivo.split(' · ')[0]} · {v.autor}</small>)}</details>}
  </Form>;
}

export function Unidade({u}) {
  const {unidades,gravar,ir,hoje}=usePainel();
  const [itens,mudar]=useState(u.requisitos||[]);
  return <Form titulo="Salvar requisitos" confirmar={()=>gravar({unidades:unidades.map(v=>v.id===u.id?{...v,requisitos:itens}:v)},'Requisitos da unidade · '+u.id)}>
    <div className="ip-topo"><h3>{nomeUnidade(u)}</h3><Selo status={unidadeOk(u,hoje)?'liberado':'pendente'}>{SITUACOES[u.status]}</Selo></div>
    <div className="ip-box"><strong>Homologação da Impresilk</strong><small>Validade · {dataBR(u.validade)}</small><small>Responsável · {u.tecnico||u.responsavel||'A definir'}</small>
      <Prova valor={u.comprovante||u.protocolo}/><small>{u.exigencias}</small><small>{u.restricoes}</small></div>
    <button type="button" className="ip-btn" onClick={()=>ir('Indústrias',u.id)}>Ver cadastro e documentos<ChevronRight/></button>
    <Escolha label="Exigências para todas as pessoas desta unidade" itens={nomesCodigos} valor={itens} mudar={mudar}/>
    <small>Inclua aqui só as exigências gerais da unidade. Os requisitos de cada tarefa entram no simulador. Altura exige também o registro de autorização.</small>
  </Form>;
}

export function Lote({unidadeId}) {
  const {base,unidades,gravar}=usePainel();
  const [ids,selecionar]=useState([]), [id,destino]=useState(unidadeId||''), [busca,digitar]=useState('');
  const ativos=base.rh.filter(p=>p.ativo);
  const existentes=new Map(base.dados.pessoas.map(p=>[p.id,p]));
  const elegiveis=ativos.filter(p=>!existentes.has(p.id)||(id&&!existentes.get(p.id).habilitacoes.some(h=>h.unidadeId===id)));
  const visiveis=elegiveis.filter(p=>contem(p.nome+' '+p.cargo,busca));
  const incluir=()=>{
    const pessoas=new Map(existentes);
    for(const k of unicos(ids)) {
      const p=pessoas.get(k)||passaporteVazio(k);
      pessoas.set(k,id?{...p,habilitacoes:[...p.habilitacoes,vazio(id)]}:p);
    }
    gravar({pessoas:[...pessoas.values()]},(id?'Vínculos na unidade':'Passaportes criados')+' · '+ids.length+(id?' / '+id:''));
  };
  return <Form titulo={id?'Vincular '+ids.length+(ids.length===1?' pessoa':' pessoas'):'Criar '+ids.length+(ids.length===1?' passaporte':' passaportes')} invalido={!ids.length} confirmar={incluir}>
    <Campo label="Destino" valor={id} opcoes={{'':'Apenas criar passaportes',...opcoesUnidades(unidades)}} mudar={v=>{destino(v);selecionar([]);}}/>
    <small>{id?'Os acessos entram em análise para conferência individual.':'As pessoas já aparecem pelo RH. Criar passaportes salva apenas os vínculos internos, sem conceder acesso a indústrias ou alterar o RH.'}</small>
    <Busca value={busca} onChange={digitar}/>
    <div className="ip-acoes">
      {!!visiveis.length&&<button className="ip-btn" type="button" onClick={()=>selecionar(unicos([...ids,...visiveis.map(p=>p.id)]))}>Selecionar visíveis ({visiveis.length})</button>}
      {!!ids.length&&<button className="ip-btn" type="button" onClick={()=>selecionar([])}>Limpar seleção</button>}
    </div>
    <Escolha label="Colaboradores disponíveis" itens={Object.fromEntries(visiveis.map(p=>[p.id,<Pessoa p={p}/>]))} valor={ids} mudar={selecionar}/>
    {!elegiveis.length&&<Vazio>Não há novos vínculos disponíveis para este destino.</Vazio>}
  </Form>;
}
