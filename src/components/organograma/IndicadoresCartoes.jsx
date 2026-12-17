import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { brasilia } from './organograma-motor.mjs';
import { indexarResultados, reais, valorPessoa } from './indicadores-cartoes.mjs';
import './indicadores-cartoes.css';

const Indicadores = createContext(null);
export const useIndicadores = () => useContext(Indicadores);

// Uma única consulta por mês e versão para todas as vistas. Nunca acrescentar
// estes valores ao documento do mapa, ao histórico ou ao arquivo exportado.
export function QuadroComIndicadores({
  ativo,
  servico,
  versao,
  setores,
  pendente,
  negar,
  revisao,
  children,
}) {
  const esteMes = brasilia(new Date().toISOString()).dia.slice(0, 7);
  const [escolha, mudarMes] = useState(null);
  const mes = escolha ?? esteMes;
  const [resposta, mostrar] = useState(null);
  const [tentativa, repetir] = useState(0);
  const chave = [mes, versao, tentativa, revisao].join('/');
  const aviso = !versao
    ? 'Salve o organograma para consultar a distribuição por setor.'
    : !mes || mes > esteMes
      ? 'Escolha um mês até o atual.'
      : pendente
        ? 'Aguardando a gravação do organograma…'
        : '';
  useEffect(() => {
    if (!ativo || aviso) {
      mostrar(null);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    let vigente = true;
    servico
      .resultados(mes, versao, ctrl.signal)
      .then((dados) => {
        if (dados?.mes !== mes || !Array.isArray(dados.pessoas) || !Array.isArray(dados.setores))
          throw Error('Resposta incompleta. Atualize os resultados.');
        if (vigente) mostrar({ chave, dados });
      })
      .catch((e) => {
        if (!vigente) return;
        if ([401, 403].includes(e.status)) negar(e);
        mostrar({ chave, erro: ctrl.signal.aborted ? 'A consulta demorou. Tente novamente.' : e.message });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      vigente = false;
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [ativo, aviso, chave, servico, versao, mes, negar]);
  const { dados, erro } = ativo && !aviso && resposta?.chave === chave ? resposta : {};
  const indices = useMemo(() => indexarResultados(setores, dados), [setores, dados]);
  const consulta = ativo
    ? {
        ...indices,
        dados,
        mes,
        esteMes,
        mudarMes,
        atualizar: () => repetir((n) => n + 1),
        aviso: aviso || erro || (!dados ? 'Consultando RH, Comercial e PCP…' : ''),
        erro,
        pendente,
      }
    : null;
  return (
    <Indicadores.Provider value={consulta}>
      <div className="ov">{children}</div>
    </Indicadores.Provider>
  );
}

export function MesResultados() {
  const { mes, esteMes, mudarMes } = useIndicadores();
  return (
    <label>
      Mês de vendas e entregas
      <input
        type="month"
        aria-label="Mês de vendas e entregas"
        value={mes}
        max={esteMes}
        onChange={(e) => mudarMes(e.target.value)}
      />
    </label>
  );
}
export function AtualizarResultados() {
  const { atualizar, pendente } = useIndicadores();
  return (
    <button
      type="button"
      className="ov-btn"
      onClick={atualizar}
      disabled={pendente}
      aria-label="Atualizar resultados"
    >
      <RefreshCw />
      Atualizar
    </button>
  );
}
export function AvisosResultados() {
  const { aviso, erro, dados } = useIndicadores();
  if (aviso)
    return (
      <span role={erro ? 'alert' : 'status'} className={erro ? 'ov-warn' : undefined}>
        {aviso}
      </span>
    );
  return (
    <div className="or-avisos" role="status">
      {dados.semSetor > 0 && <span>Sem setor salvo · {dados.semSetor}</span>}
      {dados.vendasPendentes == null ? (
        <span>Vendas indisponíveis neste mês</span>
      ) : (
        dados.vendasPendentes > 0 && <span>Vendas sem vínculo · {dados.vendasPendentes}</span>
      )}
      {dados.inconsistentes > 0 && <span>Vendas com dados inconsistentes · {dados.inconsistentes}</span>}
      {dados.entregasPendentes == null ? (
        <span>Entregas indisponíveis neste mês</span>
      ) : (
        dados.entregasPendentes > 0 && <span>Entregas a conferir · {dados.entregasPendentes}</span>
      )}
    </div>
  );
}
export function BarraCartoes() {
  const consulta = useIndicadores();
  if (!consulta) return null;
  return (
    <div className="orc-barra">
      <MesResultados />
      <AtualizarResultados />
      <span>Salários atuais do RH, sem encargos ou benefícios.</span>
      <AvisosResultados />
    </div>
  );
}

const neutros = new Set(['Sem vínculo', 'Sem registro', '—', reais(0)]);
function Linha({ rotulo, valor, qtd, tipo }) {
  return (
    <span className={'orc-linha orc-' + tipo}>
      <span>
        {rotulo}
        {qtd != null && <span className="orc-qtd"> · {qtd}</span>}
      </span>
      <span
        className="orc-numero"
        data-neutro={neutros.has(valor) || undefined}
        data-aviso={valor === 'A conferir' || valor === 'Indisponível' || undefined}
      >
        {valor}
      </span>
    </span>
  );
}

export function TotalSetor({ setor }) {
  const consulta = useIndicadores();
  const c = setor.campos;
  const salarios = (!c || c.salarios) && !setor.parcialVisao;
  if (!consulta || !setor.efetivo || setor.resumido || (!salarios && !c?.vendas && !c?.entregas)) return null;
  const total = consulta.totais.get(setor.id);
  if (!total)
    return (
      <span className="orc-espera">
        {consulta.dados
          ? 'Aguardando lotação salva'
          : consulta.erro
            ? 'Resultados indisponíveis'
            : 'Resultados pendentes'}
      </span>
    );
  return (
    <span className="orc-setor">
      {salarios && <Linha
        tipo="salarios"
        rotulo={
          <>
            Salários
            {total.parcial && (
              <span className="orc-parcial">
                {' '}
                Parcial · {total.informados}/{total.total}
              </span>
            )}
          </>
        }
        valor={total.salarios}
      />}
      {(!c || c.vendas) && <Linha tipo="vendas" rotulo="Vendas" valor={total.vendas} />}
      {(!c || c.entregas) && <Linha tipo="entregas" rotulo="Entregas" valor={total.entregas} />}
    </span>
  );
}

export function ResultadoPessoa({ id, campos: c }) {
  const consulta = useIndicadores();
  if (c && !c.entregas && !c.vendas) return null;
  const resultado = consulta?.pessoas.get(id);
  if (!resultado)
    return consulta && !consulta.dados && !consulta.erro ? (
      <span className="orc-reserva" aria-hidden="true" />
    ) : null;
  const { vendas, entregas } = resultado;
  const semVendas = consulta.dados.vendasPendentes == null;
  const semEntregas = consulta.dados.entregasPendentes == null;
  return (
    <span className="orc-pessoa">
      {(!c || c.vendas) && <Linha
        tipo="vendas"
        rotulo="Vendas"
        qtd={semVendas ? null : vendas?.quantidade}
        valor={valorPessoa(vendas, true, semVendas)}
      />}
      {(!c || c.entregas) && <Linha
        tipo="entregas"
        rotulo="Entregas"
        qtd={semEntregas ? null : entregas?.quantidade}
        valor={valorPessoa(entregas, false, semEntregas)}
      />}
    </span>
  );
}
