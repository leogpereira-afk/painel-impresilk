import { useState } from "react";
import { Check, Info } from "lucide-react";
import JanelaFormulario from "../JanelaFormulario.jsx";
import { FotoManutencao } from "./FotoManutencao.jsx";
import { FAMILIAS, TIPOS_SERVICO, unidadeDe } from "../../lib/calc/manutencoes.js";
import { dataValida } from "../../lib/calc/informatica-patrimonio.js";
import { dataLonga, paraCampo, paraNumero } from "../../lib/format.js";

const numeroValido = (texto) => !texto || /^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$|^\d+\.\d{1,2}$/.test(texto);

export function FormManutencao({ inicial, itens, hoje, aoSalvar, aoFechar }) {
  const { ativoId, registro, agendar, id } = inicial;
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [f, setF] = useState(() => ({
    ativoId, data: registro?.data || hoje, tipo: registro?.tipo || "preventiva",
    descricao: registro?.descricao || "", defeito: registro?.defeito || "",
    valor: registro?.valorInformado === false || registro?.valor == null ? "" : String(registro.valor).replace(".", ","),
    fornecedor: registro?.fornecedor || "", pedido: registro?.pedido || "",
    medidor: paraCampo(registro?.medidor), proxima: registro?.proxima || "", concluir: false,
  }));
  const item = itens.find(i => i.id === f.ativoId);
  const unidade = unidadeDe(item);
  const agenda = !agendar && !registro && item?.agendamentos.find(a => a.proxima === item.proxima);
  const proximaAnterior = [...(item?.historico || []), ...(item?.agendamentos || [])]
    .filter(l => l.id !== id && !(f.concluir && l.id === agenda?.id))
    .map(l => l.proxima).filter(dataValida).sort().pop();
  const manter = proximaAnterior && (!f.proxima || f.proxima < proximaAnterior);
  const titulo = agendar ? (registro ? "Editar agendamento" : "Agendar manutenção")
    : registro ? "Editar serviço" : "Lançar serviço realizado";
  const campo = chave => ({
    value:f[chave],
    onChange:e => {
      const valor = e.target.value;
      setF(v => ({ ...v, [chave]:valor, ...(chave === "ativoId" ? { medidor:"", concluir:false } : {}) }));
    },
  });

  async function enviar(evento) {
    evento.preventDefault();
    if (ocupado) return;
    setErro("");
    if (!item && !(registro && registro.ativoId === f.ativoId)) return setErro("Escolha um equipamento cadastrado.");
    if (agendar && (!dataValida(f.proxima) || f.proxima < hoje)) return setErro("Informe uma previsão a partir de hoje.");
    if (!agendar) {
      if (!dataValida(f.data) || f.data > hoje) return setErro("Informe a data de um serviço já realizado.");
      if (f.proxima && (!dataValida(f.proxima) || f.proxima < f.data)) return setErro("A próxima manutenção deve ser a partir do serviço.");
      if (!numeroValido(f.valor.trim()) || !Number.isSafeInteger(Math.round(paraNumero(f.valor) * 100))) {
        return setErro("Confira o valor em reais. Exemplo: 1.250,00.");
      }
      if (unidade && !numeroValido(f.medidor.trim())) return setErro("Confira a leitura do medidor.");
    }
    const dados = {
      ativoId:f.ativoId, ativoNome:item?.nome || registro?.ativoNome || "",
      proxima:f.proxima, descricao:f.descricao.trim(),
    };
    if (agendar) dados.natureza = "agendamento";
    else Object.assign(dados, {
      data:f.data, tipo:f.tipo, valor:f.valor.trim() ? paraNumero(f.valor) : null,
      fornecedor:f.fornecedor.trim(), defeito:f.defeito.trim(), pedido:f.pedido.trim(),
      medidor:unidade ? paraNumero(f.medidor) : 0,
      agendamentoId:registro?.ativoId === f.ativoId ? registro.agendamentoId || ""
        : f.concluir && agenda ? agenda.id : "",
    });
    setOcupado(true);
    try {
      await aoSalvar(id, dados);
    } catch (e) {
      setErro(e.message || "Não foi possível salvar. Confira a conexão e tente outra vez.");
      setOcupado(false);
    }
  }

  return <JanelaFormulario titulo={titulo} ocupado={ocupado} aoFechar={aoFechar} classe="mv-form-dialog">
    <form onSubmit={enviar} className="mv-form">
      {erro && <div className="mv-notice mv-bad" role="alert">{erro}</div>}
      {(!ativoId || (registro && !agendar)) && <label className="mv-field">
        <span>Equipamento *</span>
        <select required {...campo("ativoId")}>
          <option value="">Escolha o equipamento</option>
          {registro && !itens.some(i => i.id === ativoId) &&
            <option value={ativoId}>{registro.ativoNome || "Item retirado"}</option>}
          {Object.entries(FAMILIAS).map(([tipo, meta]) => {
            const grupo = itens.filter(i => i.tipo === tipo);
            return grupo.length ? <optgroup key={tipo} label={meta.rotulo}>
              {grupo.map(i => <option key={i.id} value={i.id}>{[i.nome, i.identificacao].filter(Boolean).join(" · ")}</option>)}
            </optgroup> : null;
          })}
        </select>
      </label>}
      {item && <div className="mv-person"><FotoManutencao item={item}/>
        <span><strong>{item.nome}</strong><span className="mv-sub">{[item.identificacao, item.categoria].filter(Boolean).join(" · ")}</span></span>
      </div>}
      {agendar ? <>
        <div className="mv-notice mv-soon"><Info/>A previsão entra na agenda sem gerar serviço ou despesa.</div>
        <div className="mv-fields">
          <label className="mv-field"><span>Data prevista *</span>
            <input type="date" min={hoje} max="2099-12-31" required {...campo("proxima")}/></label>
          <label className="mv-field"><span>Serviço previsto</span>
            <input maxLength={120} placeholder="Ex. Vistoria" {...campo("descricao")}/></label>
        </div>
      </> : <>
        <div className="mv-fields">
          <label className="mv-field"><span>Data do serviço *</span>
            <input type="date" max={hoje} required {...campo("data")}/></label>
          <label className="mv-field"><span>Tipo de serviço</span>
            <select {...campo("tipo")}>{Object.entries(TIPOS_SERVICO).map(([id, t]) => <option key={id} value={id}>{t.rotulo}</option>)}</select></label>
          <label className="mv-field mv-full"><span>O que foi feito</span>
            <input placeholder="Ex. Revisão periódica" {...campo("descricao")}/></label>
          <label className="mv-field"><span>Valor pago (R$)</span>
            <input inputMode="decimal" placeholder="0,00" maxLength={20} {...campo("valor")}/></label>
          <label className="mv-field"><span>Próxima manutenção</span>
            <input type="date" min={f.data} max="2099-12-31" {...campo("proxima")}/></label>
        </div>
        {agenda && <label className="mv-check"><input type="checkbox" checked={f.concluir}
          onChange={e => setF({...f, concluir:e.target.checked})}/>
          Concluir o agendamento de {dataLonga(agenda.proxima)}{agenda.descricao && " · " + agenda.descricao}</label>}
        <p className="mv-smallnote" role="status">{manter
          ? "Permanece a previsão de " + dataLonga(proximaAnterior) + ", a data mais distante registrada."
          : f.proxima ? "Próxima data na agenda · " + dataLonga(f.proxima) : "Sem próxima data informada."}</p>
        <details>
          <summary>Motivo, fornecedor, pedido{unidade && " e medidor"}</summary>
          <div className="mv-fields">
            <label className="mv-field"><span>Defeito ou motivo</span><input maxLength={500} {...campo("defeito")}/></label>
            <label className="mv-field"><span>Quem fez</span><input placeholder="Oficina ou técnico" {...campo("fornecedor")}/></label>
            <label className="mv-field"><span>Pedido de compra / NF</span><input {...campo("pedido")}/></label>
            {unidade && <label className="mv-field"><span>{unidade === "km" ? "Quilometragem (km)" : "Horímetro (horas)"}</span>
              <input inputMode="decimal" maxLength={14} {...campo("medidor")}/></label>}
          </div>
        </details>
      </>}
      <div className="mv-between">
        <span className="mv-sub">* Campo obrigatório</span>
        <div className="mv-ops">
          <button type="button" className="mv-link" disabled={ocupado} onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="mv-action" disabled={ocupado}><Check/>
            {ocupado ? "Salvando…" : registro ? "Salvar alterações" : agendar ? "Agendar manutenção" : "Lançar serviço"}
          </button>
        </div>
      </div>
    </form>
  </JanelaFormulario>;
}
