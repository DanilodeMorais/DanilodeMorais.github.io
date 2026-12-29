/** The miniature town: ground, streets, houses, river, school and depot. Geometry only. */
import type { JunctionId } from '../contracts.ts';
import { COLUMNS, DEPOT, HOUSES, JUNCTIONS, RIVER_Z, ROWS, SCHOOL, SPACING, STREETS, isBridge } from '../sim/routing.ts';
import { randomFrom } from '../sim/random.ts';
import { BACK, FACE, HALF, TUNNEL_BACK } from './layout.ts';
import type { V3 } from './math.ts';
import { Mesh, Surface, shade, turned } from './mesh.ts';
import { COATS, LEAVES, PALETTE as C, ROOFS, WALLS } from './palette.ts';

const ROAD = 1.25;
const RIVER_HALF = 1.35;
const WATER_Y = -0.45;
export const RIVER = { z: RIVER_Z, half: RIVER_HALF, water: WATER_Y } as const;
const SCHOOL_CLOCK_Z = -1.0;

const junction = (id: JunctionId): readonly [number, number] => JUNCTIONS[id] ?? [0, 0];

/** Side of the street (-1 back, 1 front) where the house of a stop stands: always away from the river and the edge. */
const houseSide = (id: JunctionId): 1 | -1 => (Math.floor(id / COLUMNS) === 0 || Math.floor(id / COLUMNS) === 2 ? -1 : 1);

/** Where a label for this place should point: just above its roof. */
export function anchorOf(id: JunctionId): V3 {
  const [x, z] = junction(id);
  if (id === SCHOOL) return [x + 0.15, 3, z + SCHOOL_CLOCK_Z];
  if (id === DEPOT) return [x - 1.95, 1.6, z - 0.4];
  if (HOUSES.includes(id)) return [x, 2.5, z + houseSide(id) * 1.5];
  return [x, 0.1, z];
}

export interface TownMeshes {
  readonly solid: Mesh;
  /** Children waiting, stop by stop: where each group starts and ends in the mesh. */
  readonly children: Mesh;
  readonly groups: ReadonlyMap<JunctionId, readonly [start: number, count: number]>;
}

