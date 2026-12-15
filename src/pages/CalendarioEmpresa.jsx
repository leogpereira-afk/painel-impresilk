import useMesCalendario from '../lib/useMesCalendario.js';
// Consulta a base do RH: eventos, aniversários e tempo de empresa.
// Edição dos registros permanece na origem.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw, Eye, CalendarDays } from "lucide-react";
import {
  PageTitle, Card, Empty, CarregandoModulo, ErroModulo, AvisoAtualizacao,
} from "../components/ui.jsx";
import { lerAgendaLicitacoes,lerAgendaCampanhas,lerEmpresa,lerAgendaPatrimonio,lerAgendaDocumentos,lerAgendaComercial } from "../services/agenda.js";
import { combinarEventosCalendario, destinoEventoCalendario as destinoDocumento } from '../../supabase/functions/_shared/documentos-agenda.mjs';
import {lerAgendaProcessos} from '../services/processos.js';
import {lerAgendaReunioes} from '../services/reunioes.js';
import {podeAbrir} from '../lib/sessao.js';
import {Link, useSearchParams} from 'react-router-dom';
import PlanejamentoAnual from '../components/planejamento/PlanejamentoAnual.jsx';
import {lerAgendaPlanejamento} from '../services/planejamento.js';

const DOW = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

const ymd = (ano, mes, dia) =>
  `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
/* Mes de abertura pelo calendario de SAO PAULO, nao pelo fuso do aparelho --
   a porta responde `hoje` em Sao Paulo, e as duas datas se encontram na
   marcacao da celula de hoje. Ver Agenda.jsx. */
const hojeLocalSP = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date());
const mesAtual = () => hojeLocalSP().slice(0, 7);
const destinoEvento=(evento,mes)=>evento.origem==='planejamento'?`${evento.href}&mes=${mes}`:['comercial','campanhas','licitacoes'].includes(evento.origem)?evento.href:destinoDocumento(evento,mes);
function mesVizinho(mes, passo) {
  const d = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) + passo - 1, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
/* Data que casa o formato mas nao existe (29/02 em ano comum) vira Invalid
   Date, e DOW[NaN] sairia como "undefined 29/02" na tela. Devolve so o dia. */
const porExtenso = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const d = new Date(iso + "T12:00:00Z");
  const curto = `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  return Number.isFinite(+d) ? `${DOW[d.getUTCDay()]} ${curto}` : curto;
};

