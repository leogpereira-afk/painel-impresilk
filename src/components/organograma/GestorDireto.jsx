import { useEffect, useId, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { gestoresDisponiveis } from './cadastro.mjs';

export function BotaoGestor({ pessoa, contexto, ficha = false }) {
  const atual = contexto.chefia(pessoa);
  const nome = atual?.nome || 'Sem gestor informado';
  if (!contexto.editarGestor || contexto.inativas.has(pessoa.id) || !Number.isSafeInteger(pessoa.versaoRH))
    return ficha ? null : <span className="rh-coluna-gestor">{nome}</span>;
  return (
    <button
      type="button"
      className={'rh-editar-gestor' + (ficha ? '' : ' rh-coluna-gestor')}
      title="Alterar gestor direto no RH"
      aria-label={'Alterar gestor de ' + pessoa.nome}
      disabled={contexto.bloqueado}
      onClick={() => contexto.editarGestor(pessoa, atual)}
    >
      <span>{ficha ? 'Alterar gestor' : atual?.nome || 'Definir gestor'}</span>
      <Pencil aria-hidden="true" />
    </button>
  );
}

export function GestorDireto({ edicao, pessoas, contexto, salvar, fechar }) {
  const modal = useRef(null);
  const titulo = useId();
  const [escolha, escolher] = useState(edicao.anterior ?? '');
  const [gravando, gravar] = useState(false);
  const [erro, falha] = useState('');
  const pessoa = pessoas.find((p) => p.id === edicao.pessoaId);
  const opcoes = gestoresDisponiveis(pessoas, edicao.pessoaId, contexto.inativas).sort((a, b) =>
    a.nome.localeCompare(b.nome, 'pt-BR')
  );
  const mudou =
    edicao.versaoRH !== pessoa?.versaoRH ||
    edicao.versao !== contexto.versao ||
    contexto.inativas.has(edicao.pessoaId) ||
    !contexto.editarGestor;
  const invalido = escolha !== '' && !opcoes.some((p) => p.id === escolha);
  useEffect(() => {
    const el = modal.current;
    el.showModal();
    return () => el.close();
  }, []);
  const desabilitado =
    mudou || contexto.bloqueado || gravando || invalido || (escolha || null) === edicao.anterior;
  async function confirmar(e) {
    e.preventDefault();
    if (desabilitado) return;
    gravar(true);
    falha('');
    try {
      await salvar({ ...edicao, gestorId: escolha || null });
      fechar('Gestor de ' + edicao.nome + ' atualizado no RH.');
    } catch (ex) {
      falha(ex.message);
    } finally {
      gravar(false);
    }
  }
  return (
    <dialog
      className="rh-modal rh-gestor"
      ref={modal}
      aria-labelledby={titulo}
      onCancel={(e) => {
        e.preventDefault();
        if (!gravando) fechar();
      }}
    >
      <form onSubmit={confirmar}>
        <h2 id={titulo}>Alterar gestor direto</h2>
        <strong>{edicao.nome}</strong>
        <p>Gestor atual · {edicao.nomeAnterior || 'Sem gestor informado'}</p>
        <label>
          Novo gestor
          <select value={escolha} disabled={gravando || mudou} onChange={(e) => escolher(e.target.value)}>
            <option value="">Sem gestor direto</option>
            {invalido && (
              <option value={escolha} disabled>
                Fora do organograma
              </option>
            )}
            {opcoes.map((p) => (
              <option value={p.id} key={p.id}>
                {p.nome} · {p.cargo}
              </option>
            ))}
          </select>
        </label>
        <p>A troca atualiza o cadastro oficial do RH e o organograma. O setor e o cargo permanecem iguais.</p>
        {(mudou || erro) && (
          <p role="alert">{mudou ? 'A ficha mudou. Feche e abra novamente para conferir.' : erro}</p>
        )}
        <div className="ov-actions">
          <button type="button" className="ov-btn" disabled={gravando} onClick={() => fechar()}>
            Cancelar
          </button>
          <button className="ov-btn ov-primary" disabled={desabilitado}>
            {gravando ? 'Salvando…' : 'Salvar no RH'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
