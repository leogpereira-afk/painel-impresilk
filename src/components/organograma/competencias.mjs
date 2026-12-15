import { normalizar } from './organograma-motor.mjs';
import { registrar, validar } from './estrutura.mjs';

const chave = normalizar;
const possui = (lista, nome) => lista.some((s) => chave(s) === chave(nome));

export function matrizDoSetor(setor) {
  const equipe = setor.equipe.filter((p) => p.ativo && p.setorId === setor.id);
  const nomes = new Map();
  for (const nome of setor.skills) {
    if (!nomes.has(chave(nome))) nomes.set(chave(nome), nome);
  }
  const colunas = [...nomes.values()].map((nome) => {
    const titulares = equipe.filter((p) => possui(p.skills, nome));
    const presentes = titulares.filter((p) => !p.ausente).length;
    return {
      nome,
      ids: new Set(titulares.map((p) => p.id)),
      presentes,
      ausentes: titulares.length - presentes,
    };
  });
  const lacunas = colunas.filter((c) => !c.presentes);
  const extras = new Map();
  for (const nome of equipe.flatMap((p) => p.skills)) {
    if (!nomes.has(chave(nome)) && !extras.has(chave(nome))) extras.set(chave(nome), nome);
  }
  return { equipe, colunas, lacunas, extras: [...extras.values()] };
}

// O relatório contém fotos, indicadores e campos calculados. A confirmação
// recebe apenas IDs e texto e sempre refaz a operação na estrutura bruta.
export function alterarCompetencia(estado, { setorId, pessoaId, nome, incluir }, em) {
  const setor = estado.setores.find((s) => s.ativo && s.id === setorId);
  if (!setor || typeof incluir !== 'boolean') throw Error('Confira o setor e tente novamente.');
  const individual = pessoaId !== undefined;
  const alvo = individual
    ? estado.pessoas.find((p) => p.id === pessoaId && p.ativo && p.setorId === setorId)
    : setor;
  if (!alvo) throw Error('A pessoa não está mais neste setor. Atualize a matriz.');
  if (typeof nome !== 'string' || !nome.trim() || nome.trim().length > 100 || /[\0,;\n\r]/.test(nome)) {
    throw Error('Informe uma competência por vez, com até 100 caracteres.');
  }
  const requerida = setor.skills.find((s) => chave(s) === chave(nome));
  if (individual && !requerida) throw Error('Essa competência não consta mais entre as necessárias.');
  const habilidade = requerida || nome.trim();
  if (possui(alvo.skills, habilidade) === incluir) {
    throw Error(incluir ? 'Essa competência já está registrada.' : 'Essa competência já foi retirada.');
  }
  if (incluir && alvo.skills.length >= 100) throw Error('Limite de 100 competências atingido.');
  const skills = incluir
    ? [...alvo.skills, habilidade]
    : alvo.skills.filter((s) => chave(s) !== chave(habilidade));
  const novo = registrar(estado, individual ? 'pessoas' : 'setores', { ...alvo, skills }, em);
  const acao = individual
    ? (incluir ? 'Competência confirmada' : 'Competência retirada') + ' · ' + alvo.nome
    : incluir
      ? 'Requisito incluído'
      : 'Requisito retirado';
  novo.historico[0].acao = [acao, habilidade, setor.nome].join(' · ');
  return validar(novo);
}

const exemplos = new Map(
  Object.entries({
    diretoria: ['Planejamento de metas', 'Análise de resultados', 'Gestão de equipes'],
    comercial: [
      'Qualificação de clientes',
      'Levantamento de medidas',
      'Precificação',
      'Negociação',
      'Acompanhamento de propostas',
    ],
    recepcao: ['Triagem de pedidos', 'Registro do primeiro contato', 'Encaminhamento de clientes'],
    financeiro: ['Conciliação bancária', 'Cobrança', 'Conferência de ponto', 'Conferência de folha'],
    arte: ['Arte final', 'Vetorização', 'Fechamento de arquivos', 'Prova de cor'],
    producao: ['Sequenciamento de O.S.', 'Planejamento de capacidade', 'Conferência de prazos'],
    impressao: ['Gestão de cores', 'Preparação de arquivos para impressão', 'Conferência de mídia'],
    laser: ['Preparação de vetores', 'Impressão UV', 'Conferência de acabamento'],
    acabamento: ['Laminação', 'Aplicação de vinil', 'Conferência de medidas'],
    router: ['Leitura de desenhos', 'Aproveitamento de chapas', 'Conferência dimensional'],
    serralheria: ['Leitura de projetos', 'Conferência de esquadro', 'Inspeção de estruturas'],
    montagem: ['Montagem de letras caixa', 'Conferência de gabaritos', 'Inspeção de acabamento'],
    pintura: ['Preparação de superfícies', 'Acerto de cores', 'Inspeção de acabamento'],
    instalacao: ['Vistoria técnica', 'Conferência de medidas', 'Leitura de projeto', 'Registro de entrega'],
  })
);
export function sugestoesDoSetor(setor, extras = []) {
  const existentes = [...setor.skills, ...extras];
  return (exemplos.get(setor.id) || []).filter((x) => !possui(existentes, x));
}
export function emComum(titular, candidato) {
  if (!titular.skills.length || !candidato.skills.length) return '';
  const total = new Set(titular.skills.map(chave));
  const iguais = [...total].filter((k) => possui(candidato.skills, k)).length;
  return iguais + ' de ' + total.size + ' em comum com o titular';
}

// Ensaio isolado. Só vínculos explícitos valem como substituição.
// Uma pessoa no mesmo cargo pode dividir a carga, sem ser substituta formal.
export function simularAusencia(setores, id) {
  const setor = setores.find((s) => s.equipe.some((p) => p.id === id && p.ativo && !p.ausente));
  if (!setor) return null;
  const titular = setor.equipe.find((p) => p.id === id);
  const presentes = setor.equipe.filter((p) => p.ativo && !p.ausente && p.id !== id);
  const substitutos = titular.backups.filter((p) => p.ativo && !p.ausente);
  const mesmoCargo = presentes.filter((p) => chave(p.cargo) === chave(titular.cargo));
  const perdidas = matrizDoSetor(setor)
    .colunas.filter((c) => c.presentes === 1 && c.ids.has(id))
    .map((c) => c.nome);
  const dependentes = setores.flatMap((s) =>
    s.equipe
      .filter((p) => {
        const opcoes = p.backups.filter((b) => b.ativo && !b.ausente);
        return p.ativo && opcoes.length === 1 && opcoes[0].id === id;
      })
      .map((p) => ({ nome: p.nome, setor: s.nome, ausente: p.ausente }))
  );
  return { setor, titular, presentes, substitutos, mesmoCargo, perdidas, dependentes };
}
