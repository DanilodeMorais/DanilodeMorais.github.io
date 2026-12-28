// Regras do minijogo, sem nada de tela: a pista, a física e a pontuação. Dá para rodar no Node (testes/corrida.mjs).
import { tracado } from './pista.js';

export const TEMPO = 45, PASSO = 1 / 120, METRO = 3.15;          // METRO: quanto vale uma unidade da pista, pela altura do ciclista
const G = 6.4, FAIXA = 0.5;

/** monta o percurso: sempre o mesmo, para a pontuação valer entre uma tentativa e outra */
export function percurso() {
  let x = -4, y = 0, z = 0, pts = [], semente = 20;
  const trechos = [], aros = [], voltas = [];
  const sorte = (a, b) => { semente = (semente * 1664525 + 1013904223) >>> 0; return a + (b - a) * (semente / 4294967296); };
  const poe = (px, py) => { z *= 0.965; pts.push([px, py, z]); };
  const faz = (L, f) => { const n = Math.ceil(L / 0.06), x0 = x, y0 = y; for (let i = 1; i <= n; i++) poe(x0 + (L * i) / n, y0 + f(i / n)); x = x0 + L; y = y0 + f(1); };
  const desce = (L, h) => faz(L, (u) => -h * (1 - Math.cos(Math.PI * u)) / 2), sobe = (L, h) => faz(L, (u) => h * (1 - Math.cos(Math.PI * u)) / 2), reto = (L) => faz(L, () => 0);
  const rampa = (L, h) => faz(L, (u) => h * (1 - Math.cos((Math.PI * u) / 2))), pouso = (L, h) => faz(L, (u) => -h * Math.sin((Math.PI * u) / 2));
  const aro = (dx, dy) => aros.push([x + dx, y + dy]);
  const vao = (L, queda) => { trechos.push(pts); x += L; y -= queda; z = 0; pts = [[x, y, 0]]; };
  const looping = (r) => { const a0 = pts.length, x0 = x, y0 = y, n = 150; for (let i = 1; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI * 2; pts.push([x0 + Math.cos(a) * r, y0 + r + Math.sin(a) * r, -FAIXA * (i / n)]); } z = -FAIXA; voltas.push([trechos.length, a0, pts.length]); };
  pts.push([x, y, 0]);
  // primeiros segundos: só embalar e soltar
  reto(5); desce(8, 3.4); sobe(4.2, 1.5); aro(1.6, 1.0); desce(8, 3.6); sobe(4.2, 1.7); desce(7, 2.8); reto(3); looping(1.25); reto(3.5);
  desce(8, 3.6); rampa(3.2, 1.35); aro(2.6, 1.05); vao(5.4, 0.9); pouso(6, 2.6); reto(1.5);
  // daí em diante, ondas cada vez maiores, com vãos e loopings no meio
  for (let i = 0; i < 26; i++) {
    const f = 1 + Math.min(0.55, i * 0.04), h = sorte(3.0, 3.9) * f;
    desce(sorte(7, 9) * f, h);
    if (i % 5 === 2) { rampa(3.3, 1.45); aro(3.0, 1.2); vao(sorte(6.6, 8.2), sorte(0.9, 1.4)); pouso(6.5, 2.8); reto(1.5); }
    else if (i % 5 === 4) { reto(2); looping(sorte(1.2, 1.6)); reto(3); }
    else { sobe(sorte(3.8, 4.8) * f, h * sorte(0.40, 0.52)); if (i % 2 === 0) aro(sorte(1.4, 2.6), sorte(1.0, 1.7)); }
  }
  reto(20); trechos.push(pts);
  const T = trechos.map((p, i) => {
    const t = tracado(p, 0.05), n = t.P.length; t.volta = voltas.filter((v) => v[0] === i).map((v) => { const a = p[v[1]], b = p[v[2] - 1], acha = (q, de) => { let m = 1e9, k = 0; for (let j = de; j < n; j++) { const d = Math.hypot(t.P[j][0] - q[0], t.P[j][1] - q[1], (t.P[j][2] - q[2]) * 3); if (d < m) { m = d; k = j; } if (d > m + 3) break; } return k; }; const ia = acha(a, 0); return [ia, acha(b, ia + 20)]; });
    t.x0 = t.P[0][0]; t.x1 = t.P[n - 1][0]; t.porX = new Int32Array(Math.ceil((t.x1 - t.x0) / 0.05) + 2).fill(-1);
    for (let j = 0; j < n; j++) if (!t.volta.some((v) => j > v[0] && j < v[1])) t.porX[Math.round((t.P[j][0] - t.x0) / 0.05)] = j;
    for (let j = 1; j < t.porX.length; j++) if (t.porX[j] < 0) t.porX[j] = t.porX[j - 1];
    return t;
  });
  // linha média do terreno: o cânion desce junto com a pista
  const fim = T.at(-1).x1, m = []; for (let q = -8; q <= fim + 8; q += 2) { let s = 0, c = 0; for (const t of T) for (let k = q - 14; k <= q + 14; k += 2) if (k >= t.x0 && k <= t.x1) { s += t.P[t.porX[Math.round((k - t.x0) / 0.05)]][1]; c++; } m.push(c ? s / c : m.at(-1)); }
  const base = (q) => { const f = Math.min(m.length - 1.01, Math.max(0, (q + 8) / 2)), i = f | 0; return m[i] + (m[i + 1] - m[i]) * (f - i) - 0.9; };
  for (const t of T) t.base = base;
  return { T, aros, base, fim };
}

