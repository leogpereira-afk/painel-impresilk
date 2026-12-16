import { useEffect, useRef, useState } from 'react';

function alvoEm(container, gesto) {
  const { x, y, origem } = gesto;
  const alvo = document.elementFromPoint(x, y);
  const linha = alvo?.closest('[data-linha-setor]');
  if (!linha || !container.contains(linha)) return null;
  const setor = linha.dataset.linhaSetor;
  if (origem.tipo === 'setor') return setor === origem.id ? null : { setor };
  const cartao = alvo.closest('[data-linha-pessoa]');
  if (!cartao) return { setor, antes: '' };
  if (cartao.dataset.linhaPessoa === origem.id) return null;
  const r = cartao.getBoundingClientRect();
  const depois = x > r.left + r.width / 2;
  return {
    setor,
    antes: (depois ? cartao.nextElementSibling : cartao)?.dataset.linhaPessoa || '',
    marca: cartao.dataset.linhaPessoa,
    depois,
  };
}

// O Painel pode ter rolagem própria, além da janela. Use o primeiro
// contêiner que ainda consiga rolar na direção do ponteiro.
function rolar(elemento, y) {
  for (let n = elemento.parentElement; n; n = n.parentElement) {
    const janela = n === document.scrollingElement;
    if (n.scrollHeight <= n.clientHeight || (!janela && !/auto|scroll/.test(getComputedStyle(n).overflowY)))
      continue;
    const r = n.getBoundingClientRect();
    const topo = janela ? 0 : Math.max(0, r.top);
    const fim = janela ? window.innerHeight : Math.min(window.innerHeight, r.bottom);
    const passo = Math.max(0, y - fim + 60) - Math.max(0, topo + 60 - y);
    if (!passo) continue;
    const antes = n.scrollTop;
    n.scrollTop += Math.sign(passo) * Math.min(16, Math.ceil(Math.abs(passo) / 3));
    if (antes !== n.scrollTop) return true;
  }
  return false;
}

export function useArrasteLinhas(soltar, limpar, bloqueado) {
  const painel = useRef(null);
  const fantasma = useRef(null);
  const atual = useRef(null);
  const ignorar = useRef(false);
  const [arraste, mostrar] = useState(null);

  function atualizar(g) {
    const alvo = alvoEm(painel.current, g);
    const chave = JSON.stringify(alvo);
    if (chave !== g.chave) {
      g.chave = chave;
      mostrar({ origem: g.origem, alvo });
    }
    const x = Math.max(6, Math.min(g.x + 12, window.innerWidth - 218));
    const y = g.y > window.innerHeight - 76 ? g.y - 68 : g.y + 12;
    fantasma.current.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
  }
  function rolagem(g) {
    if (atual.current !== g) return;
    if (rolar(painel.current, g.y)) atualizar(g);
    g.frame = requestAnimationFrame(() => rolagem(g));
  }
  function cancelar() {
    if (atual.current) cancelAnimationFrame(atual.current.frame);
    atual.current = null;
    mostrar(null);
  }
  useEffect(() => {
    const sair = (e) => {
      if (e.key === 'Escape') cancelar();
    };
    window.addEventListener('keydown', sair);
    window.addEventListener('blur', cancelar);
    return () => {
      window.removeEventListener('keydown', sair);
      window.removeEventListener('blur', cancelar);
      if (atual.current) cancelAnimationFrame(atual.current.frame);
    };
  }, []);

  function pegar(e, origem) {
    if (bloqueado || e.button !== 0 || !e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    atual.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, origem };
  }
  function mover(e) {
    const g = atual.current;
    if (!g || g.pointer !== e.pointerId) return;
    if (!g.movido) {
      if (Math.hypot(g.x - e.clientX, g.y - e.clientY) < 6) return;
      g.movido = true;
      ignorar.current = true;
      limpar();
      g.frame = requestAnimationFrame(() => rolagem(g));
    }
    g.x = e.clientX;
    g.y = e.clientY;
    atualizar(g);
  }
  function terminar(e) {
    const g = atual.current;
    if (!g || g.pointer !== e.pointerId) return;
    cancelar();
    if (!g.movido || bloqueado) return;
    const destino = alvoEm(painel.current, { ...g, x: e.clientX, y: e.clientY });
    if (destino) soltar(g.origem, destino);
  }
  return {
    arraste,
    pegar,
    fantasma,
    eventos: {
      ref: painel,
      onPointerDownCapture: () => {
        ignorar.current = false;
      },
      onPointerMove: mover,
      onPointerUp: terminar,
      onPointerCancel: cancelar,
      onLostPointerCapture: cancelar,
      onClickCapture: (e) => {
        if (ignorar.current && e.detail) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
    },
  };
}