/** Builds in small slices; every `yield` is a safe place to stop and let the page breathe. */
export function* buildTown(trenches: readonly (readonly [number, number])[], solidBase: boolean): Generator<void, TownMeshes> {
  const m = new Mesh();
  const random = randomFrom(8);
  ground(m, trenches, solidBase);
  streets(m);
  yield;

  const special = [...HOUSES, SCHOOL, DEPOT];
  const reserved = (x: number, z: number, r = 2.1): boolean => special.some((id) => {
    const [a, b] = junction(id);
    return Math.hypot(a - x, b - z) < r;
  });

  for (let row = 0; row < ROWS - 1; row++) {
    for (let column = 0; column < COLUMNS - 1; column++) {
      const cx = (column + 0.5 - (COLUMNS - 1) / 2) * SPACING;
      const cz = (row + 0.5 - (ROWS - 1) / 2) * SPACING;
      if (Math.abs(cz - RIVER_Z) < 0.1) { riverbank(m, random, cx, cz); continue; }
      if (column === 2 && row === 1) { park(m, random, cx, cz); continue; }
      if (column === 4 && row === 3) { pitch(m, random, cx, cz); continue; }
      for (const [sx, sz, turn] of [[-1, 1, 0], [1, 1, 0], [-1, -1, Math.PI], [1, -1, Math.PI]] as const) {
        const x = cx + sx * 0.92;
        const z = cz + sz * 0.78;
        if (reserved(x, z)) { tree(m, random, x, z, 0.9); continue; }
        if (random() < 0.13) { tree(m, random, x - 0.3, z, 1); tree(m, random, x + 0.4, z + 0.2, 0.8); continue; }
        house(m, random, x, z, {
          width: 1.15 + random() * 0.3, height: 0.85 + (random() < 0.34 ? 0.62 : 0) + random() * 0.15, depth: 0.98 + random() * 0.15, turn,
          wall: WALLS[Math.floor(random() * WALLS.length)] as V3, roof: ROOFS[Math.floor(random() * ROOFS.length)] as V3,
        });
      }
      if (random() < 0.8) tree(m, random, cx, cz, 0.7 + random() * 0.4);
    }
    yield;
  }

  for (let k = 0; k < 60; k++) {
    const edge = Math.floor(random() * 4);
    const along = random() * 2 - 1;
    const near = 0.7 + random() * 0.7;
    const x = edge < 2 ? along * HALF * 0.95 : (edge === 2 ? -1 : 1) * (HALF - near);
    const z = edge < 2 ? (edge ? 1 : -1) * (FACE - near) : along * FACE * 0.95;
    const nearLine = z > TUNNEL_BACK - 0.5 && (x < -8 || x > 11.5);
    if (Math.abs(z - RIVER_Z) < 2 || reserved(x, z) || nearLine || (z > 10.5 && random() < 0.45)) continue;
    tree(m, random, x, z, 0.7 + random() * 0.5);
  }
  yield;

  verge(m, random);
  school(m);
  depot(m);
  cars(m);
  lamps(m);
  const children = new Mesh();
  const groups = new Map<JunctionId, readonly [number, number]>();
  for (const id of HOUSES) {
    const [x, z] = junction(id);
    const side = houseSide(id);
    house(m, random, x + (x > 9 ? -0.1 : 0.1), z + side * 1.55, { width: 1.35, height: 1.5, depth: 1.05, turn: side > 0 ? Math.PI : 0, wall: C.paper, roof: C.stopRoof });
    busStop(m, x - 0.95, z + side * 0.76);
    const start = children.count;
    const kids = 1 + (id % 2) + (id % 3 === 0 ? 1 : 0);
    for (let k = 0; k < kids; k++) {
      const coat = COATS[(id + k * 2) % COATS.length] as V3;
      child(children, x - 0.62 + k * 0.27, z + side * (0.74 + (k % 2) * 0.08), side > 0 ? Math.PI : 0, coat, 0.9 + ((id + k) % 3) * 0.1);
    }
    groups.set(id, [start, children.count - start]);
  }
  yield;
  return { solid: m, children, groups };
}

/* ---------- ground and water ---------- */

function ground(m: Mesh, trenches: readonly (readonly [number, number])[], solidBase: boolean): void {
  const bank = (z0: number, z1: number, x0: number, x1: number): void => {
    // Large tiles, so that light and shadow detail do not depend on one enormous triangle.
    m.quad([x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0], C.grass);
  };
  bank(BACK, RIVER_Z - RIVER_HALF, -HALF, HALF);
  bank(RIVER_Z + RIVER_HALF, TUNNEL_BACK, -HALF, HALF);
  let x = -HALF;
  for (const [a, b] of trenches) { bank(TUNNEL_BACK, FACE, x, a); x = b; }
  bank(TUNNEL_BACK, FACE, x, HALF);

  for (const s of [-1, 1] as const) {
    const z = RIVER_Z + s * RIVER_HALF;
    const wall: [V3, V3, V3, V3] = [[-HALF, -1.4, z], [HALF, -1.4, z], [HALF, 0, z], [-HALF, 0, z]];
    if (s < 0) m.quad(...wall, C.stone); else m.quad(wall[1], wall[0], wall[3], wall[2], C.stone);
    m.box(0, 0, z + s * 0.09, HALF * 2, 0.07, 0.18, C.kerb);
  }
  const [near, far] = [RIVER_Z + RIVER_HALF, RIVER_Z - RIVER_HALF];
  m.quad([-HALF, WATER_Y, near], [HALF, WATER_Y, near], [HALF, WATER_Y, far], [-HALF, WATER_Y, far], C.water, Surface.water);

  if (!solidBase) return;
  // The route lab shows the town alone, on a thin slab of its own.
  for (const [z0, z1] of [[BACK, RIVER_Z - RIVER_HALF], [RIVER_Z + RIVER_HALF, FACE]] as const) {
    const [z, d] = [(z0 + z1) / 2, z1 - z0];
    m.box(0, -0.34, z, HALF * 2, 0.335, d, C.grassDark);
    m.box(0, -1.15, z, HALF * 2 - 0.12, 0.81, d - 0.12, [0.36, 0.26, 0.2]);
    m.box(0, -1.9, z, HALF * 2, 0.75, d, C.ink);
  }
  m.box(0, -1.9, RIVER_Z, HALF * 2 - 0.1, 1.44, RIVER_HALF * 2 + 0.1, shade(C.water, 0.8));
}

