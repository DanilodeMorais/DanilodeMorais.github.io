// Desenha a abertura: céu, serra, mar de nuvens, a pista tábua por tábua, o piloto e a janela dentro do "o".
import { v } from './pista.js';

export const mat = {
  persp(fov, a, n, f, dy = 0) {
    const t = 1 / Math.tan(fov / 2);
    return [t / a, 0, 0, 0, 0, t, 0, 0, 0, dy, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0];
  },
  olha(e, c) {
    const z = v.norm(v.sub(e, c)), x = v.norm(v.cruz([0, 1, 0], z)), y = v.cruz(z, x);
    return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -v.dot(x, e), -v.dot(y, e), -v.dot(z, e), 1];
  },
  mul(a, b) {
    const o = new Array(16).fill(0);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return o;
  },
  ponto(m, p) {
    const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w, w];
  },
};

const NUVEM = -1.75;                                            // altura do mar de nuvens

export const MUNDOS = {
  nuvens: { ceu: ['.940,.800,.660', '.600,.775,.800', '.300,.590,.690', '.085,.330,.470'], degraus: '.0,.15,.10,.38,.30,.85', halo: '.975,.700,.470', brilho: '.990,.800,.520', sol: '1.,.925,.640',
    nuvem: ['.360,.560,.670', '.800,.870,.880', '1.,.965,.905', '.34,.17,.05'], ar: '.560,.735,.800', bruma: '.780,.860,.880', relevo: 1.75, lado: '-.62,.42,.30' },
  canion: { ceu: ['.965,.735,.560', '.830,.600,.560', '.520,.430,.560', '.205,.215,.400'], degraus: '.0,.13,.08,.34,.26,.80', halo: '1.,.640,.360', brilho: '1.,.800,.520', sol: '1.,.930,.740',
    nuvem: ['.390,.215,.225', '.760,.480,.400', '.985,.720,.530', '.30,.13,.03'], ar: '.800,.560,.500', bruma: '.850,.590,.490', relevo: 1.1, lado: '-.55,.40,.52' },
};
const comum = (M) => `#version 300 es
precision highp float; precision highp sampler2D;
uniform vec3 uCam, uSol; uniform float uT, uBase; uniform sampler2D uRuido;
#define NUVEM (${NUVEM.toFixed(2)} + uBase)
vec3 ceu(vec3 d) {
  float e = max(d.y, 0.0);
  float g[6] = float[6](${M.degraus});
  vec3 c = mix(vec3(${M.ceu[0]}), vec3(${M.ceu[1]}), smoothstep(g[0], g[1], e));
  c = mix(c, vec3(${M.ceu[2]}), smoothstep(g[2], g[3], e));
  c = mix(c, vec3(${M.ceu[3]}), smoothstep(g[4], g[5], e));
  float s = max(dot(d, uSol), 0.0);
  c = mix(c, vec3(${M.halo}), .62 * pow(s, 34.0));
  return mix(c, vec3(${M.brilho}), .55 * pow(s, 420.0));
}
float fofo(vec2 p) {                      // o nível de detalhe vem da distância: dentro de um laço o navegador não sabe calculá-lo
  float l = max(log2(distance(p, uCam.xz) * .03), 0.);
  vec2 w = textureLod(uRuido, p * .011 + uT * .0009, 0.).rg - .5;
  return textureLod(uRuido, p * .021 + w * .22 - uT * .0013, l).r * .62 + textureLod(uRuido, p * .067 + w * .3 + uT * .002, l + 1.2).g * .27 + textureLod(uRuido, p * .21, l + 2.4).r * .11;
}
float altura(vec2 p) { float h = fofo(p); return NUVEM - 1.15 + smoothstep(.22, .74, h) * ${M.relevo.toFixed(2)}; }
vec3 nuvem(vec3 p, float dist) {
  float e = .22 + dist * .012, h = altura(p.xz);
  vec3 n = normalize(vec3(h - altura(p.xz + vec2(e, 0.)), e * .95, h - altura(p.xz + vec2(0., e))));
  float sol = max(dot(n, normalize(vec3(-.55,.42,.40))), 0.), contra = pow(max(dot(n, normalize(uSol + vec3(0.,.35,0.))), 0.), 2.);
  float fundo = smoothstep(NUVEM - 1.1, NUVEM + .5, p.y);
  vec3 c = mix(vec3(${M.nuvem[0]}), vec3(${M.nuvem[1]}), fundo * .75 + sol * .25);
  c = mix(c, vec3(${M.nuvem[2]}), sol * (.35 + .65 * fundo)) + vec3(${M.nuvem[3]}) * contra * fundo;
  return mix(c, ceu(vec3(0.,.004,-1.)), 1. - exp(-max(dist - 6., 0.) * .0135));
}
// tudo o que desce some dentro das nuvens
vec3 neblina(vec3 c, vec3 p) {
  float dist = distance(p, uCam);
  c = mix(mix(vec3(${M.ar}), ceu(normalize(p - uCam)), .55), c, exp(-dist * .0105));
  float topo = altura(p.xz);
  vec3 bruma = mix(vec3(${M.bruma}), ceu(vec3(0.,.004,-1.)), 1. - exp(-max(dist - 6., 0.) * .0135));
  return mix(bruma, c, smoothstep(topo - .05, topo + .75 + dist * .014, p.y));
}
`;

