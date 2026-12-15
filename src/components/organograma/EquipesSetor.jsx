import { useEffect, useRef, useState } from 'react';
import { Merge, Pencil, Plus, Save, Search, Trash2, Undo2, UsersRound, X } from 'lucide-react';
import { normalizar } from './organograma-motor.mjs';
import { Iniciais } from './Detalhe.jsx';
import { rotuloEquipe, maxEquipes, revisarEquipes, validarEquipes } from './equipes-setor.mjs';
import './equipes-setor.css';

function AcaoEquipe({ equipe, outras, acao, alterar, concluir }) {
  const unir = acao.tipo === 'unir';
  const remover = acao.tipo === 'remover';
  const confirmar = unir ? 'Unir equipes' : remover ? 'Confirmar remoção' : 'Renomear';
  return (
    <form
      className="ov-eq-acao"
      onSubmit={(ev) => {
        ev.preventDefault();
        concluir(acao);
      }}
    >
      {unir ? (
        <label className="ov-field">
          Equipe que receberá os integrantes de {equipe.nome}
          <select
            autoFocus
            required
            value={acao.destino}
            onChange={(ev) => alterar({ ...acao, destino: ev.target.value })}
          >
            <option value="">Selecione a equipe de destino</option>
            {outras.map((e) => (
              <option key={e.id} value={e.id}>
                {rotuloEquipe(e.nome)}
              </option>
            ))}
          </select>
          <small>O grupo reunido manterá o nome da equipe de destino.</small>
        </label>
      ) : remover ? (
        <p>
          Remover <b>{equipe.nome}</b>? As pessoas continuarão no setor, sem equipe.
        </p>
      ) : (
        <label className="ov-field">
          Novo nome
          <input
            required
            autoFocus
            maxLength={80}
            value={acao.nome}
            onChange={(ev) => alterar({ ...acao, nome: ev.target.value })}
          />
        </label>
      )}
      <div className="ov-eq-botoes">
        <button type="button" className="ov-btn" onClick={() => alterar(null)}>
          Cancelar
        </button>
        <button
          className={remover ? 'ov-btn ov-eq-remover' : 'ov-primary'}
          disabled={unir ? !acao.destino : !remover && !acao.nome.trim()}
        >
          {confirmar}
        </button>
      </div>
    </form>
  );
}