function streets(m: Mesh): void {
  STREETS.forEach(([a, b], id) => {
    const [ax, az] = junction(a);
    const [bx, bz] = junction(b);
    const flat = az === bz;
    const x = (ax + bx) / 2;
    const z = (az + bz) / 2;
    if (isBridge(id)) {
      const span = RIVER_HALF * 2 + 0.3;
      m.box(x, -0.22, z, ROAD + 0.5, 0.22, span, C.stone);
      for (const s of [-1, 1]) {
        m.box(x + s * (ROAD / 2 + 0.2), 0, z, 0.12, 0.3, span, C.paper, { bevel: 0.03 });
        for (const k of [-1, 0, 1]) m.box(x + s * (ROAD / 2 + 0.2), 0, z + k * (span / 2 - 0.08), 0.2, 0.4, 0.2, C.kerb, { bevel: 0.04 });
      }
      m.box(x, -1.4, z, ROAD + 0.2, 1.2, 0.34, C.stone);
    }
    m.box(x, 0, z, flat ? SPACING - ROAD : ROAD + 0.42, 0.035, flat ? ROAD + 0.42 : SPACING - ROAD, C.kerb);
    m.box(x, 0, z, flat ? SPACING : ROAD, 0.05, flat ? ROAD : SPACING, C.road);
    for (let i = -1; i <= 1; i++) m.box(x + (flat ? i * 1.05 : 0), 0.05, z + (flat ? 0 : i * 1.05), flat ? 0.42 : 0.05, 0.004, flat ? 0.05 : 0.42, C.roadMark);
    if (id % 3 === 0 && !isBridge(id)) {
      for (let i = -2; i <= 2; i++) m.box(x + (flat ? -1.62 : i * 0.22), 0.05, z + (flat ? i * 0.22 : 1.62), flat ? 0.34 : 0.11, 0.004, flat ? 0.11 : 0.34, C.roadMark);
    }
  });
  for (const [x, z] of JUNCTIONS) {
    m.box(x, 0, z, ROAD + 0.42, 0.04, ROAD + 0.42, C.kerb);
    m.box(x, 0, z, ROAD, 0.052, ROAD, C.road);
  }
}

/* ---------- things that grow ---------- */

type Random = () => number;

function tree(m: Mesh, random: Random, x: number, z: number, size: number): void {
  const leaf = LEAVES[Math.floor(random() * LEAVES.length)] as V3;
  const phase = random() * 6;
  const s = size;
  m.box(x, 0, z, 0.1 * s, 0.5 * s, 0.1 * s, C.trunk, { turn: phase });
  if (random() < 0.45) {
    m.cone(x, 0.28 * s, z, 0.48 * s, 0.7 * s, shade(leaf, 0.92), 8, phase);
    m.cone(x, 0.62 * s, z, 0.38 * s, 0.62 * s, leaf, 8, phase + 0.4);
    m.cone(x, 0.96 * s, z, 0.26 * s, 0.58 * s, shade(leaf, 1.08), 8, phase + 0.8);
  } else {
    m.ball(x, 0.86 * s, z, 0.45 * s, 0.48 * s, 0.45 * s, leaf, phase, 7);
    m.ball(x + Math.cos(phase) * 0.26 * s, 0.7 * s, z + Math.sin(phase) * 0.26 * s, 0.28 * s, 0.27 * s, 0.28 * s, shade(leaf, 0.92), phase + 1);
    m.ball(x - Math.cos(phase) * 0.18 * s, 1.08 * s, z - Math.sin(phase) * 0.18 * s, 0.26 * s, 0.26 * s, 0.26 * s, shade(leaf, 1.09), phase + 2);
  }
}

