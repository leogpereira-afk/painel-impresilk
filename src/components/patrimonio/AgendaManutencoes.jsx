import { Link } from "react-router-dom";
import {
  CalendarCheck, CalendarClock, CalendarPlus, CalendarX2, ChevronLeft, ChevronRight,
  History, Info, Pencil, Plus, Trash2, X,
} from "lucide-react";
import { dataLonga, moedaCheia, numero } from "../../lib/format.js";
import { FAMILIAS, selecionarPrazos, TIPOS_SERVICO, unidadeDe } from "../../lib/calc/manutencoes.js";
import { caminhoCadastroPatrimonio } from "../../lib/calc/navegacao-patrimonio.js";
import { podeAbrir } from "../../lib/sessao.js";
import { FotoManutencao } from "./FotoManutencao.jsx";

const PRAZOS = {
  vencida: { nome:"Em atraso", cor:"bad", icone:CalendarX2 },
  hoje: { nome:"Hoje", cor:"today", icone:CalendarCheck },
  perto: { nome:"Próximos 30 dias", cor:"soon", icone:CalendarClock },
  sem: { nome:"Sem previsão", cor:"none", icone:CalendarPlus },
  ok: { nome:"Após 30 dias", cor:"later" },
};
const POR_PAGINA = 4;

function Identidade({ item }) {
  const e = item.especificacao || {};
  const ref = [item.identificacao || e.placa || e.numeroSerie || item.categoria || FAMILIAS[item.tipo]?.singular,
    e.setor || e.local || item.setor || item.responsavel].filter(Boolean);
  return <>
    <FotoManutencao item={item}/>
    <span><strong>{item.nome}</strong><span className="mv-sub">{ref.join(" · ")}</span></span>
  </>;
}

function Previsao({ item }) {
  return <div className="mv-due">
    <span className={"mv-tag mv-" + PRAZOS[item.sit.nivel].cor}>{item.sit.rotulo}</span>
    {item.proxima && <span className="mv-sub">{dataLonga(item.proxima)}</span>}
  </div>;
}

function LinhaAgenda({ item, aoAbrir, aoForm }) {
  const { ultima } = item;
  return <div className="mv-table" role="listitem">
    <button className="mv-person" onClick={() => aoAbrir(item.id)} aria-label={"Abrir ficha de " + item.nome}>
      <Identidade item={item}/>
    </button>
    <Previsao item={item}/>
    <div className="mv-last">
      <span className="mv-extra">Último serviço</span>
      {ultima ? <><strong>{TIPOS_SERVICO[ultima.tipo]?.rotulo || "Serviço"}</strong>
        <span className="mv-sub">{dataLonga(ultima.data) || "Sem data"}</span></>
        : <span className="mv-sub">Sem serviço lançado</span>}
    </div>
    <div className="mv-money"><span className="mv-extra">Custo em 12 meses</span>
      {item.temCustoDoze ? moedaCheia(item.doze) : "—"}</div>
    <div className="mv-ops">
      <button className="mv-link" aria-label={"Histórico de " + item.nome} onClick={() => aoAbrir(item.id)}><History/>Histórico</button>
      <button className="mv-outline" aria-label={(item.proxima ? "Lançar serviço para " : "Agendar para ") + item.nome}
        onClick={() => aoForm(item.id, !item.proxima)}>{item.proxima ? "Lançar" : "Agendar"}</button>
    </div>
  </div>;
}

