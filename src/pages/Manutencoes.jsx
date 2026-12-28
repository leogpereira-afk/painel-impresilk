import {areaDoPainel} from '../lib/rolagem-painel.js';
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import { ArrowLeft, CalendarDays, ChartNoAxesCombined, ChevronRight, CircleCheck, Info, Plus, Search, ShoppingCart, X } from "lucide-react";
import { PessoasRHProvider, usePessoasRH, comNomeRH } from "../components/patrimonio/PessoasRH.jsx";
import { ProvedorFotosManutencao } from "../components/patrimonio/FotoManutencao.jsx";
import { AgendaManutencoes, FichaManutencao } from "../components/patrimonio/AgendaManutencoes.jsx";
import { CustosManutencoes } from "../components/patrimonio/CustosManutencoes.jsx";
import { FormManutencao } from "../components/patrimonio/FormManutencao.jsx";
import Silk from "../components/Silk.jsx";
import { CarregandoModulo, ErroModulo, AvisoAtualizacao } from "../components/ui.jsx";
import { useAbaNavegavel } from "../hooks/useAbaNavegavel.js";
import { podeAbrir } from "../lib/sessao.js";
import { listarAtivos } from "../services/ativos.js";
import { lerManutencoes, salvarManutencao, removerManutencao } from "../services/manutencoes.js";
import { getFluxoMensal } from "../services/mubi.js";
import { recortarManutencoes, ROTA_MANUTENCOES, caminhoCadastroPatrimonio, retornoDosServicos } from "../lib/calc/navegacao-patrimonio.js";
import { calcManutencoes, filtrarEquipamentos, FAMILIAS, rotuloMes } from "../lib/calc/manutencoes.js";
import { dataLonga, moedaCheia, ymdLocal } from "../lib/format.js";
import "../components/patrimonio/manutencoes.css";

export default function Manutencoes() {
  return <PessoasRHProvider><ManutencoesConteudo/></PessoasRHProvider>;
}

const familiaPermitida = tipo => Object.hasOwn(FAMILIAS, tipo) && (tipo !== "seguranca" || podeAbrir("seguranca"));

