import { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, CircleAlert, Pencil, Plus, X } from 'lucide-react';
import { Iniciais } from './Detalhe.jsx';
import { alterarCompetencia, matrizDoSetor, sugestoesDoSetor } from './competencias.mjs';
import './competencias.css';

function Confirmacao({ pedido, fechar, confirmar, salvando, erro }) {
  const ref = useRef(null);
  useEffect(() => {
    const caixa = ref.current;
    caixa.showModal();
    return () => caixa.close();
  }, []);
  const { pessoaId, pessoa, nome, incluir } = pedido;
  const acao = pessoaId ? (incluir ? 'Confirmar competência' : 'Retirar competência') : 'Retirar requisito';
  return (
    <dialog
      ref={ref}
      className="ov-cp-dialog"
      aria-labelledby="ov-cp-titulo"
      onCancel={(ev) => {
        ev.preventDefault();
        if (!salvando) fechar();
      }}
    >
      <h2 id="ov-cp-titulo">{acao}</h2>
      <p>
        <strong>{nome}</strong> · {pessoa || pedido.setor}
      </p>
      <p>
        {!pessoaId
          ? 'Os registros individuais serão mantidos.'
          : incluir
            ? 'Confirme apenas se você verificou essa competência com a pessoa responsável.'
            : 'A competência deixará de constar no perfil da pessoa. O requisito do setor será mantido.'}
      </p>
      {erro && (
        <p className="ov-warn" role="alert">
          {erro}
        </p>
      )}
      <div className="ov-actions">
        <button className="ov-btn" disabled={salvando} onClick={fechar}>
          Cancelar
        </button>
        <button className="ov-primary" disabled={salvando} onClick={confirmar}>
          {acao}
        </button>
      </div>
    </dialog>
  );
}

