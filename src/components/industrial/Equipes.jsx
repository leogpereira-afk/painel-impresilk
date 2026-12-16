import {useState} from 'react';
import {CalendarDays,ChevronRight,Plus,ShieldCheck,UsersRound,WandSparkles} from 'lucide-react';
import {chaveNova,ESTADOS,nomeUnidade,requisitos,SERVICOS,simular,trocar} from '../../lib/passaporte-industrial.mjs';
import {dataBR} from '../../lib/licitacoes-industrias.mjs';
import {Bloco,Campo,Escolha,Exportar,Form,Pessoa,Selo,usePainel,Vazio} from './Elementos.jsx';
import {opcoesUnidades,nomesCodigos} from './Passaporte.jsx';

const servicos=Object.fromEntries(Object.keys(SERVICOS).map(n=>[n,n]));
const riscos={'NR-35':'Altura','NR-10':'Eletricidade',Quente:'Soldagem',PEMT:'Plataforma','NR-12':'Máquinas','NR-33':'Espaço confinado','NR-18':'Obra','NR-20':'Inflamáveis','NR-11':'Cargas'};
const novo=(hoje,unidadeId)=>({id:chaveNova(),unidadeId,nome:'',servico:'Sinalização',inicio:hoje,fim:hoje,quantidade:2,extras:[],equipamentoIds:[],pessoaIds:[],observacao:''});
function linhasEquipe(e,ctx,r) {
  const u=ctx.unidades.find(u=>u.id===e.unidadeId);
  return [['Unidade',nomeUnidade(u),'Período',dataBR(e.inicio)+' a '+dataBR(e.fim)],
    ['Serviço',e.servico,'Pessoas previstas',String(e.quantidade)],
    ['Requisitos',requisitos(u||{},r.extras).join(', ')],
    ['Equipamentos',ctx.equipamentos.filter(a=>e.equipamentoIds.includes(a.id)).map(a=>a.codigo+' '+a.nome).join(', ')],
    ['Nome','Função','Registros até','Situação','Motivos'],
    ...r.todos.filter(a=>e.pessoaIds.includes(a.p.id)).map(a=>[a.p.nome,a.p.cargo,a.liberado?dataBR(a.validade):'', ESTADOS[a.status],a.motivos.join(', ')]),
    ['Resultado',r.completo?'Cobertura documental completa':'Em revisão',...r.impeditivos],
    ['Simulação para planejamento. Requer validação da unidade e da SST.']];
}

