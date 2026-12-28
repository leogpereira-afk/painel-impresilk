// A posição salva pelos módulos pertence ao conteúdo entre as duas barras.
export function areaDoPainel() {
  return document.getElementById('conteudo-painel') || document.scrollingElement;
}
