import { useEffect, useState } from 'react';
import { ChevronDown, RefreshCw } from 'lucide-react';
import { brasilia } from './organograma-motor.mjs';
import { Iniciais } from './Detalhe.jsx';
import './resultados.css';

const fmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const reais = (valor) => (Number.isSafeInteger(valor) ? fmt.format(valor / 100) : 'Sem valor');
const contagem = (n) => (n === 1 ? '1 pessoa' : n + ' pessoas');

function Medida({ valor, venda, indisponivel }) {
  if (indisponivel) return <span>Indisponível</span>;
  if (!valor) return <span>{venda ? 'Sem vínculo' : 'Sem registro'}</span>;
  const n = valor.quantidade;
  return (
    <span className="or-valor">
      <strong>{Number.isSafeInteger(valor.centavos) ? reais(valor.centavos) : 'A conferir'}</strong>
      <small>{venda ? n + ' O.S.' : n + (n === 1 ? ' serviço' : ' serviços')}</small>
    </span>
  );
}

function Grupo({ setor, resumo, porId, dados, aberto, destaque }) {
  const [expandido, expandir] = useState(aberto);
  const equipe = setor.equipe
    .map((p) => ({ ...p, ...porId.get(p.rhId) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const total = (chave) => {
    const itens = equipe.map((p) => p[chave]).filter(Boolean);
    if (!itens.length) return '—';
    if (itens.some((v) => !Number.isSafeInteger(v.centavos))) return 'A conferir';
    return reais(itens.reduce((s, v) => s + v.centavos, 0));
  };
  const parcial = resumo.informados < resumo.total;
  return (
    <section className="or-grupo">
      <button
        type="button"
        className="or-setor"
        aria-expanded={expandido}
        onClick={() => expandir(!expandido)}
      >
        <span>
          <strong>{setor.nome}</strong>
          <small>{contagem(resumo.total)}</small>
        </span>
        <span>
          <small>Salários atuais</small>
          <strong>{resumo.informados ? reais(resumo.centavos) : 'Sem valor'}</strong>
          {parcial && (
            <small className="or-parcial">
              Parcial · {resumo.informados} de {resumo.total}
            </small>
          )}
        </span>
        <span>
          <small>Vendas</small>
          <strong>{dados.vendasPendentes == null ? 'Indisponível' : total('vendas')}</strong>
        </span>
        <span>
          <small>Serviços entregues</small>
          <strong>{dados.entregasPendentes == null ? 'Indisponível' : total('entregas')}</strong>
        </span>
        <ChevronDown aria-hidden="true" />
      </button>
      {expandido && (
        <>
          <div className="or-cabecalho">
            <span>Pessoa e cargo</span>
            <span>Vendas aprovadas</span>
            <span>Serviços entregues</span>
          </div>
          {equipe.map((p) => (
            <div className={'or-pessoa' + (p.id === destaque ? ' or-destaque' : '')} key={p.id}>
              <span className="or-nome">
                <Iniciais nome={p.nome} foto={p.foto} />
                <span>
                  <strong>{p.nome}</strong>
                  <small>{p.cargo}</small>
                </span>
              </span>
              <div>
                <small className="or-rotulo">Vendas</small>
                <Medida venda valor={p.vendas} indisponivel={dados.vendasPendentes == null} />
              </div>
              <div>
                <small className="or-rotulo">Serviços</small>
                <Medida valor={p.entregas} indisponivel={dados.entregasPendentes == null} />
              </div>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

export default function Resultados({ servico, versao, setores, inicio, pendente, negar }) {
  const esteMes = brasilia(new Date().toISOString()).dia.slice(0, 7);
  const [mes, mudarMes] = useState(esteMes);
  const [filtro, filtrar] = useState(inicio.setorId || '');
  const [resposta, mostrar] = useState(null);
  const [tentativa, repetir] = useState(0);
  const chave = [mes, versao, tentativa].join('/');
  useEffect(() => {
    if (!mes || mes > esteMes || !versao || pendente) return;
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
  }, [chave, servico, versao, pendente, mes, esteMes, negar]);
  const { dados, erro } = resposta?.chave === chave && !pendente ? resposta : {};
  const porId = new Map(dados?.pessoas.map((p) => [p.id, p]));
  const custos = new Map(dados?.setores.map((s) => [s.setorId, s]));
  const ocupados = setores.filter((s) => s.efetivo > 0);
  const selecao = ocupados.some((s) => s.id === filtro) ? filtro : '';
  const exibidos = ocupados.filter((s) => !selecao || s.id === selecao);
  return (
    <section className="or-painel" aria-label="Custos e resultados por setor">
      <header>
        <h2>Resultados por setor</h2>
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
        <label>
          Setor
          <select aria-label="Filtrar setor" value={selecao} onChange={(e) => filtrar(e.target.value)}>
            <option value="">Todos os setores</option>
            {ocupados.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
          </select>
        </label>
        <button className="ov-btn" onClick={() => repetir(tentativa + 1)} disabled={pendente}>
          <RefreshCw /> Atualizar
        </button>
      </header>
      <p>
        Os salários são os valores mensais atuais do RH, sem encargos ou benefícios. O mês selecionado vale
        para as vendas e os serviços das pessoas que estão hoje em cada setor.
      </p>
      {!versao ? (
        <p>Salve o organograma para consultar a distribuição por setor.</p>
      ) : !mes || mes > esteMes ? (
        <p>Escolha um mês até o atual.</p>
      ) : erro ? (
        <p role="alert" className="ov-warn">
          {erro}
        </p>
      ) : !dados ? (
        <p role="status">
          {pendente ? 'Aguardando a gravação do organograma…' : 'Consultando RH, Comercial e PCP…'}
        </p>
      ) : (
        <>
          <div className="or-avisos" role="status">
            {dados.semSetor > 0 && <span>Sem setor salvo · {dados.semSetor}</span>}
            {dados.vendasPendentes == null ? (
              <span>Vendas indisponíveis neste mês</span>
            ) : (
              dados.vendasPendentes > 0 && <span>Vendas sem vínculo · {dados.vendasPendentes}</span>
            )}
            {dados.inconsistentes > 0 && (
              <span>Vendas com dados inconsistentes · {dados.inconsistentes}</span>
            )}
            {dados.entregasPendentes == null ? (
              <span>Entregas indisponíveis neste mês</span>
            ) : (
              dados.entregasPendentes > 0 && <span>Entregas a conferir · {dados.entregasPendentes}</span>
            )}
          </div>
          {exibidos.map((s, i) =>
            custos.has(s.id) ? (
              <Grupo
                key={s.id + '/' + selecao}
                setor={s}
                porId={porId}
                resumo={custos.get(s.id)}
                dados={dados}
                aberto={i === 0}
                destaque={inicio.pessoaId}
              />
            ) : (
              <p key={s.id}>{s.nome} · Aguardando lotação salva.</p>
            )
          )}
          {!exibidos.length && <p>Nenhum setor com pessoas ativas.</p>}
          <details>
            <summary>Como ler os resultados</summary>
            <p>
              Vendas somam o valor líquido das ordens aprovadas no mês, pelo vendedor vinculado no Comercial.
              “Sem vínculo” indica que não há uma associação confirmada com vendedor.
            </p>
            <p>
              O PCP informa as entregas de que cada pessoa participou. Em trabalhos em equipe, cada pessoa
              recebe apenas sua parte do valor. “A conferir” indica valor ou divisão pendente. As vendas e as
              entregas podem se referir à mesma ordem.
            </p>
            <p>
              Os totais incluem apenas registros vinculados à equipe ativa. Salários ausentes ou zerados
              deixam o custo parcial. As pendências indicadas acima abrangem todos os setores.
            </p>
          </details>
        </>
      )}
    </section>
  );
}
