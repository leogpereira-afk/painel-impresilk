import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  AtualizarResultados,
  AvisosResultados,
  MesResultados,
  useIndicadores,
} from './IndicadoresCartoes.jsx';
import { valorPessoa } from './indicadores-cartoes.mjs';
import { Iniciais } from './Detalhe.jsx';
import './resultados.css';

const contagem = (n) => (n === 1 ? '1 pessoa' : n + ' pessoas');

function Medida({ valor, venda, indisponivel }) {
  const texto = valorPessoa(valor, venda, indisponivel);
  if (indisponivel || !valor) return <span>{texto}</span>;
  const n = valor.quantidade;
  return (
    <span className="or-valor">
      <strong>{texto}</strong>
      <small>{venda ? n + ' O.S.' : n + (n === 1 ? ' serviço' : ' serviços')}</small>
    </span>
  );
}

function Grupo({ setor, resumo, porId, dados, aberto, destaque }) {
  const [expandido, expandir] = useState(aberto);
  const equipe = setor.equipe
    .map((p) => ({ ...p, ...porId.get(p.rhId) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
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
          <strong>{resumo.salarios}</strong>
          {resumo.parcial && (
            <small className="or-parcial">
              Parcial · {resumo.informados} de {resumo.total}
            </small>
          )}
        </span>
        <span>
          <small>Vendas</small>
          <strong>{resumo.vendas}</strong>
        </span>
        <span>
          <small>Serviços entregues</small>
          <strong>{resumo.entregas}</strong>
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

export default function Resultados({ setores, inicio }) {
  const [filtro, filtrar] = useState(inicio.setorId || '');
  const { dados, pessoas: porId, totais: custos } = useIndicadores();
  const ocupados = setores.filter((s) => s.efetivo > 0);
  const selecao = ocupados.some((s) => s.id === filtro) ? filtro : '';
  const exibidos = ocupados.filter((s) => !selecao || s.id === selecao);
  return (
    <section className="or-painel" aria-label="Custos e resultados por setor">
      <header>
        <h2>Resultados por setor</h2>
        <MesResultados />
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
        <AtualizarResultados />
      </header>
      <p>
        Os salários são os valores mensais atuais do RH, sem encargos ou benefícios. O mês selecionado vale
        para as vendas e os serviços das pessoas que estão hoje em cada setor.
      </p>
      <AvisosResultados />
      {dados && (
        <>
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
