import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, ChevronDown, Factory, Filter, Plus, Search, ShieldCheck, Users, X } from 'lucide-react';
import { podeAbrir } from '../lib/sessao.js';
import { construirCarteiraEmpresas } from '../lib/licitacoes-empresas.mjs';
import { listarEntidadesLicitacoes } from '../services/licitacoes-entidades.js';
import { listarCadastrosLicitacoes } from '../services/licitacoes-cadastros.js';
import { diaBrasilia } from '../lib/licitacoes-cadastros.mjs';
import {
  aplicarFicha, dataBR, filtrarUnidades, importarUnidades, lista, nomes, resumirUnidade, SITUACOES,
} from '../lib/licitacoes-industrias.mjs';
import { exemplosIndustrias } from '../review/industrias.mjs';
import FormIndustria from './FormIndustria.jsx';
import FichaIndustria from './FichaIndustria.jsx';
import ImportarIndustrias from './ImportarIndustrias.jsx';
import useCarteiraLocal from './useCarteiraLocal.js';
import './licitacoes-industrias.css';

const demonstracao = import.meta.env.MODE === 'review';
const exemplos = demonstracao ? exemplosIndustrias(diaBrasilia()) : [];
const novoId = () => crypto.randomUUID();
const vazio = { busca: '', foco: '', cidade: '', segmento: '', responsavel: '', status: '', setor: '', produto: '' };
const nova = () => ({ nome: '', unidade: 'Matriz', status: 'andamento', setores: [], contatos: [], produtos: [] });

function Linha({ linha, aberta, alternar, abrir, hoje, ...props }) {
  const { unidade: u, status, renovar, atendidos, atrasados, proxima, ultima } = linha;
  return <article className="li-linha">
    <button className="li-cabeca" aria-expanded={aberta} onClick={alternar}>
      <span className="li-nome"><i><Factory/></i><span><b>{u.nome}</b><small>{[u.cidade, u.uf].filter(Boolean).join(' / ') || 'Cidade a definir'} · {u.unidade || 'Unidade a definir'}</small></span></span>
      <span className="li-status"><b data-cor={status}>{SITUACOES[status]}</b>
        <small className={renovar ? 'li-aviso' : ''}>{u.validade ? (status === 'vencido' ? 'Venceu ' : 'Vence ') + dataBR(u.validade) : 'Validade a conferir'}</small>
      </span>
      <span className="li-atendidos"><b>{atendidos.join(', ') || 'Sem setor atendido'}</b>
        <small>{ultima ? 'Contato em ' + dataBR(ultima) : 'Sem contato registrado'}</small></span>
      <span className="li-proxima"><b>{proxima.proximaAcao || 'Definir próxima ação'}</b>
        <small>{proxima.responsavel || u.responsavel || 'Sem responsável'}{proxima.prazoAcao && <span className={proxima.prazoAcao < hoje ? 'li-erro' : ''}> · {dataBR(proxima.prazoAcao)}</span>}
          {!!atrasados.length && <span className="li-erro"> · Retorno atrasado</span>}</small></span>
      <ChevronDown/>
    </button>
    {aberta && <FichaIndustria linha={linha} abrir={abrir} {...props}/>}
  </article>;
}

