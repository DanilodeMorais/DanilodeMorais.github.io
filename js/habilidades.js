// Cada habilidade mostra um número da visita da própria pessoa, lido das áreas que ela acabou de usar.
export function habilidades({ secao, textos }) {
  const lang = document.documentElement.lang, num = (n) => Math.round(n).toLocaleString(lang), alvo = {}; for (const li of secao.querySelectorAll('[data-sabe]')) alvo[li.dataset.sabe] = [li.querySelector('b'), li.querySelector('a span')];
  let modo = matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse', perto = false, id = 0, quadros = 0, desde = 0, fps = 0;
  addEventListener('pointerdown', (e) => { modo = e.pointerType || 'mouse'; }, { capture: true, passive: true }); addEventListener('keydown', (e) => { if (!e.metaKey && !e.ctrlKey && !e.altKey) modo = 'teclado'; }, true);
  const poe = (k, n, t) => { const [b, s] = alvo[k]; if (b.textContent !== n) b.textContent = n; if (s.textContent !== t) s.textContent = t; };
  function mostra() {
    const a = window.areas ?? {}, r = window.corrida?.recorde || 0; r ? poe('jogo', num(r), textos.jogo) : poe('jogo', '', textos.semJogo);
    if (fps) poe('tela', num(fps), textos.tela); if (a.barbearia) poe('negocio', 'R$ ' + num(a.barbearia.total().lucro), textos.negocio);
    const R = a.cidade?.rota, f = a.cidade?.fechadas; R ? poe('conta', num(R.min), (f ? (f === 1 ? textos.conta1 : textos.conta) : textos.conta0).replace('{p}', R.ordem.length - 2).replace('{f}', f)) : poe('conta', '', textos.semRota);
    poe('todos', textos.modos[modo] ?? textos.modos.mouse, textos.todos);
  }
  // os quadros são contados de verdade, e só enquanto esta parte está na tela
  const conta = (t) => { if (!perto) return; id = requestAnimationFrame(conta); if (!desde) { desde = t; quadros = 0; return; } quadros++; if (t - desde >= 700) { fps = (quadros * 1000) / (t - desde); desde = t; quadros = 0; mostra(); } };
  new IntersectionObserver(([i]) => { perto = i.isIntersecting; cancelAnimationFrame(id); desde = 0; if (perto) { mostra(); id = requestAnimationFrame(conta); } }).observe(secao.querySelector('.sei'));
  return { mostra, get fps() { return fps; } };
}