const SH = (M, COMUM) => ({
  ceu: [`#version 300 es
in vec2 aP; out vec2 vP; void main(){ vP = aP; gl_Position = vec4(aP, .9999, 1.); }`, COMUM + `
in vec2 vP; out vec4 o; uniform vec3 uX, uY, uZ; uniform float uRaio;
void main(){
  vec3 d = normalize(uX * vP.x + uY * vP.y + uZ);
  vec3 c = ceu(d);
  float a = acos(clamp(dot(d, uSol), -1., 1.));
  c = mix(vec3(${M.sol}), c, smoothstep(uRaio, uRaio + fwidth(a) * 1.5, a));
  o = vec4(c, 1.);
}`],
  nuvens: [`#version 300 es
in vec2 aP; out vec2 vP; void main(){ vP = aP; gl_Position = vec4(aP, 0., 1.); }`, COMUM + `
in vec2 vP; out vec4 o; uniform vec3 uX, uY, uZ; uniform mat4 uVP; uniform float uPassos;
void main(){
  vec3 d = normalize(uX * vP.x + uY * vP.y + uZ);
  float topo = NUVEM + .61, base = NUVEM - 1.16;
  if (d.y > -.0015) discard;
  float t0 = max((topo - uCam.y) / d.y, .05), t1 = min((base - uCam.y) / d.y, t0 + 45.), t = t0, ant = t0, fa = 1., f = 1., grao = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * .9;
  for (float i = 1.; i <= uPassos; i++) {
    ant = t; fa = f; t = t0 + (t1 - t0) * pow((i - grao) / (uPassos - grao), 1.5);
    vec3 p = uCam + d * t; f = p.y - altura(p.xz);
    if (f < 0.) break;
  }
  if (f < 0.) for (int k = 0; k < 4; k++) { float m = mix(ant, t, clamp(fa / (fa - f), .1, .9)); vec3 p = uCam + d * m; float g = p.y - altura(p.xz); if (g < 0.) { t = m; f = g; } else { ant = m; fa = g; } }
  vec3 p = uCam + d * t; vec4 q = uVP * vec4(p, 1.);
  gl_FragDepth = clamp(q.z / q.w * .5 + .5, 0., .99999);
  o = vec4(nuvem(p, t), 1.);
}`],
  serra: [COMUM + `
in vec3 aP; in vec3 aN; uniform mat4 uVP; uniform float uDesl; out vec3 vP, vN;
void main(){ vP = aP + vec3(uDesl, uBase, 0.); vN = aN; gl_Position = uVP * vec4(vP, 1.); }`, COMUM + `
in vec3 vP, vN; out vec4 o;
void main(){
  vec3 m = abs(normalize(vN)); m = pow(m, vec3(3.)); m /= m.x + m.y + m.z;
  vec3 r = texture(uRuido, vP.zy * .11).rgb * m.x + texture(uRuido, vP.xz * .11).rgb * m.y + texture(uRuido, vP.xy * .11).rgb * m.z - .5;
  vec3 r2 = texture(uRuido, vP.zy * .47).rgb * m.x + texture(uRuido, vP.xz * .47).rgb * m.y + texture(uRuido, vP.xy * .47).rgb * m.z - .5;
  vec3 n = normalize(vN + vec3(r.x, r.z * .5, r.y) * 1.0 + vec3(r2.x, 0., r2.y) * .7);
  float sol = max(dot(n, normalize(vec3(${M.lado}))), 0.), contra = max(dot(n, normalize(uSol * vec3(1.,1.,.4) + vec3(0.,.5,0.))), 0.);
${M === MUNDOS.canion ? `  { float y = vP.y - uBase, faixa = texture(uRuido, vec2(.13, y * .085 + r.x * .02)).r, fina = texture(uRuido, vec2(.71, y * .36 + r.y * .03)).g;
  vec3 pedra = mix(vec3(.300,.125,.120), vec3(.600,.285,.205), smoothstep(.32,.62, faixa)); pedra = mix(pedra, vec3(.780,.545,.430), smoothstep(.60,.74, fina) * .5);
  pedra = mix(pedra, vec3(.520,.255,.200), smoothstep(.70,.92, n.y)) * (.94 + r2.x * .35);
  vec3 c = pedra * mix(vec3(.50,.46,.66), vec3(1.30,1.08,.88), smoothstep(.0,.80, sol)) + vec3(.20,.09,.03) * contra;
  o = vec4(neblina(c, vP), 1.); return; }` : ''}
  float neve = smoothstep(.50,.62, n.y + r.x * .7 + (vP.y - 5.) * .022);
  vec3 rocha = mix(vec3(.085,.205,.290), vec3(.560,.430,.380), sol * .9) * (.92 + r2.x * .7);
  vec3 branca = mix(vec3(.330,.550,.675), vec3(1.,.930,.830), smoothstep(.10,.85,sol));
  vec3 c = mix(rocha, branca, neve) + vec3(.22,.12,.05) * contra;
  o = vec4(neblina(c, vP), 1.);
}`],
  pecas: [COMUM + `
in vec3 aV, aN; in vec3 iP, iT, iS, iTam, iCor; in vec2 iD;   // iD: distância na pista e sorteio
uniform mat4 uVP; uniform float uMonta; out vec3 vP, vN, vC, vL; out float vR;
void main(){
  vec3 N = cross(iS, iT);
  float k = clamp((uMonta - iD.x) / 1.6, 0., 1.), e = 1. - pow(1. - k, 3.);
  vec3 l = aV * iTam * mix(.0, 1., smoothstep(0., .25, k));
  vec3 p = iP + iT * l.x + N * l.y + iS * l.z + (N * .9 + iS * (iD.y - .5) * 1.4 + vec3(0., .5, 0.)) * (1. - e);
  vP = p; vN = iT * aN.x + N * aN.y + iS * aN.z; vC = iCor; vL = aV * iTam; vR = iD.y;
  gl_Position = uVP * vec4(p, 1.);
}`, COMUM + `
in vec3 vP, vN, vC, vL; in float vR; out vec4 o; uniform vec4 uSombra;
void main(){
  vec3 n = normalize(vN), olho = normalize(uCam - vP);
  float veio = texture(uRuido, vec2(vL.z * .55 + vR * 7., vL.x * 5. + vL.y * 4. + vR * 3.)).g - .5;
  vec3 c = vC * (1. + veio * .42) * (.88 + vR * .2);
  float chave = max(dot(n, normalize(vec3(-.45,.62,.66))), 0.), ceu_ = .5 + .5 * n.y;
  vec3 luz = vec3(.40,.50,.60) * mix(.62, 1.12, ceu_) + vec3(1.02,.86,.70) * chave * .78;
  float borda = pow(1. - max(dot(n, olho), 0.), 3.) * max(dot(-olho, uSol), 0.);
  c = c * luz + vec3(1.,.72,.42) * borda * .5;
  c *= 1. - .5 * uSombra.w * smoothstep(.46, .05, distance(vP, uSombra.xyz)) * step(.3, dot(n, n));
  o = vec4(neblina(c, vP), 1.);
}`],
  trilhos: [COMUM + `
in vec3 aP, aN; in float aD; uniform mat4 uVP; out vec3 vP, vN; out float vD;
void main(){ vP = aP; vN = aN; vD = aD; gl_Position = uVP * vec4(aP, 1.); }`, COMUM + `
in vec3 vP, vN; in float vD; out vec4 o; uniform float uMonta;
void main(){
  if (vD > uMonta - .9) discard;
  vec3 n = normalize(vN), olho = normalize(uCam - vP);
  float gasto = texture(uRuido, vec2(vD * .9, vP.y * .35 + vP.z)).r - .5;
  vec3 c = vec3(.900,.215,.095) * (1. + gasto * .16);
  float chave = max(dot(n, normalize(vec3(-.45,.62,.66))), 0.);
  vec3 luz = vec3(.46,.50,.56) * mix(.66, 1.1, .5 + .5 * n.y) + vec3(1.02,.88,.74) * chave * .74;
  c = c * luz + vec3(1.,.66,.36) * pow(1. - max(dot(n, olho), 0.), 3.) * max(dot(-olho, uSol), 0.) * .6;
  o = vec4(neblina(c, vP), 1.);
}`],
  piloto: [COMUM + `
in vec2 aP; uniform mat4 uVP; uniform vec3 uP, uTt, uNn; uniform float uTam; uniform vec2 uQ; out vec2 vU; out vec3 vP;
void main(){
  vec3 p = uP + uTt * aP.x * .5 * uTam + uNn * (aP.y * .5 + .3255) * uTam; vP = p;
  vU = (uQ + vec2(aP.x * .5 + .5, .5 - aP.y * .5)) / vec2(8., 4.);
  gl_Position = uVP * vec4(p, 1.);
}`, COMUM + `
in vec2 vU; in vec3 vP; out vec4 o; uniform sampler2D uTex; uniform float uAlfa;
void main(){ vec4 c = texture(uTex, vU, -.6); if (c.a < .01) discard; c.rgb *= vec3(1.10,1.06,1.03); o = c * uAlfa; }`],
  janela: [COMUM + `
in vec2 aP; uniform mat4 uVP; uniform vec4 uFuro; uniform vec2 uRaios; out vec2 vL;
void main(){ vL = aP; gl_Position = uVP * vec4(uFuro.x + aP.x * uRaios.x + aP.y * uRaios.y * ${0.2.toFixed(1)}, uFuro.y + aP.y * uRaios.y, uFuro.z, 1.); }`, COMUM + `
in vec2 vL; out vec4 o; uniform sampler2D uTex; uniform vec2 uCentro, uTela; uniform float uAlt;
void main(){
  vec2 q = (gl_FragCoord.xy - uCentro) / uAlt; q.x /= 16. / 9.;
  vec3 c = texture(uTex, vec2(.5 + q.x, .5 - q.y)).rgb;
  float r = length(vL); c *= mix(1., .72 + .28 * smoothstep(1.0, .93, r), step(uAlt, uTela.y * .98));
  o = vec4(c, 1.);
}`],
  flocos: [COMUM + `
in vec3 aP; uniform mat4 uVP; uniform float uPx; out float vA;
void main(){
  vec3 p = aP; p.y -= uT * (.10 + fract(aP.x * 7.3) * .10); p.x += sin(uT * .3 + aP.y * 3.) * .3 + uT * .16;
  p = uCam + (mod(p - uCam + vec3(7., 4., 14.), vec3(14., 8., 14.)) - vec3(7., 4., 14.));
  gl_Position = uVP * vec4(p, 1.); float d = gl_Position.w;
  gl_PointSize = uPx * (.012 + fract(aP.z * 5.1) * .016) / d; vA = smoothstep(.5, 2.5, d) * smoothstep(14., 7., d) * .75;
}`, COMUM + `
in float vA; out vec4 o; void main(){ float a = smoothstep(.5, .1, length(gl_PointCoord - .5)) * vA; o = vec4(vec3(1.,.97,.9) * a, a); }`],
  poeira: [COMUM + `
in vec4 aP; uniform mat4 uVP; uniform float uPx; out float vA;
void main(){ gl_Position = uVP * vec4(aP.xyz, 1.); gl_PointSize = uPx * (.05 + .30 * (1. - aP.w)) / gl_Position.w; vA = aP.w; }`, COMUM + `
in float vA; out vec4 o; uniform vec3 uCor; void main(){ float a = smoothstep(.5, .0, length(gl_PointCoord - .5)) * vA * .5; o = vec4(uCor * a, a); }`],
});

