import EstadoMarcacoes from '../components/EstadoMarcacoes.jsx';
import {useFiltroCentral} from '../hooks/useFiltroCentral.js';
import {useAbaNavegavel} from '../hooks/useAbaNavegavel.js';
import {filtrarCobranca,filtrarLinha} from '../lib/calc/cobrancaSilk.js';
import {useCarteiraComercial} from '../hooks/useCarteiraComercial.js';
import {useCallback, useMemo, useRef, useState, lazy, Suspense} from 'react';
import {AlertTriangle, Phone, CheckCircle2, ChevronRight, Undo2, ChevronDown} from 'lucide-react';
import {Navegacao,Resumo,SeloSilk,Orientacao,reais} from '../components/cobranca/CentralCarteira.jsx';
import FiltrosCarteira from '../components/cobranca/FiltrosCarteira.jsx';
import Faturar,{ExplicarSilk,destacar} from '../components/cobranca/Faturar.jsx';
import {AnaliseCarteira,Vendedores} from '../components/cobranca/AnaliseCarteira.jsx';
import {diaBrasilia,FILTROS_INICIAIS,ORDENS,filtrosAtivos,intervaloMes,somar,vendedorNoFiltro} from '../lib/calc/resumoCarteira.js';
const RelatoriosCobranca=lazy(()=>import('../components/cobranca/RelatoriosCobranca.jsx'));
const CurvaDso = lazy(() => import("../components/CurvaDso.jsx"));
import { useApp } from "../config/store.jsx";
import { calcContasAtrasadas, agruparDividas } from "../lib/calc/contasAtrasadas.js";
import {chaveCliente,resumoDaCarteira,SITUACOES,CANAIS} from '../lib/calc/cobrancas.js';
import AcompanhamentoCobranca from '../components/AcompanhamentoCobranca.jsx';
import VendasEmAberto from "../components/VendasEmAberto.jsx";
import { VisaoMensalCobranca } from "../components/InteligenciaComercial.jsx";
import {salvarChamado,salvarPrioridade} from '../services/cobrancas.js';
import { Secao } from "../components/trocas.jsx";
import { moedaCheia, numero, dataLonga, dataCurta, rotuloMes, MESES } from "../lib/format.js";
import { Selo, Avatar, FaixaNumeros, LinhaLista } from "../components/lista.jsx";
import {Card, SectionTitle, BarRow, Segmented, Empty, CarregandoModulo, ErroModulo,
  BotaoPDF, CabecalhoImpressao, AvisoDadoParado} from '../components/ui.jsx';

