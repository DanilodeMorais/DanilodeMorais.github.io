/** The four rooms below the town, each a small set with its own trade. Inside a room x, y and z start at the back left corner of the floor. */
import { JUNCTIONS, STREETS } from '../sim/routing.ts';
import { randomFrom } from '../sim/random.ts';
import {
  AT_GATE, AT_LEDGER, AT_QUEUE, AT_WORKER, CHUTE, FACE, LINE, ROOMS, ROOM_BACK, ROOM_NAMES, SLOT, TUNNEL_BACK,
  openings, type DugRoom, type Field,
} from './layout.ts';
import { layChute, layRail, railLegs } from './line.ts';
import { lerp3, roundedTrack, type V3 } from './math.ts';
import { Mesh, Surface, shade } from './mesh.ts';
import { PALETTE as C, SPINES } from './palette.ts';

const DEPTH = FACE - ROOM_BACK;
const TUNNEL = TUNNEL_BACK - ROOM_BACK;
/** The plane of the line inside a room. */
const RAIL_Z = 11.75 - ROOM_BACK;

export interface Lamp {
  /** World position. The light is a bar of this half-length, so a row of lamps is one light. */
  readonly at: V3;
  readonly span: number;
  readonly color: V3;
  readonly power: number;
  /** Light that has bounced around the room, and what is left when the lamp is out. */
  readonly bounce: V3;
}

const lampOf = (room: DugRoom, x: number, drop: number, z: number, span: number, color: V3, power: number, bounce: V3): Lamp => ({
  at: [ROOMS[room].x0 + x, ROOMS[room].ceiling - drop, ROOM_BACK + z], span, color, power, bounce,
});

/** The outline of a disc or a wheel, to be turned around its axis: half its thickness and its radius. */
const disc = (half: number, radius: number): [number, number][] => [[-half, 0], [-half, radius], [half, radius], [half, 0]];

export const LAMPS: Readonly<Record<DugRoom, Lamp>> = {
  gate: lampOf('gate', 5.6, 1.3, 3.75, 0.5, [1, 0.78, 0.5], 15, [0.31, 0.26, 0.19]),
  queue: lampOf('queue', 5.2, 1.15, 3.75, 3.4, [1, 0.85, 0.62], 11, [0.25, 0.25, 0.22]),
  worker: lampOf('worker', 3.95, 1.15, 3.95, 0.7, [1, 0.74, 0.44], 21, [0.27, 0.19, 0.12]),
  ledger: lampOf('ledger', 5.3, 1.05, 3.8, 1.6, [1, 0.76, 0.46], 16, [0.36, 0.27, 0.18]),
};

/** Parts that move. Each one is modelled around its own axis and placed by `pose`. */
export type PartName = 'turnstile' | 'signal' | 'gearA' | 'gearB' | 'gearC' | 'gearD' | 'drums' | 'reader' | 'upperArm' | 'foreArm' | 'needle' | 'flywheel' | 'platen';

export interface RoomMeshes {
  readonly solid: Readonly<Record<DugRoom, Mesh>>;
  readonly tunnel: Mesh;
  /** The stretches of rail above ground. */
  readonly surface: Mesh;
  readonly parts: Readonly<Record<PartName, { readonly room: DugRoom; readonly mesh: Mesh }>>;
  /** Keys and volumes are drawn from the start up to a count; every item has the same number of vertices. */
  readonly keys: { readonly mesh: Mesh; readonly each: number; readonly total: number };
  readonly volumes: { readonly mesh: Mesh; readonly each: number; readonly total: number };
}

/* ---------- places other modules need, in world units ---------- */

const world = (room: DugRoom, x: number, y: number, z: number): V3 => [ROOMS[room].x0 + x, ROOMS[room].floor + y, ROOM_BACK + z];
const stop = { gate: LINE.at(AT_GATE).point, queue: LINE.at(AT_QUEUE).point, worker: LINE.at(AT_WORKER).point, ledger: LINE.at(AT_LEDGER).point };

export const TURNSTILE_HUB: V3 = [stop.gate[0] + 0.98, stop.gate[1] + 1.12, stop.gate[2]];
export const SIGNAL_PIVOT: V3 = world('queue', 9.75, 4.05, 3.15);
const GEARS_Z = 3.02;
export const GEARS: Readonly<Record<'gearA' | 'gearB' | 'gearC' | 'gearD', { readonly at: V3; readonly speed: number; readonly phase: number }>> = {
  gearA: { at: world('worker', 5.05, 1.33, GEARS_Z), speed: 1, phase: 0 },
  gearB: { at: world('worker', 6.75, 1.62, GEARS_Z), speed: -20 / 13, phase: 0.13 },
  gearC: { at: world('worker', 7.82, 1.05, GEARS_Z), speed: 20 / 9, phase: 0.2 },
  gearD: { at: world('worker', 4.75, 4.35, GEARS_Z), speed: -20 / 13, phase: 0 },
};
export const DRUMS: V3 = world('worker', 6.55, 4.72, 2.86);
export const READER: V3 = [stop.worker[0], stop.worker[1] + 1.35, stop.worker[2]];
export const SHOULDER: V3 = world('worker', 8.05, 4.35, 3.5);
export const ARM = { upper: 1.15, fore: 1.2 } as const;
export const NEEDLE: V3 = world('worker', 8.05, 3.75, 3.06);
export const PLATEN: V3 = [stop.ledger[0], stop.ledger[1] + 0.95, stop.ledger[2]];
export const FLYWHEEL: V3 = [stop.ledger[0], stop.ledger[1] + 2.0, stop.ledger[2] + 0.62];

/** A place of the town on the map pinned in the workshop. */
export const mapSpot = (x: number, z: number): V3 => world('worker', 2.05 + x * 0.098, 4.32 - z * 0.088, 0.13);

/* ---------- building ---------- */

export function* buildRooms(field: Field): Generator<void, RoomMeshes> {
  const solid = { gate: new Mesh(), queue: new Mesh(), worker: new Mesh(), ledger: new Mesh() };
  const tunnel = new Mesh();
  const surface = new Mesh();
  shell(solid.gate, 'gate', field, { back: C.cream, sides: C.creamDark, floor: C.cream, ceiling: C.creamDark, floorSurface: Surface.tiles, wallSurface: Surface.matte });
  shell(solid.queue, 'queue', field, {
    back: C.tealPale, sides: C.tealPale, floor: C.stone, ceiling: C.creamDark,
    floorSurface: Surface.tiles, wallSurface: Surface.bricks,
  });
  shell(solid.worker, 'worker', field, {
    back: C.teal, sides: C.tealDark, floor: C.wood, ceiling: C.woodDark,
    floorSurface: Surface.planks, wallSurface: Surface.planks,
  });
  shell(solid.ledger, 'ledger', field, {
    back: C.woodDark, sides: C.wood, floor: C.woodDark, ceiling: C.wood,
    floorSurface: Surface.planks, wallSurface: Surface.planks,
  });
  yield;
  for (const name of ROOM_NAMES) solid[name].from(0, 0, 0);
  layRail((room, y) => (room ? solid[room] : y > -0.1 ? surface : tunnel));
  yield;
  const keys = gate(solid.gate);
  yield;
  queue(solid.queue);
  yield;
  worker(solid.worker);
  yield;
  const volumes = ledger(solid.ledger);
  yield;
  return { solid, tunnel, surface, parts: parts(), keys, volumes };
}

