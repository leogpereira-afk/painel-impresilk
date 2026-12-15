import {
  chaveEquipe,
  limparEquipe as limpar,
  validarEquipes,
} from '../../../supabase/functions/painel-organograma/modelo.mjs';
export { maxEquipes, validarEquipes } from '../../../supabase/functions/painel-organograma/modelo.mjs';

// Distingue uma equipe com o nome da opção de desvincular, inclusive em cadastros antigos.
export const rotuloEquipe = (nome) => (chaveEquipe(nome) === 'sem equipe' ? 'Equipe “' + nome + '”' : nome);

// Alterações imutáveis. Apenas o último rascunho é enviado ao salvar.
export function revisarEquipes(passos, pessoasDoSetor, { tipo, id, nome, destino, pessoaId }) {
  if (tipo === 'desfazer') return passos.length > 1 ? passos.slice(0, -1) : passos;
  const lista = validarEquipes(passos.at(-1), pessoasDoSetor);
  const origem = lista.find((e) => e.id === id);
  const alvo = lista.find((e) => e.id === destino);
  if (!origem && !['criar', 'atribuir'].includes(tipo)) throw Error('Escolha uma equipe válida.');
  let proxima;
  switch (tipo) {
    case 'criar':
      proxima = [...lista, { id, nome: limpar(nome), membros: [] }];
      break;
    case 'renomear':
      if (origem.nome === limpar(nome)) return passos;
      proxima = lista.map((e) => (e === origem ? { ...e, nome: limpar(nome) } : e));
      break;
    case 'atribuir': {
      if (!pessoasDoSetor.some((p) => p.id === pessoaId && p.ativo) || (!alvo && destino !== ''))
        throw Error('Confira a pessoa e a equipe selecionadas.');
      const atual = lista.find((e) => e.membros.includes(pessoaId));
      if (atual === alvo) return passos;
      proxima = lista.map((e) => {
        if (e === atual) return { ...e, membros: e.membros.filter((m) => m !== pessoaId) };
        if (e === alvo) return { ...e, membros: [...e.membros, pessoaId] };
        return e;
      });
      break;
    }
    case 'unir':
      if (!alvo || alvo === origem) throw Error('Escolha outra equipe para receber as pessoas.');
      proxima = lista
        .filter((e) => e !== origem)
        .map((e) => (e === alvo ? { ...e, membros: [...e.membros, ...origem.membros] } : e));
      break;
    case 'remover':
      proxima = lista.filter((e) => e !== origem);
      break;
    default:
      throw Error('Ação de equipe inválida.');
  }
  return [...passos, validarEquipes(proxima, pessoasDoSetor)];
}
