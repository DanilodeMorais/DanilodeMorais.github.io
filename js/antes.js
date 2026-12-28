// Arrastar a linha entre a versão recusada e a que ficou. O controle de verdade é um <input type=range>; a tela só desenha.
import { linha, folha, ritmo } from './linha2d.js';
export function antes({ secao, parado }) {
  const c = secao.querySelector('canvas'), faixa = secao.querySelector('input[type=range]'), botoes = [...secao.querySelectorAll('[data-cena]')], rot = secao.querySelectorAll('.versao');
  const imgs = {}; let cena = botoes[0].dataset.cena, velha = null, troca = 1, x = 0.5, v = 0, curva = 0, vc = 0, tocou = false;
  const carrega = (n) => imgs[n] ??= ['antes', 'depois'].map((q) => { const i = {}; fetch(`${c.dataset.pasta}${q}-${n}.webp`).then((r) => r.blob()).then((b) => createImageBitmap(b)).then((b) => { i.b = b; pede(); }).catch((e) => console.warn(e)); return i; });
  const cobre = (g, i, w, h, dx = 0) => { if (!i.b) return; const e = Math.max(w / i.b.width, h / i.b.height) * 1.03, iw = i.b.width * e, ih = i.b.height * e; g.drawImage(i.b, (w - iw) / 2 + dx, (h - ih) / 2, iw, ih); };
  const pede = ritmo(secao.querySelector('.quadro'), (dt) => {
    const { g, w, h } = folha(c); if (!w) return false;
    if (!tocou && !parado) { const r = c.getBoundingClientRect(), u = Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight + r.height * 0.4))); faixa.value = Math.round(1000 * (0.94 - 0.5 * u * u * (3 - 2 * u))); }
    const alvo = faixa.value / 1000;
    if (parado) { x = alvo; curva = 0; } else { v += ((alvo - x) * 190 - v * 20) * dt; x += v * dt; vc += ((-v * 0.5 - curva) * 120 - vc * 7) * dt; curva += vc * dt; }
    troca = parado ? 1 : Math.min(1, troca + dt * 2.6);
    const X = x * w, K = Math.max(-1, Math.min(1, curva)) * w * 0.12, pts = []; for (let i = 0; i <= 40; i++) { const u = i / 40; pts.push([X + K * Math.sin(u * Math.PI) + Math.sin(u * 5 + 0.6) * Math.min(26, w * 0.03), -20 + u * (h + 40)]); }
    const lado = (k, esq) => { g.save(); g.beginPath(); g.moveTo(esq ? 0 : w, -20); for (const p of pts) g.lineTo(p[0], p[1]); g.lineTo(esq ? 0 : w, h + 20); g.closePath(); g.clip(); if (velha && troca < 1) { cobre(g, imgs[velha][k], w, h); g.globalAlpha = troca; } cobre(g, imgs[cena][k], w, h, (0.5 - x) * w * (esq ? 0.02 : -0.02)); g.restore(); };
    lado(0, true); lado(1, false); linha(g, pts, Math.min(26, 16 + w * 0.008));
    const m = pts[20][0], my = h * 0.5; g.fillStyle = '#d9330f'; g.shadowColor = 'rgb(0 0 0 / .4)'; g.shadowBlur = 12; g.beginPath(); g.arc(m, my, 27, 0, 7); g.fill(); g.shadowBlur = 0; g.strokeStyle = '#fff'; g.lineWidth = 3; g.lineCap = g.lineJoin = 'round'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(m + s * 7, my - 7); g.lineTo(m + s * 14, my); g.lineTo(m + s * 7, my + 7); g.stroke(); }
    rot[0].style.opacity = Math.min(1, Math.max(0, (X - 90) / 60)); rot[1].style.opacity = Math.min(1, Math.max(0, (w - X - 130) / 60));
    return !parado && (!tocou || Math.abs(v) + Math.abs(vc) + Math.abs(curva) > 0.0008 || troca < 1 || Math.abs(alvo - x) > 0.0005);
  });
  carrega(cena); for (const e of ['input', 'pointerdown', 'keydown']) faixa.addEventListener(e, () => { tocou = true; pede(); });
  for (const b of botoes) b.addEventListener('click', () => { if (b.dataset.cena === cena) return; velha = cena; cena = b.dataset.cena; troca = 0; carrega(cena); for (const o of botoes) o.setAttribute('aria-pressed', o === b); pede(); });
  addEventListener('scroll', pede, { passive: true });
  new IntersectionObserver((r, o) => { if (r[0].isIntersecting) { botoes.forEach((b) => carrega(b.dataset.cena)); o.disconnect(); } }).observe(secao);
  return { get x() { return x; }, get cena() { return cena; } };
}