function sorteio(semente) { let s = semente; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function ruido(n) {
  const r = sorteio(7), tab = new Float32Array(4096).map(() => r()), px = new Uint8Array(n * n * 4);
  const val = (x, y, p, o) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const g = (a, b) => tab[(((a % p) + p) % p * 57 + ((b % p) + p) % p * 131 + o * 911 + (((a % p) + p) % p) * (((b % p) + p) % p) * 17) & 4095];
    return (g(xi, yi) * (1 - ux) + g(xi + 1, yi) * ux) * (1 - uy) + (g(xi, yi + 1) * (1 - ux) + g(xi + 1, yi + 1) * ux) * uy;
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 3; c++) {
    let s = 0, a = 0.5, p = 6 + c * 2;
    for (let k = 0; k < 5; k++) { s += a * val((x / n) * p, (y / n) * p, p, k + c * 9); a *= 0.52; p *= 2; }
    px[(y * n + x) * 4 + c] = Math.max(0, Math.min(255, ((s - 0.5) * 1.5 + 0.5) * 255)); px[(y * n + x) * 4 + 3] = 255;
  }
  return px;
}

// serra: vale aberto no meio, picos subindo para os lados e para o fundo
function serra(nx, nz) {
  const r = sorteio(42), tab = new Float32Array(65536).map(() => r());
  const g = (x, y) => tab[((x & 255) << 8) | (y & 255)];
  const val = (x, y) => { const a = Math.floor(x), b = Math.floor(y), u = x - a, w = y - b, s = u * u * (3 - 2 * u), t = w * w * (3 - 2 * w);
    return (g(a, b) * (1 - s) + g(a + 1, b) * s) * (1 - t) + (g(a, b + 1) * (1 - s) + g(a + 1, b + 1) * s) * t; };
  const crista = (x, y) => { let s = 0, a = 0.55, peso = 1; for (let k = 0; k < 7; k++) { let n = 1 - Math.abs(val(x, y) * 2 - 1); n *= n * peso; s += n * a; peso = Math.min(1, n * 2.1); a *= 0.5; const q = x * 1.62 - y * 1.18; y = x * 1.18 + y * 1.62; x = q; } return s; };
  const X0 = -95, X1 = 95, Z0 = -9, Z1 = -135, P = new Float32Array(nx * nz * 3), N = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const w = j / (nz - 1), x = X0 + ((X1 - X0) * i) / (nx - 1), z = Z0 + (Z1 - Z0) * Math.pow(w, 1.35);
    const lado = Math.abs(x - 5 + z * 0.17 + Math.sin(z * 0.05) * 4) / (11 - z * 0.19), vale = Math.min(1.25, lado * lado * 0.95), fundo = Math.min(1, Math.max(0, (-z - 60) / 60)) * 0.30;
    const h = crista(x * 0.042 + 11.3, z * 0.042 + 4.1) * (vale + fundo) * (9 + -z * 0.13) * Math.min(1, (-z - 9) / 12);
    const o = (j * nx + i) * 3; P[o] = x; P[o + 1] = NUVEM - 1.9 + h; P[o + 2] = z;
  }
  const at = (i, j) => { const o = (Math.max(0, Math.min(nz - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))) * 3; return [P[o], P[o + 1], P[o + 2]]; };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const n = v.norm(v.cruz(v.sub(at(i + 1, j), at(i - 1, j)), v.sub(at(i, j + 1), at(i, j - 1)))), o = (j * nx + i) * 3; N.set(n, o);
  }
  const I = new Uint32Array((nx - 1) * (nz - 1) * 6); let k = 0;
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; I.set([a, a + 1, a + nx, a + 1, a + nx + 1, a + nx], k); k += 6; }
  return { P, N, I };
}

