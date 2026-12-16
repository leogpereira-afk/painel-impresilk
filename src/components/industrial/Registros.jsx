import { useState } from 'react';
import { ChevronRight, IdCard, Plus, Wrench } from 'lucide-react';
import { NORMAS, chaveNova, nomeUnidade, vigente } from '../../lib/passaporte-industrial.mjs';
import { diasCadastro } from '../../lib/licitacoes-cadastros.mjs';
import { dataBR } from '../../lib/licitacoes-industrias.mjs';
import { Bloco, Busca, Campo, contem, Escolha, Exportar, Form, moeda, Pessoa, Prova, Selo, usePainel, Vazio } from './Elementos.jsx';
import { nomesCodigos, opcoesUnidades } from './Passaporte.jsx';

const opcoes = { bloqueado:'Vencido', pendente:'A conferir', renovar:'Vence em até 30 dias', liberado:'Vigente' };
function situacao(item, hoje, completo) {
  const dias = diasCadastro(hoje,item.validade);
  if (dias !== null && dias < 0) return 'bloqueado';
  if (!completo) return 'pendente';
  return dias !== null && dias <= 30 ? 'renovar' : 'liberado';
}
function prazo(item) {
  return item.semVencimento ? 'Sem vencimento' : item.validade ? dataBR(item.validade) : 'Sem data';
}
function Filtro({ valor, mudar }) {
  return <select aria-label="Situação" value={valor} onChange={e=>mudar(e.target.value)}>
    <option value="">Todas as situações</option>
    {Object.entries(opcoes).map(([k,v])=><option key={k} value={k}>{v}</option>)}
  </select>;
}
function Linhas({ itens, children }) {
  const [limite, mostrar] = useState(30);
  return <>{itens.slice(0,limite).map(children)}
    {itens.length>limite&&<button className="ip-btn" type="button" onClick={()=>mostrar(limite+30)}>
      Ver mais registros ({limite} de {itens.length})</button>}
  </>;
}

function Custos() {
  const { custos, podeEditar, gravando, gravar } = usePainel();
  const [codigo, escolher] = useState('NR-35');
  const [novo, editar] = useState(null);
  const anterior = custos[codigo];
  const valor = novo ?? anterior ?? '';
  const valido = valor === '' || (Number.isFinite(+valor) && +valor >= 0 && +valor <= 1e8);
  const mudou = valor === '' ? anterior !== undefined : anterior !== +valor;
  function salvar(e) {
    e.preventDefault();
    if (!podeEditar || gravando || !valido || !mudou) return;
    const proximos = {...custos};
    if (valor === '') delete proximos[codigo];
    else proximos[codigo] = +valor;
    gravar({custos:proximos},'Custo de referência · '+codigo);
  }
  return <details className="ip-box">
    <summary>Custos por pessoa e requisito ({Object.keys(custos).length})</summary>
    <form className="ip-stack" onSubmit={salvar}>
      <small>Valores de referência para estimativas. Deixe em branco para retirar a cotação. Informe 0 se for gratuito.</small>
      <div className="ip-dupla">
        <Campo label="Requisito" opcoes={nomesCodigos} valor={codigo} disabled={gravando}
          mudar={v=>{escolher(v);editar(null);}}/>
        <Campo label="Valor por pessoa (R$)" type="number" inputMode="decimal" min={0} max={1e8} step="0.01"
          placeholder="A cotar" disabled={!podeEditar||gravando} valor={valor} mudar={editar}/>
      </div>
      <div className="ip-topo"><small>{anterior===undefined?'Ainda sem cotação':'Valor atual · '+moeda(anterior)}</small>
        {podeEditar&&<button className="ip-btn" type="submit" disabled={gravando||!valido||!mudou}>
          {valor==='' && anterior!==undefined ? 'Retirar cotação' : 'Salvar valor'}
        </button>}</div>
    </form>
  </details>;
}

