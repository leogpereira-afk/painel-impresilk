import { idsLideres } from './organograma-lideranca.mjs';
import { realocar } from './mapa.mjs';
import { validar } from './estrutura.mjs';

export function pendenciasDaTroca(estado, id, destino) {
  const pessoa = estado.pessoas.find((p) => p.ativo && p.id === id);
  if (!pessoa || pessoa.setorId === destino) return [];
  const origem = estado.setores.find((s) => s.id === pessoa.setorId);
  const afetados = [];
  if (idsLideres(origem).includes(id))
    afetados.push(origem.gerentes?.includes(id) ? 'gerência' : 'liderança');
  for (const grupo of origem.equipes || []) {
    if (grupo.membros.includes(id)) afetados.push('equipe ' + grupo.nome);
  }
  if (estado.cobertura.some((c) => c.titularId === id || c.substitutoId === id))
    afetados.push('cobertura de postos');
  if (pessoa.vinculo) afetados.push('vínculo comercial');
  return afetados;
}

// A ficha pode ocupar mais de uma linha de texto. O meio de cada ficha
// define a inserção, inclusive quando o ponteiro está no espaço entre duas.
export function posicaoVertical(fichas, y) {
  const seguinte = fichas.find((f) => y <= f.top + f.height / 2);
  if (seguinte) return { antes: seguinte.id, marca: seguinte.id, depois: false };
  const ultima = fichas.at(-1);
  return ultima ? { antes: '', marca: ultima.id, depois: true } : { antes: '' };
}

export function moverNaLinha(estado, id, destino, antes, em) {
  if (!estado.setores.some((s) => s.id === destino && s.ativo)) throw Error('Escolha um setor ativo.');
  const ordem = estado.pessoas.filter((p) => p.ativo && p.setorId === destino).map((p) => p.id);
  if (antes && !ordem.includes(antes)) throw Error('A equipe mudou. Escolha a posição de novo.');
  const indice = ordem.indexOf(id);
  if (indice >= 0 && (antes === id || (ordem[indice + 1] || '') === antes)) return estado;
  return realocar(estado, id, destino, antes, em);
}

// O documento existente persiste a ordem dos arrays. Não tocar em pai nem nas coordenadas do mapa.
export function trocarLinhas(estado, origem, destino, em) {
  const setores = [...estado.setores];
  const indice = (id) => setores.findIndex((s) => s.id === id && s.ativo);
  const a = indice(origem),
    b = indice(destino);
  if (a < 0 || b < 0) throw Error('Escolha dois setores ativos.');
  if (a === b) return estado;
  const acao = 'Troca de cartões · ' + setores[a].nome + ' e ' + setores[b].nome;
  [setores[a], setores[b]] = [setores[b], setores[a]];
  return validar({ ...estado, setores, historico: [{ em, acao }, ...estado.historico] });
}

// A confirmação do servidor pode acrescentar entradas ao histórico, mas
// uma mudança nos dados de outra aba invalida o desfazer desta tela.
export function assinatura(estado) {
  const dados = [estado.setores, estado.pessoas, estado.cobertura, estado.vagas, estado.parametros];
  // A recomposição pode devolver os mesmos campos em outra ordem.
  // A ordem dos setores e das pessoas, por outro lado, faz parte do quadro.
  return JSON.stringify(dados, (_, valor) => {
    if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return valor;
    return Object.fromEntries(
      Object.keys(valor)
        .sort()
        .map((chave) => [chave, valor[chave]])
    );
  });
}