interface Finish { readonly back: V3; readonly sides: V3; readonly floor: V3; readonly ceiling: V3; readonly floorSurface: Surface; readonly wallSurface: Surface }

/** Floor, ceiling and three walls, open to the viewer and where the tunnels come through. */
function shell(m: Mesh, name: DugRoom, field: Field, look: Finish): void {
  const { x0, x1, floor, ceiling } = ROOMS[name];
  m.from(x0, floor, ROOM_BACK);
  const w = x1 - x0;
  const h = ceiling - floor;
  const d = DEPTH;
  m.quad([0, 0, 0], [w, 0, 0], [w, h, 0], [0, h, 0], look.back, look.wallSurface);
  m.quad([0, 0, d], [w, 0, d], [w, 0, 0], [0, 0, 0], look.floor, look.floorSurface);
  const spans = (gaps: readonly (readonly [number, number])[], to: number): [number, number][] => {
    const out: [number, number][] = [];
    let at = 0;
    for (const [a, b] of gaps) { out.push([at, a]); at = b; } out.push([at, to]);
    return out;
  };

  const above = openings(field, 0, w, (t) => [x0 + t, ceiling]);
  m.quad([0, h, 0], [w, h, 0], [w, h, TUNNEL], [0, h, TUNNEL], look.ceiling, Surface.planks);
  for (const [a, b] of spans(above, w)) m.quad([a, h, TUNNEL], [b, h, TUNNEL], [b, h, d], [a, h, d], look.ceiling, Surface.planks);
  for (const side of [0, 1] as const) {
    const x = side * w;
    const holes = openings(field, 0, h, (t) => [x0 + x, floor + t]);
    const wall = (y0: number, y1: number, z0: number, z1: number): void => {
      if (side === 0) m.quad([x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1], look.sides, look.wallSurface);
      else m.quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], look.sides, look.wallSurface);
    };
    wall(0, h, 0, TUNNEL);
    for (const [a, b] of spans(holes, h)) wall(a, b, TUNNEL, d);
    // A stone frame where the rail goes through.
    for (const [a, b] of holes) {
      const inner = side === 0 ? 0.06 : w - 0.06;
      for (const y of [a - 0.09, b + 0.09]) m.box(inner, y - 0.09, (TUNNEL + d) / 2, 0.16, 0.18, d - TUNNEL + 0.2, C.stone, { bevel: 0.03 });
      m.box(inner, a - 0.18, TUNNEL - 0.05, 0.16, b - a + 0.36, 0.2, C.stone, { bevel: 0.03 });
    }
  }
}

/** Timber along the foot and the top of the back wall. */
function trim(m: Mesh, room: DugRoom, low: V3, lowHigh: number, high: V3): void {
  const w = ROOMS[room].x1 - ROOMS[room].x0;
  const h = ROOMS[room].ceiling - ROOMS[room].floor;
  m.box(w / 2, 0, 0.05, w, lowHigh, 0.1, low);
  m.box(w / 2, h - 0.22, 0.06, w, 0.22, 0.12, high);
  for (const x of [0.05, w - 0.05]) m.box(x, 0, TUNNEL / 2, 0.1, lowHigh, TUNNEL - 0.2, low);
}

/** An enamelled shade on a cord. */
function pendant(m: Mesh, x: number, top: number, drop: number, z: number, radius: number, color: V3): void {
  const y = top - drop;
  m.rod([x, y + 0.2, z], [x, top, z], 0.022, C.iron, Surface.matte, 5);
  const down = ([a, b, c]: V3): V3 => [x + b, y - a, z + c];
  m.lathe(down, [[-0.3, 0], [-0.3, 0.09], [-0.2, 0.12], [-0.06, radius * 0.72], [0.05, radius]], color, Surface.gloss, 18);
  m.lathe(down, [[0.03, radius * 0.96], [0.03, 0]], C.paper, Surface.bulb, 18);
  m.lathe(down, [[0.03, 0.1], [0.09, 0.15], [0.16, 0.15], [0.23, 0.09], [0.25, 0]], C.paper, Surface.bulb, 12);
}

/* ---------- gate: a small customs house ---------- */