function riverbank(m: Mesh, random: Random, cx: number, cz: number): void {
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) if (random() < 0.8) tree(m, random, cx - 1.5 + k * 1.5 + random() * 0.4, cz + s * 1.68, 0.55 + random() * 0.2);
  if (Math.abs(cx) > 1) return;
  // A rowing boat, moored.
  const at = turned(cx + 0.4, cz - 0.3, 0.35);
  const brim = WATER_Y + 0.17;
  for (const s of [-1, 1]) m.quad(at(-0.5 * s, WATER_Y, 0.16 * s), at(0.5 * s, WATER_Y, 0.16 * s), at(0.62 * s, brim, 0.2 * s), at(-0.62 * s, brim, 0.2 * s), C.woodPale);
  for (const s of [-1, 1]) m.quad(at(0.5 * s, WATER_Y, 0.16 * s), at(0.5 * s, WATER_Y, -0.16 * s), at(0.62 * s, brim, -0.2 * s), at(0.62 * s, brim, 0.2 * s), C.woodPale);
  m.quad(at(-0.55, WATER_Y + 0.06, 0.18), at(0.55, WATER_Y + 0.06, 0.18), at(0.55, WATER_Y + 0.06, -0.18), at(-0.55, WATER_Y + 0.06, -0.18), C.woodDark);
  for (const k of [-0.25, 0.2]) m.box(cx + 0.4 + k, WATER_Y + 0.11, cz - 0.3, 0.1, 0.03, 0.36, C.paper, { turn: 0.35 });
}

function park(m: Mesh, random: Random, cx: number, cz: number): void {
  const pond = Array.from({ length: 14 }, (_, k): V3 => {
    const a = (k / 14) * Math.PI * 2;
    const r = 0.85 + Math.sin(a * 2 + 1) * 0.12;
    return [cx + 0.1 + Math.cos(a) * r, 0.03, cz - 0.05 + Math.sin(a) * r * 0.72];
  });
  pond.forEach((p, k) => {
    const q = pond[(k + 1) % pond.length] as V3;
    m.tri(q, p, [cx + 0.1, 0.03, cz - 0.05], C.water, Surface.water);
    m.beam([p[0], 0.02, p[2]], [q[0], 0.02, q[2]], 0.12, 0.09, C.stone);
  });
  for (let k = 0; k < 13; k++) {
    const a = (k / 13) * Math.PI * 2 + random() * 0.3;
    if (Math.abs(a - 1.6) < 0.35) continue;
    const r = 1.22 + random() * 0.3;
    tree(m, random, cx + Math.cos(a) * r, cz + Math.sin(a) * r, 0.75 + random() * 0.45);
  }
  bench(m, cx - 0.3, cz + 1.05, 0);
  bench(m, cx + 0.45, cz + 1.05, 0);
}

/** The strip in front of the last street, nearest to the viewer: hedges, flower beds and two benches that look at the river of traffic. */
function verge(m: Mesh, random: Random): void {
  const z = 11.45;
  for (const [x0, count] of [[-6.6, 4], [1.6, 3], [7.9, 4]] as const) {
    for (let k = 0; k < count; k++) m.box(x0 + k * 0.5, 0, z + 0.55, 0.49, 0.26 + random() * 0.05, 0.26, shade(LEAVES[k % 2] as V3, 0.95), { bevel: 0.07 });
  }
  for (const x of [-3.3, 6.75]) {
    m.box(x, 0, z + 0.3, 1.1, 0.09, 0.42, C.stone, { bevel: 0.02 });
    for (let k = 0; k < 9; k++) {
      const color = k % 4 === 0 ? C.paper : k % 2 ? C.lamp : (LEAVES[1] as V3);
      m.ball(x - 0.42 + k * 0.105, 0.15, z + 0.2 + (k % 3) * 0.1, 0.07, 0.07, 0.07, color, k, 5);
    }
  }
  bench(m, -4.6, z, Math.PI);
  bench(m, 3.9, z, Math.PI);
}

