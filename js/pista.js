// A pista que escreve "danilo". Uma linha só, em três dimensões: x para a frente, y para cima, z para quem olha.
// Cada volta das letras é um looping de verdade: a linha entra pela base, dá a volta e sai por outra faixa (z).

const FAIXA = 0.5;            // afastamento entre a entrada e a saída de um looping
const INCLINA = 0.2;          // inclinação da escrita

export const volta = (cx, y, rx, ry, alto = 0) => {
  const p = [];
  for (let i = 0; i <= 8; i++) {
    const a = -Math.PI / 2 + (i / 8) * Math.PI * 2;
    p.push([cx + Math.cos(a) * rx, y + ry + Math.sin(a) * ry, -FAIXA * (i / 8)]);
  }
  return p;
};

// cada letra recebe o x de entrada e devolve os pontos e o x de saída
const letras = {
  d(x, y) {
    const c = x + 0.55;
    return { x: c + 1.12, p: [...volta(c, y, 0.52, 0.5), [c + 0.40, y + 0.24, -0.46], [c + 0.52, y + 0.95, -0.34], [c + 0.52, y + 1.72, -0.23],
      [c + 0.66, y + 1.93, -0.21], [c + 0.80, y + 1.72, -0.19], [c + 0.74, y + 0.8, -0.08], [c + 0.80, y + 0.18, 0]] };
  },
  a(x, y) {
    const c = x + 0.5;
    return { x: c + 1.2, p: [...volta(c, y, 0.5, 0.5), [c + 0.38, y + 0.22, -0.42], [c + 0.48, y + 0.74, -0.27], [c + 0.60, y + 0.96, -0.23],
      [c + 0.73, y + 0.74, -0.19], [c + 0.74, y + 0.2, -0.05]] };
  },
  n(x, y) {
    return { x: x + 1.74, p: [[x, y, 0], [x + 0.18, y + 0.38, 0], [x + 0.26, y + 0.82, 0], [x + 0.36, y + 0.96, 0], [x + 0.47, y + 0.78, 0], [x + 0.49, y + 0.16, 0], [x + 0.58, y + 0.09, 0], [x + 0.67, y + 0.18, 0],
      [x + 0.73, y + 0.68, 0], [x + 0.92, y + 0.97, 0], [x + 1.18, y + 0.95, 0], [x + 1.35, y + 0.62, 0], [x + 1.42, y + 0.16, 0]] };
  },
  i(x, y) {
    return { x: x + 0.94, ponto: [x + 0.36, y + 1.0], p: [[x, y, 0], [x + 0.16, y + 0.36, 0], [x + 0.24, y + 0.80, 0], [x + 0.36, y + 0.96, 0], [x + 0.48, y + 0.76, 0], [x + 0.56, y + 0.18, 0]] };
  },
  l(x, y) {
    return { x: x + 1.0, p: [[x, y, 0], [x + 0.34, y + 0.42, -0.04], [x + 0.62, y + 1.3, -0.14], [x + 0.62, y + 1.92, -0.22], [x + 0.44, y + 2.12, -0.28],
      [x + 0.27, y + 1.86, -0.34], [x + 0.24, y + 1.1, -0.38], [x + 0.34, y + 0.3, -0.3], [x + 0.62, y + 0.0, -0.14]] };
  },
  o(x, y) {
    const c = x + 0.55;
    return { x: c + 0.6, furo: [c, y + 0.5], p: volta(c, y, 0.54, 0.54) };
  },
};