function gate(m: Mesh): RoomMeshes['keys'] {
  m.from(ROOMS.gate.x0, ROOMS.gate.floor, ROOM_BACK);
  const w = ROOMS.gate.x1 - ROOMS.gate.x0;
  const h = ROOMS.gate.ceiling - ROOMS.gate.floor;
  const random = randomFrom(21);
  trim(m, 'gate', C.tealDark, 0.3, C.tealDark);
  // Wainscot in teal with raised panels.
  m.box(w / 2, 0.3, 0.04, w, 1.25, 0.08, C.teal);
  for (let x = 0.55; x < w - 0.3; x += 0.95) m.box(x, 0.45, 0.09, 0.74, 0.95, 0.05, shade(C.teal, 1.08), { bevel: 0.03 });
  m.box(w / 2, 1.55, 0.08, w, 0.09, 0.16, C.woodPale);
  // The left wall has no opening, so its panels reach the cut.
  for (const [x, deep] of [[0.04, DEPTH], [w - 0.04, TUNNEL - 0.3]] as const) {
    m.box(x, 0, deep / 2, 0.1, 0.3, deep, C.tealDark);
    m.box(x, 0.3, deep / 2, 0.08, 1.25, deep, C.teal);
    m.box(x, 1.55, deep / 2, 0.14, 0.09, deep, C.woodPale);
  }

  // The wall of pigeonholes: one per message, with the key of every message that already came through.
  const [cx, cy, columns, rows, cw, ch] = [3.95, 1.15, 13, 7, 0.475, 0.5];
  const deep = 0.55;
  const [cabinetW, cabinetH] = [columns * cw, rows * ch];
  m.box(cx + cabinetW / 2, 0, 0.42, cabinetW + 0.34, cy - 0.1, 0.84, C.wood, { bevel: 0.03 });
  m.box(cx + cabinetW / 2, cy - 0.12, 0.46, cabinetW + 0.5, 0.1, 0.98, C.woodPale, { bevel: 0.03 });
  for (let k = 0; k < 6; k++) {
    const x = cx + 0.52 + k * 1.03;
    m.box(x, 0.18, 0.85, 0.92, 0.72, 0.04, C.woodPale, { bevel: 0.02 });
    m.ball(x, 0.6, 0.9, 0.05, 0.05, 0.05, C.brass);
  }
  m.box(cx + cabinetW / 2, cy, 0.05, cabinetW, cabinetH, 0.06, C.woodDark);
  for (let c = 0; c <= columns; c++) m.box(cx + c * cw, cy, deep / 2, c % columns === 0 ? 0.12 : 0.045, cabinetH, deep, c % columns === 0 ? C.wood : C.woodPale);
  for (let r = 0; r <= rows; r++) {
    const outer = r % rows === 0;
    m.box(cx + cabinetW / 2, cy + r * ch - 0.02, deep / 2, cabinetW + 0.1, outer ? 0.1 : 0.045, deep, outer ? C.wood : C.woodPale);
  }
  m.box(cx + cabinetW / 2, cy + cabinetH + 0.06, 0.32, cabinetW + 0.44, 0.14, 0.72, C.wood, { bevel: 0.04 });

  // The officer's desk, under the slide of the rail.
  m.box(1.55, 0.98, 1.05, 2.1, 0.09, 1.15, C.woodPale, { bevel: 0.03 });
  for (const s of [-1, 1]) m.box(1.55 + s * 0.72, 0, 1.05, 0.56, 0.98, 0.98, C.wood, { bevel: 0.02 });
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    m.box(1.55 + s * 0.72, 0.08 + k * 0.3, 1.55, 0.46, 0.25, 0.03, C.woodPale);
    m.ball(1.55 + s * 0.72, 0.2 + k * 0.3, 1.58, 0.035, 0.035, 0.035, C.brass);
  }
  for (let k = 0; k < 5; k++) m.box(0.95 + random() * 0.05, 1.07 + k * 0.035, 1.05, 0.5, 0.03, 0.36, C.paper, { turn: random() * 0.3 - 0.1 });
  m.box(1.8, 1.07, 1.12, 0.62, 0.03, 0.44, C.ink, { turn: -0.08 });
  m.box(1.8, 1.1, 1.12, 0.54, 0.02, 0.36, C.paper, { turn: -0.08 });
  for (const [x, z] of [[2.28, 0.86], [2.42, 1.12]] as const) {
    m.box(x, 1.07, z, 0.17, 0.05, 0.13, C.iron, { bevel: 0.01 });
    m.rod([x, 1.12, z], [x, 1.3, z], 0.035, C.woodDark);
    m.ball(x, 1.34, z, 0.06, 0.06, 0.06, C.wood);
  }
  deskLamp(m, 0.75, 1.07, 0.75);
  // Notices, a round clock, a coat and a cap: somebody works here.
  m.box(1.35, 2.15, 0.06, 1.55, 1.05, 0.07, C.woodDark, { bevel: 0.02 });
  const notes = [[0.92, 2.55, 0.34, 0.05], [1.36, 2.62, 0.42, -0.04], [1.78, 2.5, 0.32, 0.06], [1.12, 2.26, 0.3, -0.05], [1.62, 2.24, 0.36, 0.02]] as const;
  for (const [x, y, size, tilt] of notes) {
    const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
    m.block(([px, py, pz]) => [x + px * c - py * s, y + px * s + py * c, 0.1 + pz], size, size * 1.1, 0.015, tilt > 0 ? C.paper : C.cream);
  }
  wallClock(m, 1.35, 4.08, 0.05, 0.4);
  m.rod([2.78, 2.75, 0], [2.78, 2.75, 0.22], 0.025, C.brass);
  m.box(2.78, 1.75, 0.2, 0.42, 1, 0.16, C.ink, { bevel: 0.06 });
  m.ball(2.78, 2.86, 0.2, 0.2, 0.09, 0.18, C.tealDark, 0, 8);
  stool(m, 1.6, 0, 2.15);

  // The turnstile stands astride the rail.
  const [tx, ty] = [TURNSTILE_HUB[0] - ROOMS.gate.x0, TURNSTILE_HUB[1] - ROOMS.gate.floor];
  for (const z of [RAIL_Z - 0.72, RAIL_Z + 0.72]) {
    m.box(tx, 0, z, 0.24, ty + 0.18, 0.16, C.tealDark, { bevel: 0.03 });
    m.box(tx, 0, z, 0.5, 0.16, 0.3, C.iron, { bevel: 0.03 });
    m.ball(tx, ty + 0.26, z, 0.12, 0.12, 0.12, C.brass, 0, 8);
  }
  m.rod([tx, ty, RAIL_Z - 0.8], [tx, ty, RAIL_Z + 0.86], 0.055, C.iron, Surface.gloss);
  railLegs(m.from(0, 0, 0), 'gate', [-6.9, -3.6]);
  layChute(m);
  m.from(ROOMS.gate.x0, ROOMS.gate.floor, ROOM_BACK);

  // The crate that receives duplicates.
  const end = CHUTE.points[CHUTE.points.length - 1] as V3;
  const [ex, ez] = [end[0] - ROOMS.gate.x0 + 0.05, end[2] - ROOM_BACK];
  m.box(ex, 0, ez, 1.12, 0.06, 0.86, C.woodDark);
  for (const s of [-1, 1]) for (let k = 0; k < 2; k++) {
    m.box(ex, 0.05 + k * 0.22, ez + s * 0.43, 1.2, 0.18, 0.05, C.woodPale);
    m.box(ex + s * 0.58, 0.05 + k * 0.22, ez, 0.05, 0.18, 0.86, C.wood);
  }
  for (const s of [-1, 1]) for (const t of [-1, 1]) m.box(ex + s * 0.57, 0, ez + t * 0.42, 0.1, 0.52, 0.1, C.woodDark);

  // Two mail bags waiting on the floor.
  for (const [x, z, s] of [[0.62, 3.0, 1], [1.22, 3.35, 0.82]] as const) {
    m.ball(x, 0.3 * s, z, 0.38 * s, 0.36 * s, 0.32 * s, C.creamDark, s, 9);
    m.ball(x, 0.62 * s, z, 0.16 * s, 0.14 * s, 0.15 * s, C.cream, 1, 7);
    m.box(x, 0.58 * s, z, 0.24 * s, 0.05, 0.24 * s, C.ink, { turn: 0.4 });
  }
  pendant(m, 5.6, h, 1.0, 3.5, 0.52, C.tealDark);

  // Keys, in a shuffled order: each new message takes the next free pigeonhole.
  const mesh = new Mesh().from(ROOMS.gate.x0, ROOMS.gate.floor, ROOM_BACK);
  const cells = Array.from({ length: columns * rows }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [cells[i], cells[j]] = [cells[j] as number, cells[i] as number];
  }
  let each = 0;
  cells.forEach((cell, n) => {
    const x = cx + (cell % columns + 0.5) * cw;
    const y = cy + (Math.floor(cell / columns) + 0.5) * ch;
    mesh.lathe(([a, b, c]) => [x - 0.02 + b, y + 0.11 + c, 0.44 + a], [[0, 0.045], [0, 0.1], [0.04, 0.1], [0.04, 0.045]], C.brass, Surface.gloss, 8);
    mesh.box(x - 0.02, y - 0.17, 0.46, 0.045, 0.2, 0.03, C.brass, { surface: Surface.gloss });
    mesh.box(x + 0.02, y - 0.16, 0.46, 0.08, 0.04, 0.03, C.brass, { surface: Surface.gloss });
    mesh.box(x + 0.1, y - 0.06, 0.4, 0.12, 0.17, 0.015, C.paper);
    if (n === 0) each = mesh.count;
  });
  return { mesh, each, total: cells.length };
}