function bench(m: Mesh, x: number, z: number, turn: number): void {
  const at = turned(x, z, turn);
  m.box(x, 0.12, z, 0.5, 0.03, 0.16, C.wood, { turn });
  const back = at(0, 0, 0.09);
  m.box(back[0], 0.17, back[2], 0.5, 0.12, 0.02, C.wood, { turn });
  for (const s of [-0.18, 0.18]) { const leg = at(s, 0, 0); m.box(leg[0], 0, leg[2], 0.03, 0.12, 0.13, C.iron, { turn }); }
}

function pitch(m: Mesh, random: Random, cx: number, cz: number): void {
  for (let k = 0; k < 6; k++) m.box(cx - 1.25 + k * 0.5, 0, cz, 0.5, 0.012, 2.1, k % 2 ? C.grass : C.grassDark);
  const line = (x: number, z: number, w: number, d: number): void => m.box(x, 0.012, z, w, 0.004, d, C.paper);
  for (const s of [-1, 1]) { line(cx, cz + s, 2.8, 0.04); line(cx + s * 1.4, cz, 0.04, 2); line(cx + s * 1.12, cz, 0.03, 0.9); }
  line(cx, cz, 0.04, 2);
  for (let k = 0; k < 12; k++) { const a = (k / 12) * 6.283; line(cx + Math.cos(a) * 0.32, cz + Math.sin(a) * 0.32, 0.07, 0.07); }
  for (const s of [-1, 1]) {
    for (const p of [-0.28, 0.28]) m.box(cx + s * 1.4, 0, cz + p, 0.035, 0.32, 0.035, C.paper);
    m.box(cx + s * 1.4, 0.32, cz, 0.035, 0.035, 0.6, C.paper);
  }
  m.ball(cx + 0.35, 0.05, cz + 0.4, 0.05, 0.05, 0.05, C.paper);
  child(m, cx + 0.2, cz + 0.5, 1.2, C.teal, 0.95);
  child(m, cx - 0.5, cz - 0.3, -0.8, C.lamp, 0.95);
  for (const [x, z] of [[-1.55, -1.4], [1.5, -1.42], [0.2, -1.45], [-0.7, 1.42]] as const) tree(m, random, cx + x, cz + z, 0.6 + random() * 0.25);
}

/* ---------- things people built ---------- */

interface House { readonly width: number; readonly height: number; readonly depth: number; readonly turn: number; readonly wall: V3; readonly roof: V3 }

function house(m: Mesh, random: Random, x: number, z: number, { width: w, height: h, depth: d, turn, wall, roof }: House): void {
  const at = turned(x, z, turn);
  const put = (dx: number, y: number, dz: number, ww: number, hh: number, dd: number, color: V3, surface: Surface = Surface.matte): void => {
    const p = at(dx, y, dz);
    m.box(p[0], y, p[2], ww, hh, dd, color, { turn, surface });
  };
  const rise = 0.52 + w * 0.12;
  put(0, 0, 0, w + 0.05, 0.08, d + 0.05, C.stone);
  put(0, 0.08, 0, w, h - 0.08, d, wall);
  m.gable(x, h, z, w, rise, d, wall, turn);
  m.roof(x, h, z, w, rise, d, roof, turn);
  const chimney = random() < 0.5 ? -0.28 : 0.28;
  put(w * chimney, h + rise * 0.45, -d * 0.16, 0.15, rise * 0.85, 0.15, shade(C.stone, 0.92));
  put(w * chimney, h + rise * 1.3, -d * 0.16, 0.19, 0.05, 0.19, shade(C.stone, 0.75));
  const window = (dx: number, y: number, back = false): void => {
    const lit = random() < 0.46;
    const s = back ? -1 : 1;
    put(dx, y - 0.025, (s * d) / 2, 0.31, 0.37, 0.05, C.paper);
    put(dx, y, s * (d / 2 + 0.012), 0.24, 0.31, 0.05, lit ? C.lamp : C.glass, lit ? Surface.window : Surface.gloss);
    put(dx, y, s * (d / 2 + 0.02), 0.025, 0.31, 0.05, C.paper);
    put(dx, y - 0.05, s * (d / 2 + 0.03), 0.34, 0.035, 0.07, C.kerb);
  };
  for (const s of [-1, 1]) { window(s * w * 0.27, 0.36); if (h > 1.2) window(s * w * 0.27, 0.95); window(s * w * 0.25, h > 1.2 ? 0.95 : 0.4, true); }
  if (h > 1.2) window(0, 0.98);
  put(0, 0, d / 2, 0.3, 0.6, 0.04, C.paper);
  put(0, 0, d / 2 + 0.01, 0.23, 0.55, 0.05, shade(roof, 0.62));
  put(0, 0, d / 2 + 0.1, 0.34, 0.05, 0.16, C.kerb);
  put(0, 0.64, d / 2 + 0.09, 0.42, 0.035, 0.2, shade(roof, 0.85));
  for (const s of [-1, 1]) if (random() < 0.6) put(s * w * 0.34, 0, d / 2 + 0.17, w * 0.3, 0.14, 0.12, LEAVES[Math.floor(random() * 3)] as V3);
}

