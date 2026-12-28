// Uma cidade em miniatura: a linha é a rota do ônibus escolar e se refaz quando as paradas ou as ruas mudam.
import { v, tracado } from './pista.js';
import { mat } from './cena.js';
import { ritmo } from './linha2d.js';
import { NOS, RUAS, CASAS, GARAGEM, ESCOLA, LX, LZ, PASSO, calcula, ruaDe, ehPonte, rio } from './rota.js';

const SOL = v.norm([-0.62, 0.60, 0.42]), H = 0.02;
const COR = { grama: [.56, .70, .45], terra: [.62, .47, .36], rua: [.40, .45, .50], calcada: [.83, .81, .76], agua: [.36, .63, .72], tronco: [.45, .31, .22], tinta: [.94, .92, .86], vidro: [.30, .42, .52], linha: [.88, .22, .07], linhaClara: [.96, .84, .64] };
const PAREDES = [[.96, .93, .87], [.95, .86, .72], [.80, .88, .88], [.93, .78, .70], [.88, .90, .78]], TELHADOS = [[.72, .28, .18], [.18, .40, .50], [.82, .55, .20], [.36, .34, .40], [.60, .22, .24]], FOLHAS = [[.28, .50, .34], [.38, .58, .34], [.55, .62, .30], [.23, .44, .38]];
function sorteio(s) { return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function malha() {
  const D = [], quad = (a, b, c, d, cor, e = 0) => { const n = v.norm(v.cruz(v.sub(b, a), v.sub(d, a))); for (const p of [a, b, c, a, c, d]) D.push(...p, ...n, ...cor, e); }, tri = (a, b, c, cor) => { const n = v.norm(v.cruz(v.sub(b, a), v.sub(c, a))); for (const p of [a, b, c]) D.push(...p, ...n, ...cor, 0); };
  const pos = (x, z, r) => { const c = Math.cos(r), s = Math.sin(r); return (dx, y, dz) => [x + dx * c + dz * s, y, z - dx * s + dz * c]; };
  const caixa = (x, y, z, w, h, d, cor, r = 0, e = 0) => { const P = pos(x, z, r), a = w / 2, b = d / 2, q = [[-a, b], [a, b], [a, -b], [-a, -b]]; for (let i = 0; i < 4; i++) { const [m, n] = [q[i], q[(i + 1) % 4]]; quad(P(m[0], y, m[1]), P(n[0], y, n[1]), P(n[0], y + h, n[1]), P(m[0], y + h, m[1]), cor, e); } quad(P(-a, y + h, b), P(a, y + h, b), P(a, y + h, -b), P(-a, y + h, -b), cor, e); };
  const telhado = (x, y, z, w, h, d, cor, r = 0) => { const P = pos(x, z, r), a = w / 2 + .1, b = d / 2 + .1; quad(P(-a, y, b), P(a, y, b), P(a, y + h, 0), P(-a, y + h, 0), cor); quad(P(a, y, -b), P(-a, y, -b), P(-a, y + h, 0), P(a, y + h, 0), cor); tri(P(a, y, b), P(a, y, -b), P(a, y + h, 0), cor); tri(P(-a, y, -b), P(-a, y, b), P(-a, y + h, 0), cor); };
  const cone = (x, y, z, r, h, cor, n = 7) => { for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832; tri([x + Math.cos(b) * r, y, z + Math.sin(b) * r], [x + Math.cos(a) * r, y, z + Math.sin(a) * r], [x, y + h, z], cor); } };
  const bola = (x, y, z, r, cor) => { const A = [[0, 1, 0], [0, -1, 0]], q = [...Array(6)].map((_, i) => [Math.cos(i * 1.0472) * .92, .38, Math.sin(i * 1.0472) * .92]), w = q.map((p, i) => [Math.cos(i * 1.0472 + .52) * .92, -.38, Math.sin(i * 1.0472 + .52) * .92]), T = (p) => [x + p[0] * r, y + p[1] * r * 1.1, z + p[2] * r]; for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; tri(T(q[j]), T(q[i]), T(A[0]), cor); tri(T(q[i]), T(q[j]), T(w[i]), cor); tri(T(w[i]), T(q[j]), T(w[j]), cor); tri(T(w[i]), T(w[j]), T(A[1]), cor); } };
  return { D, quad, tri, caixa, telhado, cone, bola };
}