const perto = (a) => { a = (a + Math.PI) % (Math.PI * 2); return (a < 0 ? a + Math.PI * 2 : a) - Math.PI; };

export function corrida(mapa, avisa = () => {}) {
  const e = { k: 0, s: 1.5, v: 5, chao: true, p: [0, 0, 0], ang: 0, vx: 0, vy: 0, carga: 0, giro: 0, gira: 0, ar: 0, queda: 0, tempo: TEMPO, pontos: 0, metros: 0, combo: 1, pegos: new Set(), fim: false, segura: false, rastro: [], pulou: false, maior: 0, mortais: 0, topoV: 0 };
  const chaoEm = (x) => { for (const [k, t] of mapa.T.entries()) if (x >= t.x0 && x <= t.x1) { const j = t.porX[Math.round((x - t.x0) / 0.05)]; return { k, j, y: t.P[j][1], T: t.T[j] }; } return null; };
  const voa = (vx, vy) => { e.chao = false; e.vx = vx; e.vy = vy; e.giro = 0; e.gira = 0; e.ar = 0; e.pulou = false; };
  const ganha = (n, tipo, extra) => { const g = Math.round(n * e.combo); e.pontos += g; avisa(tipo, g, extra); };
  const cai = (motivo) => { e.pontos = Math.max(0, e.pontos - 120); e.queda = 1.05; e.combo = 1; e.v = 2.6; avisa('queda', 0, motivo); };

  e.passo = (segura) => {
    const dt = PASSO, solta = e.segura && !segura; e.segura = segura;
    if (e.fim) { segura = false; e.v = Math.max(0, e.v - 6 * dt); } else { e.tempo -= dt; if (e.tempo <= 0) { e.tempo = 0; e.fim = true; avisa('fim'); } }
    if (e.queda > 0) e.queda = Math.max(0, e.queda - dt);
    if (e.chao) {
      const t = mapa.T[e.k], q = t.em(e.s), i = e.s / t.passo, emVolta = t.volta.some((v) => i >= v[0] - 6 && i <= v[1] + 2), peso = segura && !e.queda ? 1.85 : 1;
      e.carga = segura ? Math.min(1, e.carga + dt * 2.4) : e.carga;
      let a = -G * q.t[1] * (emVolta ? 0.55 : peso) - (segura ? 0.0125 : 0.018) * e.v * e.v - 0.15;
      if (!e.fim && !e.queda && e.v < 3.8) a += 3.4;
      e.v = Math.max(e.fim ? 0 : 1.6, Math.min(15, e.v + a * dt)); if (emVolta && !e.fim) e.v = Math.max(5.2, e.v);
      const frente = t.em(Math.min(t.comprimento, e.s + 0.12)), curva = perto(Math.atan2(frente.t[1], frente.t[0]) - Math.atan2(q.t[1], q.t[0])) / 0.12;
      if (!e.queda && !emVolta && solta) { const j = 1.5 + 2.9 * e.carga; voa(q.t[0] * e.v + q.n[0] * j * 0.55, q.t[1] * e.v + q.n[1] * j); e.pulou = true; avisa('salto'); }
      else if (!emVolta && -curva * e.v * e.v > G * q.n[1] * peso * 1.12) voa(q.t[0] * e.v, q.t[1] * e.v);
      if (!segura) e.carga = 0;
      e.s += e.v * dt; e.p = e.chao ? t.em(e.s).p : [q.p[0], q.p[1] + 0.01, q.p[2]]; e.ang = Math.atan2(q.t[1], q.t[0]);
      if (e.chao && e.s >= t.comprimento) { if (e.k === mapa.T.length - 1) { e.s = t.comprimento; e.v = 0; } else voa(q.t[0] * e.v, q.t[1] * e.v); }
    } else {
      e.ar += dt; e.vy -= G * dt; const x = e.p[0] + e.vx * dt, y = e.p[1] + e.vy * dt;
      if (segura && !e.queda && !e.fim) e.gira = Math.min(8.4, e.gira + 34 * dt);
      else { e.gira *= Math.exp(-dt * 9); const f = chaoEm(x + e.vx * 0.12), alvo = f && y - f.y < 2.2 ? Math.atan2(f.T[1], f.T[0]) : Math.max(-0.62, Math.min(0.7, Math.atan2(e.vy, e.vx))), d = perto(alvo - e.ang); e.ang += d * (1 - Math.exp(-dt * 4.2)); }
      e.ang += e.gira * dt; e.giro += e.gira * dt; e.p = [x, y, e.p[2] * Math.exp(-dt * 3)];
      const c = chaoEm(x);
      if (c && y <= c.y) {
        if (c.y - y > 0.9) { e.p = [x, y, 0]; cai('vao'); e.vx = 0; const t = mapa.T[c.k]; e.k = c.k; e.s = 1; e.chao = true; e.v = 2; }        // bateu na quina do trecho seguinte
        else {
          const inc = Math.atan2(c.T[1], c.T[0]), d = Math.abs(perto(e.ang - inc)), voltas = Math.floor((e.giro + 1.3) / (Math.PI * 2)), ar = e.ar;
          e.chao = true; e.k = c.k; e.s = c.j * mapa.T[c.k].passo; e.v = Math.max(1.6, e.vx * c.T[0] + e.vy * c.T[1]); e.carga = 0; e.maior = Math.max(e.maior, ar);
          const impacto = Math.max(0, e.vx * c.T[1] - e.vy * c.T[0]);
          if (e.queda || e.fim) { /* ainda rolando */ }
          else if (d > 0.95) cai('pouso');
          else {
            if (voltas > 0) { e.mortais += voltas; ganha(75 * voltas * (voltas + 1), 'mortal', voltas); e.combo = Math.min(5, e.combo + voltas); }
            if (d < 0.4) { if (ar > 0.45) { e.v = Math.min(15, e.v * 1.03 + (voltas ? 1.1 : 0.35)); if (!voltas && e.pulou) ganha(20, 'limpo'); } } else { e.v *= 0.86; if (voltas === 0) e.combo = 1; }
            avisa('pouso', 0, impacto);
          }
        }
      } else if (y < mapa.base(x) - 1.5) { const k = mapa.T.findIndex((t) => t.x0 > x - 0.5); if (k >= 0) { e.k = k; e.s = 1; e.chao = true; e.p = mapa.T[k].em(1).p; cai('vao'); e.v = 3; } }
    }
    for (const [i, a] of mapa.aros.entries()) if (!e.pegos.has(i) && Math.abs(e.p[0] - a[0]) < 0.35 && Math.abs(e.p[1] + 0.35 - a[1]) < 0.95) { e.pegos.add(i); ganha(60, 'aro', i); }
    e.topoV = Math.max(e.topoV, e.chao ? e.v : Math.hypot(e.vx, e.vy)); const m = Math.max(0, Math.floor(e.p[0] * METRO)); if (!e.fim && m > e.metros) { e.pontos += m - e.metros; e.metros = m; }
    if (!e.rastro.length || e.p[0] - e.rastro.at(-1)[0] > 0.5) e.rastro.push([e.p[0], e.p[1]]);
  };
  return e;
}

/** quem pedala enquanto ninguém joga, e quem confere a pista nos testes */
export function robo(mapa, ousadia = 1) {
  let gira = false;
  return (e) => {
    const t = mapa.T[e.k];
    if (e.chao) { gira = false; const q = t.em(e.s + e.v * 0.06), resta = t.comprimento - e.s; if (resta < 0.35 + e.v * 0.02 && e.k < mapa.T.length - 1) return false; return q.t[1] < 0.13 && !(e.segura === false && q.t[1] > -0.02); }
    if (!ousadia) return false;
    if (!gira && e.ar < 0.12) { let x = e.p[0], y = e.p[1], vy = e.vy, n = 0; for (; n < 90; n++) { x += e.vx / 30; vy -= G / 30; y += vy / 30; let c = null; for (const k of mapa.T) if (x >= k.x0 && x <= k.x1) c = k.P[k.porX[Math.round((x - k.x0) / 0.05)]][1]; if (c !== null && y < c) break; } gira = n / 30 > 1.02; }
    return gira && e.giro < Math.PI * 2 - 0.75;
  };
}