function ManutencoesConteudo() {
  const { pessoas } = usePessoasRH();
  const [parametros, setParametros] = useSearchParams();
  const itemSelecionado = parametros.get("item") || "";
  const novoTipo = parametros.get("novo");
  const origem = useLocation().state?.origemMaquinas;
  const [origemGuardada, guardarOrigem] = useState(origem);
  useEffect(() => {
    guardarOrigem(anterior => origem || (anterior?.focoId === itemSelecionado ? anterior : null));
  }, [origem, itemSelecionado]);

  const [itens, setItens] = useState(null);
  const [mapa, setMapa] = useState(null);
  const [erro, setErro] = useState(null);
  const [msg, setMsg] = useState(null);
  const [aba, setAba] = useAbaNavegavel("itens", ["itens", "historico"]);
  const [erp, setErp] = useState(null);
  const [periodo, setPeriodo] = useState("ano");
  const [hojeISO, setHojeISO] = useState(() => ymdLocal(new Date()));
  const familiaInicial = !itemSelecionado && familiaPermitida(parametros.get("familia")) ? parametros.get("familia") : "tudo";
  const [familia, setFamilia] = useState(familiaInicial);
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState("data");
  const [prazo, setPrazo] = useState("");
  const [pagina, setPagina] = useState(1);
  const [aberto, setAberto] = useState("");
  const [form, setForm] = useState(null);
  const [removendo, setRemovendo] = useState(false);
  const pedidoLeitura = useRef(0);
  const topo = useRef(null);
  const origemDetalhe = useRef(null);
  const custos = aba === "historico";
  const comFiltro = familia !== "tudo" || !!busca.trim();

  useEffect(() => {
    setAberto(""); setForm(null); setMsg(null);
    setFamilia(familiaInicial); setPrazo(""); setBusca(""); setPagina(1);
  }, [itemSelecionado, familiaInicial]);

  const carregar = useCallback(async () => {
    const pedido = ++pedidoLeitura.current;
    try {
      const [lista, registros] = await Promise.all([listarAtivos(), lerManutencoes({incluirAgendamentos:true})]);
      if (pedido !== pedidoLeitura.current) return;
      setItens(lista.filter(x => familiaPermitida(x.tipo)));
      setMapa(registros);
      setErro(null);
    } catch (e) {
      if (pedido === pedidoLeitura.current) setErro(e.message);
    }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  // A conferência do Mubisys é opcional e só faz sentido na visão geral.
  useEffect(() => {
    if (!custos || itemSelecionado || comFiltro || erp) return;
    let vivo = true;
    getFluxoMensal().then(r => { if (vivo) setErp(r); }).catch(() => {});
    return () => { vivo = false; };
  }, [custos, itemSelecionado, comFiltro, erp]);

  useEffect(() => {
    const atualizar = () => {
      if (document.visibilityState === "visible") setHojeISO(ymdLocal(new Date()));
    };
    document.addEventListener("visibilitychange", atualizar);
    window.addEventListener("focus", atualizar);
    const relogio = setInterval(atualizar, 60000);
    return () => {
      document.removeEventListener("visibilitychange", atualizar);
      window.removeEventListener("focus", atualizar);
      clearInterval(relogio);
    };
  }, []);

  const lancarSelecionado = parametros.get("lancar") === "1";
  useEffect(() => {
    if (!lancarSelecionado || !itemSelecionado || !itens) return;
    if (itens.some(i => i.id === itemSelecionado)) {
      setForm({id:crypto.randomUUID(), ativoId:itemSelecionado});
    }
    setParametros(p => {
      const n = new URLSearchParams(p);
      n.delete("lancar"); n.delete("categoria");
      return n;
    }, { replace:true });
  }, [lancarSelecionado, itemSelecionado, itens, setParametros]);

  const vm = useMemo(() => {
    const escopo = recortarManutencoes(itens || [], mapa || {}, itemSelecionado);
    const ativos = escopo.itens.map(i => ({
      ...comNomeRH(i, pessoas),
      especificacao:i.tipo === "veiculo" ? comNomeRH(i.especificacao || {}, pessoas, "motorista") : i.especificacao,
    }));
    return calcManutencoes(ativos, escopo.mapa, hojeISO);
  }, [itens, mapa, itemSelecionado, pessoas, hojeISO]);
  const filtrados = useMemo(() => filtrarEquipamentos(vm.lista, familia, busca), [vm.lista, familia, busca]);

  const direto = itemSelecionado && vm.lista[0];
  const detalhe = vm.lista.find(i => i.id === aberto) || (!custos && direto);
  function abrirFicha(id) {
    origemDetalhe.current = { botao:document.activeElement, y:areaDoPainel().scrollTop };
    setAberto(id);
    requestAnimationFrame(() => topo.current?.focus());
  }
  function fecharFicha() {
    setAberto(""); setMsg(null);
    const anterior = origemDetalhe.current;
    requestAnimationFrame(() => {
      if (anterior?.botao?.isConnected) anterior.botao.focus({preventScroll:true});
      else topo.current?.focus({preventScroll:true});
      areaDoPainel().scrollTo(0, anterior?.y || 0);
    });
  }
  function abrirForm(ativoId = "", agendar = false, registro = null) {
    setMsg(null);
    setForm({ id:registro?.id || crypto.randomUUID(), ativoId, agendar, registro });
  }
  async function salvar(id, dados) {
    const novo = await salvarManutencao(id, dados);
    if (!novo?.[id] || novo[id].ativoId !== dados.ativoId) throw new Error("A resposta não confirmou o registro. Atualize a página para conferir.");
    setMapa(novo);
    setForm(null);
    if (!detalhe) abrirFicha(dados.ativoId);
    const texto = dados.natureza === "agendamento"
      ? "Previsão para " + dataLonga(dados.proxima) + ". Nenhum gasto lançado."
      : form.registro ? "Serviço atualizado." : "Serviço lançado.";
    setMsg({texto});
  }
  async function apagar(l) {
    const previsao = l.natureza === "agendamento";
    const descricao = previsao ? "Cancelar a previsão de " + dataLonga(l.proxima)
      : "Apagar o serviço de " + (dataLonga(l.data) || "data não informada") + (l.valorInformado ? " · " + moedaCheia(l.valor) : "");
    if (!window.confirm(descricao + "?")) return;
    setRemovendo(true);
    try {
      await removerManutencao(l.id);
      setMapa(m => {
        const novo = {...m};
        delete novo[l.id];
        return novo;
      });
      setMsg({texto:previsao ? "Previsão cancelada." : "Serviço apagado."});
    } catch (e) {
      setMsg({texto:e.message, erro:true});
    } finally {
      setRemovendo(false);
    }
  }
  function limpar() {
    setBusca(""); setFamilia("tudo"); setPrazo(""); setPagina(1);
  }
  function trocarAba(nova, intervalo = "ano") {
    setAberto(""); setMsg(null); setPeriodo(intervalo); setAba(nova);
  }

  if (familiaPermitida(novoTipo) && podeAbrir("patrimonio")) return <Navigate replace to={caminhoCadastroPatrimonio({familia:novoTipo, novo:true})}/>;
  if (erro && itens === null) return <ErroModulo mensagem={erro} aoTentar={carregar}/>;
  if (!itens || !mapa) return <CarregandoModulo/>;
  const retorno = retornoDosServicos(direto, origemGuardada);
  const emFicha = !!aberto && !!detalhe;
  const podeLancar = !!vm.lista.length;

  return <ProvedorFotosManutencao itens={itens}>
    <div className="pat-manutencoes">
      <AvisoAtualizacao erro={erro} aoTentar={carregar}/>
      <div className="mv-box">
        <div className="mv-product">
          <header className="mv-top" ref={topo} tabIndex={-1}>
            <div className="mv-brand">
              <Silk portrait decorative/>
              <div><div className="mv-over">Impresilk <b>/</b> Patrimônio</div><h1>Manutenções</h1></div>
            </div>
            <div className="mv-now"><CalendarDays/>{dataLonga(hojeISO)}</div>
            {!emFicha && <button className="mv-new" disabled={!podeLancar} onClick={() => abrirForm(itemSelecionado)}><Plus/>Lançar serviço</button>}
          </header>
          {!emFicha && <nav className="mv-nav" aria-label="Manutenções">
            <button aria-current={!custos ? "page" : undefined} onClick={() => trocarAba("itens")}><CalendarDays/>Agenda</button>
            <button aria-current={custos ? "page" : undefined} onClick={() => trocarAba("historico")}><ChartNoAxesCombined/>Custos e histórico</button>
            {!custos && !itemSelecionado && <button className="mv-sum" onClick={() => { limpar(); trocarAba("historico","mes"); }}>
              {rotuloMes(hojeISO)} · Geral <strong>{moedaCheia(vm.kpis.gastoMes)}</strong><ChevronRight/>
            </button>}
          </nav>}
          <div className="mv-pad">
            {msg && <div role={msg.erro ? "alert" : "status"} className={"mv-notice " + (msg.erro ? "mv-bad" : "mv-later")}>
              {msg.erro ? <Info/> : <CircleCheck/>}<span className="mv-note">{msg.texto}</span>
              <button className="mv-link" onClick={() => setMsg(null)} aria-label="Fechar aviso"><X/></button>
            </div>}
            {emFicha && <button className="mv-link mv-back" onClick={fecharFicha}><ArrowLeft/>{custos ? "Voltar a custos" : "Voltar à agenda"}</button>}
            {!!itemSelecionado && !emFicha && <div className="mv-between">
              {podeAbrir("patrimonio") && <Link className="mv-link" {...retorno}><ArrowLeft/>{direto?.tipo === "maquina" ? "Voltar à lista de máquinas" : "Voltar aos bens"}</Link>}
              <Link className="mv-link" to={ROTA_MANUTENCOES}>Ver todas as manutenções<ChevronRight/></Link>
            </div>}
            {!!itemSelecionado && !direto && <div className="mv-notice mv-today" role="status"><Info/>Equipamento não encontrado. O histórico existente continua preservado.</div>}
            {detalhe && <FichaManutencao item={detalhe} aoForm={abrirForm} aoApagar={apagar} ocupado={removendo} contexto={!emFicha}/>}
            {!itemSelecionado && !emFicha && <>
              <div className="mv-filter">
                <label className="mv-find"><Search/><input type="search" value={busca}
                  aria-label="Buscar por nome, identificação, setor ou responsável" placeholder="Nome, identificação ou responsável"
                  onChange={e => { setBusca(e.target.value); setPagina(1); }}/></label>
                <select aria-label="Família de equipamentos" value={familia} onChange={e => { setFamilia(e.target.value); setPagina(1); }}>
                  <option value="tudo">Todas as famílias</option>
                  {Object.entries(FAMILIAS).filter(([id]) => familiaPermitida(id)).map(([id, meta]) =>
                    <option key={id} value={id}>{meta.rotulo}</option>)}
                </select>
                {!custos && <select className="mv-order" aria-label="Ordenar itens" value={ordem} onChange={e => { setOrdem(e.target.value); setPagina(1); }}>
                  <option value="data">Por vencimento</option><option value="custo">Maior custo · 12 m</option><option value="nome">Nome do item</option>
                </select>}
              </div>
              {comFiltro && <div className="mv-between">
                <span className="mv-sub">{filtrados.length} {filtrados.length === 1 ? "item" : "itens"} · {FAMILIAS[familia]?.rotulo || "Todas as famílias"}</span>
                <button className="mv-link" onClick={limpar}>Limpar filtros</button>
              </div>}
              {!custos && (vm.lista.length ? <AgendaManutencoes itens={filtrados} prazo={prazo} ordem={ordem} pagina={pagina}
                aoPrazo={p => { setPrazo(p); setPagina(1); }} aoPagina={setPagina} aoLimpar={limpar} aoAbrir={abrirFicha} aoForm={abrirForm}/>
                : <p className="mv-notice mv-today">Cadastre primeiro um equipamento em Bens e cadastros.</p>)}
            </>}
            {custos && <div hidden={emFicha}>
              {direto && <p className="mv-sub">{direto.nome} · Somente este equipamento</p>}
              <CustosManutencoes key={itemSelecionado + periodo} vm={vm} hojeISO={hojeISO} itens={itens} erp={erp}
                itemSelecionado={itemSelecionado} itensFiltrados={comFiltro ? filtrados : null} periodoInicial={periodo}
                aoVerItem={abrirFicha} aoLancar={() => abrirForm(itemSelecionado)}/>
            </div>}
            {!custos && !detalhe && !comFiltro && vm.orfaos.length > 0 &&
              <p className="mv-sub">Os totais incluem os serviços de itens retirados. Confira em Custos e histórico.</p>}
          </div>
          <footer className="mv-end"><span>Vincule a compra pelo número do pedido ou da nota fiscal.</span>
            <a className="mv-link" href="https://impresilk.com.br/compras" target="_blank" rel="noopener noreferrer"><ShoppingCart/>Abrir o Compras</a>
          </footer>
        </div>
      </div>
      {form && <FormManutencao key={form.id} inicial={form} itens={vm.lista} hoje={hojeISO} aoSalvar={salvar} aoFechar={() => setForm(null)}/>}
    </div>
  </ProvedorFotosManutencao>;
}