export function Treinamentos() {
  const {pessoas, hoje, abrir, podeEditar, custos, ir} = usePainel();
  const [busca, buscar] = useState(''), [norma, escolher] = useState(''), [status, filtrar] = useState('');
  const lista = pessoas.flatMap(p=>p.treinamentos.map(t=>({p,t,s:situacao(t,hoje,vigente(t,hoje))})))
    .filter(({p,t,s})=>(!norma||t.nome===norma) && (!status||s===status) &&
      contem([p.nome,p.cargo,p.setor,t.nome,NORMAS[t.nome]].join(' '),busca))
    .sort((a,b)=>(a.t.validade||'9999').localeCompare(b.t.validade||'9999') || a.p.nome.localeCompare(b.p.nome,'pt-BR'));
  const linhas = [['Colaborador','Requisito','Emissão','Vencimento','Situação','Custo de referência (R$)'],
    ...lista.map(({p,t,s})=>[p.nome,t.nome,dataBR(t.emissao),prazo(t),opcoes[s],custos[t.nome]??'A cotar'])];
  const acoes = <div className="ip-acoes">{!!lista.length&&<Exportar titulo="Treinamentos e comprovantes" linhas={linhas}/>}
    {podeEditar&&<button type="button" className="ip-btn ip-primary" onClick={()=>pessoas.length?abrir('treino',{}):abrir('lote')}>
      <Plus/>{pessoas.length?'Registrar':'Vincular do RH'}</button>}</div>;
  return <Bloco titulo="Treinamentos e comprovantes" sub="Um registro por pessoa e requisito. Abra uma linha para conferir ou renovar." acoes={acoes}>
    <Custos/>
    <div className="ip-acoes ip-filtros">
      <Busca value={busca} onChange={buscar} placeholder="Pessoa, setor ou requisito"/>
      <select aria-label="Requisito" value={norma} onChange={e=>escolher(e.target.value)}>
        <option value="">Todos os requisitos</option>{Object.keys(NORMAS).map(k=><option key={k}>{k}</option>)}
      </select>
      <Filtro valor={status} mudar={filtrar}/><small>{lista.length} {lista.length===1?'registro':'registros'}</small>
    </div>
    <Linhas itens={lista} key={JSON.stringify([busca,norma,status])}>{({p,t,s})=><button key={p.id+'/'+t.id} type="button" className="ip-linha" onClick={()=>abrir('treino',{p,item:t})}>
      <Pessoa p={p}/><span><strong>{t.nome}</strong><small>{NORMAS[t.nome]}</small></span>
      <span><small>Emissão · {dataBR(t.emissao)}</small><small>Validade · {prazo(t)}</small></span>
      <Selo status={s}>{opcoes[s]}</Selo><ChevronRight/></button>}</Linhas>
    {!lista.length&&<Vazio>{pessoas.length?'Nenhum registro encontrado. Confira os filtros ou abra um passaporte.':
      <button className="ip-btn" type="button" onClick={()=>ir('Homologações')}>Ver vínculos do RH</button>}</Vazio>}
  </Bloco>;
}