function school(m: Mesh): void {
  const [x0, z] = junction(SCHOOL);
  const x = x0 + 0.15;
  const roof = ROOFS[0] as V3;
  m.box(x, 0, z - 1.65, 3.2, 0.1, 1.45, C.stone);
  m.box(x, 0.1, z - 1.65, 3.1, 1.2, 1.35, [0.95, 0.88, 0.74]);
  m.gable(x, 1.3, z - 1.65, 3.1, 0.75, 1.35, [0.95, 0.88, 0.74]);
  m.roof(x, 1.3, z - 1.65, 3.1, 0.75, 1.35, roof);
  m.box(x, 0, z - 1, 0.86, 2.2, 0.56, C.paper);
  m.cone(x, 2.2, z - 1, 0.68, 0.72, roof, 4, Math.PI / 4);
  m.box(x, 2.12, z - 1, 1, 0.08, 0.72, C.kerb);
  m.box(x, 1.45, z - 0.72, 0.5, 0.5, 0.04, C.ink);
  m.box(x, 1.49, z - 0.7, 0.42, 0.42, 0.04, C.paper);
  // A quarter past seven.
  m.box(x + 0.05, 1.69, z - 0.68, 0.14, 0.03, 0.03, C.ink);
  m.box(x - 0.05, 1.6, z - 0.68, 0.03, 0.12, 0.03, C.ink, { turn: 0 });
  m.box(x, 0, z - 0.72, 0.36, 0.62, 0.05, C.tealDark);
  for (const s of [-1, 1]) for (const k of [0.62, 1.05, 1.35]) {
    m.box(x + s * k, 0.42, z - 0.98, 0.28, 0.5, 0.04, C.paper);
    m.box(x + s * k, 0.45, z - 0.965, 0.21, 0.43, 0.04, k === 1.05 ? C.glass : C.lamp, { surface: k === 1.05 ? Surface.gloss : Surface.window });
  }
  m.box(x + 1.85, 0, z - 0.95, 0.05, 2.7, 0.05, C.paper);
  m.box(x + 1.57, 2.25, z - 0.95, 0.52, 0.36, 0.03, C.teal);
  m.box(x + 1.57, 2.36, z - 0.94, 0.52, 0.12, 0.03, C.lamp);
}

function depot(m: Mesh): void {
  const [x0, z0] = junction(DEPOT);
  const x = x0 - 1.95;
  const z = z0 - 0.5;
  m.box(x, 0, z, 1.25, 1.1, 2.7, [0.74, 0.8, 0.8]);
  m.box(x, 1.1, z, 1.4, 0.12, 2.85, C.iron, { bevel: 0.03 });
  for (const s of [-1, 0, 1]) m.box(x, 1.22, z + s * 0.85, 0.5, 0.12, 0.4, C.steel);
  for (const s of [-0.68, 0.62]) {
    m.box(x + 0.63, 0, z + s, 0.03, 0.86, 1.02, C.paper);
    for (let k = 0; k < 4; k++) m.box(x + 0.645, 0.03 + k * 0.2, z + s, 0.03, 0.17, 0.9, C.tealDark);
  }
  m.box(x + 0.95, 0, z0, 0.65, 0.045, ROAD, C.road);
}