function constroi() {
  const m = malha(), r = sorteio(8), W = (LX - 1) * PASSO + 5.4, Dz = (LZ - 1) * PASSO + 5.4, L = 1.25;
  // chão em duas margens, com o rio no meio, e a terra aparecendo na borda
  const z0 = -Dz / 2, z1 = Dz / 2, rz = rio.z, rl = 1.35;
  for (const [a, b] of [[z0, rz - rl], [rz + rl, z1]]) { m.caixa(0, -1.2, (a + b) / 2, W, 1.2, b - a, COR.grama); m.caixa(0, -2.1, (a + b) / 2, W - .25, .95, b - a - .25, COR.terra); }
  m.caixa(0, -2.1, rz, W - .3, 1.65, rl * 2 + .2, COR.agua, 0, -1);
  // ruas
  for (const [k, [a, b]] of RUAS.entries()) {
    const [p, q] = [NOS[a], NOS[b]], hor = p[1] === q[1], x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2, pt = ehPonte(k), y = 0;
    if (pt) { m.caixa(x, -.5, z, L + .5, .5, PASSO, COR.calcada); for (const s of [-1, 1]) m.caixa(x + s * (L / 2 + .2), 0, z, .12, .34, rl * 2 + .3, COR.tinta); }
    m.caixa(x, y, z, hor ? PASSO - L : L + .42, .035, hor ? L + .42 : PASSO - L, COR.calcada); m.caixa(x, y, z, hor ? PASSO : L, .05, hor ? L : PASSO, COR.rua);
    for (let i = -1; i <= 1; i++) m.caixa(x + (hor ? i * 1.05 : 0), .05, z + (hor ? 0 : i * 1.05), hor ? .42 : .05, .004, hor ? .05 : .42, COR.tinta);
  }
  for (const [x, z] of NOS) { m.caixa(x, 0, z, L + .42, .04, L + .42, COR.calcada); m.caixa(x, 0, z, L, .052, L, COR.rua); }
  const casa = (x, z, w, h, d, g, p, t) => { m.caixa(x, 0, z, w, h, d, p, g); m.telhado(x, h, z, w, .55 + w * .12, d, t, g); const c = Math.cos(g), s = Math.sin(g), f = (dx, y, dz, ww, hh, cor) => { m.caixa(x + dx * c + dz * s, y, z - dx * s + dz * c, ww, hh, .05, cor, g); }; f(-w * .24, .32, d / 2, .26, .34, COR.vidro); f(w * .24, .32, d / 2, .26, .34, COR.vidro); f(0, 0, d / 2, .26, .56, t.map((q) => q * .75)); if (h > 1.2) { f(-w * .24, .95, d / 2, .26, .3, COR.vidro); f(w * .24, .95, d / 2, .26, .3, COR.vidro); } };
  const arvore = (x, z, e = 1) => { const f = FOLHAS[(r() * 4) | 0]; m.caixa(x, 0, z, .11 * e, .5 * e, .11 * e, COR.tronco); if (r() < .45) { m.cone(x, .32 * e, z, .46 * e, .85 * e, f); m.cone(x, .78 * e, z, .34 * e, .75 * e, f); } else m.bola(x, .88 * e, z, .48 * e, f); };
  // quarteirões
  const especial = (x, z) => [...CASAS, ESCOLA, GARAGEM].some((n) => Math.hypot(NOS[n][0] - x, NOS[n][1] - z) < 2.1);
  for (let j = 0; j < LZ - 1; j++) for (let i = 0; i < LX - 1; i++) {
    const cx = (i + .5 - (LX - 1) / 2) * PASSO, cz = (j + .5 - (LZ - 1) / 2) * PASSO;
    if (Math.abs(cz - rio.z) < .1) { for (const s of [-1, 1]) for (let k = 0; k < 3; k++) if (r() < .8) arvore(cx - 1.5 + k * 1.5 + r() * .5, cz + s * 1.66, .62 + r() * .2); continue; }
    if (i === 2 && j === 1) { m.bola(cx, .12, cz, .01, COR.agua); m.caixa(cx, 0, cz, 1.7, .06, 1.2, COR.agua, .3, -1); for (let k = 0; k < 13; k++) { const a = k / 13 * 6.28 + r() * .3, q = 1.15 + r() * .35; arvore(cx + Math.cos(a) * q, cz + Math.sin(a) * q * .95, .75 + r() * .45); } continue; }
    for (const [sx, sz, g] of [[-1, 1, 0], [1, 1, 0], [-1, -1, Math.PI], [1, -1, Math.PI]]) { const x = cx + sx * .92, z = cz + sz * .82; if (especial(x, z)) { arvore(x, z, .9); continue; } if (r() < .16) { arvore(x - .3, z, 1); arvore(x + .4, z + .2, .8); continue; } casa(x, z, 1.15 + r() * .3, .85 + (r() < .3 ? .65 : 0) + r() * .15, .95 + r() * .15, g, PAREDES[(r() * 5) | 0], TELHADOS[(r() * 5) | 0]); }
    if (r() < .7) arvore(cx, cz, .7 + r() * .4);
  }
  for (let k = 0; k < 46; k++) { const b = r() * 4 | 0, u = r() * 2 - 1, e = b < 2; const x = e ? u * W / 2 * .95 : (b === 2 ? -1 : 1) * (W / 2 - .7 - r() * .5), z = e ? (b ? 1 : -1) * (Dz / 2 - .7 - r() * .5) : u * Dz / 2 * .95; if (Math.abs(z - rz) < 2 || especial(x, z)) continue; arvore(x, z, .7 + r() * .5); }
  // escola com relógio e bandeira; garagem
  const [ex, ez] = NOS[ESCOLA]; m.caixa(ex + .15, 0, ez - 1.65, 3.1, 1.25, 1.35, [.96, .90, .78]); m.telhado(ex + .15, 1.25, ez - 1.65, 3.1, .75, 1.35, [.72, .28, .18]); m.caixa(ex + .15, 0, ez - 1.0, .8, 2.15, .5, [.98, .95, .88]); m.telhado(ex + .15, 2.15, ez - 1.0, .5, .5, .8, [.72, .28, .18], Math.PI / 2); m.caixa(ex + .15, 1.5, ez - .74, .36, .36, .03, COR.vidro); for (const s of [-1.2, -.75, .75, 1.2]) m.caixa(ex + .15 + s, .4, ez - .96, .26, .45, .04, COR.vidro); m.caixa(ex + 1.95, 0, ez - .9, .05, 2.6, .05, COR.tinta); m.caixa(ex + 1.65, 2.15, ez - .9, .55, .36, .03, COR.linha);
  const [gx, gz] = NOS[GARAGEM]; m.caixa(gx - .1, 0, gz + 1.6, 2.6, 1.15, 1.2, [.78, .82, .84]); m.caixa(gx - .1, 1.15, gz + 1.6, 2.75, .12, 1.35, [.36, .40, .46]); for (const s of [-.7, .5]) m.caixa(gx + s, 0, gz + .98, .85, .8, .04, COR.vidro);
  // as casas onde alguém espera o ônibus
  for (const n of CASAS) { const [x, z] = NOS[n], sz = n / LX < 1 ? -1 : z < rz && z > rz - 3 ? -1 : 1; casa(x + (x > 9 ? -.1 : .1), z + sz * 1.5, 1.3, 1.5, 1.05, sz > 0 ? Math.PI : 0, [.99, .96, .90], [.88, .22, .07]); }
  return new Float32Array(m.D);
}

const VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aC; layout(location=3) in float aE;
uniform mat4 uVP, uLuz, uMod; uniform float uSobe; out vec3 vP, vN, vC; out float vE; out vec4 vL;
void main(){ vec4 p = uMod * vec4(aP, 1.); p.y -= uSobe; vP = p.xyz; vN = mat3(uMod) * aN; vC = aC; vE = aE; vL = uLuz * vec4(p.xyz + vN * .03, 1.); gl_Position = uVP * p; }`;
const FS = `#version 300 es
precision highp float; precision highp sampler2D; in vec3 vP, vN, vC; in float vE; in vec4 vL; uniform sampler2D uSom; uniform vec3 uSol, uCam; uniform float uT, uCorte; out vec4 o;
float sombra(){ vec3 q = vL.xyz / vL.w * .5 + .5; if (q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1.) return 1.; vec2 g = q.xy * 2048. - .5, f = fract(g); ivec2 i = ivec2(floor(g)); float s = 0., z = q.z - .0014; for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) { float w = (x < 0 ? 1. - f.x : x > 1 ? f.x : 1.) * (y < 0 ? 1. - f.y : y > 1 ? f.y : 1.); s += w * step(z, texelFetch(uSom, clamp(i + ivec2(x, y), 0, 2047), 0).r); } return s / 9.; }
void main(){
  if (vE > .5 && vE - 1. > uCorte) discard;
  vec3 n = normalize(vN), c = vC; float l = max(dot(n, uSol), 0.) * sombra();
  if (vE < -.5 && n.y > .5) { float w = sin(vP.x * 5. + uT * 1.3) * sin(vP.z * 9. - uT + vP.x) ; c = mix(c, vec3(.78,.92,.94), smoothstep(.72, .95, w) * .6); }
  vec3 amb = mix(vec3(.46,.44,.50), vec3(.60,.70,.80), n.y * .5 + .5); amb *= mix(.80, 1., smoothstep(0., 1.1, vP.y + step(.5, n.y) * .6));
  c = c * (amb * .82 + vec3(1.06,.86,.62) * l); c = c / (1. + max(max(c.r, c.g), c.b) * .12) * 1.07; o = vec4(c, 1.);
}`;

export function cidade({ secao, parado, textos }) {
  const palco = secao.querySelector('.mapa'), canvas = palco.querySelector('canvas'), diz = secao.querySelector('.mapa-diz'), num = (k) => secao.querySelector(`[data-rota=${k}]`);
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true }); if (!gl) { secao.classList.add('sem-mapa'); return null; }
  const faz = (t, s) => { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); return h; }, prog = gl.createProgram(); gl.attachShader(prog, faz(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, faz(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); const U = {}; for (const u of ['uVP', 'uLuz', 'uMod', 'uSobe', 'uSom', 'uSol', 'uCam', 'uT', 'uCorte']) U[u] = gl.getUniformLocation(prog, u);
  const peca = (d) => { const a = gl.createVertexArray(), b = gl.createBuffer(), o = { a, b, n: 0, poe(d) { gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 1, 9]].forEach(([l, n, q]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 40, q * 4); }); o.n = d.length / 10; } }; if (d) o.poe(d); return o; };
  const base = peca(constroi()), rotaV = peca(), rotaA = peca(), obras = peca(), realce = peca();
  const bus = (() => { const m = malha(), am = [.98, .72, .13]; m.caixa(0, .16, 0, 1.25, .52, .52, am); m.caixa(0, .68, 0, 1.18, .05, .46, [.99, .93, .80]); m.caixa(0, .40, 0, 1.12, .20, .535, COR.vidro); m.caixa(.6, .38, 0, .07, .24, .44, COR.vidro); m.caixa(0, .26, 0, 1.27, .045, .535, [.2, .2, .24]); for (const x of [-.38, .38]) for (const z of [-.25, .25]) m.caixa(x, 0, z, .24, .24, .08, [.16, .17, .2]); m.caixa(.63, .2, .16, .03, .09, .09, [1, .98, .85]); m.caixa(.63, .2, -.16, .03, .09, .09, [1, .98, .85]); return peca(new Float32Array(m.D)); })();
  // mapa de sombra
  const T = 2048, sm = gl.createTexture(), fb = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, sm); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, T, T); for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, x); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, sm, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const luz = (() => { const f = SOL, s = v.norm(v.cruz([0, 1, 0], f)), u = v.cruz(f, s), R = 20, Z = 30; return new Float32Array([s[0] / R, u[0] / R, -f[0] / Z, 0, s[1] / R, u[1] / R, -f[1] / Z, 0, s[2] / R, u[2] / R, -f[2] / Z, 0, 0, 0, 0, 1]); })();
  const I = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

  // ——— a rota
  const paradas = new Set(CASAS.filter((_, i) => i !== 4)), fechadas = new Set(); let R, tr, cresce = 0, velhaT = 1, s = 0, espera = 0, perto = -1;
  function fio(R) {                                   // anda pela direita da rua e arredonda as esquinas, para a ida não cobrir a volta
    const P = [], n = R.nos.map((k) => NOS[k]), lado = .27, cru = []; const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    for (let i = 0; i < n.length; i++) { const d0 = i ? dir(n[i - 1], n[i]) : null, d1 = i < n.length - 1 ? dir(n[i], n[i + 1]) : null; const des = (d) => [n[i][0] - d[1] * lado, n[i][1] + d[0] * lado]; if (!d0) { cru.push([n[i], .1]); cru.push([des(d1).map((q, k) => q + d1[k] * .7), .3]); } else if (!d1) cru.push([des(d0), .1]); else if (d0[0] * d1[0] + d0[1] * d1[1] < -.5) { cru.push([des(d0).map((q, k) => q + d0[k] * .28), .26], [des(d1).map((q, k) => q + d0[k] * .28), .26]); } else if (d0[0] * d1[0] + d0[1] * d1[1] > .5) continue; else cru.push([[n[i][0] - (d0[1] + d1[1]) * lado, n[i][1] + (d0[0] + d1[0]) * lado], .42]); }
    for (let i = 0; i < cru.length; i++) { const [p, r] = cru[i]; if (!i || i === cru.length - 1) { P.push([p[0], 0, p[1]]); continue; } const a = cru[i - 1][0], b = cru[i + 1][0], da = Math.hypot(p[0] - a[0], p[1] - a[1]), db = Math.hypot(b[0] - p[0], b[1] - p[1]), ra = Math.min(r, da / 2), rb = Math.min(r, db / 2), A = [p[0] + (a[0] - p[0]) / da * ra, p[1] + (a[1] - p[1]) / da * ra], B = [p[0] + (b[0] - p[0]) / db * rb, p[1] + (b[1] - p[1]) / db * rb]; for (let k = 0; k <= 8; k++) { const u = k / 8, w = 1 - u; P.push([A[0] * w * w + 2 * p[0] * u * w + B[0] * u * u, 0, A[1] * w * w + 2 * p[1] * u * w + B[1] * u * u]); } }
    const fino = [P[0]]; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / .02); for (let k = 1; k <= n; k++) fino.push(v.mix(a, b, k / n)); } return tracado(fino, .06);
  }
  function fita(t) { const m = malha(), L = t.comprimento, y = .085, w = .19; for (let i = 0; i < t.P.length - 1; i++) { const a = t.P[i], b = t.P[i + 1], n = (k) => { const q = t.T[k]; return [-q[2], q[0]]; }, na = n(i), nb = n(i + 1), pt = (p, q, l, yy) => [p[0] + q[0] * l, yy, p[2] + q[1] * l], e = 1 + i / t.P.length; m.quad(pt(a, na, w, y), pt(b, nb, w, y), pt(b, nb, -w, y), pt(a, na, -w, y), COR.linha, e); m.quad(pt(a, na, w, .05), pt(b, nb, w, .05), pt(b, nb, w, y), pt(a, na, w, y), COR.linha, e); m.quad(pt(b, nb, -w, .05), pt(a, na, -w, .05), pt(a, na, -w, y), pt(b, nb, -w, y), COR.linha, e); if (i % 4 < 2) m.quad(pt(a, na, w * .55, y + .006), pt(b, nb, w * .55, y + .006), pt(b, nb, -w * .55, y + .006), pt(a, na, -w * .55, y + .006), COR.linhaClara, e); } return new Float32Array(m.D); }
  function refaz(texto) {
    const nova = calcula([...paradas], fechadas); if (!nova) return false; const onde = tr && tr.em(Math.min(s, tr.comprimento)).p, mudou = !R || nova.nos.join() !== R.nos.join(), antes = R; R = nova;
    if (mudou) { [rotaV.a, rotaA.a, rotaV.b, rotaA.b, rotaV.n, rotaA.n] = [rotaA.a, rotaV.a, rotaA.b, rotaV.b, rotaA.n, rotaV.n]; velhaT = 0; tr = fio(R); rotaA.poe = (d) => poeEm(rotaA, d); poeEm(rotaA, fita(tr)); cresce = parado ? 1 : 0; if (onde) { let m = 1e9; for (let i = 0; i < tr.P.length; i++) { const d = Math.hypot(tr.P[i][0] - onde[0], tr.P[i][2] - onde[2]); if (d < m) { m = d; s = i * tr.passo; } } } }
    num('paradas').textContent = textos.paradas.replace('{n}', paradas.size).replace('{s}', paradas.size === 1 ? '' : 's'); num('km').textContent = R.km.toLocaleString(textos.lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' km'; num('min').textContent = `${R.min} min`; const h = 7 * 60 - 5 + R.min; num('chega').textContent = `${Math.floor(h / 60)}:${String(h % 60).padStart(2, '0')}`;
    if (texto) { const d = antes ? R.min - antes.min : 0; diz.textContent = texto + ' ' + (d ? textos[d > 0 ? 'mais' : 'menos'].replace('{n}', Math.abs(d)) : textos.igual); } pede(); return true;
  }
  function poeEm(o, d) { gl.bindVertexArray(o.a); gl.bindBuffer(gl.ARRAY_BUFFER, o.b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 1, 9]].forEach(([l, n, q]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 40, q * 4); }); o.n = d.length / 10; }
  function rua(k) {
    if (fechadas.has(k)) { fechadas.delete(k); placas(); refaz(textos.abriu); return; }
    fechadas.add(k); if (!calcula([...paradas], fechadas) || !calcula(CASAS, fechadas)) { fechadas.delete(k); diz.textContent = textos.unica; return; } placas(); refaz(textos.fechou);
  }
  function placas() { const m = malha(); for (const k of fechadas) { const [a, b] = RUAS[k].map((n) => NOS[n]), x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, g = a[1] === b[1] ? Math.PI / 2 : 0; for (const o of [-.75, .75]) { const px = x + (g ? o : 0), pz = z + (g ? 0 : o); for (const q of [-.55, .55]) m.caixa(px + (g ? 0 : q), 0, pz + (g ? q : 0), .08, .62, .08, [.3, .3, .34]); for (let i = 0; i < 6; i++) m.caixa(px + (g ? 0 : (i - 2.5) * .24), .36, pz + (g ? (i - 2.5) * .24 : 0), .24, .22, .09, i % 2 ? [.97, .95, .90] : COR.linha, g); } m.caixa(x, .05, z, 1.0, .05, 1.0, [.50, .36, .27], .4); m.caixa(x + .1, .05, z, .5, .22, .4, [.58, .42, .31], .9); } poeEm(obras, new Float32Array(m.D)); sombraVelha = true; }
  const botoes = CASAS.map((n, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'parada'; b.innerHTML = `<span>${textos.nomes[i]}</span>`; b.setAttribute('aria-pressed', paradas.has(n)); b.setAttribute('aria-label', textos.casa.replace('{n}', textos.nomes[i])); b.addEventListener('click', () => { const on = !paradas.has(n); on ? paradas.add(n) : paradas.delete(n); b.setAttribute('aria-pressed', on); refaz((on ? textos.entra : textos.falta).replace('{n}', textos.nomes[i])); }); palco.append(b); return b; });
  const escola = Object.assign(document.createElement('span'), { className: 'parada escola', textContent: textos.escola }); escola.ariaHidden = 'true'; palco.append(escola);
  secao.querySelector('[data-rua]').addEventListener('click', () => { const c = []; for (let i = 1; i < R.nos.length; i++) c.push(ruaDe(R.nos[i - 1], R.nos[i])); let k, pior = -1; c.forEach((q, i) => { if (i < 2 || fechadas.has(q)) return; const f = new Set([...fechadas, q]), n = calcula(CASAS, f) && calcula([...paradas], f); if (n && n.min > pior) { pior = n.min; k = q; } }); k === undefined ? (diz.textContent = textos.unica) : rua(k); });
  secao.querySelector('[data-abre]').addEventListener('click', () => { fechadas.clear(); placas(); for (const [i, n] of CASAS.entries()) { paradas.add(n); botoes[i].setAttribute('aria-pressed', true); } refaz(textos.tudo); });

  let VP, olho, sombraVelha = true, W = 0, Hh = 0, mx = 0, my = 0, ax = 0, ay = 0;
  const rai = (e) => { const r = canvas.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 2 - 1, y = 1 - ((e.clientY - r.top) / r.height) * 2; let m = 1e9, k = -1; RUAS.forEach(([a, b], i) => { for (const u of [.3, .5, .7]) { const p = mat.ponto(VP, [NOS[a][0] + (NOS[b][0] - NOS[a][0]) * u, 0, NOS[a][1] + (NOS[b][1] - NOS[a][1]) * u]), d = Math.hypot((p[0] - x) * r.width / 2, (p[1] - y) * r.height / 2); if (d < m) { m = d; k = i; } } }); return m < Math.max(26, r.width * .024) ? k : -1; };
  canvas.addEventListener('click', (e) => { const k = rai(e); if (k >= 0) rua(k); });
  if (matchMedia('(hover: hover)').matches) { canvas.addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(); mx = ((e.clientX - r.left) / r.width) * 2 - 1; my = ((e.clientY - r.top) / r.height) * 2 - 1; const k = rai(e); if (k !== perto) { perto = k; canvas.style.cursor = k >= 0 ? 'pointer' : ''; const m = malha(); if (k >= 0) { const [a, b] = RUAS[k].map((n) => NOS[n]), hor = a[1] === b[1]; m.caixa((a[0] + b[0]) / 2, .04, (a[1] + b[1]) / 2, hor ? PASSO - 1.3 : 1.2, .02, hor ? 1.2 : PASSO - 1.3, [.62, .70, .76]); } poeEm(realce, new Float32Array(m.D)); pede(); } }); canvas.addEventListener('pointerleave', () => { mx = my = 0; perto = -1; poeEm(realce, new Float32Array()); }); }

  const quadro = (dt, t) => {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2); if (!w) return false; if (w !== W || h !== Hh) { W = w; Hh = h; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const k = parado ? 1 : 1 - Math.exp(-dt * 4); ax += ((parado ? 0 : mx) - ax) * k; ay += ((parado ? 0 : my) - ay) * k; const r = palco.getBoundingClientRect(), rol = parado ? 0 : Math.max(-1, Math.min(1, (r.top + r.height / 2 - innerHeight / 2) / innerHeight));
    const a = w / h, fov = .38, emPe = a < 1.1, yaw = (emPe ? .62 : .42) + ax * .10 + rol * .22, inc = (emPe ? .80 : .66) - ay * .06 + rol * -.10, meiaL = emPe ? 18 : 17.8, D = Math.max(meiaL / (Math.tan(fov / 2) * a), (emPe ? 12.5 : 14.3) / Math.tan(fov / 2)), al = [0, -1.2, .3];
    olho = [al[0] + Math.sin(yaw) * Math.cos(inc) * D, al[1] + Math.sin(inc) * D, al[2] + Math.cos(yaw) * Math.cos(inc) * D]; VP = mat.mul(mat.persp(fov, a, 10, D + 60), mat.olha(olho, al));
    cresce = Math.min(1, cresce + dt / 1.15); velhaT = Math.min(1, velhaT + dt / .45);
    // ônibus: para em cada casa
    const L = tr.comprimento; if (!parado) { if (espera > 0) espera -= dt; else { const a0 = s; s += dt * 2.7; for (const n of R.ordem.slice(1)) { const d = tr.para?.get(n); if (d !== undefined && a0 < d && s >= d) { s = d + .001; espera = n === ESCOLA ? 2.2 : .75; } } if (s >= L && espera <= 0) s = 0; } } else s = L * .42;
    const q = tr.em(Math.min(L - .01, s)), q0 = tr.em(Math.max(0, s - .3)), q1 = tr.em(Math.min(L, s + .3)), d = v.norm(v.sub(q1.p, q0.p)), M = new Float32Array([d[0], 0, d[2], 0, 0, 1, 0, 0, -d[2], 0, d[0], 0, q.p[0], .09 + (espera > 0 || parado ? 0 : Math.abs(Math.sin(t * 13)) * .012), q.p[2], 1]);
    gl.useProgram(prog); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.uniformMatrix4fv(U.uLuz, false, luz); gl.uniform3f(U.uSol, ...SOL); gl.uniform1f(U.uT, t); gl.uniform1i(U.uSom, 0); gl.uniform1f(U.uSobe, 0); gl.uniform1f(U.uCorte, 2);
    const poe = (o, M = I) => { if (!o.n) return; gl.uniformMatrix4fv(U.uMod, false, M); gl.bindVertexArray(o.a); gl.drawArrays(gl.TRIANGLES, 0, o.n); };
    gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, T, T); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.CULL_FACE); gl.uniformMatrix4fv(U.uVP, false, luz); poe(base); poe(obras); poe(bus, M);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.bindTexture(gl.TEXTURE_2D, sm); gl.uniformMatrix4fv(U.uVP, false, VP); poe(base); poe(realce); poe(obras); poe(bus, M);
    if (velhaT < 1) { gl.uniform1f(U.uSobe, velhaT * .12); poe(rotaV); gl.uniform1f(U.uSobe, 0); } gl.uniform1f(U.uCorte, cresce * cresce * (3 - 2 * cresce) * 1.001); poe(rotaA);
    const poeB = (b, n, y) => { const p = mat.ponto(VP, [NOS[n][0], y, NOS[n][1] + (n / LX < 1 ? -1.5 : NOS[n][1] < rio.z && NOS[n][1] > rio.z - 3 ? -1.5 : 1.5)]); b.style.translate = `${Math.max(4, Math.min(w - b.offsetWidth - 4, (p[0] + 1) / 2 * w - b.offsetWidth / 2)).toFixed(1)}px ${((1 - p[1]) / 2 * h - b.offsetHeight).toFixed(1)}px`; }; botoes.forEach((b, i) => poeB(b, CASAS[i], 2.5)); poeB(escola, ESCOLA, 3.3);
    return !parado;
  };
  const pede = ritmo(palco, (dt, t) => { if (tr && !tr.para) { tr.para = new Map(); let de = 0; for (const n of R.ordem.slice(1)) { let m = 1e9, k = de; for (let i = de; i < tr.P.length; i++) { const d = Math.hypot(tr.P[i][0] - NOS[n][0], tr.P[i][2] - NOS[n][1]); if (d < m - 1e-6) { m = d; k = i; } if (m < .5 && d > 1.5) break; } tr.para.set(n, k * tr.passo); de = k; } } return quadro(dt, t); });
  refaz(); quadro(0.016, 0);                          // o primeiro desenho é o mais caro: sai já no carregamento, e não no meio da rolagem
  return { rua, onde: (k) => { const [a, b] = RUAS[k].map((n) => NOS[n]), p = mat.ponto(VP, [(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2]), r = canvas.getBoundingClientRect(); return [r.left + (p[0] + 1) / 2 * r.width, r.top + (1 - p[1]) / 2 * r.height]; }, get rota() { return R; }, get fechadas() { return fechadas.size; } };
}
