const formatoUUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const limpar = (s) => (typeof s === 'string' ? s.trim().replace(/\s+/g, ' ') : '');
const chave = (s) =>
  limpar(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

// Distingue uma equipe com o nome da opção de desvincular, inclusive em cadastros antigos.
export const rotuloEquipe = (nome) => (chave(nome) === 'sem equipe' ? 'Equipe “' + nome + '”' : nome);

export const maxEquipes = 100;

// O chamador fornece só a lotação do setor. Ausência não altera o cadastro.
export function validarEquipes(equipes = [], pessoasDoSetor) {
  if (!Array.isArray(equipes) || equipes.length > maxEquipes)
    throw Error('Use uma lista de até 100 equipes por setor.');
  const disponiveis = new Set(pessoasDoSetor.filter((p) => p.ativo).map((p) => p.id));
  const ids = new Set(),
    nomes = new Set(),
    alocados = new Set();
  for (const e of equipes) {
    if (typeof e?.id !== 'string' || !formatoUUID.test(e.id) || ids.has(e.id.toLowerCase()))
      throw Error('Há equipes com identificação inválida ou repetida.');
    const nome = chave(e.nome);
    if (!nome || e.nome.length > 80 || e.nome.includes('\0'))
      throw Error('Informe um nome de equipe com até 80 caracteres.');
    if (nomes.has(nome)) throw Error('Já existe uma equipe com esse nome no setor.');
    ids.add(e.id.toLowerCase());
    nomes.add(nome);
    if (!Array.isArray(e.membros)) throw Error('Confira a lista de pessoas da equipe.');
    for (const id of e.membros) {
      if (typeof id !== 'string' || !disponiveis.has(id))
        throw Error('Escolha apenas pessoas ativas deste setor.');
      if (alocados.has(id)) throw Error('Cada pessoa só pode integrar uma equipe no setor.');
      alocados.add(id);
    }
  }
  return equipes;
}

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
