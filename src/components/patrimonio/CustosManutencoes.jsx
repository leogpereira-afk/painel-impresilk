import { useMemo, useState } from "react";
import { ArrowUpRight, ChevronDown, ChevronRight, Plus } from "lucide-react";
import { agruparGastos, FAMILIAS, rotuloMes, TIPOS_SERVICO, unidadeDe } from "../../lib/calc/manutencoes.js";
import { dataValida } from "../../lib/calc/informatica-patrimonio.js";
import { dataLonga, moedaCheia, numero } from "../../lib/format.js";
import { FotoManutencao } from "./FotoManutencao.jsx";
import "./custos-manutencoes.css";

const servicos = (n) => `${numero(n)} ${n === 1 ? "serviço" : "serviços"}`;
const soma = (lista) => lista.reduce((s, l) => s + l.valor, 0);
const familia = (id) => FAMILIAS[id]?.rotulo || "Itens retirados";

function Servicos({ lista, ativos, aoVerItem }) {
  return lista.map((l) => {
    const item = ativos.get(l.ativoId);
    const nome = item?.nome || l.ativoNome || "Item retirado";
    const extras = [
      l.fornecedor, l.pedido && `Pedido / NF ${l.pedido}`,
      l.medidor > 0 && `${numero(l.medidor)} ${unidadeDe(item)}`,
    ].filter(Boolean);
    return (
      <div className="mc-servico" key={l.id}>
        <div className="mv-between">
          <span className="mc-identidade">
            {item && <FotoManutencao item={item} compacta />}
            <strong>{nome}</strong>
          </span>
          <strong>{l.valorInformado === false || l.valor == null ? "Valor não informado" : moedaCheia(l.valor)}</strong>
        </div>
        <p>{[dataValida(l.data) && dataLonga(l.data), TIPOS_SERVICO[l.tipo]?.rotulo, l.descricao].filter(Boolean).join(" · ")}</p>
        {l.defeito && <p className="mv-sub">Motivo · {l.defeito}</p>}
        {!!extras.length && <p className="mv-sub">{extras.join(" · ")}</p>}
        {item ? (
          <button type="button" className="mc-ficha" onClick={() => aoVerItem(item.id)} aria-label={`Ficha do item ${nome}`}>
            Ficha do item <ArrowUpRight size={15} aria-hidden="true" />
          </button>
        ) : l.ativoNome && <p className="mv-sub">Item retirado</p>}
      </div>
    );
  });
}

function ResumoAno({ ano }) {
  const maiorMes = ano.meses.reduce((a, b) => a.total >= b.total ? a : b);
  const familias = Object.entries(ano.porFamilia).filter(([, v]) => v !== 0).sort((a, b) => b[1] - a[1]);
  return (
    <details className="mv-panel mc-detalhe">
      <summary>Resumo de {ano.ano} · Famílias e itens</summary>
      <div className="mv-between"><span>Média mensal · {ano.meses.length === 1 ? "1 mês com serviços" : `${ano.meses.length} meses com serviços`}</span><strong>{moedaCheia(ano.mediaMes)}</strong></div>
      <div className="mv-between"><span>Mês mais caro · {maiorMes.rotulo}</span><strong>{moedaCheia(maiorMes.total)}</strong></div>
      {familias.map(([id, valor]) => (
        <div key={id} className="mv-between"><span>{familia(id)}</span><strong>{moedaCheia(valor)}</strong></div>
      ))}
      <h3>Por item em {ano.ano}</h3>
      {ano.porItem.slice(0, 10).map((i) => (
        <div className="mv-between" key={i.id}>
          <span>{i.nome} <span className="mv-sub">· {servicos(i.quantos)}</span></span>
          <strong>{moedaCheia(i.total)}</strong>
        </div>
      ))}
      {ano.porItem.length > 10 && <p className="mv-sub">Os 10 maiores gastos de {numero(ano.porItem.length)} itens.</p>}
    </details>
  );
}

