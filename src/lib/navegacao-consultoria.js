// O navegador entrega popstate na janela na ordem de inscrição. O roteador
// pode desmontar o formulário antes de um ouvinte criado pela própria ficha.
// Sem uma consultoria em edição, a navegação segue sem interceptação.
let guarda = null;
function conferir(evento) { guarda?.(evento); }

export function protegerVolta(verificar) {
  guarda = verificar;
  return () => { if (guarda === verificar) guarda = null; };
}

if (typeof window !== 'undefined') {
  window.addEventListener?.('popstate', conferir, true);
  if (import.meta.hot) import.meta.hot.dispose(() => window.removeEventListener('popstate', conferir, true));
}