function CarteiraIndustrial({ sessao, hoje, aoEmpresa, documentos, titulares }) {
  const { itens, salvar, erro } = useCarteiraLocal('industrias', sessao, exemplos);
  const [base, definirBase] = useState(null);
  const [tentativa, repetir] = useState(0);
  const [aberta, selecionar] = useState('');
  const [filtros, filtrar] = useState(vazio);
  const [mais, expandir] = useState(false);
  const [form, abrir] = useState(null);
  const [mensagem, informar] = useState('');
  const [limite, limitar] = useState(20);
  const acessoDocs = podeAbrir('documentos', sessao);
  const docs = acessoDocs ? lista(documentos) : [];
  useEffect(() => {
    const controle = new AbortController();
    const { signal } = controle;
    Promise.allSettled([listarEntidadesLicitacoes(signal), listarCadastrosLicitacoes(signal)]).then(([e,c]) => {
      if (signal.aborted) return;
      const falha = e.reason || c.reason;
      definirBase({ entidades: lista(e.value?.itens), cadastros: lista(c.value?.itens), erro: falha &&
        (falha.status === 403 ? 'Acesso restrito a empresas ou cadastros.' : 'Consulta de empresas ou cadastros incompleta.') });
    });
    return () => controle.abort();
  }, [sessao, tentativa]);
  const empresas = useMemo(() => construirCarteiraEmpresas({ ...base, hoje }), [base, hoje]);
  const linhas = useMemo(() => itens.map(u => resumirUnidade(u, hoje)), [itens, hoje]);
  const recorte = filtrarUnidades(linhas, filtros);
  const alterar = (campo,valor) => { filtrar(prev => ({ ...prev, [campo]: valor })); limitar(20); informar(''); };
  const limpar = () => { filtrar(vazio); limitar(20); };
  const categorias = [
    ['cidade', 'Cidade', nomes(itens.map(u => u.cidade))],
    ['segmento', 'Segmento', nomes(itens.map(u => u.segmento))],
    ['status', 'Situação', Object.keys(SITUACOES)],
    ['responsavel', 'Vendedor', nomes(itens.map(u => u.responsavel))],
    ['produto', 'Produto', nomes(linhas.flatMap(l => l.produtos.map(p => p.nome)))],
    ['setor', 'Setor', nomes(linhas.flatMap(l => l.setores))],
  ];
  const contagem = categorias.filter(([campo]) => filtros[campo]).length;
  const focos = [
    ['', 'Unidades', Factory, linhas.length],
    ['homologado', 'Homologadas', ShieldCheck, linhas.filter(l => l.status === 'homologado').length],
    ['renovar', 'A renovar', CalendarClock, linhas.filter(l => l.renovar).length],
    ['retorno', 'Com retorno atrasado', CalendarClock, linhas.filter(l => l.atrasados.length).length],
    ['semContato', 'Com setor sem contato', Users, linhas.filter(l => l.semContato.length).length],
  ];
  const concluir = valor => {
    const { ficha, novos } = aplicarFicha(itens, form, valor, hoje, novoId, docs);
    if (!salvar(novos)) return;
    const baseNova = novos.map(u => resumirUnidade(u, hoje));
    if (!filtrarUnidades(baseNova, filtros).some(l => l.unidade.id === ficha.id)) limpar();
    selecionar(ficha.id);
    abrir(null);
    informar(form.tipo === 'oportunidade' ? 'Oportunidade registrada nesta unidade.' : 'Alterações salvas nesta sessão.');
  };
  const importar = async linhasNovas => {
    const novos = importarUnidades(itens, linhasNovas, novoId, hoje);
    if (!salvar(novos)) throw new Error('A carteira mudou. Confira os registros antes de importar.');
    limpar();
    informar('Importação confirmada nesta sessão · ' + linhasNovas.length + ' unidade(s).');
    return true;
  };
  return <section className="li-industrial" aria-label="Carteira industrial">
    <div className="li-topo">
      <div><h2>Indústrias</h2><small>{demonstracao ? 'Demonstração · Dados locais desta sessão' : 'Cadastros locais. Recarregar ou fechar a aba descarta as alterações.'}</small></div>
      <div className="li-acoes">
        <ImportarIndustrias empresas={itens} onImportar={importar} demonstracao={demonstracao} sessao={sessao}/>
        <button className="li-principal" onClick={() => abrir({ tipo: 'unidade', valor: nova(), unidade: {} })}><Plus/>Nova indústria</button>
      </div>
    </div>
    <div className="li-acoes li-focos">
      {focos.map(([id,titulo,Icone,n]) => <button key={id} aria-pressed={filtros.foco === id} data-foco={id}
        onClick={() => alterar('foco', filtros.foco === id ? '' : id)}><Icone/>{titulo}<b>{n}</b></button>)}
    </div>
    <div className="li-bloco">
      <div className="li-acoes li-filtros">
        <label className="li-busca"><Search/><input type="search" aria-label="Buscar indústria" placeholder="Indústria, CNPJ, setor ou contato" value={filtros.busca} onChange={e => alterar('busca', e.target.value)}/></label>
        <button aria-expanded={mais} onClick={() => expandir(!mais)}><Filter/>Filtros{contagem ? ' (' + contagem + ')' : ''}<ChevronDown/></button>
        {Object.values(filtros).some(Boolean) && <button onClick={limpar}><X/>Limpar</button>}
        <small aria-live="polite">{recorte.length} de {itens.length} unidades</small>
      </div>
      {mais && <div className="li-opcoes">{categorias.map(([campo, rotulo, opcoes]) =>
        <label key={campo}>{rotulo}<select value={filtros[campo]} onChange={e => alterar(campo, e.target.value)}>
          <option value="">Todos</option>{opcoes.map(v => <option key={v} value={v}>{campo === 'status' ? SITUACOES[v] : v}</option>)}
        </select></label>)}</div>}
      {base?.erro && <div role="alert" className="li-acoes li-aviso">{base.erro}<button onClick={() => repetir(t => t + 1)}>Atualizar</button></div>}
      {!!erro && <p className="li-erro" role="alert">{erro}</p>}
      {mensagem && <p role="status">{mensagem}</p>}
      {recorte.slice(0,limite).map(l => <Linha key={l.unidade.id} linha={l} aberta={aberta === l.unidade.id}
        alternar={() => selecionar(aberta === l.unidade.id ? '' : l.unidade.id)} hoje={hoje}
        abrir={(tipo, valor = {}) => abrir({ tipo, unidade: l.unidade, valor })}
        empresa={empresas.find(e => e.id === l.unidade.empresaId)} aoEmpresa={aoEmpresa}
        acessoDocs={acessoDocs} documentos={docs} titulares={acessoDocs ? lista(titulares) : []}/>)}
      {!recorte.length && <div className="li-vazio"><Factory/><strong>{itens.length ? 'Nenhuma unidade corresponde aos filtros.' : 'Nenhuma indústria cadastrada.'}</strong>
        {itens.length ? <button onClick={limpar}>Limpar filtros</button> : <p>Vincule uma empresa em Nova indústria ou importe sua carteira.</p>}</div>}
      {recorte.length > limite && <div className="li-acoes li-filtros"><button onClick={() => limitar(n => n + 20)}>Mostrar mais unidades</button></div>}
    </div>
    {form && <FormIndustria form={form} empresas={empresas} documentos={docs} titulares={acessoDocs ? lista(titulares) : []}
      acessoDocs={acessoDocs} hoje={hoje} fechar={() => abrir(null)} erro={erro} concluir={concluir}/>}
  </section>;
}

export default function IndustriasLicitacoes(props) {
  const { sessao } = props;
  if (!sessao?.usuario || !podeAbrir('licitacoes', sessao)) return <p>Acesso restrito à carteira industrial.</p>;
  return <CarteiraIndustrial key={JSON.stringify([sessao.usuario, sessao.id, sessao.permissoes, sessao.master, sessao.vendedorId])} {...props}/>;
}