// A fonte financeira informa o centro de custo, sem vínculo com um ativo.
// A conferência é anual e geral. O valor pago nunca entra no total de serviços.
function ConferenciaERP({ categorias, ano, total }) {
  if (!categorias || !Object.keys(categorias).length) return null;
  const linhas = Object.entries(categorias)
    .filter(([nome]) => /manuten/i.test(nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "")))
    .map(([nome, meses]) => ({ nome, valor: Object.values(meses || {}).reduce((s, v) => s + Number(v || 0), 0) }))
    .sort((a, b) => b.valor - a.valor);
  return (
    <details className="mv-panel mc-detalhe">
      <summary>Conferência com o Mubisys · {ano}</summary>
      <div className="mv-between"><span>Serviços registrados</span><strong>{moedaCheia(total)}</strong></div>
      {linhas.length ? (
        <>
          <div className="mv-between"><span>Pagamentos em centros de manutenção</span><strong>{moedaCheia(soma(linhas))}</strong></div>
          {linhas.map((l) => <div className="mv-between mv-sub" key={l.nome}><span>{l.nome}</span><span>{moedaCheia(l.valor)}</span></div>)}
          <p className="mv-sub">O Mubisys mostra pagamentos por centro de custo, sem identificar o equipamento. Esses valores ficam fora da soma dos serviços.</p>
        </>
      ) : (
        <p className="mv-sub">Nenhum dos {numero(Object.keys(categorias).length)} centros com pagamento em {ano} tem “manutenção” no nome. Confira a classificação no Mubisys.</p>
      )}
    </details>
  );
}