export function AgendaManutencoes({ itens, prazo, aoPrazo, ordem, pagina, aoPagina, aoLimpar, aoAbrir, aoForm }) {
  const lista = selecionarPrazos(itens, prazo, ordem);
  const contagem = {};
  for (const item of itens) contagem[item.sit.nivel] = (contagem[item.sit.nivel] || 0) + 1;
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const atual = Math.min(paginas, pagina);
  const inicio = (atual - 1) * POR_PAGINA;
  const exibidos = lista.slice(inicio, inicio + POR_PAGINA);
  const semDatas = itens.length > 0 && contagem.sem === itens.length;
  return <div className="mv-gap">
    <div className="mv-stats">
      {Object.entries(PRAZOS).filter(([,meta]) => meta.icone).map(([nivel, { nome, cor, icone: Icone }]) =>
        <button key={nivel} className={"mv-kpi mv-" + cor} aria-pressed={prazo === nivel}
          onClick={() => aoPrazo(prazo === nivel ? "" : nivel)}>
          <span className="mv-disc"><Icone/></span>
          <span><small>{nome}</small><strong>{contagem[nivel] || 0}</strong></span>
        </button>)}
    </div>
    {semDatas && !prazo && <p className="mv-notice mv-today"><Info/>Nenhuma data prevista. Use Agendar para criar a primeira previsão de um item.</p>}
    <section className="mv-panel">
      <div className="mv-head">
        <div className="mv-flex"><h2>{PRAZOS[prazo]?.nome || "Todos os itens"}</h2>
          <span className="mv-count" aria-live="polite">{lista.length}{prazo && " de " + itens.length}</span>
        </div>
        {prazo ? <button className="mv-link" onClick={() => aoPrazo("")}><X/>Todos os prazos</button>
          : !!contagem.ok && <button className="mv-link" onClick={() => aoPrazo("ok")}>{contagem.ok} após 30 dias<ChevronRight/></button>}
      </div>
      {!lista.length ? <div className="mv-empty">
        <h3>Nenhum item nesta seleção</h3>
        <p>{!itens.length ? "Confira o nome ou a família." : semDatas ? "Os itens encontrados ainda não têm uma próxima data." : "Experimente outro prazo."}</p>
        <button className="mv-link" onClick={itens.length ? () => aoPrazo("") : aoLimpar}>{itens.length ? "Ver todos os prazos" : "Limpar filtros"}</button>
      </div> : <>
        <div className="mv-table mv-label" aria-hidden="true">
          <span>Equipamento</span><span>Próxima data</span><span className="mv-last">Último serviço</span>
          <span className="mv-money">12 meses</span><span>Ações</span>
        </div>
        <div role="list">{exibidos.map(item =>
          <LinhaAgenda key={item.id} item={item} aoAbrir={aoAbrir} aoForm={aoForm}/>)}</div>
        {paginas > 1 && <div className="mv-foot">
          <span aria-live="polite">{inicio + 1}–{inicio + exibidos.length} de {lista.length} itens</span>
          <div className="mv-flex">
            <button className="mv-outline" aria-label="Página anterior" disabled={atual === 1} onClick={() => aoPagina(atual - 1)}><ChevronLeft/></button>
            <span>{atual} / {paginas}</span>
            <button className="mv-outline" aria-label="Próxima página" disabled={atual === paginas} onClick={() => aoPagina(atual + 1)}><ChevronRight/></button>
          </div>
        </div>}
      </>}
    </section>
  </div>;
}

export function FichaManutencao({ item, aoForm, aoApagar, ocupado, contexto }) {
  return <>
    <section className="mv-panel mv-in mv-detail">
      <div className="mv-between">
        <div className="mv-person"><Identidade item={item}/></div>
        <div className="mv-ops">
          {podeAbrir("patrimonio") && <Link className="mv-link" to={caminhoCadastroPatrimonio({item:item.id,familia:item.tipo,categoria:item.categoria})}><Pencil/>Editar cadastro</Link>}
          {!item.proxima && <button className="mv-outline" onClick={() => aoForm(item.id, true)}><CalendarPlus/>Agendar</button>}
          {!contexto && <button className="mv-action" onClick={() => aoForm(item.id)}><Plus/>Lançar serviço</button>}
        </div>
      </div>
      <div className="mv-between">
        <div><p className="mv-sub">Próxima data</p><Previsao item={item}/></div>
        <div><p className="mv-sub">Responsável</p><strong>{item.responsavel || "Não informado"}</strong></div>
        <div><p className="mv-sub">Custo em 12 meses</p><strong>{item.temCustoDoze ? moedaCheia(item.doze) : "—"}</strong></div>
      </div>
      {item.agendamentos.map(a => <div className="mv-between" key={a.id}>
        <span className="mv-sub">Agendamento · {dataLonga(a.proxima)}{a.descricao && " · " + a.descricao}</span>
        <div className="mv-ops">
          <button className="mv-link" onClick={() => aoForm(item.id, true, a)}><Pencil/>Editar previsão</button>
          <button className="mv-link mv-danger" disabled={ocupado} onClick={() => aoApagar(a)}>Cancelar previsão</button>
        </div>
      </div>)}
    </section>
    <section className="mv-panel">
      <div className="mv-head"><h2>Histórico completo</h2>
        <span className="mv-sub">{item.quantos} {item.quantos === 1 ? "serviço" : "serviços"} · {moedaCheia(item.total)}</span></div>
      {!item.quantos && <div className="mv-empty">Nenhum serviço registrado.</div>}
      {item.historico.map(l => <article key={l.id} className="mv-lump mv-service">
        <div className="mv-between">
          <strong>{dataLonga(l.data) || "Sem data"} · {TIPOS_SERVICO[l.tipo]?.rotulo || "Serviço"}</strong>
          <strong>{l.valorInformado ? moedaCheia(l.valor) : "Valor não informado"}</strong>
        </div>
        {l.descricao && <p>{l.descricao}</p>}
        {l.defeito && <p>Motivo · {l.defeito}</p>}
        <p className="mv-sub">{[l.fornecedor, l.pedido && "Pedido / NF " + l.pedido,
          l.medidor ? numero(l.medidor) + " " + unidadeDe(item) : "", l.proxima && "Próxima em " + dataLonga(l.proxima),
        ].filter(Boolean).join(" · ")}</p>
        <div className="mv-ops">
          <button className="mv-link" onClick={() => aoForm(item.id, false, l)}><Pencil/>Editar</button>
          <button className="mv-link mv-danger" disabled={ocupado} onClick={() => aoApagar(l)}><Trash2/>Apagar</button>
        </div>
      </article>)}
    </section>
  </>;
}
