import {useState} from 'react';
import {ArrowUpRight, ChevronRight, Factory, Plus, UserRoundPlus} from 'lucide-react';
import {ESTADOS, nomeUnidade, unidadeOk} from '../../lib/passaporte-industrial.mjs';
import {dataBR} from '../../lib/licitacoes-industrias.mjs';
import {Bloco,Busca,contem,Exportar,Pessoa,Selo,usePainel,Vazio} from './Elementos.jsx';

export function Matriz({resumo=false,inicial}) {
  const {pessoas,unidades,abrir,ir,hoje,porPar,podeEditar,filtro,filtrar}=usePainel();
  const [busca,digitar]=useState(''), [id,escolher]=useState(inicial||'');
  const colunas=unidades.filter(u=>!id||u.id===id);
  const linhas=pessoas.filter(p=>contem([p.nome,p.cargo,p.setor,...p.competencias].join(' '),busca) &&
    (!filtro||colunas.some(u=>porPar(p,u).status===filtro)));
  const dados=[['Colaborador','Função',...colunas.map(nomeUnidade)], ...linhas.map(p=>[p.nome,p.cargo,...colunas.map(u=>ESTADOS[porPar(p,u).status])])];
  const acoes=<div className="ip-acoes">
    {!resumo&&<Exportar titulo="Matriz de homologações" linhas={dados}/>}
    {podeEditar&&<button className="ip-btn" onClick={()=>abrir('lote',{unidadeId:id})}><UserRoundPlus/>Vincular do RH</button>}
    {resumo&&<button className="ip-btn ip-link" onClick={()=>ir('Homologações')}>Ampliar<ArrowUpRight/></button>}
  </div>;
  return <Bloco titulo="Matriz de homologações" sub="Clique no nome para abrir o passaporte. A célula mostra o acesso à unidade. Confira o serviço no simulador." acoes={acoes}>
    <div className="ip-acoes ip-filtros"><Busca value={busca} onChange={digitar} placeholder="Nome, função ou habilidade"/>
      <select aria-label="Unidade" value={id} onChange={e=>escolher(e.target.value)}><option value="">Todas as unidades</option>{unidades.map(u=><option key={u.id} value={u.id}>{nomeUnidade(u)}</option>)}</select>
      <select aria-label="Situação" value={filtro} onChange={e=>filtrar(e.target.value)}><option value="">Todas as situações</option>{Object.entries(ESTADOS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
      <small>{linhas.length} de {pessoas.length} pessoas</small></div>
    {colunas.length&&linhas.length?<div className="ip-scroll" tabIndex={0} role="region" aria-label="Acessos por pessoa e unidade">
      <table className="ip-matrix"><thead><tr><th scope="col">Colaborador</th>
        {colunas.map(u=><th scope="col" key={u.id}><button className="ip-clean ip-unit" title={unidadeOk(u,hoje)?'Empresa homologada · conferir requisitos':'Empresa pendente · conferir requisitos'} onClick={()=>abrir('unidade',{u})}>
          <span>{u.logo && /^https:\/\//i.test(u.logo)?<img src={u.logo} referrerPolicy="no-referrer" alt=""/>:<Factory/>}{u.nome}</span>
          <small><i data-ok={unidadeOk(u,hoje)}/>{u.unidade}</small></button></th>)}</tr></thead>
        <tbody>{linhas.map(p=><tr key={p.id}><th scope="row"><button className="ip-clean ip-nome" onClick={()=>abrir('passaporte',{p})}><Pessoa p={p}/><ChevronRight/></button></th>
          {colunas.map(u=>{const a=porPar(p,u);
            return <td key={u.id} data-foco={!filtro||a.status===filtro}><button className="ip-clean ip-cell" title={a.motivos.join(' · ')||'Vigente até '+dataBR(a.validade)}
              aria-label={p.nome+', '+nomeUnidade(u)+', '+ESTADOS[a.status]} onClick={()=>abrir('acesso',{p,u})}><Selo status={a.status}/></button></td>;
          })}</tr>)}</tbody>
      </table>
    </div>:<Vazio>{!unidades.length?<button className="ip-btn" onClick={()=>ir('Indústrias')}><Plus/>Cadastrar indústria</button>:'Nenhuma pessoa encontrada. Confira os filtros e vínculos do RH.'}</Vazio>}
  </Bloco>;
}

export function Colaboradores() {
  const {pessoas,base,abrir,avaliacoes,unidades,ir}=usePainel();
  const [busca,digitar]=useState('');
  const ativos=new Set(pessoas.map(p=>p.id));
  const inativos=base.dados.pessoas.filter(p=>!ativos.has(p.id)).length;
  const fotos=pessoas.filter(p=>p.foto).length;
  return <Bloco titulo="Passaportes industriais" sub={pessoas.length+' pessoas ativas no RH · '+fotos+' com foto'+(inativos?' · '+inativos+' inativos ou sem vínculo atual no RH':'')}
    acoes={<div className="ip-acoes"><Busca value={busca} onChange={digitar}/>
      {!unidades.length&&<button className="ip-btn ip-primary" onClick={()=>ir('Indústrias')}><Plus/>Cadastrar indústria</button>}
      <button className="ip-btn" onClick={()=>abrir('lote')}><UserRoundPlus/>Vincular do RH</button></div>}>
    {pessoas.filter(p=>contem([p.nome,p.setor,p.cargo,...p.competencias].join(' '),busca)).map(p=>{
      const acessos=avaliacoes.filter(a=>a.pessoaId===p.id&&a.liberado);
      return <button className="ip-linha" key={p.id} onClick={()=>abrir('passaporte',{p})}>
        <Pessoa p={p}/><small>{p.setor}</small><small>{p.treinamentos.length} registros</small>
        <Selo status={acessos.length?'liberado':p.habilitacoes.length?'pendente':'semCadastro'}>{acessos.length?acessos.length+(acessos.length===1?' acesso válido':' acessos válidos'):p.habilitacoes.length?'Sem acesso válido':'Sem vínculo industrial'}</Selo><ChevronRight/></button>;
    })}
    {!pessoas.length&&<Vazio>Vincule colaboradores ativos do RH.</Vazio>}
  </Bloco>;
}

export function Alertas({todos=false}) {
  const {alertas,abrir,ir}=usePainel();
  const [faixa,mudar]=useState('');
  const lista=alertas.filter(a=>!faixa||a.faixa===faixa);
  return <Bloco titulo="Vencimentos" sub="Documentos e acessos vencidos ou com até 60 dias restantes."
    acoes={todos?<select value={faixa} aria-label="Prazo" onChange={e=>mudar(e.target.value)}><option value="">Todos os prazos</option>
      {['Vencido','Crítico','Prioridade alta','Renovar','Planejar'].map((v,i)=><option key={v} value={v}>{[v,'Até 7 dias','8 a 15 dias','16 a 30 dias','31 a 60 dias'][i]}</option>)}</select>
      :<button className="ip-btn ip-link" onClick={()=>ir('Vencimentos')}>Ver todos ({alertas.length})<ArrowUpRight/></button>}>
    {lista.slice(0,todos?lista.length:4).map(a=><button className="ip-linha" key={a.id} onClick={()=>a.tipo==='unidade'?abrir('unidade',{u:a.alvo}):a.tipo==='equipamento'?abrir('equipamento',{item:a.alvo}):abrir('passaporte',{p:a.alvo})}>
      <strong>{a.nome}</strong><small>{a.acao} · {a.responsavel||'Definir responsável'}</small><small>{dataBR(a.validade)}</small>
      <Selo status={a.dias<=7?'bloqueado':a.dias<=30?'renovar':'na'}>{a.dias<0?'Vencido':a.dias===0?'Vence hoje':'Em '+a.dias+' dias'}</Selo><ChevronRight/></button>)}
    {!lista.length&&<Vazio>Nenhum vencimento neste período.</Vazio>}
  </Bloco>;
}
