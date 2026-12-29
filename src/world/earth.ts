/** The cut ground: the face of the section, the walls of the tunnels, stones, roots and a pipe. Also works out what shades what. */
import { randomFrom } from '../sim/random.ts';
import { FACE, BACK, HALF, ROOMS, ROOM_NAMES, TUNNEL_BACK, roomAt, type Field } from './layout.ts';
import { lerp3, roundedTrack, type V3 } from './math.ts';
import { Mesh, Surface, VERTEX_BYTES, shade } from './mesh.ts';
import { PALETTE as C } from './palette.ts';

const SOIL: V3 = [0.36, 0.27, 0.22];
const SLATE: V3 = [0.2, 0.33, 0.39];
/** Colour of dug ground at a given height: brown near the grass, blue in the rock. */
const dug = (y: number, k: number): V3 => {
  const t = Math.min(1, Math.max(0, (-y - 1.6) / 2.6));
  return shade(lerp3(SOIL, SLATE, t), k);
};

/** The flat faces of the block. Their drawing is made in the shader; far beyond the block the section goes on. */
export function buildFaces(): Mesh {
  const m = new Mesh();
  const [wide, low] = [120, -80];
  m.quad([-wide, low, FACE], [wide, low, FACE], [wide, 0, FACE], [-wide, 0, FACE], C.ink);
  // A hair behind the edge of the face: where two edges only met, the sky shone through in a dotted line.
  const side = HALF - 0.02;
  m.quad([side, low, FACE], [side, low, BACK], [side, 0, BACK], [side, 0, FACE], C.ink);
  m.quad([-side, low, BACK], [-side, low, FACE], [-side, 0, FACE], [-side, 0, BACK], C.ink);
  return m;
}

/** Follows the zero line of the field cell by cell and gives it depth. */
export function* digTunnels(m: Mesh, field: Field): Generator<void, void> {
  const { columns, rows, cell, x0, y0, values } = field;
  const random = randomFrom(5);
  m.from(0, 0, 0);
  const value = (c: number, r: number): number => values[r * columns + c] as number;
  for (let r = 0; r < rows - 1; r++) {
    const y = y0 + r * cell;
    if (y > -cell / 2) break;
    if (r % 50 === 0) yield;
    let run = -1;
    for (let c = 0; c < columns - 1; c++) {
      const x = x0 + c * cell;
      const inRoom = roomAt(x + cell / 2, y + cell / 2) !== null;
      const [a, b, d, e] = [value(c, r), value(c + 1, r), value(c + 1, r + 1), value(c, r + 1)];
      const open = !inRoom && Math.min(a, b, d, e) < 0;
      if (open && run < 0) run = c;
      if (!open && run >= 0) {
        const [l, k] = [x0 + run * cell, 0.8 + random() * 0.1];
        // A hair of overlap hides the seams between rows.
        const [left, right, low, high] = [l - 0.01, x + 0.01, y - 0.008, y + cell + 0.008];
        m.quad([left, low, TUNNEL_BACK], [right, low, TUNNEL_BACK], [right, high, TUNNEL_BACK], [left, high, TUNNEL_BACK], dug(y, k));
        run = -1;
      }
      if (inRoom || Math.min(a, b, d, e) >= 0 || Math.max(a, b, d, e) < 0) continue;
      const cuts: V3[] = [];
      const edge = (u: number, v: number, p: V3, q: V3): void => {
        if (u < 0 !== v < 0) cuts.push(lerp3(p, q, u / (u - v)));
      };
      const [p0, p1, p2, p3]: [V3, V3, V3, V3] = [[x, y, 0], [x + cell, y, 0], [x + cell, y + cell, 0], [x, y + cell, 0]];
      edge(a, b, p0, p1); edge(b, d, p1, p2); edge(d, e, p2, p3); edge(e, a, p3, p0);
      const [s, t] = cuts;
      if (!s || !t) continue;
      // The wall must look towards the inside, where the field is lower.
      const gx = b + d - a - e;
      const gy = d + e - a - b;
      const flip = (t[1] - s[1]) * gx - (t[0] - s[0]) * gy < 0;
      const [u, v] = flip ? [t, s] : [s, t];
      const color = dug(y, 1.15 + random() * 0.12);
      m.quad([u[0], u[1], TUNNEL_BACK], [u[0], u[1], FACE], [v[0], v[1], FACE], [v[0], v[1], TUNNEL_BACK], color);
    }
  }
}