export default function CalendarioEmpresa({sessao}) {
  const [parametros,setParametros]=useSearchParams();
  const planejamentoAberto=parametros.get('planejamento')==='1';
  const abrirPlanejamento=()=>setParametros(p=>{const novo=new URLSearchParams(p);novo.set('planejamento','1');novo.set('ano',p.get('ano')||'2027');return novo;});
  const fecharPlanejamento=()=>setParametros(p=>{const novo=new URLSearchParams(p);novo.delete('planejamento');novo.delete('acao');return novo;});
  const [mes, setMes] = useMesCalendario(mesAtual);
  const [foco, setFoco] = useState("");
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState(null);
  const [atualizando, setAtualizando] = useState(false);
  const [encontros,setEncontros]=useState([]),[erroReunioes,setErroReunioes]=useState('');
  const [processos,setProcessos]=useState([]),[erroProcessos,setErroProcessos]=useState('');
  const [patrimonio,setPatrimonio]=useState({chave:'',eventos:[]}),[erroPatrimonio,setErroPatrimonio]=useState('');
  const [documentos,setDocumentos]=useState({chave:'',eventos:[]}),[erroDocumentos,setErroDocumentos]=useState('');
  const [comercial,setComercial]=useState({chave:'',eventos:[]}),[erroComercial,setErroComercial]=useState('');
  const [campanhas,setCampanhas]=useState({chave:'',eventos:[]}),[erroCampanhas,setErroCampanhas]=useState({chave:'',mensagem:''});
  const [licitacoes,setLicitacoes]=useState({chave:'',eventos:[]}),[erroLicitacoes,setErroLicitacoes]=useState('');
  const [planejamento,setPlanejamento]=useState({chave:'',eventos:[]}),[erroPlanejamento,setErroPlanejamento]=useState('');
  const temLicitacoes=podeAbrir('licitacoes',sessao);
  const temCampanhas=podeAbrir('campanhas',sessao);
  const temComercial=podeAbrir('orcamentos',sessao);
  const temDocumentos=podeAbrir('documentos',sessao);
  const chaveDocumentos=JSON.stringify([sessao?.usuario,sessao?.master,sessao?.permissoes||[]]);
  const chaveComercial=JSON.stringify([chaveDocumentos,sessao?.vendedorId,mes]);
  const temLeituraCampanhas=temCampanhas&&campanhas.chave===chaveComercial;
  const erroCampanhasAtual=temCampanhas&&erroCampanhas.chave===chaveComercial?erroCampanhas.mensagem:'';
  const temPatrimonio=podeAbrir('patrimonio',sessao)||podeAbrir('inventario-valores',sessao);
  const temProcessos=podeAbrir('demandas',sessao);
  const temReunioes=podeAbrir('reunioes',sessao);
  const pedido = useRef(0);

  const recarregar = useCallback(async () => {
    const meu = ++pedido.current;
    setAtualizando(true);
    setDados(null);
    setErro(null);
    try {
      // Iniciar em paralelo, mas liberar a grade assim que o RH responder.
      const base = lerEmpresa(mes);
      const complementos = Promise.allSettled([
        temReunioes ? lerAgendaReunioes(mes) : [],
        temProcessos ? lerAgendaProcessos(mes) : [],
        temPatrimonio ? lerAgendaPatrimonio(mes) : [],
        temDocumentos ? lerAgendaDocumentos(mes) : [],
        temComercial ? lerAgendaComercial(mes) : {eventos:[]},
        temCampanhas ? lerAgendaCampanhas(mes) : [],
        temLicitacoes ? lerAgendaLicitacoes(mes) : [],
        lerAgendaPlanejamento(mes),
      ]);
      const empresa = await base;
      if (meu !== pedido.current) return;
      setDados({...empresa,chave:chaveComercial});
      const [reunioes,trabalhos,bens,prazos,atividades,planos,editais,anuais] = await complementos;
      if (meu !== pedido.current) return;
      setPlanejamento({chave:chaveComercial,eventos:anuais.status==='fulfilled'?anuais.value:[]});
      setErroPlanejamento(anuais.status==='rejected'?'Não foi possível conferir as ações do planejamento anual. Atualize para tentar novamente.':'');
      setLicitacoes({chave:chaveComercial,eventos:editais.status==='fulfilled'?editais.value:[]});
      setErroLicitacoes(editais.status==='rejected'?'Não foi possível carregar os acompanhamentos de licitações. Atualize para tentar novamente.':'');
      if(planos.status==='fulfilled')setCampanhas({chave:chaveComercial,eventos:planos.value});
      else setCampanhas(anterior=>[401,403].includes(planos.reason?.status)||anterior.chave!==chaveComercial?{chave:'',eventos:[]}:anterior);
      setErroCampanhas({chave:chaveComercial,mensagem:planos.status==='rejected'?'Não foi possível carregar as ações de Campanhas. Atualize para tentar novamente.':''});
      if(atividades.status==='fulfilled')setComercial({chave:chaveComercial,eventos:atividades.value.eventos});
      else if ([401,403].includes(atividades.reason?.status)) setComercial({chave:'',eventos:[]});
      setErroComercial(atividades.status==='rejected'?'Não foi possível atualizar as atividades comerciais. Atualize para tentar novamente.':'');
      setProcessos(trabalhos.status==='fulfilled'?trabalhos.value:[]);
      setErroProcessos(trabalhos.status==='rejected'?'Não foi possível carregar demandas e consultorias. Atualize para tentar novamente.':'');
      setPatrimonio({chave:chaveDocumentos,eventos:bens.status==='fulfilled'?bens.value:[]});
      setErroPatrimonio(bens.status==='rejected'?'Não foi possível carregar os prazos de prevenção contra incêndio. Atualize para tentar novamente.':'');
      setEncontros(reunioes.status==='fulfilled'?reunioes.value:[]);
      setErroReunioes(reunioes.status==='rejected'?'Não foi possível carregar as reuniões. Atualize para tentar novamente.':'');
      setDocumentos({chave:chaveDocumentos,eventos:prazos.status==='fulfilled'?prazos.value:[]});
      setErroDocumentos(prazos.status==='rejected'?'Não foi possível carregar os vencimentos de documentos, seguros e garantias. Atualize para tentar novamente.':'');
    } catch (e) {
      if (meu === pedido.current) setErro({chave:chaveComercial,mensagem:e?.message || "Não foi possível ler o calendário."});
    } finally {
      if (meu === pedido.current) setAtualizando(false);
    }
  }, [mes,temReunioes,temProcessos,temPatrimonio,temDocumentos,chaveDocumentos,temComercial,chaveComercial,temCampanhas,temLicitacoes]);

  useEffect(() => {
    if (planejamentoAberto) {
      setDados(null);
      setErro(null);
      return;
    }
    const contador = pedido;
    void recarregar();
    window.addEventListener('reunioes-atualizadas',recarregar);
    window.addEventListener('licitacoes-atualizadas',recarregar);
    window.addEventListener('planejamento-atualizado',recarregar);
    return () => { contador.current++; window.removeEventListener('reunioes-atualizadas',recarregar);window.removeEventListener('licitacoes-atualizadas',recarregar);window.removeEventListener('planejamento-atualizado',recarregar); };
  }, [recarregar, planejamentoAberto]);

  const baseAtual = dados?.chave === chaveComercial ? dados : null;
  const hoje = baseAtual?.hoje || "";
  const eventos = useMemo(() => {
    if (!baseAtual) return [];
    // Enquanto o lote atual não chega, as demais agendas ainda pertencem
    // à leitura anterior, possivelmente de outro mês ou outro usuário.
    if (atualizando) return combinarEventosCalendario([baseAtual.eventos], mes);
    return combinarEventosCalendario([
      baseAtual.eventos,
      temReunioes ? encontros : [],
      temProcessos ? processos : [],
      temPatrimonio && patrimonio.chave === chaveDocumentos ? patrimonio.eventos : [],
      temDocumentos && documentos.chave === chaveDocumentos ? documentos.eventos : [],
      temComercial && comercial.chave === chaveComercial ? comercial.eventos : [],
      temLeituraCampanhas ? campanhas.eventos : [],
      temLicitacoes && licitacoes.chave === chaveComercial ? licitacoes.eventos : [],
      planejamento.chave === chaveComercial ? planejamento.eventos : [],
    ], mes);
  }, [baseAtual,atualizando,encontros,temReunioes,mes,processos,temProcessos,temPatrimonio,patrimonio,temDocumentos,documentos,chaveDocumentos,temComercial,comercial,chaveComercial,temLeituraCampanhas,campanhas,temLicitacoes,licitacoes,planejamento]);

  /* A legenda É o filtro, como no RH: clicar num tipo mostra só ele. Os tipos
     saem do que veio no mês, não de uma lista fixa -- a empresa cria tipo novo
     no RH, e um tipo que o Painel não conhecesse apareceria sem entrada na
     legenda e sem como filtrar. */
  const tipos = useMemo(() => {
    const m = new Map();
    for (const e of eventos) if (!m.has(e.tipo)) m.set(e.tipo, e.cor);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  }, [eventos]);

  const visiveis = useMemo(() => (foco ? eventos.filter((e) => e.tipo === foco) : eventos), [eventos, foco]);

  const porDia = useMemo(() => {
    const m = new Map();
    for (const e of visiveis.filter(e=>e.periodo!=='mes')) m.set(e.data, [...(m.get(e.data) || []), e]);
    return m;
  }, [visiveis]);

  const celulas = useMemo(() => {
    const ano = Number(mes.slice(0, 4)), m = Number(mes.slice(5, 7));
    const primeiro = new Date(Date.UTC(ano, m - 1, 1)).getUTCDay();
    const noMes = new Date(Date.UTC(ano, m, 0)).getUTCDate();
    const total = Math.ceil((primeiro + noMes) / 7) * 7;
    return Array.from({ length: total }, (_, i) => {
      const n = i - primeiro + 1;
      return n >= 1 && n <= noMes ? ymd(ano, m, n) : "";
    });
  }, [mes]);

  if (planejamentoAberto) return <PlanejamentoAnual sessao={sessao} onFechar={fecharPlanejamento}/>;
  if (erro?.chave === chaveComercial) return <ErroModulo mensagem={erro.mensagem} aoTentar={recarregar} />;
  if (!baseAtual) return <CarregandoModulo />;
  const agendaIncompleta = erroReunioes || erroProcessos || erroPatrimonio || erroDocumentos || erroComercial || erroLicitacoes || erroCampanhasAtual || erroPlanejamento;

  return (
    <div className="space-y-6">
      {atualizando ? (
        <p role="status" className="text-sm text-slate-600">Calendário do RH disponível. Conferindo as agendas complementares…</p>
      ) : <>
        <AvisoAtualizacao erro={erroReunioes} leituraAnterior={false} aoTentar={recarregar} />
        <AvisoAtualizacao erro={erroProcessos} leituraAnterior={false} aoTentar={recarregar} />
        <AvisoAtualizacao erro={erroPatrimonio} leituraAnterior={false} aoTentar={recarregar} />
        <AvisoAtualizacao erro={erroDocumentos} leituraAnterior={false} aoTentar={recarregar} />
        <AvisoAtualizacao erro={erroCampanhasAtual&&`${erroCampanhasAtual}${temLeituraCampanhas?'':' Não há leitura válida de Campanhas disponível para este mês.'}`} leituraAnterior={temLeituraCampanhas} aoTentar={recarregar} />
        <AvisoAtualizacao erro={erroComercial} leituraAnterior={comercial.chave===chaveComercial} aoTentar={recarregar} />
        <AvisoAtualizacao erro={erroLicitacoes} leituraAnterior={false} aoTentar={recarregar} />
        <AvisoAtualizacao erro={erroPlanejamento} leituraAnterior={false} aoTentar={recarregar} />
      </>}
      <PageTitle
        titulo="Calendário da empresa"
        descricao="Eventos, reuniões, atividades comerciais e vencimentos em um só calendário."
        acao={
          <div className="flex flex-wrap gap-2"><button type="button" className="btn-primary" onClick={abrirPlanejamento}><CalendarDays size={16}/>Planejamento anual</button><button type="button" className="btn-outline" disabled={atualizando} onClick={recarregar}>
            <RefreshCw size={16} className={atualizando ? "animate-spin" : ""} />
            {atualizando ? "Atualizando…" : "Atualizar"}
          </button></div>
        }
      />

      <details className="page-help text-sm text-slate-600">
        <summary className="cursor-pointer"><Eye size={14} className="inline mr-2" />Dados do RH · como funciona</summary>
        <p className="mt-2">Aniversários e eventos vêm do RH. Encontros salvos em Reuniões aparecem automaticamente para quem tem acesso ao módulo; cancelamentos saem desta agenda. Abra o encontro para conferir os participantes e a ata. Atividades comerciais seguem a sua carteira e abrem a ação original para registrar contato, concluir ou reagendar. Prazos de demandas, consultorias, patrimônio, documentos, seguros e garantias seguem as permissões da origem e são atualizados pela própria ficha. Documentos sem vencimento ou encerrados não geram eventos. Abra o prazo para conferir ou renovar o cadastro.</p>
      </details>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-ghost" aria-label="Mês anterior" onClick={() => setMes((m) => mesVizinho(m, -1))}>
            <ChevronLeft size={18} />
          </button>
          <strong className="font-display text-lg">{MESES[Number(mes.slice(5, 7)) - 1]} de {mes.slice(0, 4)}</strong>
          <button type="button" className="btn-ghost" aria-label="Próximo mês" onClick={() => setMes((m) => mesVizinho(m, 1))}>
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            className="input w-40"
            aria-label="Mês"
            value={mes}
            onChange={(e) => { if (/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value)) setMes(e.target.value); }}
          />
          <button type="button" className="btn-outline" onClick={() => setMes(mesAtual())}>Hoje</button>
        </div>
      </div>

      {(tipos.length > 0 || foco) && (
        <div className="flex flex-wrap items-center gap-2">
          {tipos.map(([tipo, cor]) => (
            <button
              key={tipo}
              type="button"
              aria-pressed={foco === tipo}
              onClick={() => setFoco((f) => (f === tipo ? "" : tipo))}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-display text-xs font-medium transition ${foco === tipo ? "border-brand-500 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}
            >
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: cor }} />
              {tipo}
            </button>
          ))}
          {/* O botao acompanha o FOCO, nao a legenda: num mes sem nenhum evento a
              legenda fica vazia, e se ele sumisse junto nao haveria como desligar
              um filtro ligado noutro mes -- a grade ficaria vazia sem saida. */}
          {foco && <button type="button" className="btn-ghost text-sm" onClick={() => setFoco("")}>Ver todos</button>}
        </div>
      )}

      {visiveis.some(e=>e.periodo==='mes')&&<Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Durante este mês</p><div className="flex flex-wrap gap-2">{visiveis.filter(e=>e.periodo==='mes').map(e=><Link key={e.id} to={destinoEvento(e,mes)} className="inline-flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-700"><CalendarDays size={15}/>{e.titulo}<span className="text-xs">Mês inteiro</span></Link>)}</div></Card>}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card className="overflow-hidden p-0">
          <div className="grid grid-cols-7 border-b border-[var(--hairline,#eceaf3)] text-center text-xs font-semibold uppercase tracking-wide text-slate-400">
            {DOW.map((d) => <div key={d} className="py-2">{d}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {celulas.map((iso, i) => {
              if (!iso) return <div key={`v${i}`} className="min-h-[5.5rem] border-b border-r border-[var(--hairline,#eceaf3)] bg-slate-50/60" />;
              const lista = porDia.get(iso) || [];
              return (
                <div key={iso} className="min-h-[5.5rem] min-w-0 overflow-hidden border-b border-r border-[var(--hairline,#eceaf3)] p-1.5 align-top">
                  <span className={`text-xs font-semibold tabular-nums ${iso === hoje ? "rounded bg-brand-600 px-1.5 py-0.5 text-white" : "text-slate-500"}`}>
                    {Number(iso.slice(8, 10))}
                  </span>
                  <span className="mt-1 flex flex-col gap-1">
                    {lista.slice(0, 3).map((e) => (
                      <span key={e.id} title={`${e.tipo}: ${e.titulo}`} className="flex items-center gap-1 truncate text-[11px] text-slate-600">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: e.cor }} />
                        {destinoEvento(e,mes)?<Link className="truncate underline" to={destinoEvento(e,mes)}>{e.titulo}</Link>:<span className="truncate">{e.titulo}</span>}
                      </span>
                    ))}
                    {lista.length > 3 && <span className="text-[11px] text-slate-400">+{lista.length - 3} mais</span>}
                  </span>
                </div>
              );
            })}
          </div>
        </Card>

        <Card>
          <h3 className="font-display text-lg font-semibold text-slate-900">
            Agenda de {MESES[Number(mes.slice(5, 7)) - 1]}
          </h3>
          {!atualizando && !agendaIncompleta && <p className="mt-0.5 text-sm text-slate-500">
            {visiveis.length} {visiveis.length === 1 ? "evento" : "eventos"}{foco ? ` · só "${foco}"` : ""}
          </p>}
          {visiveis.length === 0 ? (!atualizando && (
            <Empty className="mt-4">
              {erroCampanhasAtual&&!temLeituraCampanhas&&(!foco||foco==='Campanha')
                ? "As ações de Campanhas ainda não puderam ser conferidas. Atualize para consultar este mês."
                : erroPlanejamento&&(!foco||foco==='Planejamento')
                  ? 'As ações do planejamento anual ainda não puderam ser conferidas. Atualize para consultar este mês.'
                : agendaIncompleta
                  ? 'A consulta do mês está incompleta. Atualize para conferir as agendas pendentes.'
                : foco
                  ? `Nenhum evento do tipo "${foco}" neste mês.`
                  : "Nenhum evento ou reunião lançado neste mês."}
            </Empty>
          )) : (
            <ul className="mt-3">
              {visiveis.map((e) => (
                <li key={e.id} className="flex items-start gap-3 border-t border-[var(--fio-lista,#f0f0f5)] py-2.5 first:border-0 first:pt-0">
                  <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg text-xs font-semibold tabular-nums text-white" style={{ backgroundColor: e.cor }}>
                    {e.periodo==='mes'?<CalendarDays size={17}/>:e.data.slice(8, 10)}
                  </span>
                  <div className="min-w-0">
                    <p className="font-medium text-slate-800">{destinoEvento(e,mes)?<Link className="underline" to={destinoEvento(e,mes)}>{e.titulo}</Link>:e.titulo}</p>
                    <p className="text-sm text-slate-500">
                      {e.periodo==='mes'?'Mês inteiro':porExtenso(e.data)}{e.origem==='planejamento'&&e.periodo!=='mes'&&e.dataFim>e.data?` a ${porExtenso(e.dataFim)}`:''} · {e.tipo}
                      {e.hora ? ` · ${e.hora}` : ""}
                      {e.recorrenteAnual ? " · todo ano" : ""}
                      {e.recorrente ? " · encontro de série recorrente" : ""}
                    </p>
                    {e.descricao && <p className="mt-0.5 text-sm text-slate-500">{e.descricao}</p>}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 flex items-center gap-1.5 text-xs text-slate-400">
            <CalendarDays size={13} aria-hidden="true" />
            Fonte: RH, Reuniões, Comercial, Campanhas, Planejamento anual, Demandas, Consultorias, Patrimônio, Documentos e Licitações · cada registro é atualizado na sua origem.
          </p>
        </Card>
      </div>
    </div>
  );
}