export function CustosManutencoes({
  vm, hojeISO, itens, erp, itemSelecionado, itensFiltrados = null, periodoInicial = "ano", aoVerItem, aoLancar,
}) {
  const anoAtual = hojeISO.slice(0, 4);
  const mesAtual = hojeISO.slice(0, 7);
  const [periodo, setPeriodo] = useState(periodoInicial);
  const [anoEscolhido, setAnoEscolhido] = useState("");
  const [mesAberto, setMesAberto] = useState(mesAtual);
  const geral = !itemSelecionado && !itensFiltrados;
  const ativos = useMemo(() => new Map(vm.lista.map((i) => [i.id, i])), [vm.lista]);
  const lancamentos = useMemo(() => {
    if (!itensFiltrados) return vm.lancamentos;
    const ids = new Set(itensFiltrados.map((i) => i.id));
    return vm.lancamentos.filter((l) => ids.has(l.ativoId));
  }, [vm.lancamentos, itensFiltrados]);

  // Usar os lançamentos, inclusive os de itens retirados, para fechar o total geral.
  const hist = useMemo(() => agruparGastos(lancamentos, itens), [lancamentos, itens]);
  const anos = [...new Set([anoAtual, ...hist.anos.map((a) => a.ano), ...(geral ? Object.keys(erp?.anos || {}) : [])])].sort().reverse();
  const anoPadrao = itemSelecionado && !hist.anos.some((a) => a.ano === anoAtual)
    ? hist.anos[0]?.ano || anoAtual
    : anoAtual;
  const ano = anos.includes(anoEscolhido) ? anoEscolhido : anoPadrao;
  const anual = hist.anos.find((a) => a.ano === ano);
  const mensal = hist.anos.find((a) => a.ano === anoAtual)?.meses.find((m) => m.mes === mesAtual);
  const janela = useMemo(() => agruparGastos(
    lancamentos.filter((l) => dataValida(l.data) && l.data >= vm.inicioJanela && l.data <= hojeISO), itens
  ), [lancamentos, itens, vm.inicioJanela, hojeISO]);
  const periodos = {
    mes: { titulo: `${rotuloMes(mesAtual)} ${anoAtual}`, meses: mensal ? [mensal] : [], total: mensal?.total ?? 0 },
    ano: { titulo: `Ano de ${ano}`, meses: anual?.meses || [], total: anual?.total ?? 0 },
    doze: { titulo: "Últimos 12 meses", meses: janela.anos.flatMap((a) => a.meses), total: janela.total },
  };
  const { titulo, meses } = periodos[periodo];
  const maiorMes = Math.max(0, ...meses.map((m) => m.total)) || 1;
  const porItem = new Map();
  const retirados = [];
  for (const mes of meses) {
    for (const l of mes.lancamentos) {
      const item = ativos.get(l.ativoId);
      if (!item) {
        retirados.push(l);
        continue;
      }
      if (!porItem.has(item.id)) porItem.set(item.id, { item, total: 0, quantos: 0 });
      const linha = porItem.get(item.id);
      linha.total += l.valor;
      linha.quantos++;
    }
  }
  const ranking = [...porItem.values()].filter((i) => i.total > 0).sort((a, b) => b.total - a.total).slice(0, 5);

  function trocarPeriodo(chave) {
    if (chave === "mes") setAnoEscolhido(anoAtual);
    setPeriodo(chave);
    setMesAberto(chave === "mes" ? mesAtual : "");
  }

  return (
    <div className="mc-custos">
      <div className="mv-between">
        <h2>{geral ? "Custos gerais" : itemSelecionado ? "Custos do item" : "Custos da seleção"}</h2>
        <label className="mv-sub">Ano
          <select aria-label="Ano do histórico" value={ano} onChange={(e) => { setAnoEscolhido(e.target.value); trocarPeriodo("ano"); }}>
            {anos.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
      </div>

      <div className="mc-periodos" role="group" aria-label="Período dos serviços">
        {Object.entries(periodos).map(([chave, p]) => (
          <button type="button" key={chave} className="mv-panel" aria-pressed={periodo === chave} onClick={() => trocarPeriodo(chave)}>
            <span>{p.titulo}</span>
            <strong>{moedaCheia(p.total)}</strong>
            <span className="mv-sub">{servicos(p.meses.reduce((s, m) => s + m.quantos, 0))}</span>
          </button>
        ))}
      </div>

      <div className="mc-colunas">
        <section className="mv-panel">
          <div className="mv-between mc-topo">
            <h3>Serviços por mês</h3>
            <span className="mv-sub">{periodo === "doze" ? `${dataLonga(vm.inicioJanela)} a ${dataLonga(hojeISO)}` : titulo}</span>
          </div>
          {meses.map((m) => {
            const aberto = mesAberto === m.mes;
            return (
              <div key={m.mes} className="mc-linha">
                <button type="button" className="mc-mes" aria-expanded={aberto} onClick={() => setMesAberto(aberto ? "" : m.mes)}>
                  <span>{m.rotulo} de {m.mes.slice(0, 4)}<span className="mv-sub">{servicos(m.quantos)}</span></span>
                  {geral && <span className="mc-faixas" aria-hidden="true">
                    {Object.entries(m.porFamilia).map(([id, v]) => v > 0 && (
                      <span key={id} data-familia={id} title={`${familia(id)} · ${moedaCheia(v)}`} style={{ width: `${100 * v / maiorMes}%` }} />
                    ))}
                  </span>}
                  <strong>{moedaCheia(m.total)}</strong>
                  <ChevronDown size={16} aria-hidden="true" />
                </button>
                {aberto && (
                  <>
                    {geral && (
                      <p className="mc-composicao mv-sub">
                        {Object.entries(m.porFamilia)
                          .filter(([, v]) => v !== 0)
                          .map(([id, v]) => `${familia(id)} ${moedaCheia(v)}`)
                          .join(" · ")}
                      </p>
                    )}
                    <Servicos lista={m.lancamentos} ativos={ativos} aoVerItem={aoVerItem} />
                  </>
                )}
              </div>
            );
          })}
          {!meses.length && (
            <div className="mc-vazio">
              <p>Sem lançamentos neste período.</p>
              {!!(itensFiltrados || vm.lista).length && <button type="button" className="mc-ficha" onClick={() => aoLancar()}><Plus size={15} aria-hidden="true" />Lançar serviço</button>}
            </div>
          )}
          {!!retirados.length && <p className="mc-linha mc-topo mv-sub">O total inclui {moedaCheia(soma(retirados))} de {servicos(retirados.length)} em itens retirados.</p>}
        </section>

        <section className="mv-panel">
          <div className="mv-between mc-topo"><h3>Maiores custos</h3><span className="mv-sub">Até 5 itens ativos · {titulo}</span></div>
          {ranking.map(({ item, total, quantos }) => (
            <button type="button" className="mc-ranking mc-linha" key={item.id} onClick={() => aoVerItem(item.id)}>
              <FotoManutencao item={item} compacta />
              <span className="mc-valor">
                <span className="mv-between"><strong>{item.nome}</strong><strong>{moedaCheia(total)}</strong></span>
                <span className="mc-barra" aria-hidden="true"><span style={{ width: `${total / ranking[0].total * 100}%` }} /></span>
                <span className="mv-between mv-sub">{servicos(quantos)}<ChevronRight size={15} aria-hidden="true" /></span>
              </span>
            </button>
          ))}
          {!ranking.length && <p className="mc-linha mc-topo mv-sub">Sem gastos positivos em itens ativos.</p>}
        </section>
      </div>

      {periodo === "ano" && anual && <ResumoAno ano={anual} />}
      {geral && periodo === "ano" && <ConferenciaERP categorias={erp?.anos?.[ano]?.saidasPorCategoria} ano={ano} total={anual?.total || 0} />}
      {!!hist.semData.quantos && (
        <details className="mv-panel mc-detalhe">
          <summary>{servicos(hist.semData.quantos)} sem data · {moedaCheia(hist.semData.total)}</summary>
          <p className="mv-sub">Informe a data na ficha do item para incluir o serviço no período correto.</p>
          <Servicos lista={hist.semData.lancamentos} ativos={ativos} aoVerItem={aoVerItem} />
        </details>
      )}
    </div>
  );
}