/** Things found in the ground, standing out of the face a little. */
export function bury(m: Mesh, field: Field): void {
  const random = randomFrom(77);
  m.from(0, 0, 0);
  const free = (x: number, y: number, room: number): boolean => {
    if (field.sample(x, y) < room) return false;
    return ROOM_NAMES.every((name) => {
      const b = ROOMS[name];
      return x < b.x0 - room || x > b.x1 + room || y < b.floor - room || y > b.ceiling + room;
    });
  };
  for (let k = 0; k < 260; k++) {
    const x = (random() * 2 - 1) * (HALF - 0.5);
    const y = -0.7 - random() ** 1.6 * 21;
    const s = (0.1 + random() ** 2 * 0.3) * (y > -4 ? 1 : 0.85);
    if (!free(x, y, s + 0.42)) continue;
    const tone = y > -2.4 ? shade(C.stone, 0.72 + random() * 0.28) : dug(y, 1.25 + random() * 0.35);
    m.ball(x, y, FACE - 0.02, s * (1 + random() * 0.6), s * 0.75, s * 0.42, tone, random() * 6, 7);
  }
  // Roots below the turf.
  for (let k = 0; k < 15; k++) {
    let p: V3 = [-14.4 + k * 2.05 + random() * 1.1, 0, FACE + 0.01];
    let r = 0.05 + random() * 0.03;
    let lean = random() - 0.5;
    const long = 5 + Math.floor(random() * 5);
    if (!free(p[0], -0.5, 0.35)) continue;
    for (let j = 0; j < long; j++) {
      const q: V3 = [p[0] + lean * 0.22, p[1] - 0.2, FACE + 0.01];
      if (!free(q[0], q[1], 0.25)) break;
      m.rod(p, q, r, [0.52, 0.38, 0.27], Surface.matte, 5);
      if (j > 0 && random() < 0.6) m.rod(q, [q[0] + (random() < 0.5 ? -1 : 1) * 0.3, q[1] - 0.16, FACE], r * 0.5, [0.52, 0.38, 0.27], Surface.matte, 4);
      p = q; r *= 0.82; lean += (random() - 0.5) * 0.9;
    }
  }
  // The water main of the town: older than the line, and in nobody's way.
  const main = roundedTrack([
    [[-4.9, -1.55, FACE], 0], [[-1.2, -1.55, FACE], 0.5], [[-0.35, -3.6, FACE], 0.7], [[0.9, -4.9, FACE], 0.6],
    [[8.3, -5.0, FACE], 0.5], [[8.9, -1.5, FACE], 0.6], [[12.6, -1.5, FACE], 0],
  ], 0.18);
  m.tube(main, 0.15, C.steel, 10, Surface.gloss);
  for (const d of [0.1, 3.2, 6.4, 9, 12, 15, 17.8, main.length - 0.1]) {
    const { point, tangent } = main.at(d);
    m.rod([point[0] - tangent[0] * 0.07, point[1] - tangent[1] * 0.07, FACE], [point[0] + tangent[0] * 0.07, point[1] + tangent[1] * 0.07, FACE], 0.215, C.iron, Surface.gloss, 10);
  }
  // An ammonite, much older than everything.
  const [ax, ay] = [-0.2, -19.4];
  for (let k = 0; k < 40; k++) {
    const a = k * 0.36;
    const r = 0.62 * Math.exp(-k * 0.052);
    m.ball(ax + Math.cos(a) * r, ay + Math.sin(a) * r, FACE + 0.02, 0.17 * r + 0.045, 0.17 * r + 0.045, 0.1, shade(C.tealPale, 0.62 + (k % 2) * 0.12), a, 6);
  }
}

/* ---------- what shades what ---------- */

export interface Volume { readonly size: readonly [number, number, number]; readonly origin: V3; readonly cell: number; readonly data: Uint8Array<ArrayBuffer> }

/** Marks the cells that geometry passes through. The shader reads the neighbourhood of a point to darken corners and contacts. */
export function* occupancy(meshes: readonly Mesh[], low: V3, high: V3, cell: number): Generator<void, Volume> {
  const size = [0, 1, 2].map((k) => Math.ceil(((high[k] as number) - (low[k] as number)) / cell)) as [number, number, number];
  const [w, h, d] = size;
  const data = new Uint8Array(w * h * d);
  const pace = cell * 0.8;
  let budget = 0;
  for (const mesh of meshes) {
    const view = mesh.data();
    const f = new Float32Array(view.buffer, 0, (mesh.count * VERTEX_BYTES) / 4);
    for (let v = 0; v < mesh.count; v += 3) {
      const o = v * 5;
      const [ax, ay, az] = [f[o] as number, f[o + 1] as number, f[o + 2] as number];
      const [ux, uy, uz] = [(f[o + 5] as number) - ax, (f[o + 6] as number) - ay, (f[o + 7] as number) - az];
      const [vx, vy, vz] = [(f[o + 10] as number) - ax, (f[o + 11] as number) - ay, (f[o + 12] as number) - az];
      const n = Math.max(1, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)) / pace));
      for (let i = 0; i <= n; i++) {
        for (let j = 0; j <= n - i; j++) {
          const x = Math.floor((ax + (ux * i + vx * j) / n - low[0]) / cell);
          const y = Math.floor((ay + (uy * i + vy * j) / n - low[1]) / cell);
          const z = Math.floor((az + (uz * i + vz * j) / n - low[2]) / cell);
          if (x >= 0 && y >= 0 && z >= 0 && x < w && y < h && z < d) data[(z * h + y) * w + x] = 255;
        }
      }
      budget += n * n + 4;
      if (budget > 120000) { budget = 0; yield; }
    }
  }
  return { size, origin: low, cell, data };
}

/** Tileable noise in four grains, for soil and rock. */
export function* noiseTexture(size: number): Generator<void, Uint8Array<ArrayBuffer>> {
  const random = randomFrom(9);
  const out = new Uint8Array(size * size * 4);
  for (const [channel, cells] of [8, 24, 64, size / 2].entries()) {
    yield;
    const grid = Float32Array.from({ length: cells * cells }, random);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const [u, v] = [(x / size) * cells, (y / size) * cells];
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const s = (t: number): number => t * t * (3 - 2 * t);
      const [a, b] = [s(u - i), s(v - j)];
      const at = (p: number, q: number): number => grid[(q % cells) * cells + (p % cells)] as number;
      out[(y * size + x) * 4 + channel] = 255 * ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b);
    }
  }
  return out;
}

