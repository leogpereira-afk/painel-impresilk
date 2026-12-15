import { useEffect, useRef, useState } from 'react';
import { Check, CircleCheck, Images, Link2Off, Search, UserSearch, X } from 'lucide-react';
import { normalizar } from './organograma-motor.mjs';
import { Iniciais } from './Detalhe.jsx';
import './fotos-rh.css';

// Diferencia homônimos sem exibir o identificador completo de uma ficha longa.
const referencia = (id) => 'Ficha ' + (id.length > 5 ? '…' + id.slice(-5) : id);

function ProcurarFicha({ pessoa, servico, ocupadas, retratos, confirmar, fechar, bloqueado }) {
  const [busca, buscar] = useState('');
  const [resposta, receber] = useState(null);
  const [escolha, escolher] = useState(null);
  const [tentativa, repetir] = useState(0);
  const termo = busca.trim();
  const temCuringa = /[%_*]/.test(termo);
  const suficiente = !temCuringa && (termo.match(/\p{L}/gu) || []).length >= 3;

  useEffect(() => {
    if (!suficiente || escolha) return;
    const controle = new AbortController();
    const espera = setTimeout(async () => {
      try {
        const { opcoes } = await servico.buscarRH(termo, controle.signal);
        if (controle.signal.aborted) return;
        const validas = opcoes.filter((o) => typeof o.id === 'string' && o.id && o.nome?.trim());
        receber({ termo, opcoes: validas });
      } catch {
        if (!controle.signal.aborted) receber({ termo, erro: true });
      }
    }, 320);
    return () => {
      clearTimeout(espera);
      controle.abort();
    };
  }, [termo, suficiente, escolha, tentativa, servico]);

  const ocupada = escolha && ocupadas.get(escolha.id);
  return (
    <div
      className="ov-rh-editor"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !bloqueado) fechar();
      }}
    >
      {escolha ? (
        <>
          <div className="ov-rh-identidade">
            <Iniciais nome={escolha.nome} foto={retratos[escolha.id]?.fotoDataUrl} />
            <span>
              <small>Ficha escolhida para {pessoa.nome}</small>
              <b>{escolha.nome}</b>
              <small>{referencia(escolha.id)}</small>
              {ocupada && <small role="alert">Ficha já vinculada a {ocupada.nome}.</small>}
            </span>
          </div>
          <div className="ov-rh-acoes">
            <button type="button" className="ov-btn" disabled={bloqueado} onClick={() => escolher(null)}>
              Voltar
            </button>
            <button
              type="button"
              className="ov-primary"
              disabled={bloqueado || !!ocupada}
              onClick={() => confirmar(escolha.id)}
            >
              <Check /> {pessoa.rhId ? 'Confirmar troca' : 'Confirmar vínculo'}
            </button>
          </div>
        </>
      ) : (
        <div className="ov-rh-procura">
          <label className="ov-search">
            <Search />
            <input
              type="search"
              autoFocus
              autoComplete="off"
              maxLength={60}
              value={busca}
              onChange={(e) => {
                if (e.target.value.trim() !== termo) receber(null);
                buscar(e.target.value);
              }}
              aria-label={'Buscar ficha do RH para ' + pessoa.nome}
              placeholder="Digite o nome no RH"
            />
          </label>
          <div aria-live="polite">
            {temCuringa ? (
              <small>Pesquise pelo nome sem usar %, _ ou *.</small>
            ) : !suficiente ? (
              <small>Digite pelo menos três letras.</small>
            ) : resposta?.termo !== termo ? (
              <small>Consultando o RH…</small>
            ) : resposta.erro ? (
              <p role="alert">
                A busca falhou.{' '}
                <button
                  type="button"
                  className="ov-btn"
                  onClick={() => {
                    receber(null);
                    repetir((n) => n + 1);
                  }}
                >
                  Tentar novamente
                </button>
              </p>
            ) : !resposta.opcoes.length ? (
              <small>Nenhuma ficha encontrada. Confira o nome.</small>
            ) : (
              <ul className="ov-rh-resultados">
                {resposta.opcoes.map((o) => {
                  const titular = ocupadas.get(o.id);
                  return (
                    <li key={o.id}>
                      <button type="button" disabled={!!titular || bloqueado} onClick={() => escolher(o)}>
                        <span>
                          {o.nome} · {referencia(o.id)}
                        </span>
                        <small>
                          {titular
                            ? titular.id === pessoa.id
                              ? 'Ficha atual'
                              : 'Vinculada a ' + titular.nome
                            : 'Escolher'}
                        </small>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
      <button
        type="button"
        className="ov-icon"
        aria-label="Cancelar busca"
        disabled={bloqueado}
        onClick={fechar}
      >
        <X />
      </button>
    </div>
  );
}

export default function FotosRH({ estado, retratos = {}, sugestoes = {}, servico, aoSalvar, salvando }) {
  const [busca, buscar] = useState('');
  const [setor, filtrar] = useState('');
  const [pendentes, alternar] = useState(false);
  const [editor, abrir] = useState(null);
  const [erro, avisar] = useState(null);
  const [aviso, informar] = useState('');
  const emCurso = useRef(false);
  const setores = estado.setores.filter((s) => s.ativo);
  const pessoas = estado.pessoas.filter((p) => p.ativo);
  const ocupadas = new Map(pessoas.filter((p) => p.rhId).map((p) => [p.rhId, p]));
  // Um vínculo salvo não confirma que a ficha continua disponível no RH.
  const confirmada = (p) => !!(p.rhId && retratos[p.rhId]?.nome);
  const totalPendente = pessoas.filter((p) => !confirmada(p)).length;
  const termo = normalizar(busca);
  const grupos = setores
    .filter((s) => !setor || s.id === setor)
    .map((s) => ({
      ...s,
      pessoas: pessoas.filter((p) => {
        if (p.setorId !== s.id || (pendentes && confirmada(p))) return false;
        const idFicha = p.rhId || sugestoes[p.id];
        const ficha = idFicha ? retratos[idFicha] : null;
        return normalizar([s.nome, p.nome, p.cargo, ficha?.nome].join(' ')).includes(termo);
      }),
    }))
    .filter((g) => g.pessoas.length);
  const total = grupos.reduce((n, g) => n + g.pessoas.length, 0);

  function mudarEditor(novo = null) {
    avisar(null);
    informar('');
    abrir(novo);
  }

  async function salvar(pessoa, rhId) {
    if (!aoSalvar || salvando || emCurso.current || pessoa.rhId === rhId) return;
    const titular = rhId && ocupadas.get(rhId);
    if (titular) {
      avisar({ id: pessoa.id, texto: 'Ficha já vinculada a ' + titular.nome + '.' });
      return;
    }
    emCurso.current = true;
    avisar(null);
    informar('');
    try {
      const novo = structuredClone(estado);
      const alvo = novo.pessoas.find((p) => p.id === pessoa.id && p.ativo);
      alvo.rhId = rhId;
      const evento = !rhId
        ? 'Vínculo com o RH removido'
        : pessoa.rhId
          ? 'Ficha do RH trocada'
          : 'Ficha do RH vinculada';
      const acao = evento + ' · ' + pessoa.nome;
      novo.historico.unshift({ em: new Date().toISOString(), acao });
      await aoSalvar(novo);
      abrir(null);
      informar(acao);
    } catch (e) {
      const texto =
        e?.status === 409
          ? 'O cadastro mudou. Atualize o painel antes de confirmar.'
          : 'Não foi possível salvar o vínculo. Atualize o painel e tente novamente.';
      avisar({ id: pessoa.id, texto });
    } finally {
      emCurso.current = false;
    }
  }

  return (
    <section className="ov-sheet ov-rh" aria-label="Fotos do RH" aria-busy={!!salvando}>
      <div className="ov-spread">
        <h2>
          <Images /> Fotos do RH
        </h2>
        <small>
          {pessoas.length - totalPendente} de {pessoas.length} pessoas com vínculo confirmado
        </small>
      </div>
      <p>
        Confira o nome e o código da ficha. Após salvar, a foto aparece se estiver disponível no RH. O vínculo
        só vale no organograma.
      </p>
      <div className="ov-rh-filtros">
        <label className="ov-search">
          <Search />
          <input
            type="search"
            aria-label="Buscar pessoa, cargo ou setor"
            placeholder="Buscar pessoa, cargo ou setor"
            value={busca}
            disabled={salvando}
            onChange={(e) => {
              buscar(e.target.value);
              mudarEditor();
            }}
          />
        </label>
        <select
          value={setor}
          aria-label="Filtrar por setor"
          disabled={salvando}
          onChange={(e) => {
            filtrar(e.target.value);
            mudarEditor();
          }}
        >
          <option value="">Todos os setores</option>
          {setores.map((s) => (
            <option value={s.id} key={s.id}>
              {s.nome}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="ov-btn"
          aria-pressed={pendentes}
          disabled={salvando}
          onClick={() => {
            alternar(!pendentes);
            mudarEditor();
          }}
        >
          Pendentes <b>{totalPendente}</b>
        </button>
      </div>
      <div role="status">
        {aviso && (
          <p className="ov-rh-ok">
            <CircleCheck /> {aviso}
          </p>
        )}
        {!total && (
          <p>
            {pendentes && pessoas.length > 0 && !totalPendente
              ? 'Todos os vínculos foram confirmados.'
              : 'Nenhuma pessoa encontrada com esses filtros.'}
          </p>
        )}
      </div>
      {grupos.map((g) => (
        <section className="ov-rh-setor" key={g.id} data-area={g.area}>
          <h3>
            {g.nome} <small>{g.pessoas.length}</small>
          </h3>
          <div>
            {g.pessoas.map((p) => {
              const vinculada = confirmada(p);
              const sugerida = p.rhId ? undefined : sugestoes[p.id];
              const idFicha = p.rhId || sugerida;
              const ficha = idFicha ? retratos[idFicha] : null;
              const sugestao = !p.rhId && ficha?.nome && sugerida;
              const ocupada = sugestao && ocupadas.get(sugestao);
              const editando = editor?.id === p.id;
              return (
                <article className="ov-rh-pessoa" key={p.id} aria-label={p.nome}>
                  <div className="ov-rh-linha">
                    <div className="ov-rh-identidade">
                      <Iniciais nome={p.nome} foto={ocupada ? undefined : ficha?.fotoDataUrl} />
                      <span>
                        <b>{p.nome}</b>
                        <small>{p.cargo}</small>
                      </span>
                    </div>
                    <div className="ov-rh-ficha">
                      <b className={vinculada ? 'ov-rh-ok' : 'ov-rh-pendente'}>
                        {vinculada ? (
                          <>
                            <CircleCheck /> Vínculo confirmado
                          </>
                        ) : p.rhId ? (
                          'Ficha indisponível'
                        ) : sugestao ? (
                          'Sugestão para conferir'
                        ) : (
                          'Sem vínculo'
                        )}
                      </b>
                      <small>
                        {ocupada
                          ? 'Ficha já vinculada a ' + ocupada.nome
                          : ficha?.nome
                            ? ficha.nome + ' · ' + referencia(idFicha)
                            : p.rhId
                              ? referencia(p.rhId) + ' · Atualize o painel para conferir.'
                              : 'Procure a ficha no RH'}
                      </small>
                      {vinculada && !ficha.fotoDataUrl && <small>Sem foto no RH</small>}
                    </div>
                    {aoSalvar && !editando && (
                      <div className="ov-rh-acoes">
                        {p.rhId && (
                          <button
                            type="button"
                            className="ov-icon"
                            disabled={salvando}
                            title="Desvincular"
                            aria-label={'Desvincular ' + p.nome}
                            onClick={() => mudarEditor({ id: p.id, remover: true })}
                          >
                            <Link2Off />
                          </button>
                        )}
                        <button
                          type="button"
                          className="ov-btn"
                          disabled={salvando}
                          aria-label={'Buscar ficha do RH para ' + p.nome}
                          onClick={() => mudarEditor({ id: p.id })}
                        >
                          <UserSearch /> {p.rhId ? 'Trocar' : sugestao ? 'Buscar outra' : 'Buscar no RH'}
                        </button>
                        {sugestao && !ocupada && (
                          <button
                            type="button"
                            className="ov-primary"
                            disabled={salvando}
                            aria-label={'Confirmar vínculo de ' + p.nome + ' com ' + ficha.nome}
                            onClick={() => salvar(p, sugestao)}
                          >
                            <Check /> Confirmar
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  {aoSalvar &&
                    editando &&
                    (editor.remover ? (
                      <div className="ov-rh-editor">
                        <span>
                          Remover o vínculo de <b>{p.nome}</b>? A ficha do RH será mantida.
                        </span>
                        <div className="ov-rh-acoes">
                          <button
                            type="button"
                            className="ov-btn"
                            disabled={salvando}
                            onClick={() => mudarEditor()}
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            className="ov-btn ov-rh-remover"
                            disabled={salvando}
                            onClick={() => salvar(p, '')}
                          >
                            Desvincular
                          </button>
                        </div>
                      </div>
                    ) : (
                      <ProcurarFicha
                        pessoa={p}
                        servico={servico}
                        ocupadas={ocupadas}
                        retratos={retratos}
                        bloqueado={salvando}
                        fechar={() => mudarEditor()}
                        confirmar={(id) => salvar(p, id)}
                      />
                    ))}
                  {erro?.id === p.id && (
                    <p role="alert" className="ov-rh-erro">
                      {erro.texto}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </section>
  );
}
