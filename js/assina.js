// O fim da linha: o visitante desenha a dele e o ciclista passa por ela.
import { linha, folha, ritmo } from './linha2d.js';
export function assina({ secao, parado }) {
  const c = secao.querySelector('canvas'), limpa = secao.querySelector('[data-limpar]'); let pts = [], minha = false, desenhando = false, s = 0, v = 60, L = [0], img = null, rastro = null, larg = 0, revela = 0, rastroNovo = false;
  // decodificada fora da linha principal, só quando esta parte se aproxima
  new IntersectionObserver(([i], o) => { if (!i.isIntersecting) return; o.disconnect(); fetch(c.dataset.piloto).then((r) => r.blob()).then((b) => createImageBitmap(b)).then((b) => { img = b; pede(); }).catch((e) => console.warn(e)); }, { rootMargin: '150% 0px' }).observe(secao);
  addEventListener('linha:corrida', (e) => { if (minha) return; rastro = e.detail.rastro; rastroNovo = true; pede(); });
  const mede = () => { L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); }, alisa = (p) => { for (let k = 0; k < 3; k++) p = p.map((q, i) => (i && i < p.length - 1 ? [(p[i - 1][0] + q[0] * 2 + p[i + 1][0]) / 4, (p[i - 1][1] + q[1] * 2 + p[i + 1][1]) / 4] : q)); return p; };
  const em = (d) => { let i = 1; while (i < L.length - 1 && L[i] < d) i++; const k = (d - L[i - 1]) / (L[i] - L[i - 1] || 1), p = pts[i - 1], q = pts[i], n = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, (q[0] - p[0]) / n, (q[1] - p[1]) / n]; };
  function padrao(w, h) {                       // sem desenho ainda: o relevo da corrida dele ou, se não jogou, umas ondas
    pts = []; const n = 120, y0 = h * 0.40, dy = h * 0.34;
    if (rastro?.length > 30) { const m = rastro.slice(0, 260), a = m[0], b = m.at(-1), q = m.map((p) => p[1] - (a[1] + ((b[1] - a[1]) * (p[0] - a[0])) / (b[0] - a[0]))), lo = Math.min(...q), hi = Math.max(...q); for (let i = 0; i <= n; i++) { const j = Math.min(m.length - 1, Math.round((i / n) * (m.length - 1))); pts.push([-30 + ((w + 60) * i) / n, y0 + (i / n) * dy * 0.45 + (1 - (q[j] - lo) / (hi - lo || 1)) * dy * 0.75]); } pts = alisa(pts); }
    else for (let i = 0; i <= n; i++) { const u = i / n; pts.push([-30 + (w + 60) * u, y0 + dy * (u * 0.75 + 0.24 * Math.sin(u * 11 + 0.8) * (1 - u * 0.4))]); }
    mede(); s = 0; v = 90; revela = parado ? 1 : 0;
  }
  const pede = ritmo(c, (dt) => {
    const { g, w, h } = folha(c); if (!w) return false; if (!minha && (w !== larg || rastroNovo)) { padrao(w, h); rastroNovo = false; } larg = w;
    if (!desenhando) revela = Math.min(1, revela + dt / 1.1); linha(g, pts, w < 700 ? 15 : 20, { ate: desenhando || minha ? 1 : revela });
    if (!desenhando && img && L.at(-1) > 60 && revela > 0.25) {
      const tam = Math.min(150, w * 0.3), meia = tam * 0.19, fim = L.at(-1); if (parado) s = fim * 0.45; else { const q = em(s); v += (430 * q[3] - v * 0.55 + (v < 120 ? 260 : 0)) * dt; v = Math.max(70, Math.min(620, v)); s += v * dt; if (s > fim + 60) { s = 0; v = 90; } }
      const a = em(Math.max(0, Math.min(fim, s - meia))), b = em(Math.min(fim, s + meia)), ang = Math.atan2(b[1] - a[1], b[0] - a[0]), re = b[0] < a[0], x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, col = Math.sin(re ? Math.PI - ang : ang) > 0.35 ? 13 : Math.floor(s / 11) % 12;
      if (s < fim) { g.save(); g.translate(x, y); g.rotate(re ? ang + Math.PI : ang); if (re) g.scale(-1, 1); g.drawImage(img, (col % 8) * 384, Math.floor(col / 8) * 384, 384, 384, -tam / 2, -tam * 0.8255 - (w < 700 ? 6 : 9), tam, tam); g.restore(); }
    }
    return !parado || desenhando;
  });
  const ponto = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  c.addEventListener('pointerdown', (e) => { if (e.button) return; c.setPointerCapture(e.pointerId); desenhando = true; minha = true; pts = [ponto(e)]; secao.classList.add('desenhou'); pede(); });
  c.addEventListener('pointermove', (e) => { if (!desenhando) return; for (const q of e.getCoalescedEvents?.() ?? [e]) { const p = ponto(q), u = pts.at(-1); if (Math.hypot(p[0] - u[0], p[1] - u[1]) > 5) pts.push(p); } pede(); });
  const solta = () => { if (!desenhando) return; desenhando = false; if (pts.length < 6) { volta(); return; } pts = alisa(alisa(pts)); mede(); s = 0; v = 90; revela = 1; pede(); }; for (const e of ['pointerup', 'pointercancel']) c.addEventListener(e, solta);
  const volta = () => { minha = false; larg = 0; secao.classList.remove('desenhou'); pede(); }; limpa.addEventListener('click', volta);
  return { get minha() { return minha; }, get s() { return s; }, get pontos() { return pts.length; } };
}