export const PERIODO = 192;
const feitas = new Map();
/** monta o terreno do cânion aos poucos, para não travar a rolagem; criaCena usa o que estiver pronto */
export async function adianta(leve) { const [a, b] = leve ? [260, 90] : [460, 150], g = mesas(a, b); let r; while (!(r = g.next()).done) await new Promise((ok) => setTimeout(ok, 12)); feitas.set(leve, r.value); }
const terreno = (leve) => { const f = feitas.get(leve); if (f) return f; const g = mesas(...(leve ? [260, 90] : [460, 150])); let r; do r = g.next(); while (!r.done); return r.value; };
function* mesas(nx, nz) {
  const r = sorteio(23), tab = new Float32Array(65536).map(() => r()), sua = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const val = (x, y, p) => { const a = Math.floor(x), b = Math.floor(y), u = sua(0, 1, x - a), w = sua(0, 1, y - b), g = (i, j) => tab[((((i % p) + p) % p) * 251 + j * 97) & 65535]; return (g(a, b) * (1 - u) + g(a + 1, b) * u) * (1 - w) + (g(a, b + 1) * (1 - u) + g(a + 1, b + 1) * u) * w; };
  const P = new Float32Array(nx * nz * 3), N = new Float32Array(nx * nz * 3);
  const alt = (x, z) => {
    const u = x / PERIODO, n = val(u * 8, z * 0.042 + 9, 8) * 0.58 + val(u * 20, z * 0.105 + 40, 20) * 0.27 + val(u * 56, z * 0.29 + 80, 56) * 0.15;
    const longe = Math.min(1, (-z - 13) / 22), g = val(u * 160, z * 0.83 + 7, 160) * 0.05;
    let h = sua(0.40, 0.445, n + g * 0.6) * 4.2 + sua(0.49, 0.525, n + g * 0.6) * 6.5 + sua(0.595, 0.625, n + g * 0.5) * 8 + sua(0.69, 0.71, n + g * 0.4) * 7; h *= 0.35 + 0.65 * Math.min(1, -z / 90);
    return (h + n * 3.4 + g * 3) * longe - 0.4;
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = (PERIODO * i) / (nx - 1), z = -12 - 122 * Math.pow(j / (nz - 1), 1.3), o = (j * nx + i) * 3, e = 0.35;
    P.set([x, NUVEM - 1.6 + alt(x, z), z], o); N.set(v.norm([alt(x - e, z) - alt(x + e, z), 2 * e, alt(x, z - e) - alt(x, z + e)]), o);
    if (i === nx - 1 && j % 16 === 15) yield;
  }
  const I = new Uint32Array((nx - 1) * (nz - 1) * 6); let k = 0;
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; I.set([a, a + 1, a + nx, a + 1, a + nx + 1, a + nx], k); k += 6; }
  return { P, N, I };
}