function wallClock(m: Mesh, x: number, y: number, z: number, r: number): void {
  const at = ([a, b, c]: V3): V3 => [x + b, y + c, z + a];
  m.lathe(at, [[0, 0], [0, r], [0.1, r], [0.12, r * 0.88]], C.woodDark, Surface.gloss, 20);
  m.lathe(at, [[0.09, 0], [0.09, r * 0.9]], C.paper, Surface.matte, 20);
  m.lathe(at, [[0.095, r * 0.88], [0.095, 0]], C.paper, Surface.matte, 20);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    m.block(([p, q, s]) => [x + Math.sin(a) * r * 0.74 + p, y + Math.cos(a) * r * 0.74 + q - 0.02, z + 0.1 + s], 0.035, 0.04, 0.01, C.ink);
  }
  // 7:15, the hour the bus arrives.
  const hand = (angle: number, long: number, wide: number): void =>
    m.beam([x, y, z + 0.115], [x + Math.sin(angle) * long, y + Math.cos(angle) * long, z + 0.115], 0.01, wide, C.ink);
  hand((7.25 / 12) * Math.PI * 2, r * 0.48, 0.05);
  hand(Math.PI / 2, r * 0.7, 0.035);
}

function deskLamp(m: Mesh, x: number, y: number, z: number): void {
  m.lathe(([a, b, c]) => [x + b, y + a, z - c], [[0, 0], [0, 0.14], [0.05, 0.13], [0.07, 0.03], [0.4, 0.025], [0.4, 0]], C.brass, Surface.gloss, 10);
  m.box(x, y + 0.36, z + 0.05, 0.46, 0.12, 0.2, C.tealDark, { bevel: 0.04, surface: Surface.gloss });
  m.box(x, y + 0.345, z + 0.05, 0.38, 0.02, 0.15, C.paper, { surface: Surface.bulb });
}

function stool(m: Mesh, x: number, y: number, z: number): void {
  m.lathe(([a, b, c]) => [x + b, y + 0.6 + a, z - c], [[0, 0], [0, 0.24], [0.07, 0.24], [0.09, 0.2], [0.09, 0]], C.wood, Surface.matte, 14);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    m.beam([x + Math.cos(a) * 0.25, y, z + Math.sin(a) * 0.25], [x + Math.cos(a) * 0.14, y + 0.62, z + Math.sin(a) * 0.14], 0.05, 0.05, C.woodDark);
  }
}

/* ---------- queue: an underground siding ---------- */

function queue(m: Mesh): void {
  m.from(ROOMS.queue.x0, ROOMS.queue.floor, ROOM_BACK);
  const w = ROOMS.queue.x1 - ROOMS.queue.x0;
  const h = ROOMS.queue.ceiling - ROOMS.queue.floor;
  trim(m, 'queue', C.tealDark, 0.22, C.tealDark);
  // A platform behind the rail, with a pale edge.
  const platform = 2.45;
  m.box(w / 2, 0, platform / 2, w, 0.62, platform, C.stone);
  m.box(w / 2, 0.62, platform / 2, w, 0.05, platform - 0.02, C.creamDark, { surface: Surface.tiles });
  m.box(w / 2, 0.6, platform - 0.1, w, 0.09, 0.26, C.paper);
  m.box(w / 2, 0.69, platform - 0.38, w, 0.012, 0.12, C.lamp);
  // Tile bands and a line diagram with its twelve waiting places.
  m.box(w / 2, 1.75, 0.02, w, 0.12, 0.05, C.tealDark);
  m.box(w / 2, 4.42, 0.02, w, 0.1, 0.05, C.tealDark);
  m.box(4.25, 3.42, 0.05, 5.1, 0.74, 0.08, C.ink, { bevel: 0.03 });
  m.box(4.25, 3.47, 0.08, 4.98, 0.64, 0.06, C.paper);
  m.box(4.25, 3.76, 0.12, 4.4, 0.06, 0.02, C.ink);
  const button: [number, number][] = [[0, 0], [0, 0.1], [0.03, 0.1], [0.03, 0]];
  for (let k = 0; k < 12; k++) m.lathe(([a, b, c]) => [2.05 + k * 0.4 + b, 3.79 + c, 0.12 + a], button, k === 11 ? C.lamp : C.ink, Surface.matte, 10);

  // Iron columns with brackets carry the roof of the platform.
  for (const x of [1.15, 3.9, 6.65, 9.3]) {
    const up = ([a, b, c]: V3): V3 => [x + b, 0.62 + a, platform - 0.55 - c];
    m.lathe(up, [[0, 0], [0, 0.2], [0.12, 0.2], [0.2, 0.12], [0.3, 0.095], [3.5, 0.085], [3.62, 0.16], [3.72, 0.16], [3.72, 0]], C.tealDark, Surface.gloss, 12);
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) {
      const [a, b] = [(k / 5) * Math.PI / 2, ((k + 1) / 5) * Math.PI / 2];
      const p = (t: number): V3 => [x + s * (0.75 - Math.cos(t) * 0.7), 3.55 + Math.sin(t) * 0.75, platform - 0.55];
      m.beam(p(a), p(b), 0.07, 0.08, C.tealDark);
    }
  }
  m.box(w / 2, 4.32, platform - 0.55, w, 0.2, 0.18, C.tealDark, { bevel: 0.03 });
  for (let x = 0.4; x < w; x += 0.52) m.box(x, 4.5, (platform + 0.1) / 2, 0.08, 0.1, platform + 0.3, C.woodDark);

  // Furniture of a small station.
  for (const x of [2.5]) {
    m.box(x, 1.05, 0.95, 1.7, 0.07, 0.42, C.wood, { bevel: 0.02 });
    for (let k = 0; k < 3; k++) m.box(x, 1.24 + k * 0.17, 0.72 - k * 0.02, 1.7, 0.12, 0.04, C.wood);
    for (const s of [-0.7, 0.7]) { m.box(x + s, 0.67, 0.95, 0.07, 0.4, 0.38, C.iron); m.box(x + s, 1.05, 0.7, 0.07, 0.65, 0.06, C.iron); }
  }
  m.box(3.15, 1.12, 0.95, 0.3, 0.22, 0.22, C.brass, { bevel: 0.04 });
  // Clock on an arm.
  wallClockTwoFaces(m, 7.97, 3.42, platform - 0.55);
  // A trolley with trunks.
  m.box(7.95, 0.86, 1.15, 1.35, 0.08, 0.7, C.wood, { bevel: 0.02 });
  for (const s of [-0.45, 0.45]) for (const z of [0.86, 1.44]) m.lathe(([a, b, c]) => [7.95 + s - c, 0.8 + b, z + a], disc(0.03, 0.14), C.iron, Surface.matte, 12);
  m.beam([8.6, 0.9, 1.15], [8.95, 1.75, 1.15], 0.4, 0.05, C.iron);
  trunk(m, 7.72, 0.94, 1.15, 0.78, 0.42, 0.56, C.woodDark);
  trunk(m, 7.82, 1.36, 1.12, 0.58, 0.32, 0.44, C.teal);
  trunk(m, 8.36, 0.94, 1.18, 0.34, 0.3, 0.44, C.creamDark);
  // Lever frame beside the end of the siding.
  m.box(9.6, 0, 2.95, 1.05, 0.34, 0.5, C.iron, { bevel: 0.04 });
  for (let k = 0; k < 4; k++) {
    const x = 9.24 + k * 0.24;
    const lean = k === 1 ? -0.24 : 0.12;
    m.beam([x, 0.34, 2.95], [x, 1.35, 2.95 + lean], 0.05, 0.05, k % 2 ? C.lamp : C.paper);
    m.ball(x, 1.4, 2.95 + lean, 0.055, 0.07, 0.055, C.brass);
  }
  // The signal that lets the next capsule go.
  const [sx, sy, sz] = [SIGNAL_PIVOT[0] - ROOMS.queue.x0, SIGNAL_PIVOT[1] - ROOMS.queue.floor, SIGNAL_PIVOT[2] - ROOM_BACK];
  m.rod([sx, 0, sz - 0.06], [sx, sy + 0.32, sz - 0.06], 0.06, C.paper);
  m.cone(sx, sy + 0.32, sz - 0.06, 0.1, 0.18, C.ink, 8);

  // The hanger rail that carries a failed attempt back to the end of the queue.
  const over = (x: number): V3 => {
    const p = LINE.at(AT_QUEUE - (stop.queue[0] - ROOMS.queue.x0 - x)).point;
    return [x, p[1] - ROOMS.queue.floor + 2.12, RAIL_Z - 0.1];
  };
  m.beam(over(0.1), over(9.95), 0.07, 0.1, C.iron, Surface.gloss);
  for (const x of [0.9, 3.4, 5.9, 8.4]) { const p = over(x); m.rod(p, [x, h, p[2]], 0.025, C.iron); }
  railLegs(m.from(0, 0, 0), 'queue', [2.1, 4.3, 6.5, 8.7, 10.9]);
  m.from(ROOMS.queue.x0, ROOMS.queue.floor, ROOM_BACK);
  // Marks for the waiting places on the near rail.
  for (let k = 0; k < 12; k++) {
    const p = LINE.at(AT_QUEUE - k * SLOT).point;
    m.box(p[0] - ROOMS.queue.x0, p[1] - ROOMS.queue.floor - 0.27, RAIL_Z + 0.4, 0.05, 0.12, 0.02, C.paper);
  }
  for (const x of [1.9, 5.2, 8.5]) pendant(m, x, h, 0.85, 3.45, 0.36, C.paper);
}