function CartaoCobranca({ indice, c, aberto, aoAbrir, aoRegistrar, aoApagar, aoPriorizar, salvando, erro, desatualizada }) {
  const disponivel=c.diarioDisponivel && !!c.chave && !c.ambiguo;
  const travado=!disponivel||desatualizada;
  return <article className="ca2-caso cob-cartao">
    <button type="button" id={'ca2-cliente-'+indice} aria-expanded={aberto} className="ca2-caso-topo"
      aria-label={'Abrir cobrança de '+c.cliente} onClick={()=>aoAbrir(aberto?null:c.clienteChave)}>
      <div className="ca2-info">
        <div className="ca2-linha"><h3>{c.cliente}</h3><SeloSilk silk={c.silk}/></div>
        <p className="ca2-dados">{c.vendedores.join(' · ')||'Sem vendedor'} · {numero(c.qtd)} {c.qtd===1?'título':'títulos'} · Maior atraso de {numero(c.maiorAtraso)} {c.maiorAtraso===1?'dia':'dias'}</p>
        <div className="ca2-historico">
          {!disponivel?<Selo tom="warn">{c.ambiguo?'Identidade a confirmar':'Sem histórico disponível'}</Selo>
            :c.promessaVencida?<Selo tom="bad">Promessa vencida em {dataCurta(c.desfecho?.promessa)}</Selo>
            :c.semChamado?<Selo tom="warn">Sem contato</Selo>
            :c.situacaoRotulo?<Selo tom={c.situacaoTom}>{c.situacaoRotulo}</Selo>:null}
          {Number.isFinite(c.diasSemContato)&&<span>{c.diasSemContato===0?'Contato hoje':'Contato há '+numero(c.diasSemContato)+' dias'}{c.ultimo?.canal?' · '+c.ultimo.canal:''}</span>}
          {disponivel&&<span>Prioridade da equipe · {c.prioridade||'normal'}</span>}
        </div>
        <p className="ca2-proximo">{desatualizada?'Atualize os dados antes de prosseguir.':c.silk.acao}</p>
      </div>
      <div className="ca2-valor"><strong>{moedaCheia(c.valor)}</strong><span>Desde {dataLonga(c.maisAntigo)}</span></div>
      <ChevronDown size={18} aria-hidden/>
    </button>
    {aberto&&<div className="ca2-corpo">
      <ExplicarSilk silk={c.silk} desatualizada={travado}/>
      {disponivel&&<label className="intel-prioridade text-sm font-semibold">Prioridade de cobrança
        <select className="input" aria-label={'Prioridade de cobrança de '+c.cliente} value={c.prioridade||'normal'}
          disabled={salvando||travado} onChange={e=>aoPriorizar(c,e.target.value)}>
          <option value="alta">Alta</option><option value="normal">Normal</option><option value="baixa">Baixa</option>
        </select>
      </label>}
      <div>
        <h4>{numero(c.qtd)} {c.qtd===1?'título em aberto':'títulos em aberto'}</h4>
        <ol>{c.titulos.map(t=><li key={t.id} className="ca2-parcela">
          <div><b>{[t.nf?'NF '+t.nf:'',t.os?'O.S. '+t.os:''].filter(Boolean).join(' · ')||'Título sem referência'}</b>
            <p className="ca2-sutil">{t.vendedor||'Sem vendedor'} · {t.cobrado?'Marcado como cobrado':t.motivoNome}</p>
          </div>
          <span>{dataLonga(t.vencimento)} · {numero(t.dias)} dias</span>
          <strong>{moedaCheia(t.valor)}</strong>
          {t.pago>0&&<span className="ca2-sutil">Valor original {reais(t.valorTitulo)} · Já pago {moedaCheia(t.pago)}</span>}
        </li>)}</ol>
      </div>
      {disponivel&&<>
        <fieldset disabled={travado} className="min-w-0"><AcompanhamentoCobranca cliente={c} travado={travado}/></fieldset>
        <FormChamado cliente={c} aoSalvar={aoRegistrar} salvando={salvando||travado} erro={erro}/>
          {c.chamados.length > 0 && (
            <ol className="space-y-2">
              {c.chamados.map((ch) => (
                <li key={ch.id} className="flex gap-3 text-sm">
                  <span className="w-24 shrink-0 text-[11px] tabular-nums text-slate-400">
                    {ch.data ? dataLonga(ch.data) : "—"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="text-slate-700">
                      {ch.canal && <b>{ch.canal}</b>}
                      {ch.contato && ` com ${ch.contato}`}
                      {ch.resumo && ` — ${ch.resumo}`}
                    </span>
                    <span className="block text-[11px] text-slate-400">
                      {SITUACOES.find((x) => x.id === ch.situacao)?.rotulo || ch.situacao}
                      {ch.promessa && ` · pagaria em ${dataLonga(ch.promessa)}`}
                      {ch.quemNome && ` · anotado por ${ch.quemNome}`}
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={salvando||travado} onClick={() => aoApagar(c, ch)}
                    className="shrink-0 self-start rounded p-1 text-slate-300 hover:bg-bad-50 hover:text-bad-600"
                    aria-label="Apagar este chamado"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ol>
          )}
      </>}
    </div>}
  </article>;
}
const CHAMADO_VAZIO = { data: "", canal: "Ligação", contato: "", resumo: "", situacao: "semResposta", promessa: "" };

/* O formulário de um chamado. `situacao` é escolha fechada de propósito: campo
   livre vira cinco jeitos de escrever "prometeu pagar" e aí não dá para
   filtrar nem contar. Só "Prometeu pagar" pede data. */
function FormChamado({ cliente, aoSalvar, salvando, erro }) {
  const [f, setF] = useState(() => ({ ...CHAMADO_VAZIO, chamadoId:crypto.randomUUID(), data: diaBrasilia() }));
  const sit = SITUACOES.find((x) => x.id === f.situacao);
  return (
    <div className="grid gap-2 rounded-lg bg-white/70 p-3 sm:grid-cols-[9rem_9rem_1fr]">
      <input aria-label="Data do contato" max={diaBrasilia()} type="date" className="input" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} />
      <select aria-label="Canal do contato" className="input" value={f.canal} onChange={(e) => setF({ ...f, canal: e.target.value })}>
        {CANAIS.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
      <input
        className="input"
        aria-label="Com quem falou" placeholder="Com quem falou"
        value={f.contato}
        onChange={(e) => setF({ ...f, contato: e.target.value })}
      />
      <select
        className="input sm:col-span-2"
        aria-label="Resultado do contato" value={f.situacao}
        onChange={(e) => setF({ ...f, situacao: e.target.value, promessa: "" })}
      >
        {SITUACOES.map((x) => <option key={x.id} value={x.id}>{x.rotulo}</option>)}
      </select>
      {sit?.pedeData ? (
        <input
          type="date"
          className="input"
          title="Data em que prometeu pagar"
          min={f.data} value={f.promessa}
          onChange={(e) => setF({ ...f, promessa: e.target.value })}
        />
      ) : <div className="hidden sm:block" />}
      <input
        className="input sm:col-span-3"
        aria-label="O que ficou combinado" placeholder="O que ficou combinado"
        value={f.resumo}
        onChange={(e) => setF({ ...f, resumo: e.target.value })}
      />
      <div className="sm:col-span-3">
        {/* O ERRO MORA AQUI, colado no botão -- não no topo da aba. A gravação
            falha no celular, na rua, com o formulário no meio de uma lista
            longa: o aviso lá em cima ficava fora do campo de visão, a pessoa
            achava que anotou a ligação e o registro se perdia calado. */}
        {erro && (
          <div className="mb-2 rounded-lg bg-bad-50 px-3 py-2 text-sm text-bad-700" role="alert">
            Não salvou: {erro} — o chamado ainda está aqui, tente de novo.
          </div>
        )}
        <button
          type="button"
          className="btn"
          disabled={salvando||!f.data||f.data>diaBrasilia()||!!(sit?.pedeData&&(!f.promessa||f.promessa<f.data))}
          onClick={() => aoSalvar(cliente, f, () => setF({ ...CHAMADO_VAZIO, chamadoId:crypto.randomUUID(), data: diaBrasilia() }))}
        >
          Salvar chamado
        </button>
      </div>
    </div>
  );
}

// Cor de barra por grupo de causa.
function tomDoGrupo(grupo) {
  if (grupo === "interna") return "bad";
  if (grupo === "cliente") return "warn";
  if (grupo === "processo") return "brand";
  return "neutral";
}

const MARCA = "#3840E8";

function Dinheiro({valor,abaixo}){
  return <div className="text-right"><p className="tnum font-semibold text-slate-900">{moedaCheia(valor)}</p>
    {abaixo&&<p className="tnum text-xs text-slate-500">{abaixo}</p>}</div>;
}

function Negociacoes({lista}){
  const disponiveis=lista.filter(c=>c.diarioDisponivel);
  if(!disponiveis.length)return null;
  const r=resumoDaCarteira(disponiveis);
  return <details className="ca2-explica"><summary>Resumo das negociações <ChevronDown size={14}/></summary>
    <div className="ca2-negociacoes">
      {[['Promessas vencidas',r.quebradas,r.valorQuebrado],['Sem contato',r.semChamado,r.valorSemChamado],
        ['No prazo combinado',r.aguardando,r.valorAguardando],['Em conversa',r.emConversa,r.valorEmConversa]]
        .map(([texto,n,v])=><div key={texto}><span>{texto}</span><b>{moedaCheia(v)}</b><small>{n} {n===1?'cliente':'clientes'}</small></div>)}
    </div>
    {disponiveis.length<lista.length&&<p>Apenas clientes com histórico identificável.</p>}
  </details>;
}
function recortarSemana(titulos,f){
  const linha=filtrarLinha(f);
  const filtrados=titulos.filter(t=>linha.comum(t,t.vencimento)&&linha.valor(t.valor));
  const ordens={maior:(a,b)=>b.valor-a.valor,menor:(a,b)=>a.valor-b.valor,cliente:(a,b)=>a.cliente.localeCompare(b.cliente,'pt-BR'),
    novas:(a,b)=>b.vencimento.localeCompare(a.vencimento)};
  return filtrados.sort(ordens[f.ordem]||((a,b)=>a.vencimento.localeCompare(b.vencimento)));
}

export default function ContasAtrasadas(){
  const app=useApp();
  const {config,dados,overridesRecebiveis,setOverrideRecebivel,erro,recarregar,aguardandoMarcacoes,fontesNegadas=[]}=app;
  const {base,visao:carteira,analise,hoje,corte,atualizadoEm,semVendedor,falhaOrdens,falhaTitulos,periodo,
    trocarPeriodo,vendedores,filtrar,ajustar,fontes,historico}=useCarteiraComercial(app);
  const [aba,setAba]=useAbaNavegavel('cobranca',['lista','cobranca','vendas','analise','faturar','vendedores','relatorios']);
  const [modoLista,setFiltro]=useFiltroCentral('carteira:lista','todos');
  const [expandido,setExpandido]=useState(null);
  const [anoSel,setAnoSel]=useFiltroCentral('carteira:ano','');
  const [mesSel,setMesSel]=useFiltroCentral('carteira:mes','');
  const [visao,setVisao]=useFiltroCentral('carteira:agrupar','mes');
  const [clienteAberto,setClienteAberto]=useState(null);
  const [salvandoChamado,setSalvandoChamado]=useState(false);
  const [avisoCob,setAvisoCob]=useState(null);
  const gravarHistorico=historico.gravar;
  const titulosRef=useRef(null);
  const filaRef=useRef(null);
  /* PREFERÊNCIA DO DONO (23/08): em análise, todo quadro recolhe e a tela
     lembra a escolha. Chave por seção; default tudo aberto. */
  const [abertasAnaliseCA, setAbertasAnaliseCA] = useState(() => {
    const padrao = { ondeDivida: true, rankingDevedores: true, porQue: true, porMotivo: true,
                     idade: true, plano: true, cobrarHoje: true, dso: true };
    try {
      return { ...padrao, ...JSON.parse(localStorage.getItem("contas_analise_secoes") || "{}") };
    } catch {
      return padrao;
    }
  });
  const alternarAnaliseCA = useCallback((id) => {
    setAbertasAnaliseCA((a) => {
      const novo = { ...a, [id]: !a[id] };
      try { localStorage.setItem("contas_analise_secoes", JSON.stringify(novo)); } catch { /* aba anônima */ }
      return novo;
    });
  }, []);
  const f=carteira?.filtros||FILTROS_INICIAIS;
  const temRecorte=filtrosAtivos(f).length>0;
  const aVencer=modoLista==='aVencer'&&aba==='lista';
  const filtro=aVencer?'aVencer':f.marcacao||'todos';
  const opcoesTitulos=useMemo(()=>{
    if(!carteira)return [];
    if(!f.marcacao||aba!=='lista')return carteira.titulos;
    return filtrarCobranca({base,cobrancas:historico.diario,hoje,corte,filtros:{...f,marcacao:''},pesos:carteira.pesos,config}).titulos;
  },[carteira,aba,f,base,historico.diario,hoje,corte,config]);
  const pediuPeriodo=!!f.de||!!f.ate;
  const semana=useMemo(()=>base?recortarSemana(base.vm.aVencer.lista,f):[],[base,f]);
  const titulosFiltrados=useMemo(()=>{
    if(!carteira)return [];
    if(aba!=='lista')return carteira.titulos;
    if(aVencer)return semana.filter(t=>(!anoSel||t.vencimento.slice(0,4)===anoSel)&&(!mesSel||t.vencimento.slice(5,7)===mesSel));
    return carteira.titulos;
  },[carteira,aba,aVencer,semana,anoSel,mesSel]);
  const dividas=useMemo(()=>{
    if(!carteira)return null;
    const grupos=agruparDividas(carteira.titulos);
    // A identidade já resolvida na conciliação prevalece sobre grafia igual.
    return {...grupos,porCliente:carteira.carteira.map(c=>({id:c.clienteChave,chave:c.cliente,qtd:c.qtd,
      valor:c.valor,dias:c.maiorAtraso,vendedores:c.vendedores})).sort((a,b)=>b.valor-a.valor)};
  },[carteira]);
  const vm=useMemo(()=>{
    if(!base||!carteira)return null;
    if(!temRecorte)return base.vm;
    const cfg={...config,parametros:{...config.parametros,dataCorteAtrasados:''}};
    return calcContasAtrasadas(carteira.titulos,overridesRecebiveis,cfg,[],dados.ordens,hoje);
  },[base,carteira,temRecorte,config,overridesRecebiveis,dados,hoje]);
  /* MARCAR COBRADO ECOA NO DIÁRIO. A lista dizia "cobrado em 20/08" e o
     cartão da Cobrança, do mesmo cliente, dizia "nunca foi chamado · a
     cobrança nem começou" -- duas abas se contradizendo sobre o mesmo fato. O
     eco é um chamado mínimo (data + texto padrão); se a gravação do diário
     falhar, a marcação da lista FICA (é o gesto principal) e o aviso aparece.
     Desmarcar não apaga o chamado: a ligação aconteceu; desfazer a marcação
     não desfaz a conversa. */
  const marcarCobrado = useCallback(async (t) => {
    setOverrideRecebivel(t.id, { cobrado: true, cobradoEm: diaBrasilia() });
    if(t.ambiguo||!t.cliente||!historico.diario){setAvisoCob("Título marcado. O diário ficou intacto porque não há vínculo ou leitura segura.");return;}
    try {
      const id = `marcacao-${t.id}-${diaBrasilia()}`;
      await gravarHistorico(()=>salvarChamado(chaveCliente(t.cliente), {
        cliente: t.cliente,
        chamadoId: id,
        chamado: {
          data: diaBrasilia(),
          canal: "Ligação",
          contato: "",
          resumo: `Marcado como cobrado na lista (${t.nf ? `NF ${t.nf}` : t.os ? `O.S. ${t.os}` : `#${t.id}`})`,
          /* SEM DESFECHO. Gravar "semResposta" aqui afirmava que o cliente não
             atendeu -- ninguém disse isso, o botão só registra que alguém
             cobrou. E, como a carteira lê o ÚLTIMO chamado, esse desfecho
             inventado apagava a promessa vencida que a aba Cobrança usa para
             dizer "prometeu e não pagou": R$ 50 mil saíam do primeiro número
             da tela com um clique num botão verde. */
          situacao: "",
          promessa: "",
        },
      }));
    } catch (e) {
      setAvisoCob(`Marquei como cobrado, mas não consegui anotar no diário de cobrança: ${e.message}`);
    }
  }, [setOverrideRecebivel,gravarHistorico,historico.diario]);

  const priorizarCliente = async (c, prioridade) => {
    if (salvandoChamado||!c.chave||!c.diarioDisponivel) return;
    setSalvandoChamado(true); setAvisoCob(null);
    try { await gravarHistorico(()=>salvarPrioridade(c.chave, { cliente: c.cliente, prioridade })); }
    catch (e) { setAvisoCob(`A prioridade não foi salva. ${e.message}`); }
    finally { setSalvandoChamado(false); }
  };

  const registrarChamado = useCallback(async (c, form, limpar) => {
    if(!c.chave||!c.diarioDisponivel)return;
    setAvisoCob(null);
    setSalvandoChamado(true);
    try {
      const id = form.chamadoId;
      /* O pacote que o SERVIDOR devolve vira o novo estado -- nunca o objeto
         montado aqui. Duas abas anotando ligações do mesmo dia não se apagam. */
      const aplicado=await gravarHistorico(()=>salvarChamado(c.chave, {
        cliente: c.cliente,
        chamadoId: id,
        chamado: {
          data: form.data || diaBrasilia(),
          canal: form.canal,
          contato: String(form.contato || "").trim().slice(0, 120),
          resumo: String(form.resumo || "").trim().slice(0, 500),
          situacao: form.situacao,
          promessa: form.situacao === "prometeu" ? form.promessa : "",
        },
      }));
      if(aplicado)limpar?.();
    } catch (e) {
      setAvisoCob(e.message);
    } finally {
      setSalvandoChamado(false);
    }
  }, [gravarHistorico]);

  const apagarChamado = useCallback(async (c, ch) => {
    if (!c.chave||!c.diarioDisponivel||!window.confirm("Apagar este chamado do histórico?")) return;
    setAvisoCob(null);
    try {
      await gravarHistorico(()=>salvarChamado(c.chave, {
        cliente: c.cliente, chamadoId: ch.id, chamado: null,
      }));
    } catch (e) {
      setAvisoCob(e.message);
    }
  }, [gravarHistorico]);
  if(aguardandoMarcacoes)return <EstadoMarcacoes/>;
  if(fontesNegadas.includes('recebiveis'))return <ErroModulo mensagem="Seu acesso não inclui os recebíveis. Os valores não podem ser exibidos."/>;
  if(falhaTitulos)return <ErroModulo mensagem="Não foi possível consultar os recebíveis. Os saldos e os títulos estão indisponíveis." aoTentar={recarregar}/>;
  if(erro&&!vm)return <ErroModulo mensagem={erro} aoTentar={recarregar}/>;
  if(!vm||!carteira)return <CarregandoModulo/>;
  const k=vm.kpis;
  const tomDso=k.dso<=k.dsoMeta?'ok':k.dso<=k.dsoAlerta?'warn':'bad';
  const aplicar=(filtros)=>{
    filtrar(filtros);
    setFiltro('todos');setAnoSel('');setMesSel('');
  };
  const mudarFiltro=filtros=>{
    if(aVencer&&!['diasMin','diasMax','faixa','prioridade','situacao','contato'].some(k=>filtros[k]))filtrar(filtros);
    else aplicar(filtros);
  };
  const limparTudo=()=>aplicar(FILTROS_INICIAIS);
  const irPara=destino=>{
    setAba(destino);
    requestAnimationFrame(()=>filaRef.current?.scrollIntoView({behavior:'smooth',block:'start'}));
  };
  const aoFiltrar=(itens,destino)=>{
    aplicar({...f,...itens});
    irPara(destino);
  };
  const irParaTitulos=()=>irPara('lista');
  const aoMes=mes=>{
    const datas=intervaloMes(mes);
    aoFiltrar(datas,carteira.titulos.some(t=>t.vencimento?.startsWith(mes))?'lista':
      carteira.faturar.some(o=>o.entregueEm?.startsWith(mes))?'faturar':'analise');
  };
  const aoVendedor=v=>{
    const inclui=o=>vendedorNoFiltro(o.vendedores||[],[v]);
    aoFiltrar({vendedores:[v]},carteira.carteira.some(c=>c.titulos.some(inclui))?'cobranca':
      carteira.faturar.some(inclui)?'faturar':'vendedores');
  };
  const propsAnalise={visao:carteira,analise,hoje,periodo,aoPeriodo:trocarPeriodo,aoVendedor,aoMes};
  const temFiltro=temRecorte||filtro!=='todos'||!!anoSel||!!mesSel;
  const somaFiltrada=somar(titulosFiltrados);
  const anoVisivel=aVencer?anoSel:f.de&&f.de.slice(0,4)===f.ate?.slice(0,4)?f.de.slice(0,4):'';
  const mesVisivel=aVencer?mesSel:f.de&&f.de.slice(0,7)===f.ate?.slice(0,7)?f.de.slice(5,7):'';
  const anosDisponiveis=[...new Set((aVencer?base.vm.aVencer.lista:base.titulos).map(t=>t.vencimento?.slice(0,4)).filter(Boolean))].sort().reverse();
  const definirData=(ano,mes)=>{
    if(aVencer){setAnoSel(ano);setMesSel(mes);return;}
    const intervalo=mes?intervaloMes((ano||hoje.slice(0,4))+'-'+mes)
      :ano?{de:ano+'-01-01',ate:ano+'-12-31'}:{de:'',ate:''};
    aplicar({...f,...intervalo});
  };
  const ordemSemana=['silk','manual','atraso'].includes(f.ordem)?'Vencimento mais próximo':null;
  const recorteImpressao=aVencer
    ? [...filtrosAtivos(f).map(([,texto])=>texto),[mesSel,anoSel].filter(Boolean).join('/'),
      ordemSemana||ORDENS[f.ordem]].filter(Boolean).join(' · ')
    : carteira.rotuloFiltros;
  const impedir=carteira.desatualizada;
  const mudarAba=id=>{if(id!=='lista')setFiltro('todos');setAba(id);};
  const mudarCliente=cliente=>aoFiltrar({busca:cliente},'lista');
  const avisos=semVendedor?'Seu acesso não inclui as O.S. O saldo vencido permanece disponível.':
    falhaOrdens?'Não foi possível consultar as ordens de serviço. Os títulos continuam visíveis.':fontes.erro||erro;
  const status={visao:carteira,aoAtualizar:()=>fontes.atualizar(),carregando:fontes.carregando||app.carregando};
  return <div className="ca2">
    <Resumo {...status} imprimirLista={aVencer||(aba==='vendas'&&!semVendedor&&!falhaOrdens&&!!fontes.resposta)} aoIr={id=>{setFiltro('todos');irPara(id);}} aoFiltrar={aoFiltrar} erroFonte={avisos}/>
    <AvisoDadoParado atualizadoEm={atualizadoEm}/>
    <Navegacao aba={aba} aoAbrir={mudarAba} visao={carteira}/>
    {aba!=='vendas'&&<FiltrosCarteira visao={carteira} opcoes={vendedores} aoMudar={mudarFiltro} aba={aba} aVencer={aVencer} limpar={limparTudo}/>}
    {historico.falhou&&<div role="alert" className="ca2-aviso">Não foi possível atualizar o diário. O painel pausou as sugestões de contato.
      <button type="button" className="ca2-link" onClick={historico.ler}>Tentar novamente</button></div>}
    {avisoCob&&<p role="alert" className="ca2-aviso">{avisoCob}</p>}
    <div ref={filaRef} className="ca2-pagina">
      {carteira.erro&&aba!=='vendas'?<div role="alert" className="ca2-aviso">{carteira.erro}
        <button className="ca2-link" type="button" onClick={limparTudo}>Limpar filtros</button></div>
      :<>
      {aba==='cobranca'&&<section className="ca2-grupo sem-impressao" aria-label="Carteira de cobrança">
        <Orientacao desatualizada={impedir} lista={carteira.carteira} pesos={carteira.pesos} aoAplicar={ajustar}
          aoAbrir={c=>{setClienteAberto(c.clienteChave);destacar('ca2-cliente-'+carteira.carteira.indexOf(c));}}/>
        <Negociacoes lista={carteira.carteira}/>
        {carteira.carteira.map((c,i)=><CartaoCobranca indice={i} key={c.clienteChave} c={c} aberto={clienteAberto===c.clienteChave}
          aoAbrir={setClienteAberto} aoPriorizar={priorizarCliente} aoRegistrar={registrarChamado} aoApagar={apagarChamado}
          salvando={salvandoChamado} erro={clienteAberto===c.clienteChave?avisoCob:null} desatualizada={impedir}/>)}
        {!carteira.carteira.length&&<div className="ca2-vazio">Nenhum cliente com título vencido neste recorte.
          {temRecorte&&<button type="button" className="ca2-link" onClick={limparTudo}>Limpar filtros</button>}</div>}
      </section>}
      {aba==='faturar'&&<Faturar {...status} aoPesos={ajustar} limpar={limparTudo}/>}
      {aba==='vendedores'&&<Vendedores {...propsAnalise}/>}
      {aba==='relatorios'&&<Suspense fallback={<CarregandoModulo/>}>
        <RelatoriosCobranca {...propsAnalise} aoFechar={()=>setAba('cobranca')}/>
      </Suspense>}
      {aba==='vendas'&&<>
        <p className="ca2-explica sem-impressao">A seleção de vendedores vale em todas as abas. Os demais filtros desta lista são próprios. Inclui produção e parcelas a vencer, fora do dinheiro parado.</p>
        {falhaOrdens?<ErroModulo mensagem="Não foi possível consultar as ordens de serviço. As vendas em aberto estão indisponíveis." aoTentar={recarregar}/>:
          <VendasEmAberto simulacao={carteira.simulacao} desatualizada={impedir} vendedores={f.vendedores} selecionarVendedores={v=>filtrar({...f,vendedores:v})}
            ordens={dados.ordens} hoje={hoje} estado={fontes} ordensNegadas={semVendedor||fontes.negado}
            corte={corte} totalAtrasadoTitulos={base.vm.kpis.totalAtrasado} atualizadoEm={atualizadoEm}/>}
      </>}
      {aba==='lista'&&!aVencer&&<VisaoMensalCobranca titulos={carteira.titulos} aoMes={aoMes}/>}
      {aba==='lista'&&<><div className="sem-impressao">
        <FaixaNumeros ativo={filtro} aoEscolher={id=>{
          if(id==='aVencer'&&!aVencer){
            filtrar({...f,marcacao:'',diasMin:'',diasMax:'',faixa:'',prioridade:'',situacao:'',contato:''});
            setFiltro('aVencer');setAnoSel('');setMesSel('');
          }else aplicar({...f,marcacao:id===filtro||id==='todos'?'':id});
          requestAnimationFrame(()=>titulosRef.current?.scrollIntoView({block:'nearest'}));
        }} celulas={[
          {id:'todos',rotulo:'Total atrasado',valor:reais(!opcoesTitulos.length&&carteira.kpis.vencido===null?null:somar(opcoesTitulos)),sub:numero(opcoesTitulos.length)+(opcoesTitulos.length===1?' título':' títulos')},
          {id:'pendentes',rotulo:'Pendentes de cobrança',valor:numero(opcoesTitulos.filter(t=>!t.cobrado).length),
            sub:reais(somar(opcoesTitulos.filter(t=>!t.cobrado)))+' sem marcação de cobrança'},
          {id:'reincidentes',rotulo:'Reincidentes',valor:numero(opcoesTitulos.filter(t=>t.reincidente).length),
            sub:reais(somar(opcoesTitulos.filter(t=>t.reincidente)))+' com reincidência'},
          {id:'aVencer',rotulo:'Vence em 7 dias',valor:numero(semana.length),sub:reais(somar(semana))+' a vencer'},
        ]}/>
      </div>
      <Card ref={titulosRef}>
        <CabecalhoImpressao atualizadoEm={carteira.simulacao?null:atualizadoEm} titulo={aVencer?'Títulos a vencer':'Títulos vencidos'}
          linhas={[carteira.simulacao?'DEMONSTRAÇÃO · DADOS FICTÍCIOS':'Impresilk · Uso interno',
            numero(titulosFiltrados.length)+(titulosFiltrados.length===1?' título · ':' títulos · ')+reais(somaFiltrada),
            aVencer?'Hoje e próximos sete dias · '+dataLonga(hoje):'',recorteImpressao,
            impedir?'Última consulta disponível. Atualize antes do contato.':'']}/>
        <div className="ca2-linha sem-impressao">
          <h2>{aVencer?'Títulos a vencer':'Títulos vencidos'}</h2>
          <div className="ca2-acoes">
            <select aria-label="Ano de vencimento" value={anoVisivel} onChange={e=>definirData(e.target.value,e.target.value?mesVisivel:'')}>
              <option value="">Todos os anos</option>{anosDisponiveis.map(a=><option key={a} value={a}>{a}</option>)}
            </select>
            <select id="mes-titulos" aria-label="Mês de vencimento" value={mesVisivel} onChange={e=>definirData(anoVisivel,e.target.value)}>
              <option value="">Todos os meses</option>{MESES.map((m,i)=><option key={m} value={String(i+1).padStart(2,'0')}>{m}</option>)}
            </select>
            <BotaoPDF titulo="Imprimir os títulos deste recorte"/>
          </div>
        </div>
        <p className="ca2-sutil my-3">Mostrando {numero(titulosFiltrados.length)} de {numero(aVencer?semana.length:opcoesTitulos.length)} títulos{aVencer?' a vencer':''} · <b>{reais(somaFiltrada)}</b></p>
        {aVencer&&<p className="ca2-sutil mb-3 sem-impressao">A semana a vencer não entra no dinheiro parado. Valem os filtros de vendedor, busca, valor e vencimento. Atraso e negociação só se aplicam a títulos vencidos.</p>}
        {!aVencer&&!pediuPeriodo&&base.vm.antigas.qtd>0&&<button type="button" className="ca2-link sem-impressao mb-3"
          onClick={()=>definirData(base.vm.antigas.anos.at(-1),'')}>Ver ano anterior ao corte · {base.vm.antigas.qtd} títulos antigos na base</button>}

        {titulosFiltrados.length ? (
          /* UMA LINHA POR TÍTULO, sem tabela. A tabela tinha min-w-[760px]
             dentro de um overflow-x: no celular do CEO era preciso arrastar de
             lado para alcançar o motivo e o botão de cobrado -- justamente as
             duas coisas que a tela pede para fazer. Mesma anatomia da tela de
             Orçamentos: título e sub, um selo, quem vendeu, o tempo, o dinheiro
             e as ações na própria linha. */
          <div className="-mx-5 print:mx-0 sm:-mx-6">
            {titulosFiltrados.map((t) => {
              const aberto = expandido === t.id;
              const tom = t.dias >= 90 ? "bad" : t.dias >= 30 ? "warn" : "neutral";
              return (
                <LinhaLista key={t.id} tom={t.cobrado ? "ok" : tom}>
                  <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_140px_120px_92px_150px_132px] xl:items-center xl:gap-3">
                    <button
                      className="block w-full min-w-0 text-left"
                      onClick={() => setExpandido(aberto ? null : t.id)}
                      aria-expanded={aberto}
                    >
                      <p className="truncate font-display text-[15px] font-semibold leading-tight text-slate-900">
                        {t.cliente}
                      </p>
                      <p className="truncate text-sm text-slate-500">
                        NF {t.nf || "—"} · OS {t.os || "—"}
                        {t.vencimento ? ` · ${t.aVencer ? "vence" : "venceu"} em ${dataLonga(t.vencimento)}` : ""}
                      </p>
                    </button>

                    <div className="mt-2 flex flex-wrap items-center gap-2 xl:mt-0 xl:block">
                      {t.aVencer ? (
                        <Selo tom={t.jaDeve ? "warn" : "brand"}>
                          {t.diasAte === 0 ? "Vence hoje" : `Vence em ${t.diasAte} d`}
                          {t.jaDeve ? " · já deve" : ""}
                          {t.cobrado ? " · cobrado" : ""}
                        </Selo>
                      ) : t.cobrado ? (
                        <Selo tom="ok">
                          {t.cobradoHa == null
                            ? "Cobrado"
                            : t.cobradoHa === 0
                              ? "Cobrado hoje"
                              : `Cobrado há ${t.cobradoHa}d`}
                        </Selo>
                      ) : (
                        <Selo tom={tom}>{t.reincidente ? "Reincidente" : "A cobrar"}</Selo>
                      )}
                      <span className="text-xs text-slate-500 xl:hidden">
                        {t.vendedor || "sem vendedor"}{!t.aVencer && ` · ${numero(t.dias)} ${t.dias === 1 ? "dia" : "dias"}`}
                      </span>
                    </div>

                    <div className="hidden xl:block">
                      {t.vendedor ? (
                        <button
                          type="button"
                          className="flex items-center gap-2 text-sm text-slate-600"
                          onClick={() =>
                            aoVendedor(t.vendedores.length>1?'__compartilhado__':t.vendedores[0])
                          }
                          title={`Ver só os títulos de ${t.vendedor}`}
                        >
                          <Avatar nome={t.vendedor} />
                          <span className="truncate">{t.vendedores.length>1?"Compartilhado":t.vendedor.split(" ")[0]}</span>
                        </button>
                      ) : (
                        <span className="text-sm text-slate-400">—</span>
                      )}
                    </div>

                    <p
                      className={`hidden text-right text-sm tabular-nums xl:block ${
                        t.dias >= 90 ? "text-bad-700" : t.dias >= 30 ? "text-warn-700" : "text-slate-500"
                      }`}
                    >
                      {t.aVencer ? (t.diasAte === 0 ? "hoje" : `em ${numero(t.diasAte)} d`) : `${numero(t.dias)} ${t.dias === 1 ? "dia" : "dias"}`}
                    </p>

                    <div className="mt-2 xl:mt-0">
                      <Dinheiro
                        valor={t.valor}

                        /* "sem motivo" SÓ quando o título já foi cobrado. Antes
                           saía embaixo de TODO valor, e como quase nenhum tem
                           motivo classificado, era a mesma frase cinza repetida
                           115 vezes -- ruído que treina o olho a pular a linha
                           inteira. Em quem já foi cobrado ela é acusação útil:
                           falou-se com o cliente e não se anotou por quê. */
                        /* PAGAMENTO PARCIAL À VISTA. Um título de R$ 28.000
                           com R$ 21.000 pagos vale R$ 7.000 -- e ligar pedindo
                           28 mil é o pior erro que esta tela pode cometer.
                           Mostrar a conta é o que deixa a pessoa conferir com o
                           cliente sem abrir o ERP. */
                        abaixo={
                          t.pago > 0 ? (
                            <span className="text-ok-700">
                              de {moedaCheia(t.valorTitulo)} · {moedaCheia(t.pago)} já pago
                            </span>
                          )
                          : t.motivoId ? t.motivoNome
                          : t.cobrado && !t.aVencer ? <span className="text-warn-700">cobrado, sem motivo</span>
                          : null
                        }
                      />
                    </div>

                    <div className="sem-impressao mt-2.5 grid grid-cols-2 gap-2 xl:mt-0 xl:flex xl:justify-end">
                      {t.cobrado ? (
                        <button
                          className="btn-outline min-h-[44px] justify-center xl:min-h-[40px] xl:!px-2.5"
                          disabled={impedir} onClick={() => setOverrideRecebivel(t.id, { cobrado: false, cobradoEm: "" })}
                          title="Desmarcar a cobrança"
                        >
                          <Undo2 size={15} strokeWidth={2.4} />
                          <span className="xl:hidden">Desfazer</span>
                        </button>
                      ) : (
                        <button
                          className="btn-outline min-h-[44px] justify-center !border-ok-200 !text-ok-700 xl:min-h-[40px] xl:!px-2.5"
                          disabled={impedir} onClick={() => marcarCobrado(t)}
                          title="Marcar como cobrado (anota no diário de cobrança também)"
                        >
                          <CheckCircle2 size={15} strokeWidth={2.4} />
                          <span className="xl:hidden">Cobrado</span>
                        </button>
                      )}
                      <button
                        className={`btn-outline min-h-[44px] justify-center xl:min-h-[40px] xl:!px-2.5 ${
                          aberto ? "!border-brand !text-brand" : ""
                        }`}
                        onClick={() => setExpandido(aberto ? null : t.id)}
                        title="Ver a ficha do título"
                      >
                        <ChevronRight
                          size={15}
                          strokeWidth={2.4}
                          className={`transition-transform ${aberto ? "rotate-90" : ""}`}
                        />
                        <span className="xl:hidden">Ficha</span>
                      </button>
                    </div>
                  </div>

                  {/* No papel o botão some; sobra o que interessa a quem cobra
                      com a lista na mão: já falei com este cliente ou não? */}
                  <span className="apenas-impressao text-xs">
                    {[t.vendedor && `vendedor: ${t.vendedor}`, t.cobrado ? "já cobrado" : "a cobrar", t.motivoNome]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>

                  {aberto && (
                    <div className="mt-3 rounded-xl bg-slate-50 p-3">
                      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
                        <Detalhe rotulo="CNPJ / CPF" valor={t.cnpj || "não informado"} />
                        <Detalhe rotulo="Nota fiscal" valor={t.nf || "sem NF"} />
                        <Detalhe rotulo="Ordem de serviço" valor={t.os || "sem OS"} />
                        <Detalhe
                          rotulo={t.vendedores.length > 1 ? "Vendedores" : "Vendedor"}
                          valor={t.vendedor || "não localizado"}
                        />
                        <Detalhe rotulo="Emissão" valor={t.emissao ? dataLonga(t.emissao) : "não informada"} />
                        <Detalhe
                          rotulo="Vencimento"
                          valor={t.vencimento ? dataLonga(t.vencimento) : "não informado"}
                        />
                        {t.aVencer
                          ? <Detalhe rotulo="Prazo" valor={t.diasAte === 0 ? "Vence hoje" : `Vence em ${numero(t.diasAte)} ${t.diasAte === 1 ? "dia" : "dias"}`} />
                          : <Detalhe rotulo="Atraso" valor={`${numero(t.dias)} dias`} />}
                        <Detalhe rotulo="Classificação" valor={t.grupoNome} />
                      </dl>

                      <div className="sem-impressao mt-3 border-t pt-3" style={{ borderColor: "var(--hairline)" }}>
                        <label className="label mb-1 block" htmlFor={`m-${t.id}`}>
                          {t.aVencer ? "Motivo registrado" : "Por que está atrasado?"}
                        </label>
                        <select
                          id={`m-${t.id}`}
                          className="input w-auto"
                          value={t.motivoId || ""}
                          onChange={(e) => setOverrideRecebivel(t.id, { motivoId: e.target.value || null })}
                        >
                          <option value="">Sem motivo</option>
                          {(config.motivosAtraso || []).map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.nome}
                            </option>
                          ))}
                        </select>
                        <p className="mt-3 flex items-center gap-2 text-sm text-slate-700">
                          <Phone size={14} strokeWidth={2.2} className="text-brand" />
                          {t.proximaAcao}
                        </p>
                      </div>
                    </div>
                  )}
                </LinhaLista>
              );
            })}
          </div>
        ) : (
          <Empty>
            Nenhum título neste filtro.
            {temFiltro && (
              <button className="btn-ghost ml-2" onClick={limparTudo}>
                Limpar filtros
              </button>
            )}
          </Empty>
        )}
      </Card>
      </>}
      {aba === "analise" && (
      <>
      <AnaliseCarteira {...propsAnalise}/>
      <details className="ca2-adicional">
        <summary>Análise detalhada de títulos e ações <ChevronDown size={16}/></summary>
        <div className="space-y-4 mt-4">
      {/* Onde a divida esta: mesmo recorte da lista acima, visto por tres
          angulos. Clicar numa barra filtra a lista (ano/mes) ou busca o
          cliente, para o gestor ir do "onde" direto para o "quem". */}
      <Secao
          id="ondeDivida"
          titulo="Onde esta a divida"
          sub={`${numero(titulosFiltrados.length)} títulos no recorte atual - ${moedaCheia(
            somaFiltrada
          )}. Clique numa barra para filtrar.`}
          acao={
            <Segmented
              opcoes={[
                { valor: "ano", rotulo: "Por ano" },
                { valor: "mes", rotulo: "Por mês" },
                { valor: "cliente", rotulo: "Por cliente" },
              ]}
              valor={visao}
              onChange={setVisao}
            />
          }
          aberta={abertasAnaliseCA.ondeDivida}
          aoAlternar={alternarAnaliseCA}
        >
        {dividas[visao === "ano" ? "porAno" : visao === "mes" ? "porMes" : "porCliente"].length ? (
          <div className="space-y-4">
            {(() => {
              const lista =
                visao === "ano"
                  ? dividas.porAno
                  : visao === "mes"
                    ? dividas.porMes
                    : dividas.porCliente.slice(0, 12);
              const maior = Math.max(...lista.map((x) => x.valor), 1);
              const rotulo = (x) => (visao === "mes" ? rotuloMes(x.chave) : x.chave);
              return lista.map((x) => (
                <button
                  key={x.id||x.chave}
                  type="button"
                  className="block w-full text-left"
                  onClick={() => {
                    if(visao==='ano'){definirData(x.chave,'');irParaTitulos();}
                    else if(visao==='mes')aoMes(x.chave);
                    else mudarCliente(x.chave);
                  }}
                  title={
                    visao === "cliente"
                      ? `Buscar ${x.chave} na lista`
                      : `Filtrar a lista por ${rotulo(x)}`
                  }
                >
                  <BarRow
                    rotulo={rotulo(x)}
                    valorTexto={moedaCheia(x.valor)}
                    pct={Math.round((x.valor / maior) * 100)}
                    tom={x.dias >= 90 ? "bad" : x.dias >= 30 ? "warn" : "brand"}
                    sub={`${numero(x.qtd)} ${x.qtd === 1 ? "título" : "títulos"} - atraso até ${numero(x.dias)} dias`}
                  />
                </button>
              ));
            })()}
            {visao === "cliente" && dividas.porCliente.length > 12 && (
              <p className="text-xs text-slate-500">
                Mostrando os 12 maiores de {numero(dividas.porCliente.length)} clientes.
              </p>
            )}
          </div>
        ) : (
          <Empty>Nenhum título no recorte atual.</Empty>
        )}
      </Secao>

      {/* Ranking de quem mais deve: a fila de cobranca, na ordem. */}
      <Secao
          id="rankingDevedores"
          titulo="Ranking de devedores"
          sub="Quem mais deve no recorte atual, com o vendedor que atendeu."
          aberta={abertasAnaliseCA.rankingDevedores}
          aoAlternar={alternarAnaliseCA}
        >
        {dividas.porCliente.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse">
              <thead>
                <tr>
                  <th className="th text-left">#</th>
                  <th className="th text-left">Cliente</th>
                  <th className="th text-right">Devendo</th>
                  <th className="th text-right">Títulos</th>
                  <th className="th text-right">Maior atraso</th>
                  <th className="th text-left">Vendedor</th>
                </tr>
              </thead>
              <tbody>
                {dividas.porCliente.slice(0, 15).map((c, i) => {
                  const vends = c.vendedores;
                  return (
                    <tr
                      key={c.id}
                      className="cursor-pointer transition-colors hover:bg-slate-50"
                      onClick={() => {
                        mudarCliente(c.chave);
                      }}
                      title={`Ver os títulos de ${c.chave}`}
                    >
                      <td className="td tnum text-slate-400">{i + 1}</td>
                      <td className="td font-display font-medium text-slate-900">{c.chave}</td>
                      <td className="td text-right tnum font-semibold text-slate-900">
                        {moedaCheia(c.valor)}
                      </td>
                      <td className="td text-right tnum text-slate-600">{numero(c.qtd)}</td>
                      <td className="td text-right">
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 tnum text-sm font-semibold ${
                            c.dias >= 90
                              ? "bg-bad-50 text-bad-700"
                              : c.dias >= 30
                                ? "bg-warn-50 text-warn-700"
                                : "text-slate-600"
                          }`}
                        >
                          {numero(c.dias)} dias
                        </span>
                      </td>
                      <td className="td text-sm text-slate-600">
                        {vends.length ? vends.join(", ") : "não localizado"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {/* O CORTE FALA -- o quadro logo acima já falava, e este calava:
                66 dos 81 devedores sumiam sem uma palavra, na mesma tela. */}
            {dividas.porCliente.length > 15 && (
              <p className="mt-2 text-xs text-slate-400">
                Mostrando os 15 maiores de {numero(dividas.porCliente.length)} clientes.
              </p>
            )}
          </div>
        ) : (
          <Empty>Nenhum devedor no recorte atual.</Empty>
        )}
      </Secao>

      {/* Por que estao atrasados */}
      <Secao
          id="porQue"
          titulo="Por que estão atrasados"
          sub="Distribuição do valor por origem da causa — sobre TODA a dívida ativa, ignora os filtros da lista."
          aberta={abertasAnaliseCA.porQue}
          aoAlternar={alternarAnaliseCA}
        >
        {vm.porOrigem.some((o) => o.valor > 0) ? (
          <div className="space-y-4">
            {vm.porOrigem.map((o) => (
              <BarRow
                key={o.grupo}
                rotulo={o.nome}
                valorTexto={moedaCheia(o.valor)}
                pct={o.pct}
                tom={tomDoGrupo(o.grupo)}
                sub={`${o.pct}% do total`}
              />
            ))}
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="font-display text-sm font-semibold text-slate-900">
                {vm.resumoOrigem}
              </p>
            </div>
          </div>
        ) : (
          <Empty>Nada classificado por origem ainda.</Empty>
        )}
      </Secao>

      {/* Padroes por motivo */}
      <Secao
          id="porMotivo"
          titulo="Padrões por motivo"
          sub="O que mais trava o recebimento, por valor — sobre TODA a dívida ativa, ignora os filtros da lista."
          aberta={abertasAnaliseCA.porMotivo}
          aoAlternar={alternarAnaliseCA}
        >
        {vm.porMotivo.length ? (
          <div className="space-y-4">
            {vm.porMotivo.map((m) => (
              <BarRow
                key={m.motivoId || "sem"}
                rotulo={m.nome}
                valorTexto={moedaCheia(m.valor)}
                pct={k.totalAtrasado ? Math.round((m.valor / k.totalAtrasado) * 100) : 0}
                tom={tomDoGrupo(m.grupo)}
                sub={`${numero(m.qtd)} ${m.qtd === 1 ? "título" : "títulos"}`}
              />
            ))}
          </div>
        ) : (
          <Empty>Sem motivos registrados.</Empty>
        )}
      </Secao>

      {/* Idade dos atrasos: cada faixa e um filtro clicavel */}
      <Secao
          id="idade"
          titulo="Idade dos atrasos"
          sub="Quanto mais velho o atraso, mais difícil recuperar. Clique numa faixa para ver os títulos. Sobre TODA a dívida ativa, ignora os filtros da lista."
          aberta={abertasAnaliseCA.idade}
          aoAlternar={alternarAnaliseCA}
        >
        {vm.idade.some((f) => f.qtd > 0) ? (
          <div className="space-y-2">
            {vm.idade.map((f) => {
              const maxValor = Math.max(...vm.idade.map((x) => x.valor), 1);
                const sel=carteira.filtros.diasMin===String(f.de);
              return (
                <button
                  key={f.faixa}
                  disabled={f.qtd === 0}
                  onClick={() => {
                      aoFiltrar({diasMin:sel?'':String(f.de),diasMax:sel||!Number.isFinite(f.ate)?'':String(f.ate)},'lista');
                  }}
                  className={`w-full rounded-xl p-2 text-left transition-colors disabled:cursor-default disabled:opacity-60 ${
                    sel ? "bg-brand/5 ring-1 ring-brand/40" : f.qtd > 0 ? "hover:bg-slate-50" : ""
                  }`}
                >
                  <BarRow
                    rotulo={f.faixa}
                    valorTexto={moedaCheia(f.valor)}
                    pct={Math.round((f.valor / maxValor) * 100)}
                    tom={f.alto ? "bad" : "brand"}
                    sub={`${numero(f.qtd)} ${f.qtd === 1 ? "título" : "títulos"}`}
                  />
                </button>
              );
            })}
          </div>
        ) : (
          <Empty>Nenhum título atrasado.</Empty>
        )}
      </Secao>

      {/* Plano de acao -- era <section> cru (por isso escapou da conversao em
          lote dos Cards); a regra vale igual: quadro de analise recolhe. */}
      <Secao
        id="plano"
        titulo="Plano de ação"
        sub="Quatro frentes, cada uma com um próximo passo claro."
        aberta={abertasAnaliseCA.plano}
        aoAlternar={alternarAnaliseCA}
      >
        {/* ✓ VERDE SÓ VALE SE A FRENTE FOI MEDIDA. As quatro frentes olham o
            MOTIVO do atraso, e 116 dos 120 títulos de hoje estão sem motivo
            classificado: três delas apareciam com "Nada nesta frente" —
            "renegocie os crônicos: nada", "escale os sem resposta: nada" —
            quando na verdade ninguém classificou o suficiente para saber. */}
        {(() => {
          const semMotivo = vm.porMotivo?.find((m) => !m.motivoId)?.qtd || 0;
          const pct = vm.qtdAtivos ? Math.round((semMotivo / vm.qtdAtivos) * 100) : 0;
          return pct >= 25 ? (
            <div className="mb-4 rounded-lg bg-warn-50 px-3 py-2 text-xs text-warn-800">
              {pct}% dos títulos ({numero(semMotivo)} de {numero(vm.qtdAtivos)}) ainda estão sem motivo
              classificado — as frentes abaixo só enxergam quem tem motivo, então uma frente vazia aqui
              pode ser falta de classificação, não ausência de caso.
            </div>
          ) : null;
        })()}
        <div className="grid gap-4 sm:grid-cols-2">
          {vm.frentes.map((f) => {
            const vazia = f.soma === 0 && f.qtd === 0;
            const semMotivoQtd = vm.porMotivo?.find((m) => !m.motivoId)?.qtd || 0;
            return (
              <Card key={f.chave} className="flex flex-col">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    {f.titulo}
                  </h3>
                  <span className="chip shrink-0">{f.prazo}</span>
                </div>
                <p className="mt-1 text-sm text-slate-500">{f.descricao}</p>

                {vazia ? (
                  semMotivoQtd > 0 ? (
                    <div className="mt-4 flex items-start gap-2 text-sm text-slate-500">
                      <AlertTriangle size={18} strokeWidth={2.2} className="mt-0.5 shrink-0 text-warn-600" />
                      Nada classificado nesta frente — {numero(semMotivoQtd)} títulos ainda estão sem motivo.
                    </div>
                  ) : (
                    <div className="mt-4 flex items-center gap-2 text-sm text-ok-700">
                      <CheckCircle2 size={18} strokeWidth={2.2} />
                      Nada nesta frente.
                    </div>
                  )
                ) : (
                  <>
                    <div className="mt-4 flex items-end gap-2">
                      <span className="kpi-value text-2xl text-slate-900">{moedaCheia(f.soma)}</span>
                      <span className="mb-1 text-sm text-slate-500">
                        {numero(f.qtd)} {f.qtd === 1 ? "título" : "títulos"}
                      </span>
                    </div>
                    {f.clientes.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {f.clientes.slice(0, 6).map((c) => (
                          <button
                            key={c}
                            className="chip transition-colors hover:bg-slate-200"
                            onClick={() => {
                              mudarCliente(c);
                            }}
                            title="Ver os títulos deste cliente"
                          >
                            {c}
                          </button>
                        ))}
                        {f.clientes.length > 6 && (
                          <span className="chip">+{f.clientes.length - 6}</span>
                        )}
                      </div>
                    )}
                    <p
                      className="mt-3 border-t pt-3 text-sm text-slate-600"
                      style={{ borderColor: "var(--hairline)" }}
                    >
                      {f.nota}
                    </p>
                  </>
                )}
              </Card>
            );
          })}
        </div>
      </Secao>

      {/* Cobrar hoje */}
      <Secao
          id="cobrarHoje"
          titulo="Títulos para revisar hoje"
          sub={
            vm.cobrarHojeTotal > vm.cobrarHoje.length
              ? `Os ${vm.cobrarHoje.length} pendentes de maior valor, de ${numero(vm.cobrarHojeTotal)} na fila.`
              : "Os pendentes de maior valor, com a ação sugerida."
          }
          aberta={abertasAnaliseCA.cobrarHoje}
          aoAlternar={alternarAnaliseCA}
        >
        {vm.cobrarHoje.length ? (
          <ul className="divide-y" style={{ borderColor: "var(--hairline)" }}>
            {vm.cobrarHoje.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <button
                    className="font-display text-sm font-semibold text-slate-900 hover:text-brand"
                    onClick={() => {
                      setExpandido(c.id);mudarCliente(c.cliente);
                    }}
                    title="Ver este título na lista"
                  >
                    {c.cliente}
                  </button>
                  <p className="mt-0.5 flex items-center gap-1.5 text-sm text-slate-500">
                    <Phone size={14} strokeWidth={2.2} className="text-brand" />
                    {impedir?'Atualize os dados.':carteira.titulos.find(t=>t.id===c.id)?.silk?.acao||'Revisar histórico.'}
                  </p>
                </div>
                <div className="text-right">
                  <p className="tnum text-sm font-semibold text-slate-900">{moedaCheia(c.valor)}</p>
                  <p className="text-xs text-slate-500">{numero(c.dias)} dias</p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Nenhuma cobrança pendente. Tudo em dia.</Empty>
        )}
      </Secao>

      {/* Curva do DSO: so com historico REAL acumulado no cache (um ponto/dia). */}
      {vm.dsoHistorico.length >= 2 ? (
        <Secao
          id="dso"
          titulo="Curva do DSO"
            sub="Prazo medio de recebimento ao longo dos dias, contra a meta."
          aberta={abertasAnaliseCA.dso}
          aoAlternar={alternarAnaliseCA}
        >
          <Suspense fallback={<div style={{ height: 260 }} className="grid place-items-center text-sm text-slate-400">Carregando o gráfico…</div>}>
            <CurvaDso dados={vm.dsoHistorico} meta={k.dsoMeta} cor={MARCA} />
          </Suspense>
        </Secao>
      ) : (
        <Secao
          id="dso"
          titulo="Curva do DSO" sub="Prazo medio de recebimento ao longo do tempo."
          aberta={abertasAnaliseCA.dso}
          aoAlternar={alternarAnaliseCA}
        >
          <Empty>
            {temRecorte?'Retire os filtros para consultar o histórico geral de DSO.':'A curva exige pelo menos duas medições reais do histórico.'}
          </Empty>
        </Secao>
      )}
        </div>
      </details>
      </>
      )}
      </>}
    </div>
  </div>;
}
// Item do painel de detalhes da linha expandida.
function Detalhe({ rotulo, valor }) {
  return (
    <div className="min-w-0">
      <dt className="label mb-0.5">{rotulo}</dt>
      <dd className="truncate text-sm text-slate-800" title={valor}>
        {valor}
      </dd>
    </div>
  );
}