// tábuas, trilhos e cavaletes, tudo como caixas repetidas
export function aro(x, y, z, raio) {                         // um "o" solto no ar, feito das mesmas tábuas
  const D = [], n = 30;
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); D.push(x, y + s * raio, z + c * raio, 0, c, -s, 1, 0, 0, (Math.PI * 2 * raio) / n * 1.12, 0.10, 0.26, ...(i % 2 ? [1, 0.90, 0.72] : [0.93, 0.235, 0.115]), -9, 0.5); }
  return new Float32Array(D);
}

function marcenaria(pista, vao = 0.088) {
  const r = sorteio(99), D = [];
  const poe = (p, t, s, tam, cor, d) => D.push(...p, ...t, ...s, ...tam, ...cor, d, r());
  const TAB = [0.98, 0.86, 0.67], ESC = [0.36, 0.25, 0.24], L = 0.36;
  for (let d = 0.03; d < pista.comprimento; d += vao) {
    const q = pista.em(d), k = r() * 0.12;
    poe(v.sub(q.p, q.n.map((c) => c * 0.018)), q.t, q.s, [vao - 0.018, 0.030, L * (0.97 + r() * 0.05)], TAB.map((c) => c * (0.9 + k)), d);
  }
  // cavaletes: um ponto de apoio a cada tanto, sempre no trecho mais baixo e com o piso para cima
  const baixo = new Map();
  for (let d = 0; d < pista.comprimento; d += 0.05) {
    const q = pista.em(d); if (q.n[1] < 0.75) continue;
    const ch = Math.round(q.p[0] / 0.85) + ':' + Math.round(q.p[2] / 1.2), a = baixo.get(ch);
    if (!a || q.p[1] < a.q.p[1]) baixo.set(ch, { q, d });
  }
  const topos = [...baixo.values()].map((a) => a.q.p);
  for (const { q, d } of baixo.values()) {
    if (topos.some((t) => t !== q.p && Math.abs(t[0] - q.p[0]) < 0.42 && Math.abs(t[2] - q.p[2]) < 0.5 && t[1] < q.p[1] - 0.3)) continue;
    const topo = q.p[1] - 0.09, pe = NUVEM - 1.6 + (pista.base ? pista.base(q.p[0]) : 0), alt = topo - pe, X = [q.t[0], 0, q.t[2]], s = v.norm(v.cruz(v.norm(X), [0, 1, 0]));
    for (const l of [-1, 1]) poe([q.p[0] + s[0] * l * 0.15, (topo + pe) / 2, q.p[2] + s[2] * l * 0.15], [0, 1, 0], s, [alt, 0.036, 0.036], ESC, d + 0.6);
    for (let y = topo - 0.5; y > pe; y -= 0.95) {
      const a = v.norm(v.mix([0, 1, 0], s, 0.32 * (Math.round(y * 3) % 2 ? 1 : -1) * 1.0));
      poe([q.p[0], y, q.p[2]], a, v.norm(v.cruz(a, v.norm(X))), [0.62, 0.022, 0.03], ESC, d + 0.8);
      poe([q.p[0], y + 0.3, q.p[2]], s, v.norm(X), [0.36, 0.03, 0.03], ESC, d + 0.7);
    }
  }
  return new Float32Array(D);
}