function Matriz({ setor, estado, editar, aoSalvar, salvando, somenteRH }) {
  const { equipe, colunas, lacunas, extras } = matrizDoSetor(setor);
  const ideias = sugestoesDoSetor(setor, extras);
  const ausentes = equipe.filter((p) => p.ausente).length;
  const [nome, definir] = useState('');
  const [pedido, escolher] = useState(null);
  const [erro, falha] = useState('');
  const [aviso, informar] = useState('');
  const campo = useRef(null);
  const abrir = (dados) => {
    falha('');
    informar('');
    escolher(dados);
  };
  const pode = !!aoSalvar;
  async function salvar(dados) {
    falha('');
    informar('');
    try {
      const novo = alterarCompetencia(estado, { setorId: setor.id, ...dados }, new Date().toISOString());
      await aoSalvar(novo);
      informar(novo.historico[0].acao);
      if (!pedido) definir('');
      escolher(null);
    } catch (e) {
      falha(e.message || 'Não foi possível salvar. Tente novamente.');
    }
  }
  return (
    <>
      <div className="ov-cp-resumo">
        <span>
          <b>{equipe.length}</b> {equipe.length === 1 ? 'pessoa' : 'pessoas'}
        </span>
        <span>
          <b>{ausentes}</b> {ausentes === 1 ? 'ausente' : 'ausentes'}
        </span>
        {colunas.length ? (
          <span className={lacunas.length ? 'ov-amarelo' : 'ov-verde'}>
            <b>
              {colunas.length - lacunas.length}/{colunas.length}
            </b>{' '}
            {colunas.length === 1 ? 'requisito coberto' : 'requisitos cobertos'}
          </span>
        ) : (
          <span>Sem requisitos cadastrados</span>
        )}
      </div>
      {pode && (
        <form
          className="ov-cp-form"
          onSubmit={(ev) => {
            ev.preventDefault();
            salvar({ nome, incluir: true });
          }}
        >
          <label>
            Competência necessária
            <input
              ref={campo}
              required
              value={nome}
              maxLength={100}
              disabled={salvando}
              onChange={(ev) => {
                definir(ev.target.value);
                falha('');
                informar('');
              }}
              placeholder="Ex. conferência de medidas"
            />
          </label>
          <button type="submit" className="ov-primary" disabled={salvando || !nome.trim()}>
            <Plus />
            Adicionar
          </button>
        </form>
      )}
      {pode &&
        [
          ['Já registradas na equipe', extras],
          ['Sugestões para preencher o campo', ideias],
        ].map(
          ([rotulo, lista]) =>
            lista.length > 0 && (
              <div key={rotulo} className="ov-cp-extras">
                <small>{rotulo}</small>
                {lista.map((k) => (
                  <button
                    key={k}
                    type="button"
                    disabled={salvando}
                    onClick={() => {
                      definir(k);
                      campo.current?.focus();
                      informar('');
                      falha('');
                    }}
                  >
                    {k}
                  </button>
                ))}
              </div>
            )
        )}
      {erro && !pedido && (
        <p className="ov-warn" role="alert">
          {erro}
        </p>
      )}
      <small role="status">{aviso}</small>
      {!!lacunas.length && (
        <div className="ov-cp-alerta ov-amarelo">
          <CircleAlert />
          <span>
            <b>Sem cobertura disponível</b> · {lacunas.map((c) => c.nome).join(', ')}
          </span>
        </div>
      )}
      {colunas.length > 0 && (
        <small>
          O total considera quem está presente.{' '}
          {pode && 'Selecione uma célula para confirmar ou retirar uma competência.'}
        </small>
      )}
      <div className="ov-cp-rolagem" tabIndex={0} role="region" aria-label={'Matriz de ' + setor.nome}>
        <table className="ov-cp-tabela" aria-label={'Competências de ' + setor.nome}>
          <thead>
            <tr>
              <th scope="col">Equipe</th>
              {colunas.map((c) => (
                <th key={c.nome} scope="col">
                  <div className="ov-cp-requisito">
                    <span>{c.nome}</span>
                    {pode && (
                      <button
                        disabled={salvando}
                        aria-label={'Retirar requisito ' + c.nome}
                        title="Retirar requisito"
                        onClick={() => abrir({ nome: c.nome, incluir: false, setor: setor.nome })}
                      >
                        <X />
                      </button>
                    )}
                  </div>
                  <small className={c.presentes ? 'ov-verde' : 'ov-amarelo'}>
                    {c.presentes
                      ? c.presentes + (c.presentes === 1 ? ' disponível' : ' disponíveis')
                      : 'Sem cobertura'}
                  </small>
                </th>
              ))}
              {!colunas.length && <th scope="col">Competências registradas</th>}
            </tr>
          </thead>
          <tbody>
            {equipe.map((p) => (
              <tr key={p.id}>
                <th scope="row">
                  <div className="ov-cp-pessoa">
                    <Iniciais nome={p.nome} foto={p.foto} />
                    <span>
                      {p.nome}
                      <small>{p.cargo}</small>
                      {p.ausente && <small className="ov-amarelo">Ausente</small>}
                    </span>
                    {editar && (
                      <button
                        title="Editar pessoa"
                        aria-label={'Editar ' + p.nome}
                        disabled={salvando}
                        onClick={() => editar('pessoas', { id: p.id })}
                      >
                        <Pencil />
                      </button>
                    )}
                  </div>
                </th>
                {!colunas.length && (
                  <td>
                    <small>{p.skills.join(', ') || 'Sem registro'}</small>
                  </td>
                )}
                {colunas.map((c) => {
                  const tem = c.ids.has(p.id);
                  const titulo = (tem ? 'Retirar' : 'Confirmar') + ' ' + c.nome + ' · ' + p.nome;
                  const situacao = tem
                    ? p.ausente
                      ? 'Confirmada, pessoa ausente'
                      : 'Confirmada'
                    : 'Sem registro';
                  return (
                    <td key={c.nome}>
                      <button
                        disabled={!pode || salvando}
                        aria-pressed={tem}
                        title={situacao}
                        aria-label={(pode ? titulo : c.nome + ' · ' + p.nome) + ' · ' + situacao}
                        className={'ov-cp-celula ' + (tem ? (p.ausente ? 'ov-amarelo' : 'ov-verde') : '')}
                        onClick={() => abrir({ pessoaId: p.id, pessoa: p.nome, nome: c.nome, incluir: !tem })}
                      >
                        {tem ? (
                          <>
                            <Check />
                            {p.ausente ? 'Ausente' : 'Sim'}
                          </>
                        ) : pode ? (
                          <Plus />
                        ) : (
                          'Sem registro'
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!equipe.length && <p>Nenhuma pessoa ativa neste setor.</p>}
      {editar && (
        <div className="ov-actions">
          {!somenteRH && (
            <button
              className="ov-btn"
              disabled={salvando}
              onClick={() => editar('pessoas', { setorId: setor.id })}
            >
              <Plus />
              Nova pessoa
            </button>
          )}
          <button className="ov-btn" disabled={salvando} onClick={() => editar('setores', { id: setor.id })}>
            <Pencil />
            Editar setor
          </button>
        </div>
      )}
      {pedido && (
        <Confirmacao
          pedido={pedido}
          salvando={salvando}
          erro={erro}
          fechar={() => {
            escolher(null);
            falha('');
          }}
          confirmar={() => salvar(pedido)}
        />
      )}
    </>
  );
}

export default function Competencias({ estado, setores, editar, aoSalvar, salvando, somenteRH }) {
  const [atual, ir] = useState(
    () => (setores.find((s) => s.skills.length) || setores.find((s) => s.equipe.length > 1) || setores[0])?.id
  );
  const setor = setores.find((s) => s.id === atual) || setores[0];
  if (!setor) return <p>Nenhum setor ativo.</p>;
  const i = setores.indexOf(setor);
  return (
    <section className="ov-cp" data-area={setor.area}>
      <div className="ov-cp-cabecalho">
        <h2>Matriz de competências</h2>
        <div className="ov-cp-navegar">
          <button
            className="ov-icon"
            disabled={salvando || !i}
            aria-label="Setor anterior"
            onClick={() => ir(setores[i - 1].id)}
          >
            <ChevronLeft />
          </button>
          <select
            aria-label="Setor da matriz"
            value={setor.id}
            disabled={salvando}
            onChange={(ev) => ir(ev.target.value)}
          >
            {setores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
          </select>
          <button
            className="ov-icon"
            disabled={salvando || i + 1 >= setores.length}
            aria-label="Próximo setor"
            onClick={() => ir(setores[i + 1].id)}
          >
            <ChevronRight />
          </button>
        </div>
      </div>
      <Matriz key={setor.id} {...{ setor, estado, editar, aoSalvar, salvando, somenteRH }} />
    </section>
  );
}