function cars(m: Mesh): void {
  const spots = [[-9.2, -4.62, 0, 0], [4.2, 5.4, 0, 1], [8.6, -0.38, 0, 2], [-2.9, -7.4, 1, 3], [7.9, 7.6, 1, 0], [-4.5, 10.38, 0, 1], [1.4, 10.38, 0, 2]] as const;
  const paint: readonly V3[] = [C.teal, C.cream, ROOFS[4] as V3, C.tealPale];
  for (const [x, z, upright, k] of spots) {
    const turn = upright ? Math.PI / 2 : 0;
    const color = paint[k] as V3;
    m.box(x, 0.12, z, 0.72, 0.15, 0.32, color, { turn, bevel: 0.04 });
    m.box(x, 0.26, z, 0.4, 0.13, 0.28, C.glass, { turn, bevel: 0.04, surface: Surface.gloss });
    m.box(x, 0.38, z, 0.32, 0.02, 0.24, color, { turn });
    const at = turned(x, z, turn);
    for (const a of [-0.22, 0.22]) { const p = at(a, 0, 0); m.box(p[0], 0.05, p[2], 0.14, 0.14, 0.34, C.iron, { turn }); }
  }
}

function lamps(m: Mesh): void {
  JUNCTIONS.forEach(([x, z], id) => {
    if (id % 2 === 0 || id === SCHOOL) return;
    const [lx, lz] = [x + 0.74, z - 0.74];
    m.box(lx, 0, lz, 0.05, 0.98, 0.05, C.iron);
    m.box(lx - 0.1, 0.96, lz + 0.1, 0.28, 0.04, 0.05, C.iron, { turn: Math.PI / 4 });
    m.box(lx - 0.2, 0.88, lz + 0.2, 0.13, 0.08, 0.13, C.lamp, { surface: Surface.window, turn: Math.PI / 4 });
  });
}

function busStop(m: Mesh, x: number, z: number): void {
  m.box(x, 0, z, 0.04, 0.82, 0.04, C.ink);
  m.box(x, 0.62, z, 0.26, 0.26, 0.05, C.lamp, { bevel: 0.02 });
  m.box(x, 0.7, z, 0.15, 0.09, 0.07, C.ink);
}

/** A child with a school bag. Seen from far away: a coat, a head, a bag and two legs are enough. */
function child(m: Mesh, x: number, z: number, turn: number, coat: V3, size: number): void {
  const s = size * 0.46;
  const at = turned(x, z, turn);
  const put = (dx: number, y: number, dz: number, w: number, h: number, d: number, color: V3, bevel = 0): void => {
    const p = at(dx * s, y * s, dz * s);
    m.box(p[0], y * s, p[2], w * s, h * s, d * s, color, { turn, bevel: bevel * s });
  };
  for (const k of [-0.1, 0.1]) put(k, 0.05, 0, 0.13, 0.3, 0.14, C.ink);
  put(0, 0.32, 0, 0.4, 0.4, 0.26, coat, 0.06);
  put(0, 0.36, -0.2, 0.3, 0.32, 0.15, C.woodDark, 0.04);
  const head = at(0, 0.88 * s, 0);
  m.ball(head[0], 0.88 * s, head[2], 0.17 * s, 0.18 * s, 0.17 * s, [0.8, 0.58, 0.44], 0.3);
  const hair = at(0, 0, -0.03 * s);
  m.ball(hair[0], 0.97 * s, hair[2], 0.175 * s, 0.13 * s, 0.175 * s, [0.24, 0.16, 0.13], 0.8);
}