// os dois trilhos pintados: uma barra contínua de cada lado, com cantos vivos
function trilhos(pista) {
  const V = [], I = [], n = pista.P.length, L = 0.36;
  for (const lado of [-1, 1]) {
    const m = lado * (L / 2 - 0.012), quina = [[-0.012, m - 0.026], [-0.012, m + 0.026], [-0.1, m + 0.026], [-0.1, m - 0.026]];
    for (let f = 0; f < 4; f++) {
      const a = quina[f], b = quina[(f + 1) % 4], base = V.length / 7, nn = [[1, 0], [0, 1], [-1, 0], [0, -1]][f];
      for (let i = 0; i < n; i++) {
        const P = pista.P[i], N = pista.N[i], S = pista.S[i];
        for (const q of [a, b]) V.push(P[0] + N[0] * q[0] + S[0] * q[1], P[1] + N[1] * q[0] + S[1] * q[1], P[2] + N[2] * q[0] + S[2] * q[1], N[0] * nn[0] + S[0] * nn[1], N[1] * nn[0] + S[1] * nn[1], N[2] * nn[0] + S[2] * nn[1], i * pista.passo);
        if (i) { const k = base + i * 2; I.push(k - 2, k - 1, k, k - 1, k + 1, k); }
      }
    }
  }
  return { V: new Float32Array(V), I: new Uint32Array(I) };
}

const contexto = (canvas) => canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
const compilados = new WeakMap();
function compila(gl, mundo) {                            // manda compilar tudo de uma vez, sem perguntar o resultado: assim o navegador faz em paralelo
  const M = MUNDOS[mundo], r = {};
  for (const [nome, [vs, fs]] of Object.entries(SH(M, comum(M)))) {
    const p = gl.createProgram(), sh = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([tipo, src]) => { const s = gl.createShader(tipo); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); return s; });
    gl.linkProgram(p); r[nome] = { p, sh };
  }
  return r;
}
/** compila sem travar a página; criaCena aproveita o que estiver pronto */
export async function aquece(canvas, mundo) {
  const gl = contexto(canvas), ext = gl?.getExtension('KHR_parallel_shader_compile'); if (!gl) return;
  const r = compila(gl, mundo); compilados.set(canvas, r); if (!ext) return;
  for (let i = 0; i < 300 && !Object.values(r).every(({ p }) => gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR)); i++) await new Promise((ok) => setTimeout(ok, 16));
}