export function Simulador({item,unidadeId}) {
  const ctx=usePainel();
  const {hoje,unidades,equipamentos,equipes,gravar,ir}=ctx;
  const [plano,editar]=useState(()=>item||novo(hoje,unidadeId||unidades[0]?.id||''));
  const set=patch=>editar({...plano,...patch});
  const campo=k=>v=>set({[k]:v});
  const u=unidades.find(u=>u.id===plano.unidadeId);
  const r=simular(ctx,plano);
  const ids=plano.pessoaIds;
  const titulo=plano.nome.trim()||plano.servico+' · '+(u?.unidade||'Equipe');
  const salvar=async()=>{
    const e={...plano,nome:titulo};
    if(await gravar({equipes:[...equipes.filter(a=>a.id!==e.id),e]},'Planejamento de equipe · '+e.id))ir('Equipes');
  };
  if(!unidades.length)return <Vazio>Cadastre uma indústria para simular a equipe.<button className="ip-btn" onClick={()=>ir('Indústrias')}>Ir para Indústrias</button></Vazio>;
  const montar=()=>{
    const ordem=[...r.selecionados,...r.substitutos.sort((a,b)=>b.validade.localeCompare(a.validade)||a.p.nome.localeCompare(b.p.nome,'pt-BR'))];
    set({pessoaIds:ordem.slice(0,plano.quantidade).map(a=>a.p.id)});
  };
  return <Form titulo="Salvar planejamento" confirmar={salvar} invalido={!r.completo}>
    <div className="ip-dupla">
      <Campo label="Indústria e unidade" valor={plano.unidadeId} opcoes={opcoesUnidades(unidades)} mudar={v=>set({unidadeId:v,pessoaIds:[],equipamentoIds:[]})}/>
      <Campo label="Serviço" valor={plano.servico} opcoes={servicos} mudar={campo('servico')}/>
    </div>
    <div className="ip-tripla">
      <Campo label="Início" type="date" required min={hoje} valor={plano.inicio} mudar={v=>set({inicio:v,fim:v>plano.fim?v:plano.fim})}/>
      <Campo label="Término" type="date" required min={plano.inicio} valor={plano.fim} mudar={campo('fim')}/>
      <Campo label="Pessoas" type="number" required min="1" max="500" valor={plano.quantidade||''} mudar={v=>set({quantidade:Number(v)})}/>
    </div>
    {SERVICOS[plano.servico]?.length>0&&<small>Critérios preventivos da simulação para {plano.servico} · {SERVICOS[plano.servico].join(', ')}. Confirme a aplicação com a SST.</small>}
    <Escolha label="Condições do serviço" itens={riscos} valor={plano.extras} mudar={campo('extras')}/>
    {equipamentos.length?<Escolha label="Equipamentos" itens={Object.fromEntries(equipamentos.map(e=>[e.id,e.nome+' · '+e.codigo]))} valor={plano.equipamentoIds} mudar={campo('equipamentoIds')}/>:<small>Sem equipamentos cadastrados.</small>}
    {u?.exigencias&&<small>Exigências da unidade · {u.exigencias}</small>}
    {r.erro?<div className="ip-erro">{r.erro}</div>:<>
      <div className="ip-result" role="status" data-pronto={r.completo}>
        <div className="ip-topo"><div><strong>{r.cobertura}%</strong><small>das posições cobertas</small></div>
          <div><b>{r.selecionados.length} de {plano.quantidade} pessoas</b><small>{r.substitutos.length} alternativas disponíveis</small></div>
          <button type="button" className="ip-btn" disabled={!r.disponiveis.length} onClick={montar}><WandSparkles/>Sugerir equipe</button></div>
        <progress max="100" value={r.cobertura}/>
        <div><b>{r.completo?'Cobertura documental completa':r.faltam?r.faltam===1?'Falta uma pessoa com cobertura':'Faltam '+r.faltam+' pessoas com cobertura':'Revise o planejamento'}</b>
        {r.impeditivos.map(t=><small key={t}>{t}</small>)}</div>
      </div>
      <small>Requisitos até {dataBR(plano.fim)} · {requisitos(u,r.extras).map(k=>nomesCodigos[k]?.split(' · ')[0]).join(', ')||'Sem requisitos extras'}. {u.restricoes}</small>
      <div className="ip-topo"><h3>Disponíveis no período ({r.disponiveis.length})</h3>
        {!!ids.length&&<button type="button" className="ip-btn" onClick={()=>set({pessoaIds:[]})}>Limpar seleção</button>}</div>
      <div className="ip-options">{r.disponiveis.map(a=><label key={a.p.id} data-selected={ids.includes(a.p.id)}>
        <input type="checkbox" checked={ids.includes(a.p.id)} onChange={()=>set({pessoaIds:trocar(ids,a.p.id)})}/><Pessoa p={a.p} sub={[a.p.cargo,a.p.habilitacoes.find(h=>h.unidadeId===u.id)?.observacao].filter(Boolean).join(' · ')}/><Selo status={a.status}>Até {dataBR(a.validade)}</Selo></label>)}</div>
      {r.todos.length>r.disponiveis.length&&<details open={!r.disponiveis.length||ids.length!==r.selecionados.length}><summary>Conferir impedimentos ({r.todos.length-r.disponiveis.length})</summary>
        {r.todos.filter(a=>!a.liberado).map(a=><div key={a.p.id} className="ip-linha"><Pessoa p={a.p} sub={a.motivos.join(' · ')}/>
          {ids.includes(a.p.id)&&<button type="button" className="ip-btn" onClick={()=>set({pessoaIds:trocar(ids,a.p.id)})}>Retirar</button>}</div>)}</details>}
      <Campo label="Nome do planejamento" placeholder={titulo} valor={plano.nome} mudar={campo('nome')} maxLength={120}/>
      <small>As sugestões priorizam a maior validade e preservam sua seleção possível. Salvar reserva pessoas e equipamentos no planejamento interno. Confirme os riscos, as autorizações e as condições reais com a SST e a unidade.</small>
      {ids.length>0&&<Exportar titulo={'Simulação · '+titulo} linhas={linhasEquipe(plano,ctx,r)}/>}
    </>}
  </Form>;
}

export function Equipes() {
  const ctx=usePainel();
  const {hoje,equipes,unidades,pessoas,abrir,gravar}=ctx;
  const [excluir,confirmar]=useState('');
  return <Bloco titulo="Equipes planejadas" sub="As reservas são internas. Revise os requisitos antes de mobilizar a equipe."
    acoes={<button className="ip-btn" onClick={()=>abrir('simulador')}><Plus/>Simular</button>}>
    {[...equipes].sort((a,b)=>b.inicio.localeCompare(a.inicio)).map(e=>{
      const u=unidades.find(u=>u.id===e.unidadeId);
      const encerrado=e.fim<hoje;
      const r=simular(ctx,{...e,inicio:e.inicio<hoje?hoje:e.inicio});
      return <div className="ip-reserva" key={e.id}>
        <div className="ip-topo"><h3><UsersRound/> {e.nome}</h3><Selo status={encerrado?'semCadastro':r.completo?'liberado':'bloqueado'}>{encerrado?'Encerrada':r.completo?'Documentos conferidos':'Revisar reserva'}</Selo></div>
        <small><CalendarDays/> {dataBR(e.inicio)} a {dataBR(e.fim)} · {nomeUnidade(u)} · {e.servico}</small>
        <div className="ip-acoes">{e.pessoaIds.map(id=>{const p=pessoas.find(v=>v.id===id);return p?<Pessoa p={p} key={id}/>:<small key={id}>Vínculo indisponível</small>;})}</div>
        {!encerrado&&<div className="ip-acoes">
          {excluir===e.id?<><button className="ip-btn" onClick={async()=>{if(await gravar({equipes:equipes.filter(a=>a.id!==e.id)},'Cancelamento de reserva · '+e.id))confirmar('');}}>Confirmar cancelamento</button>
            <button className="ip-btn" onClick={()=>confirmar('')}>Voltar</button></>:<button className="ip-btn" onClick={()=>confirmar(e.id)}>Cancelar reserva</button>}
          {!r.erro&&<Exportar titulo={e.nome} linhas={linhasEquipe(e,ctx,r)}/>}
          {e.inicio>=hoje&&<button className="ip-btn" onClick={()=>abrir('simulador',{item:e})}><ShieldCheck/>Revisar equipe<ChevronRight/></button>}
        </div>}
      </div>;
    })}
    {!equipes.length&&<Vazio>Nenhum planejamento salvo.</Vazio>}
  </Bloco>;
}