function trunk(m: Mesh, x: number, y: number, z: number, w: number, h: number, d: number, color: V3): void {
  m.box(x, y, z, w, h, d, color, { bevel: 0.04 });
  for (const s of [-0.3, 0.3]) m.box(x + s * w, y - 0.005, z, 0.05, h + 0.015, d + 0.02, C.woodPale);
  m.box(x, y + h * 0.6, z + d / 2 + 0.01, 0.09, 0.09, 0.03, C.brass);
}

function wallClockTwoFaces(m: Mesh, x: number, y: number, z: number): void {
  m.rod([x, y + 0.4, z], [x, y + 0.95, z], 0.035, C.tealDark);
  m.lathe(([a, b, c]) => [x + b, y + c, z + a], [[-0.12, 0], [-0.12, 0.4], [0.12, 0.4], [0.12, 0]], C.tealDark, Surface.gloss, 22);
  wallClock(m, x, y, z + 0.06, 0.38);
}

/* ---------- worker: a workshop with one calculating machine ---------- */

function worker(m: Mesh): void {
  m.from(ROOMS.worker.x0, ROOMS.worker.floor, ROOM_BACK);
  const w = ROOMS.worker.x1 - ROOMS.worker.x0;
  const h = ROOMS.worker.ceiling - ROOMS.worker.floor;
  trim(m, 'worker', C.woodDark, 0.28, C.woodDark);
  for (const x of [0.3, 3.85, 9.05, w - 0.3]) m.box(x, 0, 0.12, 0.26, h, 0.24, C.woodDark, { bevel: 0.03 });
  for (const x of [2, 5.6, 9.3]) m.box(x, h - 0.34, DEPTH / 2, 0.26, 0.34, DEPTH, C.woodDark, { bevel: 0.04 });

  // The machine: a cast plinth, an enamelled body with brass edges, a head that reaches over the rail.
  const mx = 6.35;
  m.box(mx, 0, 1.75, 4.7, 0.34, 2.6, C.iron, { bevel: 0.06 });
  m.box(mx, 0.34, 1.7, 4.3, 2.95, 2.3, C.tealPale, { bevel: 0.1, surface: Surface.gloss });
  m.box(mx, 0.52, 2.86, 3.96, 2.05, 0.06, C.tealDark, { bevel: 0.04 });
  m.box(mx, 3.29, 1.7, 4.4, 0.12, 2.4, C.brass, { bevel: 0.03, surface: Surface.gloss });
  m.box(mx, 3.41, 1.62, 3.7, 1.75, 2.0, C.tealPale, { bevel: 0.12, surface: Surface.gloss });
  m.box(mx, 5.16, 1.62, 3.8, 0.1, 2.1, C.brass, { bevel: 0.03, surface: Surface.gloss });
  // The window of the number wheels.
  const [dx, dy] = [DRUMS[0] - ROOMS.worker.x0, DRUMS[1] - ROOMS.worker.floor];
  m.box(dx, dy - 0.4, 2.62, 2.16, 0.12, 0.42, C.brass, { bevel: 0.03, surface: Surface.gloss });
  m.box(dx, dy + 0.28, 2.62, 2.16, 0.12, 0.42, C.brass, { bevel: 0.03, surface: Surface.gloss });
  for (const s of [-1, 1]) m.box(dx + s * 1.03, dy - 0.4, 2.62, 0.12, 0.8, 0.42, C.brass, { bevel: 0.03, surface: Surface.gloss });
  m.box(dx, dy - 0.3, 2.62, 2, 0.6, 0.05, C.ink);
  // Reader: a bracket over the rail with a guide for the plunger.
  const rx = READER[0] - ROOMS.worker.x0;
  const ry = READER[1] - ROOMS.worker.floor;
  m.box(rx, ry + 0.42, 3.52, 0.62, 0.34, 1.75, C.tealDark, { bevel: 0.06, surface: Surface.gloss });
  m.lathe(([a, b, c]) => [rx + b, ry + 0.3 + a, RAIL_Z - c], [[0, 0], [0, 0.2], [0.62, 0.2], [0.66, 0.15], [0.66, 0]], C.brass, Surface.gloss, 14);
  for (const s of [-1, 1]) m.box(rx + s * 0.62, ry - 1.55, 3.05, 0.09, 1.0, 0.3, C.brass, { surface: Surface.gloss });
  // Axles of the gears, the pressure dial, a handle.
  for (const { at } of Object.values(GEARS)) {
    const [x, y] = [at[0] - ROOMS.worker.x0, at[1] - ROOMS.worker.floor];
    m.rod([x, y, 2.6], [x, y, GEARS_Z + 0.1], 0.09, C.iron);
  }
  const [nx, ny] = [NEEDLE[0] - ROOMS.worker.x0, NEEDLE[1] - ROOMS.worker.floor];
  const dial = ([a, b, c]: V3): V3 => [nx + b, ny + c, 2.62 + a];
  m.lathe(dial, [[0, 0], [0, 0.34], [0.34, 0.34], [0.38, 0.28]], C.brass, Surface.gloss, 20);
  m.lathe(dial, [[0.36, 0.3], [0.36, 0]], C.paper, Surface.matte, 20);
  for (let k = 0; k < 7; k++) {
    const a = -2.2 + k * 0.73;
    m.block(([p, q, s]) => [nx + Math.sin(a) * 0.23 + p, ny + Math.cos(a) * 0.23 + q - 0.015, 2.985 + s], 0.025, 0.035, 0.01, C.ink);
  }
  m.box(SHOULDER[0] - ROOMS.worker.x0, SHOULDER[1] - ROOMS.worker.floor - 0.2, 3.02, 0.34, 0.4, 0.9, C.tealDark, { bevel: 0.05, surface: Surface.gloss });
  // Paper tape running into a basket.
  const tape = roundedTrack([[[8.55, 2.35, 2.3], 0], [[9.05, 2.4, 2.35], 0.3], [[9.25, 1.2, 2.45], 0.5], [[9.0, 0.75, 2.5], 0.25], [[9.5, 0.62, 2.5], 0.2]], 0.12);
  for (let i = 1; i < tape.points.length; i++) {
    const [a, b] = [tape.points[i - 1] as V3, tape.points[i] as V3];
    for (const s of [1, -1]) {
      const q: [V3, V3, V3, V3] = [[a[0], a[1], a[2] + 0.17], [b[0], b[1], b[2] + 0.17], [b[0], b[1], b[2] - 0.17], [a[0], a[1], a[2] - 0.17]];
      if (s > 0) m.quad(...q, C.paper);
      else m.quad(q[3], q[2], q[1], q[0], C.paper);
    }
  }
  m.lathe(([a, b, c]) => [9.3 + b, a, 2.5 - c], [[0, 0], [0, 0.36], [0.62, 0.46], [0.66, 0.46], [0.66, 0.41], [0.1, 0.32]], C.woodPale, Surface.matte, 12);

  // Shaft and belts under the ceiling, as in any workshop before electricity reached every machine.
  m.rod([0.1, 5.62, 1.55], [w - 0.1, 5.62, 1.55], 0.06, C.iron, Surface.gloss);
  for (const [x, r] of [[4.9, 0.36], [7.9, 0.28], [2.2, 0.3]] as const) m.lathe(([a, b, c]) => [x + a, 5.62 + b, 1.55 + c], disc(0.12, r), C.wood, Surface.matte, 18);
  for (const s of [-1, 1]) m.beam([4.9, 5.62, 1.55 + s * 0.35], [4.9, 5.2, 1.55 + s * 0.3], 0.02, 0.18, C.woodDark);

  // The town on the wall. The page sets the thread: it is today's route.
  m.box(2.05, 3.05, 0.05, 3.2, 2.5, 0.08, C.woodPale, { bevel: 0.03 });
  m.box(2.05, 3.14, 0.08, 3.02, 2.32, 0.05, C.paper);
  const [ox, oy] = [ROOMS.worker.x0, ROOMS.worker.floor];
  const local = (x: number, z: number, lift = 0): V3 => { const p = mapSpot(x, z); return [p[0] - ox, p[1] - oy, p[2] - ROOM_BACK - 0.02 + lift]; };
  const [ra, rb] = [local(-14.6, 2.5, -0.005), local(14.6, 2.5, -0.005)];
  m.beam(ra, rb, 0.01, 0.2, C.water);
  for (const [a, b] of STREETS) {
    const [p, q] = [JUNCTIONS[a] ?? [0, 0], JUNCTIONS[b] ?? [0, 0]];
    m.beam(local(p[0], p[1]), local(q[0], q[1]), 0.012, 0.03, C.steel);
  }
  // Workbench with a vice, a mug and hand tools.
  m.box(1.85, 1.12, 0.78, 3.2, 0.12, 1.2, C.woodPale, { bevel: 0.03 });
  for (const x of [0.4, 3.3]) for (const z of [0.35, 1.22]) m.box(x, 0, z, 0.16, 1.12, 0.16, C.wood);
  m.box(1.85, 0.3, 0.78, 3, 0.07, 1, C.wood);
  m.box(0.95, 0.37, 0.75, 0.8, 0.45, 0.6, C.tealDark, { bevel: 0.03 });
  m.box(2.6, 0.37, 0.75, 0.95, 0.3, 0.55, C.wood, { bevel: 0.03 });
  m.box(2.85, 1.24, 1.05, 0.3, 0.26, 0.36, C.iron, { bevel: 0.03 });
  m.box(2.85, 1.3, 1.36, 0.34, 0.22, 0.1, C.steel, { bevel: 0.02, surface: Surface.gloss });
  m.rod([2.68, 1.36, 1.5], [3.02, 1.36, 1.5], 0.022, C.steel);
  m.lathe(([a, b, c]) => [0.75 + b, 1.24 + a, 1.05 - c], [[0, 0], [0, 0.1], [0.22, 0.11], [0.22, 0.085], [0.05, 0.08]], C.paper, Surface.gloss, 12);
  m.beam([1.3, 1.27, 0.95], [1.95, 1.27, 1.12], 0.07, 0.04, C.steel, Surface.gloss);
  m.beam([1.45, 1.27, 0.62], [2.05, 1.27, 0.55], 0.06, 0.05, C.woodDark);
  m.box(2.1, 1.24, 0.55, 0.14, 0.12, 0.3, C.iron);
  // Tools on the other wall, a stool, an oil can, spare wheels.
  m.box(10.05, 2.7, 0.06, 1.55, 1.9, 0.08, C.woodPale, { bevel: 0.02 });
  for (const [x, y, long] of [[9.55, 4.2, 0.95], [9.85, 4.2, 0.75], [10.15, 4.2, 1.05]] as const) {
    m.box(x, y - long, 0.13, 0.07, long, 0.05, C.woodDark);
    m.box(x, y - 0.12, 0.14, 0.24, 0.16, 0.07, C.steel, { surface: Surface.gloss });
  }
  m.gear(([x, y, z]) => [10.55 + x, 3.85 + y, 0.12 + z], 0.3, 0.07, 9, C.brass, C.iron, 4);
  m.gear(([x, y, z]) => [10.5 + x, 3.15 + y, 0.12 + z], 0.22, 0.07, 7, C.steel, C.iron, 4);
  stool(m, 10.2, 0, 1.6);
  railLegs(m.from(0, 0, 0), 'worker', [-11.4, -9.3, -4.1, -2.4]);
  m.from(ROOMS.worker.x0, ROOMS.worker.floor, ROOM_BACK);
  pendant(m, 3.95, h, 0.85, 3.7, 0.56, C.tealDark);
}