export default function EquipesSetor({ obj, estado, retratos = {}, aoSalvar, salvando, marcarEquipes }) {
  const [passos, ajustar] = useState(() => [obj.equipes || []]);
  const [nome, nomear] = useState('');
  const [acao, editar] = useState(null);
  const [busca, buscar] = useState('');
  const [erro, avisar] = useState('');
  const enviando = useRef(false);
  const operacoes = useRef([]);
  const equipes = passos.at(-1);
  const pessoas = estado.pessoas.filter((p) => p.ativo && p.setorId === obj.id);
  const porId = new Map(pessoas.map((p) => [p.id, p]));
  const vinculos = new Map(equipes.flatMap((e) => e.membros.map((id) => [id, e])));
  const livres = pessoas.length - vinculos.size;
  const emEdicao = !!acao || !!nome.trim();
  const rascunho = emEdicao || passos.length > 1;
  useEffect(() => {
    marcarEquipes(rascunho);
    return () => marcarEquipes(false);
  }, [marcarEquipes, rascunho]);
  const visiveis = pessoas.filter((p) =>
    normalizar([p.nome, p.cargo, vinculos.get(p.id)?.nome || 'Sem equipe'].join(' ')).includes(
      normalizar(busca)
    )
  );

  function alterar(proxima) {
    editar(proxima);
    avisar('');
  }

  function aplicar(operacao) {
    try {
      const op = operacao.tipo === 'criar' ? { ...operacao, id: crypto.randomUUID() } : operacao;
      const proximos = revisarEquipes(passos, pessoas, op);
      if (proximos.length > passos.length) operacoes.current.push(op);
      if (proximos.length < passos.length) operacoes.current.pop();
      ajustar(proximos);
      nomear('');
      alterar(null);
    } catch (e) {
      avisar(e.message);
    }
  }

  async function salvar() {
    if (salvando || enviando.current || emEdicao || passos.length === 1) return;
    enviando.current = true;
    avisar('');
    try {
      validarEquipes(equipes, pessoas);
      await aoSalvar(
        'equipes',
        { id: obj.id, equipes: structuredClone(equipes) },
        {
          setorId: obj.id,
          unioes: operacoes.current.filter((op) => op.tipo === 'unir'),
        }
      );
    } catch (e) {
      avisar(
        e.status === 409
          ? 'A estrutura mudou. Atualize o painel antes de salvar.'
          : e.message || 'Não foi possível salvar as equipes. Tente novamente.'
      );
    } finally {
      enviando.current = false;
    }
  }

  return (
    <div className="ov-eq" aria-busy={!!salvando}>
      <div className="ov-eq-topo">
        <UsersRound />
        <div>
          <b>{obj.nome}</b>
          <small role="status">
            {equipes.length} {equipes.length === 1 ? 'equipe' : 'equipes'} · {pessoas.length}{' '}
            {pessoas.length === 1 ? 'pessoa' : 'pessoas'} · {livres} sem equipe
          </small>
        </div>
      </div>
      <fieldset disabled={salvando} className="ov-eq-conteudo">
        {equipes.length < maxEquipes ? (
          <form
            className="ov-eq-nova"
            onSubmit={(ev) => {
              ev.preventDefault();
              if (!acao && nome.trim()) aplicar({ tipo: 'criar', nome });
            }}
          >
            <label className="ov-field">
              Nova equipe
              <input
                type="text"
                autoComplete="off"
                required
                maxLength={80}
                placeholder={obj.id === 'instalacao' ? 'Ex. Dupla 1' : 'Nome da equipe'}
                disabled={!!acao}
                value={nome}
                onChange={(ev) => {
                  nomear(ev.target.value);
                  avisar('');
                }}
              />
            </label>
            {nome && (
              <button
                className="ov-icon"
                type="button"
                aria-label="Limpar nome"
                onClick={() => {
                  nomear('');
                  avisar('');
                }}
              >
                <X />
              </button>
            )}
            <button className="ov-btn ov-magic" disabled={!!acao || !nome.trim()}>
              <Plus /> Criar
            </button>
          </form>
        ) : (
          <small>Limite de {maxEquipes} equipes atingido. Una ou remova equipes para criar outra.</small>
        )}
        {equipes.length === 0 && (
          <small>
            Crie uma equipe e escolha os integrantes abaixo. Cada pessoa pode ficar em uma equipe por vez.
          </small>
        )}
        {equipes.map((e, indice) => (
          <div key={e.id} className="ov-eq-grupo" data-tom={indice % 4}>
            <div className="ov-eq-linha">
              <span className="ov-eq-nome">
                <b>{rotuloEquipe(e.nome)}</b>
                <small>{e.membros.length}</small>
              </span>
              {acao?.id !== e.id && (
                <div className="ov-eq-botoes">
                  {[
                    ['renomear', 'Renomear', Pencil],
                    ['unir', 'Unir', Merge],
                    ['remover', 'Remover', Trash2],
                  ].map(([tipo, rotulo, Icone]) =>
                    tipo === 'unir' && equipes.length < 2 ? null : (
                      <button
                        key={tipo}
                        type="button"
                        className={tipo === 'unir' ? 'ov-btn' : 'ov-icon'}
                        aria-label={rotulo + ' ' + e.nome}
                        title={rotulo + ' ' + e.nome}
                        disabled={emEdicao}
                        onClick={() =>
                          alterar({
                            tipo,
                            id: e.id,
                            nome: e.nome,
                            destino:
                              equipes.length === 2 ? equipes.find((grupo) => grupo.id !== e.id).id : '',
                          })
                        }
                      >
                        <Icone />
                        {tipo === 'unir' && rotulo}
                      </button>
                    )
                  )}
                </div>
              )}
            </div>
            <small className="ov-eq-integrantes">
              {e.membros.length ? e.membros.map((id) => porId.get(id)?.nome).join(' · ') : 'Sem integrantes'}
            </small>
            {acao?.id === e.id && (
              <AcaoEquipe
                equipe={e}
                outras={equipes.filter((grupo) => grupo.id !== e.id)}
                acao={acao}
                alterar={alterar}
                concluir={aplicar}
              />
            )}
          </div>
        ))}
        <h3>Distribuição das pessoas</h3>
        {pessoas.length > 8 && (
          <label className="ov-search">
            <Search />
            <input
              type="search"
              value={busca}
              onChange={(ev) => buscar(ev.target.value)}
              placeholder="Buscar pessoa, cargo ou equipe"
              aria-label="Buscar pessoa, cargo ou equipe"
            />
          </label>
        )}
        {!visiveis.length && (
          <small>
            {pessoas.length ? 'Nenhuma pessoa encontrada.' : 'O setor ainda não tem pessoas ativas.'}
          </small>
        )}
        <div>
          {visiveis.map((p) => (
            <div key={p.id} className="ov-eq-pessoa">
              <Iniciais nome={p.nome} foto={retratos[p.rhId]?.fotoDataUrl} />
              <span>
                <b>{p.nome}</b>
                <small>
                  {p.cargo}
                  {p.ausente ? ' · Ausente' : ''}
                </small>
              </span>
              <select
                aria-label={'Equipe de ' + p.nome}
                value={vinculos.get(p.id)?.id || ''}
                disabled={!equipes.length || emEdicao}
                onChange={(ev) => aplicar({ tipo: 'atribuir', pessoaId: p.id, destino: ev.target.value })}
              >
                <option value="">Sem equipe</option>
                {equipes.map((e) => (
                  <option key={e.id} value={e.id}>
                    {rotuloEquipe(e.nome)}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </fieldset>
      <footer className="ov-save">
        {erro ? (
          <p className="ov-warn" role="alert">
            {erro}
          </p>
        ) : (
          emEdicao && (
            <small>
              {acao ? 'Conclua ou cancele a edição.' : 'Clique em Criar ou limpe o nome antes de salvar.'}
            </small>
          )
        )}
        <div className="ov-eq-botoes">
          <button
            className="ov-btn"
            type="button"
            disabled={salvando || emEdicao || passos.length === 1}
            onClick={() => aplicar({ tipo: 'desfazer' })}
          >
            <Undo2 /> Desfazer
          </button>
          <button
            className="ov-primary"
            type="button"
            disabled={salvando || emEdicao || passos.length === 1}
            onClick={salvar}
          >
            <Save /> {salvando ? 'Salvando…' : 'Salvar equipes'}
          </button>
        </div>
      </footer>
    </div>
  );
}