/** The school bus, looking along +x, standing on y = 0. */
export function buildBus(): Mesh {
  const m = new Mesh();
  m.box(-0.08, 0.15, 0, 1.12, 0.5, 0.52, C.bus, { bevel: 0.05 });
  m.box(0.55, 0.15, 0, 0.24, 0.28, 0.46, C.bus, { bevel: 0.05 });
  // Seen from above a bus is its roof, so the roof is what has to be yellow.
  m.box(-0.08, 0.65, 0, 1.02, 0.045, 0.44, C.lamp, { bevel: 0.02 });
  m.box(-0.12, 0.39, 0, 0.98, 0.19, 0.535, C.glass, { surface: Surface.gloss });
  for (const k of [-0.42, -0.2, 0.02, 0.24]) m.box(k, 0.38, 0, 0.035, 0.21, 0.545, C.bus);
  m.box(0.485, 0.41, 0, 0.02, 0.17, 0.42, C.glass, { surface: Surface.gloss });
  m.box(-0.05, 0.25, 0, 1.16, 0.035, 0.535, C.iron);
  m.box(-0.05, 0.31, 0, 1.12, 0.02, 0.535, C.iron);
  for (const x of [-0.4, 0.42]) for (const z of [-0.23, 0.23]) {
    m.lathe(([px, py, pz]) => [x - pz, 0.12 + py, z + px], [[-0.05, 0], [-0.05, 0.125], [0.05, 0.125], [0.05, 0]], C.iron, Surface.matte, 12);
    m.box(x, 0.08, z * 1.24, 0.08, 0.08, 0.02, C.paper);
  }
  for (const z of [-0.15, 0.15]) {
    m.box(0.67, 0.24, z, 0.02, 0.08, 0.09, C.paper, { surface: Surface.window });
    m.box(-0.64, 0.3, z * 1.2, 0.02, 0.07, 0.06, [0.6, 0.2, 0.15]);
  }
  // The stop arm on the driver's side of a school bus.
  m.box(0.2, 0.44, 0.3, 0.13, 0.13, 0.02, C.paper, { bevel: 0.03 });
  return m;
}

/** Barriers and dug-up road on every closed street. */
export function buildBarriers(closed: Iterable<number>): Mesh {
  const m = new Mesh();
  for (const id of closed) {
    const ends = STREETS[id];
    if (!ends) continue;
    const [ax, az] = junction(ends[0]);
    const [bx, bz] = junction(ends[1]);
    const flat = az === bz;
    const x = (ax + bx) / 2;
    const z = (az + bz) / 2;
    const at = turned(x, z, flat ? Math.PI / 2 : 0);
    const turn = flat ? Math.PI / 2 : 0;
    const put = (dx: number, y: number, dz: number, w: number, h: number, d: number, color: V3, extra = 0): void => {
      const p = at(dx, y, dz);
      m.box(p[0], y, p[2], w, h, d, color, { turn: turn + extra });
    };
    for (const o of [-0.85, 0.85]) {
      for (const s of [-0.55, 0.55]) {
        put(s, 0, o, 0.07, 0.66, 0.07, C.iron);
        put(s, 0.05, o, 0.12, 0.04, 0.34, C.iron);
        const p = at(s, 0, o);
        m.box(p[0], 0.66, p[2], 0.11, 0.1, 0.11, C.lamp, { surface: Surface.window });
      }
      for (let k = 0; k < 7; k++) {
        put((k - 3) * 0.2, 0.38, o, 0.2, 0.2, 0.08, k % 2 ? C.paper : C.ink);
        put((k - 3) * 0.2, 0.16, o, 0.2, 0.1, 0.06, k % 2 ? C.ink : C.paper);
      }
    }
    put(0, 0.05, 0, 0.95, 0.02, 1, [0.3, 0.22, 0.18], 0.2);
    put(-0.2, 0.05, 0.1, 0.42, 0.2, 0.36, [0.5, 0.37, 0.27], 0.9);
    put(0.22, 0.05, -0.15, 0.3, 0.13, 0.3, [0.44, 0.32, 0.24], 0.4);
  }
  return m;
}
