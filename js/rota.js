// O mapa e a conta da rota, sem nada de tela. Dá para rodar no Node (testes/rota.mjs).
export const LX = 6, LZ = 5, PASSO = 5;                                  // cruzamentos e distância entre eles
const id = (i, j) => j * LX + i, RIO = 2;                                // o rio corre entre as linhas 2 e 3
export const NOS = Array.from({ length: LX * LZ }, (_, n) => [((n % LX) - (LX - 1) / 2) * PASSO, (Math.floor(n / LX) - (LZ - 1) / 2) * PASSO]);
const PONTES = [1, 4];
export const RUAS = []; for (let j = 0; j < LZ; j++) for (let i = 0; i < LX; i++) { if (i < LX - 1) RUAS.push([id(i, j), id(i + 1, j)]); if (j < LZ - 1 && (j !== RIO || PONTES.includes(i))) RUAS.push([id(i, j), id(i, j + 1)]); }
export const ehPonte = (r) => Math.floor(RUAS[r][0] / LX) === RIO && Math.floor(RUAS[r][1] / LX) === RIO + 1;
export const GARAGEM = id(0, 4), ESCOLA = id(5, 0), CASAS = [id(1, 3), id(3, 4), id(5, 3), id(3, 2), id(0, 1), id(2, 0)];
export const rio = { z: ((RIO + 0.5) - (LZ - 1) / 2) * PASSO };

function caminhos(de, fechadas) {                                         // a menor distância de um ponto a todos
  const d = NOS.map(() => Infinity), por = NOS.map(() => -1), falta = new Set(NOS.keys()); d[de] = 0;
  while (falta.size) { let u = -1; for (const n of falta) if (u < 0 || d[n] < d[u]) u = n; falta.delete(u); if (d[u] === Infinity) break; RUAS.forEach(([a, b], r) => { if (fechadas.has(r)) return; const w = a === u ? b : b === u ? a : -1; if (w < 0) return; const k = d[u] + 1 + (ehPonte(r) ? 0.001 : 0); if (k < d[w] - 1e-9) { d[w] = k; por[w] = u; } }); }
  return { d, ate(n) { const c = [n]; while (n !== de) { n = por[n]; if (n < 0) return null; c.unshift(n); } return c; } };
}
/** melhor ordem de parada (testa todas), saindo da garagem e terminando na escola */
export function calcula(paradas, fechadas = new Set()) {
  const M = new Map([GARAGEM, ESCOLA, ...paradas].map((n) => [n, caminhos(n, fechadas)])); let melhor = null, custo = Infinity;
  const anda = (ordem, falta, k) => { const u = ordem.at(-1); if (k >= custo) return; if (!falta.length) { k += M.get(u).d[ESCOLA]; if (k < custo) { custo = k; melhor = [...ordem, ESCOLA]; } return; } for (const n of falta) anda([...ordem, n], falta.filter((x) => x !== n), k + M.get(u).d[n]); };
  anda([GARAGEM], paradas, 0); if (!melhor) return null;
  const nos = [GARAGEM]; for (let i = 1; i < melhor.length; i++) nos.push(...M.get(melhor[i - 1]).ate(melhor[i]).slice(1));
  const quadras = nos.length - 1, km = quadras * 0.4, min = Math.round(quadras * 0.9 + paradas.length * 1); return { ordem: melhor, nos, quadras, km, min };
}
export const ruaDe = (a, b) => RUAS.findIndex(([x, y]) => (x === a && y === b) || (x === b && y === a));
