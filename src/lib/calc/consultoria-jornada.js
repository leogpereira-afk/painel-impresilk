// Referência editável. Os objetivos orientam a equipe e nunca definem datas nem resultados.
export const JORNADA_LIDERANCAS = [
  ['Diagnóstico', 'Mapear a rotina atual, os desafios da equipe e o resultado esperado.'],
  ['Avaliação individual', 'Registrar a linha de base de cada participante com evidências.'],
  ['Perfil comportamental', 'Identificar padrões de comunicação e situações de desenvolvimento.'],
  ['Plano de desenvolvimento', 'Definir com cada participante uma meta, uma ação prática e uma data de revisão.'],
  ['Capacitação', 'Aplicar as ferramentas e documentar o aprendizado de cada encontro.'],
  ['Aplicação prática', 'Observar a aplicação no trabalho e reunir exemplos de resultado.'],
  ['Acompanhamento', 'Revisar os compromissos, devolver as avaliações e tratar impedimentos.'],
  ['Reavaliação', 'Comparar as avaliações inicial e atual nos mesmos critérios.'],
  ['Consolidação', 'Validar as mudanças com a equipe e definir como sustentá-las.'],
  ['Encerramento', 'Entregar o relatório final e combinar a próxima revisão com a Direção.'],
];

const chave = (s) => s.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function etapasSugeridas(etapas) {
  const atuais = new Set(etapas.map((e) => chave(e.titulo)));
  return JORNADA_LIDERANCAS.filter(([titulo]) => !atuais.has(chave(titulo)));
}

export function adicionarJornada(ficha, titulos, gerarId = () => crypto.randomUUID()) {
  const novas = etapasSugeridas(ficha.etapas).filter(([titulo]) => titulos.includes(titulo));
  if (!novas.length) return ficha;
  if (!ficha.envolvidos.some((p) => p.rhId === ficha.responsavelRhId))
    throw Error('Defina o responsável da consultoria antes de incluir as etapas.');
  if (novas.length + ficha.etapas.length > 100) throw Error('A ficha aceita até 100 etapas.');
  return {
    ...ficha,
    etapas: [...ficha.etapas, ...novas.map(([titulo, descricao]) => ({
      id: gerarId(), titulo, descricao, responsavelRhId: ficha.responsavelRhId,
      situacao: 'pendente', progresso: 0, prazo: '', nota: '', dependeDe: [],
      inicioPrevisto: '', inicioReal: '', fimReal: '',
    }))],
  };
}

// A ordem é visual. Reordenar não altera as dependências, que são por ID.
export function moverEtapa(etapas, id, sentido) {
  const i = etapas.findIndex((e) => e.id === id);
  const j = i + sentido;
  if (i < 0 || ![-1, 1].includes(sentido) || j < 0 || j >= etapas.length) return etapas;
  const ordenadas = etapas.slice();
  [ordenadas[i], ordenadas[j]] = [ordenadas[j], ordenadas[i]];
  return ordenadas;
}
