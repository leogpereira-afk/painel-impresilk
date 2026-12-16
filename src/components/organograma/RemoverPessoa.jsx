import { UserRoundMinus } from 'lucide-react';

export default function RemoverPessoa({ pessoa, alterar, compacto = false, aoRemover }) {
  if (!alterar) return null;
  const texto = 'Inativar no organograma';
  return (
    <button
      type="button"
      className={compacto ? 'ov-remover-pessoa' : 'ov-btn ov-remover-pessoa'}
      title={texto}
      aria-label={compacto ? 'Inativar ' + pessoa.nome + ' no organograma' : texto}
      onClick={async () => {
        if (await alterar(pessoa, false)) aoRemover?.();
      }}
    >
      <UserRoundMinus aria-hidden="true" />
      {!compacto && texto}
    </button>
  );
}