/* ---------- ledger: the archive ---------- */

function ledger(m: Mesh): RoomMeshes['volumes'] {
  m.from(ROOMS.ledger.x0, ROOMS.ledger.floor, ROOM_BACK);
  const w = ROOMS.ledger.x1 - ROOMS.ledger.x0;
  const h = ROOMS.ledger.ceiling - ROOMS.ledger.floor;
  const random = randomFrom(57);
  trim(m, 'ledger', C.woodDark, 0.1, C.woodDark);
  const [bays, shelves, bayW, shelfH, x0, y0, deep] = [5, 5, 2.08, 1.04, 0.4, 0.22, 0.86];
  m.box(x0 + (bays * bayW) / 2, 0, deep / 2, bays * bayW + 0.2, y0, deep + 0.08, C.woodDark);
  m.box(x0 + (bays * bayW) / 2, y0, 0.07, bays * bayW, shelves * shelfH, 0.06, shade(C.woodDark, 0.8));
  for (let b = 0; b <= bays; b++) m.box(x0 + b * bayW, y0, deep / 2, 0.14, shelves * shelfH + 0.1, deep, C.wood, { bevel: 0.02 });
  for (let s = 0; s <= shelves; s++) m.box(x0 + (bays * bayW) / 2, y0 + s * shelfH - 0.04, deep / 2, bays * bayW, 0.09, deep - 0.02, C.wood);
  m.box(x0 + (bays * bayW) / 2, y0 + shelves * shelfH + 0.05, deep / 2 + 0.04, bays * bayW + 0.34, 0.16, deep + 0.18, C.wood, { bevel: 0.04 });
  for (let b = 0; b < bays; b++) for (let s = 0; s < shelves; s++) m.box(x0 + (b + 0.5) * bayW, y0 + s * shelfH - 0.035, deep, 0.3, 0.08, 0.02, C.brass);

  // Reading desk with the open book of the day.
  m.box(w / 2, 0.005, 2.7, 7.6, 0.02, 2.2, C.tealDark);
  m.box(w / 2, 0.015, 2.7, 7.2, 0.02, 1.85, C.teal);
  m.box(1.95, 1.02, 2.15, 1.9, 0.1, 1.05, C.woodPale, { bevel: 0.03 });
  for (const x of [1.15, 2.75]) for (const z of [1.75, 2.55]) m.box(x, 0, z, 0.12, 1.02, 0.12, C.wood);
  for (const s of [-1, 1]) m.block(([px, py, pz]) => [2.1 + s * 0.26 + px, 1.12 + py + Math.abs(px + s * 0.0) * 0.05, 2.25 + pz], 0.5, 0.07, 0.66, C.paper);
  m.box(2.1, 1.11, 2.25, 1.08, 0.025, 0.72, SPINES[1] as V3);
  for (const s of [-1, 1]) for (let k = 0; k < 5; k++) m.box(2.1 + s * 0.27, 1.19, 2.02 + k * 0.11, 0.34, 0.012, 0.025, C.steel);
  deskLamp(m, 1.32, 1.12, 1.95);
  stool(m, 3.5, 0, 2.3);
  // A ladder on the shelves, and blank books still in their crate.
  for (const s of [-0.28, 0.28]) m.beam([9.05 + s, 0, 2.05], [9.05 + s, 5.2, 0.95], 0.08, 0.09, C.woodPale);
  for (let k = 1; k < 11; k++) {
    const p = lerp3([9.05, 0, 2.05], [9.05, 5.2, 0.95], k / 11);
    m.beam([p[0] - 0.28, p[1], p[2]], [p[0] + 0.28, p[1], p[2]], 0.05, 0.05, C.wood);
  }
  m.box(10.35, 0, 2.6, 1.1, 0.6, 0.8, C.wood, { bevel: 0.03 });
  for (let k = 0; k < 5; k++) m.box(9.98 + k * 0.19, 0.25, 2.6, 0.15, 0.55, 0.6, k % 2 ? C.cream : C.paper, { bevel: 0.02 });
  // The archive's cat, asleep on the rug.
  const cat: V3 = [0.16, 0.18, 0.2];
  m.ball(7.35, 0.17, 3.05, 0.42, 0.2, 0.28, cat, 0, 10);
  m.ball(7.02, 0.2, 3.24, 0.15, 0.13, 0.14, cat, 0.4, 8);
  for (const s of [-0.07, 0.07]) m.cone(6.98 + s, 0.29, 3.22, 0.05, 0.1, cat, 4);
  m.tube(roundedTrack([[[7.72, 0.1, 3.05], 0], [[7.7, 0.07, 3.42], 0.25], [[7.15, 0.06, 3.46], 0.2]], 0.08), 0.045, cat, 6);

  // The stamping press around the rail.
  const [px, py] = [PLATEN[0] - ROOMS.ledger.x0, stop.ledger[1] - ROOMS.ledger.floor];
  for (const z of [RAIL_Z - 0.66, RAIL_Z + 0.62]) {
    m.box(px, 0, z, 1.7, 0.2, 0.32, C.iron, { bevel: 0.04 });
    // Slim posts on both sides: the capsule must be seen while it is stamped.
    for (const s of [-0.68, 0.68]) m.box(px + s, 0, z, 0.15, py + 1.95, 0.15, C.tealDark, { bevel: 0.03, surface: Surface.gloss });
    m.box(px, py + 1.72, z, 1.62, 0.3, 0.2, C.tealDark, { bevel: 0.05, surface: Surface.gloss });
  }
  m.box(px, py + 1.72, RAIL_Z - 0.02, 0.62, 0.4, 1.62, C.tealDark, { bevel: 0.08, surface: Surface.gloss });
  m.lathe(([a, b, c]) => [px + b, py + 1.5 + a, RAIL_Z - c], [[0, 0], [0, 0.17], [0.24, 0.17], [0.24, 0]], C.brass, Surface.gloss, 14);
  m.box(px, py + 2.12, RAIL_Z - 0.02, 0.4, 0.12, 1.2, C.brass, { bevel: 0.03, surface: Surface.gloss });
  railLegs(m.from(0, 0, 0), 'ledger', [2.5, 4.4, 8.3, 10.3]);
  m.from(ROOMS.ledger.x0, ROOMS.ledger.floor, ROOM_BACK);
  for (const x of [3.7, 6.9]) pendant(m, x, h, 0.75, 3.55, 0.44, C.tealDark);

  // Volumes: one more for every event stored, from the shelf at eye height outwards.
  const mesh = new Mesh().from(ROOMS.ledger.x0, ROOMS.ledger.floor, ROOM_BACK);
  let each = 0;
  let total = 0;
  for (const s of [3, 4, 2, 1, 0]) for (let b = 0; b < bays; b++) {
    let x = x0 + b * bayW + 0.12;
    const last = x0 + (b + 1) * bayW - 0.1;
    const lean = random() < 0.4;
    while (x < last - 0.17) {
      const wide = 0.15 + random() * 0.09;
      const tall = 0.62 + random() * 0.24;
      const color = shade(SPINES[Math.floor(random() ** 1.3 * SPINES.length)] as V3, 0.9 + random() * 0.2);
      const y = y0 + s * shelfH + 0.05;
      mesh.box(x + wide / 2, y, 0.44, wide - 0.012, tall, 0.62, color, { bevel: 0.02 });
      mesh.box(x + wide / 2, y + tall * 0.66, 0.45, wide * 0.72, 0.1, 0.62, C.paper);
      mesh.box(x + wide / 2, y + tall * 0.16, 0.45, wide - 0.008, 0.03, 0.62, C.brass);
      if (total === 0) each = mesh.count;
      total++;
      x += wide + (lean && random() < 0.1 ? 0.12 : 0.004);
    }
  }
  return { mesh, each, total };
}

