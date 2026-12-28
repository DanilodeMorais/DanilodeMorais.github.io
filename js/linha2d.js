// A mesma linha da abertura, desenhada em 2D: dois trilhos laranja com tábuas claras no meio.
export function linha(g, pts, larg, { tabuas = true, sombra = true, de = 0, ate = 1, cor = '#d9330f' } = {}) {
  if (pts.length < 2) return; const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const T = L.at(-1), a = T * de, b = T * ate, em = (d) => { let i = 1; while (i < L.length - 1 && L[i] < d) i++; const k = (d - L[i - 1]) / (L[i] - L[i - 1] || 1), p = pts[i - 1], q = pts[i], n = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, (q[0] - p[0]) / n, (q[1] - p[1]) / n]; };
  const lado = (s) => { g.beginPath(); const n = Math.max(2, Math.ceil((b - a) / 4)); for (let i = 0; i <= n; i++) { const [x, y, tx, ty] = em(a + ((b - a) * i) / n), px = x - ty * s, py = y + tx * s; i ? g.lineTo(px, py) : g.moveTo(px, py); } };
  g.save(); g.lineCap = g.lineJoin = 'round';
  if (sombra) { g.save(); g.translate(0, larg * 0.32); g.strokeStyle = 'rgb(0 0 0 / .11)'; for (const k of [1.7, 1.4, 1.1]) { g.lineWidth = larg * k; lado(0); g.stroke(); } g.restore(); }
  g.strokeStyle = '#6b2413'; g.lineWidth = larg * 0.8; lado(0); g.stroke();
  if (tabuas) { const passo = larg * 0.42; for (let d = Math.ceil(a / passo) * passo, n = Math.round(d / passo); d <= b; d += passo, n++) { const [x, y, tx, ty] = em(d); g.strokeStyle = ['#f3dfb8', '#e6cd9f', '#eed7ad', '#dcc192'][(n * 7) & 3]; g.lineWidth = passo * 0.8; g.lineCap = 'butt'; g.beginPath(); g.moveTo(x - ty * larg * 0.40, y + tx * larg * 0.40); g.lineTo(x + ty * larg * 0.40, y - tx * larg * 0.40); g.stroke(); } }
  g.lineCap = 'round'; for (const s of [-1, 1]) { g.strokeStyle = cor; g.lineWidth = larg * 0.24; lado(s * larg * 0.42); g.stroke(); }
  g.restore();
}
/** ajusta um canvas ao seu tamanho na tela e devolve o contexto em pixels de CSS */
export function folha(c) { const r = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); } const g = c.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); return { g, w, h }; }
/** roda um desenho a cada quadro só enquanto ele está na tela e ainda tem o que mexer */
export function ritmo(alvo, quadro) {
  let id = 0, antes = 0, perto = false; const f = (t) => { id = 0; const dt = Math.min(0.05, (t - antes) / 1000 || 0.016); antes = t; if (quadro(dt, t / 1000) !== false) pede(); }, pede = () => { if (!id && perto) { id = requestAnimationFrame(f); } };
  new IntersectionObserver(([i]) => { perto = i.isIntersecting; if (perto) { antes = performance.now(); pede(); } }, { rootMargin: '15% 0px' }).observe(alvo); new ResizeObserver(pede).observe(alvo); return pede;
}