export function criaCena(canvas, leve, mundo = 'nuvens') {
  const M = MUNDOS[mundo], gl = contexto(canvas);
  if (!gl) return null;
  const prog = {};
  for (const [nome, { p, sh }] of Object.entries(compilados.get(canvas) ?? compila(gl, mundo))) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) for (const s of sh) if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(nome + ': ' + gl.getShaderInfoLog(s));
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(nome + ': ' + gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    prog[nome] = { p, u, a: (n) => gl.getAttribLocation(p, n) };
  }
  const buf = (dado, tipo = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(tipo, b); gl.bufferData(tipo, dado, gl.STATIC_DRAW); return b; };
  const vao = (pr, partes, indice) => {
    const o = gl.createVertexArray(); gl.bindVertexArray(o);
    for (const [b, passo, div, campos] of partes) {
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      for (const [n, t, off] of campos) { const l = pr.a(n); if (l < 0) continue; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, t, gl.FLOAT, false, passo * 4, off * 4); gl.vertexAttribDivisor(l, div); }
    }
    if (indice) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indice);
    gl.bindVertexArray(null); return o;
  };
  const textura = (unidade, filtro, borda) => {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unidade); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filtro); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, borda); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, borda); return t;
  };
  textura(0, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, ruido(256)); gl.generateMipmap(gl.TEXTURE_2D);
  const texPiloto = textura(1, gl.LINEAR_MIPMAP_LINEAR, gl.CLAMP_TO_EDGE), texJanela = textura(2, gl.LINEAR, gl.CLAMP_TO_EDGE);
  for (const u of [1, 2]) { gl.activeTexture(gl.TEXTURE0 + u); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(u === 1 ? 4 : [214, 160, 130, 255])); }

  const quadro = buf(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
  const vCeu = vao(prog.ceu, [[quadro, 2, 0, [['aP', 2, 0]]]]), vPil = vao(prog.piloto, [[quadro, 2, 0, [['aP', 2, 0]]]]);
  const canion = mundo === 'canion', m = canion ? terreno(leve) : leve ? serra(200, 120) : serra(340, 200);
  const vSer = vao(prog.serra, [[buf(m.P), 3, 0, [['aP', 3, 0]]], [buf(m.N), 3, 0, [['aN', 3, 0]]]], buf(m.I, gl.ELEMENT_ARRAY_BUFFER));
  const cubo = []; for (const e of [0, 1, 2]) for (const s of [-1, 1]) {
    const f = (e + 1) % 3, g = (e + 2) % 3, q = (a, b) => { const p = [0, 0, 0]; p[e] = s * 0.5; p[f] = a * 0.5 * s; p[g] = b * 0.5; const n = [0, 0, 0]; n[e] = s; return [...p, ...n]; };
    cubo.push(...q(-1, -1), ...q(1, -1), ...q(1, 1), ...q(-1, -1), ...q(1, 1), ...q(-1, 1));
  }
  const bCubo = buf(new Float32Array(cubo));
  const disco = [0, 0]; for (let i = 0; i <= 64; i++) disco.push(Math.cos((i / 64) * Math.PI * 2), Math.sin((i / 64) * Math.PI * 2));
  const vJan = vao(prog.janela, [[buf(new Float32Array(disco)), 2, 0, [['aP', 2, 0]]]]);
  const r = sorteio(5), nFl = leve ? 90 : 220, vFl = vao(prog.flocos, [[buf(new Float32Array(nFl * 3).map(() => r() * 40)), 3, 0, [['aP', 3, 0]]]]);
  let vPec, nPec = 0, bPec, vTri, nTri = 0;
  const bPoeira = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bPoeira); gl.bufferData(gl.ARRAY_BUFFER, 160 * 16, gl.DYNAMIC_DRAW); const vPoeira = vao(prog.poeira, [[bPoeira, 4, 0, [['aP', 4, 0]]]]);
  const pecas = (d) => { const b = buf(d); return { n: d.length / 17, b, vao: vao(prog.pecas, [[bCubo, 6, 0, [['aV', 3, 0], ['aN', 3, 3]]], [b, 17, 1, [['iP', 3, 0], ['iT', 3, 3], ['iS', 3, 6], ['iTam', 3, 9], ['iCor', 3, 12], ['iD', 2, 15]]]]) }; };

  const usa = (nome, q) => {
    const { p, u } = prog[nome]; gl.useProgram(p);
    if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, q.VP);
    if (u.uCam) gl.uniform3fv(u.uCam, q.cam); if (u.uSol) gl.uniform3fv(u.uSol, q.sol); if (u.uT) gl.uniform1f(u.uT, q.tempo); if (u.uBase) gl.uniform1f(u.uBase, q.base || 0); if (u.uRuido) gl.uniform1i(u.uRuido, 0);
    return u;
  };

  return {
    gl,
    pista(p) {
      if (bPec) gl.deleteBuffer(bPec); ({ n: nPec, b: bPec, vao: vPec } = pecas(marcenaria(p)));
    },
    trilhos(p) { const t = trilhos(p); nTri = t.I.length; vTri = vao(prog.trilhos, [[buf(t.V), 7, 0, [['aP', 3, 0], ['aN', 3, 3], ['aD', 1, 6]]]], buf(t.I, gl.ELEMENT_ARRAY_BUFFER)); },
    /** trecho independente (o minijogo é feito de vários, com vãos entre eles) */
    trecho(p, folga) { const t = trilhos(p), q = pecas(marcenaria(p, folga)); return { x0: p.P[0][0], x1: p.P.at(-1)[0], pec: q.vao, nPec: q.n, tri: vao(prog.trilhos, [[buf(t.V), 7, 0, [['aP', 3, 0], ['aN', 3, 3], ['aD', 1, 6]]]], buf(t.I, gl.ELEMENT_ARRAY_BUFFER)), nTri: t.I.length }; },
    solto: (d) => { const q = pecas(d); return { pec: q.vao, nPec: q.n }; },
    piloto(img) { gl.activeTexture(gl.TEXTURE1); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); },
    janela(img) { gl.activeTexture(gl.TEXTURE2); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img); },
    /** q: {olho, alvo, fov, desvio, sol, raio, tempo, monta, piloto:{p,t,n,quadro,tam,alfa,sombra}, furo:[x,y,z], raios:[rx,ry]} */
    desenha(q) {
      const W = canvas.width, H = canvas.height, a = W / H;
      gl.viewport(0, 0, W, H);
      const V = mat.olha(q.olho, q.alvo); q.VP = mat.mul(mat.persp(q.fov, a, 0.02, 400, q.desvio), V); q.cam = q.olho;
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT);
      let u;
      const partes = q.partes ?? [{ pec: vPec, nPec, tri: vTri, nTri }];
      u = usa('pecas', q); gl.uniform1f(u.uMonta, q.monta); gl.uniform4f(u.uSombra, ...q.piloto.p, q.piloto.sombra);
      for (const x of partes) { gl.bindVertexArray(x.pec); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, x.nPec); }
      u = usa('trilhos', q); gl.uniform1f(u.uMonta, q.monta);
      for (const x of partes) if (x.tri) { gl.bindVertexArray(x.tri); gl.drawElements(gl.TRIANGLES, x.nTri, gl.UNSIGNED_INT, 0); }
      u = usa('serra', q); gl.bindVertexArray(vSer);
      if (canion) { const k = Math.floor((q.olho[0] + 40) / PERIODO); for (const d of [k - 1, k]) { gl.uniform1f(u.uDesl, d * PERIODO); gl.drawElements(gl.TRIANGLES, m.I.length, gl.UNSIGNED_INT, 0); } }
      else { gl.uniform1f(u.uDesl, 0); gl.drawElements(gl.TRIANGLES, m.I.length, gl.UNSIGNED_INT, 0); }
      // janela para o próximo mundo, dentro do "o"
      if (q.furo) {
      const c = mat.ponto(q.VP, q.furo), h = Math.abs((q.raios[1] / Math.tan(q.fov / 2) / Math.max(0.02, c[2])) * H), cobre = Math.max(H, (W * 9) / 16), k = Math.min(1, (h * 1.3) / cobre);
      if (q.monta > q.dFuro) {
        u = usa('janela', q); gl.uniform1i(u.uTex, 2); gl.uniform4f(u.uFuro, ...q.furo, 0); const ab = Math.min(1, (q.monta - q.dFuro) / 2); gl.uniform2f(u.uRaios, q.raios[0] * ab, q.raios[1] * ab);
        const m = k ** 8; gl.uniform2f(u.uCentro, (c[0] * 0.5 + 0.5) * W * (1 - m) + W * 0.5 * m, (c[1] * 0.5 + 0.5) * H * (1 - m) + H * 0.5 * m); gl.uniform2f(u.uTela, W, H); gl.uniform1f(u.uAlt, cobre * k);
        gl.bindVertexArray(vJan); gl.drawArrays(gl.TRIANGLE_FAN, 0, 66);
      }
      }
      const t = Math.tan(q.fov / 2); gl.depthFunc(gl.LEQUAL); gl.bindVertexArray(vCeu);
      for (const nome of ['nuvens', 'ceu']) {
        u = usa(nome, q); gl.uniform3f(u.uX, V[0] * t * a, V[4] * t * a, V[8] * t * a); gl.uniform3f(u.uY, V[1] * t, V[5] * t, V[9] * t);
        gl.uniform3f(u.uZ, -V[2] + V[1] * t * q.desvio, -V[6] + V[5] * t * q.desvio, -V[10] + V[9] * t * q.desvio);
        if (u.uRaio) gl.uniform1f(u.uRaio, q.raio); if (u.uPassos) gl.uniform1f(u.uPassos, leve ? 12 : 22);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      if (q.piloto.alfa > 0) {
        u = usa('piloto', q); gl.uniform1i(u.uTex, 1); gl.uniform3fv(u.uP, q.piloto.p); gl.uniform3fv(u.uTt, q.piloto.t); gl.uniform3fv(u.uNn, q.piloto.n); gl.uniform1f(u.uTam, q.piloto.tam); gl.uniform1f(u.uAlfa, q.piloto.alfa);
        gl.uniform2f(u.uQ, q.piloto.quadro % 8, Math.floor(q.piloto.quadro / 8)); gl.bindVertexArray(vPil); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      if (q.poeira?.length) {
        u = usa('poeira', q); gl.bindBuffer(gl.ARRAY_BUFFER, bPoeira); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(q.poeira.slice(0, 640)));
        gl.uniform1f(u.uPx, H / Math.tan(q.fov / 2) * .5); gl.uniform3f(u.uCor, .93, .66, .48); gl.bindVertexArray(vPoeira); gl.drawArrays(gl.POINTS, 0, Math.min(160, q.poeira.length / 4));
      }
      u = usa('flocos', q); gl.uniform1f(u.uPx, H); gl.bindVertexArray(vFl); gl.drawArrays(gl.POINTS, 0, nFl);
      gl.depthMask(true); gl.bindVertexArray(null);
    },
  };
}