/* ---------- moving parts, each around its own origin ---------- */

function parts(): RoomMeshes['parts'] {
  const make = (room: DugRoom, build: (m: Mesh) => void): { room: DugRoom; mesh: Mesh } => {
    const mesh = new Mesh();
    build(mesh);
    return { room, mesh };
  };
  const same = (p: V3): V3 => p;
  const spin = (angle: number) => ([x, y, z]: V3): V3 => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle), z];
  return {
    turnstile: make('gate', (m) => {
      for (let k = 0; k < 4; k++) {
        const at = spin((k * Math.PI) / 2 + Math.PI / 4);
        for (let s = 0; s < 4; s++) m.block(([x, y, z]) => at([x + 0.2 + s * 0.17, y - 0.05, z]), 0.17, 0.1, 0.62, s % 2 ? C.paper : C.ink, Surface.gloss);
        m.block(([x, y, z]) => at([x + 0.8, y - 0.075, z]), 0.05, 0.15, 0.7, C.lamp, Surface.gloss);
      }
      m.lathe(([a, b, c]) => [b, c, a], [[-0.42, 0], [-0.42, 0.17], [0.42, 0.17], [0.42, 0]], C.brass, Surface.gloss, 16);
    }),
    signal: make('queue', (m) => {
      m.block(([x, y, z]) => [x - 0.52, y - 0.12, z], 1.0, 0.24, 0.05, C.lamp, Surface.gloss, 0.01);
      m.block(([x, y, z]) => [x - 0.82, y - 0.121, z], 0.12, 0.242, 0.054, C.ink, Surface.gloss);
      m.lathe(([a, b, c]) => [b, c, a], [[-0.06, 0], [-0.06, 0.1], [0.08, 0.1], [0.08, 0]], C.brass, Surface.gloss, 12);
      m.block(([x, y, z]) => [x + 0.2, y - 0.1, z], 0.2, 0.2, 0.05, C.ink, Surface.gloss);
    }),
    gearA: make('worker', (m) => m.gear(same, 1.0, 0.16, 20, C.brass, C.iron, 6)),
    gearB: make('worker', (m) => m.gear(same, 0.68, 0.14, 13, C.steel, C.brass, 5)),
    gearC: make('worker', (m) => m.gear(same, 0.48, 0.16, 9, C.brass, C.iron, 4)),
    gearD: make('worker', (m) => m.gear(same, 0.68, 0.14, 13, C.steel, C.brass, 5)),
    drums: make('worker', (m) => {
      for (let k = 0; k < 6; k++) {
        m.lathe(([a, b, c]) => [-0.8 + k * 0.32 + a, b, c], [[-0.14, 0], [-0.14, 0.3], [0.14, 0.3], [0.14, 0]], C.paper, Surface.matte, 20);
        for (let i = 0; i < 10; i++) {
          const a = ((i + k * 0.37) / 10) * Math.PI * 2;
          const [c, s] = [Math.cos(a), Math.sin(a)];
          m.block(([x, y, z]) => [-0.8 + k * 0.32 + x, (y - 0.05) * c - (z + 0.3) * s, (y - 0.05) * s + (z + 0.3) * c], 0.07 + ((i * 3 + k) % 4) * 0.03, 0.11, 0.012, C.ink);
        }
      }
    }),
    reader: make('worker', (m) => {
      const up = ([a, b, c]: V3): V3 => [b, a, -c];
      m.lathe(up, [[0, 0], [0, 0.24], [0.1, 0.24], [0.14, 0.1], [1.1, 0.1], [1.1, 0]], C.steel, Surface.gloss, 14);
      m.lathe(up, [[1.1, 0], [1.1, 0.17], [1.22, 0.17], [1.22, 0]], C.brass, Surface.gloss, 14);
    }),
    upperArm: make('worker', (m) => { arm(m, ARM.upper, 0.17); }),
    foreArm: make('worker', (m) => {
      arm(m, ARM.fore - 0.12, 0.12);
      for (const s of [-1, 1]) {
        m.block(([x, y, z]) => [ARM.fore - 0.02 + x, y - 0.03 + s * 0.12, z], 0.26, 0.05, 0.16, C.steel, Surface.gloss);
        m.block(([x, y, z]) => [ARM.fore - 0.14 + x, y - 0.14, z], 0.05, 0.28, 0.14, C.steel, Surface.gloss);
      }
    }),
    needle: make('worker', (m) => {
      m.block(([x, y, z]) => [x, y - 0.04, z], 0.035, 0.27, 0.015, C.ink);
      m.lathe(([a, b, c]) => [b, c, a], [[0, 0], [0, 0.045], [0.03, 0.045], [0.03, 0]], C.brass, Surface.gloss, 10);
    }),
    flywheel: make('ledger', (m) => {
      m.lathe(([a, b, c]) => [b, c, a], [[0.1, 0.5], [0.1, 0.6], [0.24, 0.6], [0.24, 0.5], [0.1, 0.5]], C.brass, Surface.gloss, 24);
      for (let k = 0; k < 3; k++) m.block(([x, y, z]) => spin((k * Math.PI) / 3)([x, y - 0.04, z + 0.17]), 1.06, 0.08, 0.07, C.brass, Surface.gloss);
      m.lathe(([a, b, c]) => [b, c, a], [[-0.1, 0], [-0.1, 0.12], [0.28, 0.12], [0.28, 0]], C.iron, Surface.gloss, 12);
      m.lathe(([a, b, c]) => [b + 0.55, c, a + 0.24], [[0, 0], [0, 0.05], [0.24, 0.06], [0.26, 0]], C.wood, Surface.gloss, 10);
    }),
    platen: make('ledger', (m) => {
      m.box(0, 0, 0, 0.62, 0.14, 0.66, C.iron, { bevel: 0.03 });
      m.box(0, -0.05, 0, 0.44, 0.05, 0.48, C.tealPale);
      m.rod([0, 0.14, 0], [0, 1.15, 0], 0.1, C.steel, Surface.gloss, 12);
    }),
  };
}

function arm(m: Mesh, long: number, thick: number): void {
  m.block(([x, y, z]) => [x + long / 2, y - thick / 2, z], long, thick, 0.15, C.brass, Surface.gloss, 0.03);
  m.lathe(([a, b, c]) => [b, c, a], [[-0.13, 0], [-0.13, thick * 0.95], [0.13, thick * 0.95], [0.13, 0]], C.iron, Surface.gloss, 14);
}