function referenciaValida(valor) {
  if (!valor) return true;
  if (!/^https:\/\//i.test(valor)) return valor.length<=240 &&
    /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._()#/-]*$/u.test(valor) &&
    !/\b(?:CID|CPF|diagn[oó]stico|prontu[aá]rio|medica[çc][aã]o|laudo m[eé]dico|senha)\b/iu.test(valor);
  try {
    const u = new URL(valor);
    return !u.username && !u.password && !/[\s\\]/u.test(valor) &&
      !/^(localhost|.*\.local|\[.*\]|\d+\.\d+\.\d+\.\d+)$/i.test(u.hostname) &&
      ![...u.searchParams.keys()].some(k=>/^(token|access_token|x-amz-signature|signature|password|jwt)$/i.test(k));
  } catch { return false; }
}

function Referencia({valor,mudar}) {
  return <div>
    <Campo label="Protocolo ou link privado do comprovante" valor={valor} maxLength={1500} autoComplete="off"
      placeholder="Número, referência interna ou https://" mudar={v=>mudar(v.trimStart())}/>
    {referenciaValida(valor)?<Prova valor={valor}/>:<small role="alert">Use um protocolo simples ou link HTTPS sem senha ou token.</small>}
  </div>;
}

export function Treino({p,item,codigo}) {
  const { pessoas, gravando } = usePainel();
  const [id, escolher] = useState(p?.id||'');
  const pessoa = pessoas.find(v=>v.id===id);
  return <div className="ip-stack">
    {!p&&<Campo label="Colaborador" valor={id} mudar={escolher} disabled={gravando} opcoes={{'':'Escolha uma pessoa',
      ...Object.fromEntries(pessoas.map(v=>[v.id,[v.nome,v.setor].filter(Boolean).join(' · ')]))}}/>}
    {pessoa?<FichaTreino key={pessoa.id+'/'+(item?.id||'novo')} p={pessoa} item={item} codigo={codigo}/>:
      <Vazio>{p?'Vínculo indisponível no RH.':'Selecione o passaporte para registrar o comprovante.'}</Vazio>}
  </div>;
}

function FichaTreino({p,item,codigo}) {
  const { alterarPessoa, hoje, abrir, custos } = usePainel();
  const [t, editar] = useState(()=>item||{id:chaveNova(),nome:codigo||'',emissao:'',validade:'',semVencimento:false,comprovante:''});
  const aso = t.nome==='ASO';
  const data = (campo,valor)=>editar({...t,[campo]:valor,comprovante:aso?'':t.comprovante});
  const existente = p.treinamentos.find(v=>v.nome===t.nome && v.id!==t.id);
  const status = situacao(t,hoje,vigente(t,hoje));
  function salvar() {
    if (!t.nome || existente || !referenciaValida(t.comprovante)) return;
    const registro = {...t,comprovante:t.comprovante.trim()};
    const treinamentos = [...p.treinamentos.filter(v=>v.id!==t.id),registro];
    alterarPessoa(p.id,{treinamentos},'Comprovante '+t.nome+' · '+p.id);
  }
  return <Form confirmar={salvar} invalido={!t.nome||!!existente||!referenciaValida(t.comprovante)} titulo={item?'Salvar registro':'Registrar comprovante'}>
    <div className="ip-topo"><Pessoa p={p}/><button className="ip-btn" type="button" onClick={()=>abrir('passaporte',{p})}><IdCard/>Passaporte</button></div>
    <Campo label="Requisito" valor={t.nome} required disabled={!!item} opcoes={{'':'Escolha um requisito',...nomesCodigos}}
      mudar={nome=>editar({...t,nome,comprovante:'',validade:'',emissao:'',semVencimento:false})}/>
    {existente?<div className="ip-box"><p>Já existe um registro de {t.nome} neste passaporte.</p>
      <button type="button" className="ip-btn" onClick={()=>abrir('treino',{p,item:existente})}>Abrir para renovar<ChevronRight/></button></div>:
      !!t.nome&&<>
        <div className="ip-dupla"><Campo label="Emissão" type="date" max={hoje} valor={t.emissao} mudar={v=>data('emissao',v)}/>
          <Campo label="Validade" type="date" min={t.emissao} disabled={t.semVencimento} valor={t.validade} mudar={v=>data('validade',v)}/></div>
        {aso?<div className="ip-box">
          <label className="ip-tick"><input type="checkbox" checked={t.comprovante==='Conferido'}
            onChange={e=>editar({...t,comprovante:e.target.checked?'Conferido':''})}/>ASO conferido pelo responsável</label>
          <small>Registre apenas as datas e a conferência. O documento e as informações clínicas ficam com o responsável.</small>
        </div>:<>
          <label className="ip-tick"><input type="checkbox" checked={t.semVencimento}
            onChange={e=>editar({...t,semVencimento:e.target.checked,validade:''})}/>Documento expressamente sem vencimento</label>
          <Referencia valor={t.comprovante} mudar={comprovante=>editar({...t,comprovante})}/>
        </>}
        <div className="ip-box">
          <div className="ip-topo"><Selo status={status}>{opcoes[status]}</Selo>
            <small>{custos[t.nome]===undefined?'Custo a cotar':moeda(custos[t.nome])+' por pessoa'}</small></div>
          {status==='pendente'&&<small>O registro incompleto fica pendente até a conferência das datas e do comprovante.</small>}
          {t.nome==='NR-35'&&<small>A autorização para altura é conferida em registro separado.</small>}
        </div>
      </>}
  </Form>;
}

function estadoEquipamento(e,hoje) {
  return situacao(e,hoje,diasCadastro(hoje,e.validade)!==null && !!e.comprovante.trim() && !!e.unidades.length);
}

export function Equipamentos() {
  const { equipamentos, unidades, hoje, abrir, podeEditar } = usePainel();
  const [busca, buscar] = useState(''), [status, filtrar] = useState(''), [unidade, escolher] = useState('');
  const nomes = opcoesUnidades(unidades);
  const lista = equipamentos.filter(e=>(!unidade||e.unidades.includes(unidade)) && contem(e.nome+' '+e.codigo,busca))
    .map(e=>({e,s:estadoEquipamento(e,hoje),locais:e.unidades.map(id=>nomes[id]).join(', ')}))
    .filter(({s})=>!status||status===s)
    .sort((a,b)=>(a.e.validade||'9999').localeCompare(b.e.validade||'9999'));
  const linhas = [['Equipamento','Identificação','Unidades','Validade','Situação'],
    ...lista.map(({e,s,locais})=>[e.nome,e.codigo,locais,prazo(e),opcoes[s]])];
  const acoes = <div className="ip-acoes">{!!lista.length&&<Exportar titulo="Equipamentos" linhas={linhas}/>}
    {podeEditar&&<button type="button" className="ip-btn ip-primary" onClick={()=>abrir('equipamento',{})}><Plus/>Novo equipamento</button>}</div>;
  return <Bloco titulo="Equipamentos" sub="Confira a inspeção e as unidades que autorizaram o uso." acoes={acoes}>
    <div className="ip-acoes ip-filtros">
      <Busca value={busca} onChange={buscar} placeholder="Nome ou identificação"/>
      <select aria-label="Unidade" value={unidade} onChange={e=>escolher(e.target.value)}>
        <option value="">Todas as unidades</option>{unidades.map(u=><option key={u.id} value={u.id}>{nomeUnidade(u)}</option>)}
      </select>
      <Filtro valor={status} mudar={filtrar}/>
    </div>
    <Linhas itens={lista} key={JSON.stringify([busca,unidade,status])}>{({e,s,locais})=><button type="button" key={e.id} className="ip-linha" onClick={()=>abrir('equipamento',{item:e})}>
      <span><strong><Wrench/> {e.nome}</strong><small>{e.codigo||'Sem identificação'}</small></span>
      <small>{locais||'Sem unidade vinculada'}</small><small>Validade · {prazo(e)}</small>
      <Selo status={s}>{opcoes[s]}</Selo><ChevronRight/></button>}</Linhas>
    {!lista.length&&<Vazio>{equipamentos.length?'Confira os filtros de busca.':'Nenhum equipamento cadastrado.'}</Vazio>}
  </Bloco>;
}

export function Equipamento({ item }) {
  const { equipamentos, unidades, hoje, gravar } = usePainel();
  const [e, editar] = useState(()=>item||{id:chaveNova(),nome:'',codigo:'',validade:'',comprovante:'',unidades:[]});
  const status = estadoEquipamento(e,hoje);
  const duplicado = e.codigo.trim() && equipamentos.some(v=>v.id!==e.id && v.codigo.trim().toLowerCase()===e.codigo.trim().toLowerCase());
  const invalido = !e.nome.trim()||!referenciaValida(e.comprovante)||!!duplicado;
  function salvar() {
    if (invalido) return;
    const registro = {...e,nome:e.nome.trim(),codigo:e.codigo.trim(),comprovante:e.comprovante.trim()};
    gravar({equipamentos:[...equipamentos.filter(v=>v.id!==e.id),registro]},'Inspeção e acessos · '+e.id);
  }
  return <Form confirmar={salvar} invalido={invalido} titulo={item?'Salvar equipamento':'Cadastrar equipamento'}>
    <Campo label="Equipamento" required valor={e.nome} maxLength={300} placeholder="Ex. Plataforma elevatória" mudar={nome=>editar({...e,nome})}/>
    <div className="ip-dupla"><Campo label="Identificação" valor={e.codigo} maxLength={300} placeholder="Patrimônio ou série" mudar={codigo=>editar({...e,codigo})}/>
      <Campo label="Validade da inspeção" type="date" valor={e.validade} mudar={validade=>editar({...e,validade})}/></div>
    {duplicado&&<small role="alert">Já existe um equipamento com essa identificação.</small>}
    <Referencia valor={e.comprovante} mudar={comprovante=>editar({...e,comprovante})}/>
    {!!unidades.length&&<Escolha label="Unidades com autorização confirmada" valor={e.unidades} itens={opcoesUnidades(unidades)}
      mudar={ids=>editar({...e,unidades:ids})}/>}
    <div className="ip-box"><Selo status={status}>{opcoes[status]}</Selo>
      <small>O simulador verifica a unidade, a vigência até o fim do serviço, o comprovante e a disponibilidade.</small>
      {!e.unidades.length&&<small>Sem unidade vinculada, o equipamento fica pendente no simulador.</small>}
    </div>
  </Form>;
}