function escreve(linhas) {
  const pts = [], info = { linhas: [] };
  let y = (linhas.length - 1) * 3.05;
  pts.push([-5.6, y + 2.5, 0], [-4.2, y + 2.05, 0], [-2.7, y + 0.95, 0], [-1.6, y + 0.2, 0], [-0.7, y, 0]);
  linhas.forEach((texto, li) => {
    let x = 0;
    for (const c of texto) {
      const l = letras[c](x, y);
      if (l.ponto) info.ponto = l.ponto;
      if (l.furo) info.furo = l.furo;
      pts.push(...l.p);
      x = l.x;
    }
    info.linhas.push([0, x, y]);
    if (li < linhas.length - 1) {                    // volta por trás, descendo, até o começo da linha de baixo
      pts.push([x + 0.2, y, 0], [x + 1.5, y - 0.04, -0.7], [x + 1.9, y - 0.14, -2.2], [x + 0.6, y - 0.28, -3.4], [x * 0.4, y - 0.42, -3.7], [-1.4, y - 0.66, -3.5],
        [-3.3, y - 1.35, -2.7], [-3.7, y - 2.25, -1.3], [-2.6, y - 2.9, -0.25], [-1.2, y - 3.05, 0]);
      y -= 3.05;
    } else pts.push([x + 0.5, y + 0.02, -0.3], [x + 1.2, y + 0.16, 0], [x + 2.0, y + 0.55, 0], [x + 2.7, y + 1.1, 0]);
  });
  const inclina = (p) => [p[0] + INCLINA * p[1], p[1], p[2] || 0];
  info.ponto = inclina(info.ponto); info.furo = inclina(info.furo);
  return { pts: pts.map(inclina), info };
}

const v = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cruz: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: (a) => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; },
  mix: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};
export { v };

// Catmull-Rom centrípeta: não faz laços indevidos nas pontas estreitas
function curva(p0, p1, p2, p3, u) {
  const d = (a, b) => Math.max(1e-4, Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])));
  const t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3), t = t1 + (t2 - t1) * u;
  const L = (a, b, ta, tb) => v.mix(a, b, (t - ta) / (tb - ta));
  const a1 = L(p0, p1, 0, t1), a2 = L(p1, p2, t1, t2), a3 = L(p2, p3, t2, t3);
  return L(L(a1, a2, 0, t2), L(a2, a3, t1, t3), t1, t2);
}

export function criaPista(linhas) {
  const { pts, info } = escreve(linhas);
  const limpos = pts.filter((p, i) => !i || Math.hypot(...v.sub(p, pts[i - 1])) > 0.02);
  const bruto = [];
  for (let i = 0; i < limpos.length - 1; i++)
    for (let k = 0; k < 40; k++)
      bruto.push(curva(limpos[Math.max(0, i - 1)], limpos[i], limpos[i + 1], limpos[Math.min(limpos.length - 1, i + 2)], k / 40));
  bruto.push(limpos.at(-1));
  return { ...tracado(bruto, 0.02), info };
}

/** de uma lista fina de pontos para pontos a passos iguais, com direção, largura e "para cima" em cada um */
export function tracado(bruto, passo) {
  const P = [bruto[0]];
  let resto = passo;
  for (let i = 1; i < bruto.length; i++) {
    let a = bruto[i - 1]; const b = bruto[i];
    let d = Math.hypot(...v.sub(b, a));
    while (d >= resto) { a = v.mix(a, b, resto / d); P.push(a); d = Math.hypot(...v.sub(b, a)); resto = passo; }
    resto -= d;
  }
  // referencial: S é a largura da pista. Começa virado para quem olha e acompanha a curva sem torcer
  const n = P.length, T = [], S = [], N = [];
  let s = [0, 0, 1];
  for (let i = 0; i < n; i++) {
    const t = v.norm(v.sub(P[Math.min(n - 1, i + 2)], P[Math.max(0, i - 2)]));
    s = v.norm(v.sub(s, t.map((c) => c * v.dot(s, t))));
    if (Math.abs(t[2]) < 0.35) { const alvo = [0, 0, Math.sign(s[2]) || 1]; s = v.norm(v.mix(s, v.norm(v.sub(alvo, t.map((c) => c * v.dot(alvo, t)))), 0.12)); }
    T.push(t); S.push(s); N.push(v.cruz(s, t));
  }
  const comprimento = (n - 1) * passo;
  const em = (d) => {
    const f = Math.min(n - 1.001, Math.max(0, d / passo)), i = f | 0, u = f - i;
    return { p: v.mix(P[i], P[i + 1], u), t: v.norm(v.mix(T[i], T[i + 1], u)), s: v.norm(v.mix(S[i], S[i + 1], u)), n: v.norm(v.mix(N[i], N[i + 1], u)) };
  };
  return { P, T, S, N, passo, comprimento, em };
}
