/**
 * Where everything is. One unit is a pace of the miniature: a house is about 1.3 wide, streets are 5 apart.
 * The town lies at y = 0; the ground is cut open at the plane z = FACE and the rooms are dug behind it.
 */
import type { Room } from '../contracts.ts';
import { add, clamp, cross, dot, mix, nearestOn, normalize, roundedTrack, scale, type V3 } from './math.ts';

/** Half of the town's block: x from -HALF to HALF, z from BACK to FACE. */
export const HALF = 15.2;
export const FACE = 12.7;
export const BACK = -12.7;
/** The line runs in this plane below ground, close to the viewer. */
const LINE_Z = 11.75;
/** How far the tunnels are dug, and the rooms. */
export const TUNNEL_BACK = FACE - 1.9;
export const ROOM_BACK = 7.6;

export type DugRoom = Exclude<Room, 'street'>;
export const ROOM_NAMES: readonly DugRoom[] = ['gate', 'queue', 'worker', 'ledger'];

export interface RoomBox { readonly x0: number; readonly x1: number; readonly floor: number; readonly ceiling: number }

export const ROOMS: Readonly<Record<DugRoom, RoomBox>> = {
  gate: { x0: -12.4, x1: -1.8, floor: -8.1, ceiling: -2.7 },
  queue: { x0: 1.2, x1: 11.5, floor: -11.5, ceiling: -6.3 },
  worker: { x0: -12.7, x1: -1.6, floor: -16.3, ceiling: -10.1 },
  ledger: { x0: 1.2, x1: 12.4, floor: -20.6, ceiling: -14.7 },
};

/** Height of the rail's top face above the turf. */
export const RAIL_TOP = 0.12;

/** The whole line, from the depot down through the rooms and up again beside the last street. */
export const LINE = roundedTrack([
  [[-12.5, RAIL_TOP, 10.1], 0],
  [[-12.5, RAIL_TOP, LINE_Z], 0.9],
  [[-10.7, RAIL_TOP, LINE_Z], 1.5],
  [[-7.7, -6.3, LINE_Z], 1.9],
  [[-1.9, -6.4, LINE_Z], 1],
  [[1.3, -8.35, LINE_Z], 1],
  [[11.4, -9.35, LINE_Z], 0.6],
  [[12.75, -9.45, LINE_Z], 1.6],
  [[12.75, -12.95, LINE_Z], 1.6],
  [[11, -13.05, LINE_Z], 0.8],
  [[-1.6, -13.55, LINE_Z], 0.6],
  [[-12.6, -13.75, LINE_Z], 0.6],
  [[-14.25, -13.85, LINE_Z], 1.6],
  [[-14.25, -17.45, LINE_Z], 1.6],
  [[-12.4, -17.55, LINE_Z], 0.8],
  [[1.2, -17.75, LINE_Z], 0.6],
  [[12.3, -18, LINE_Z], 0.6],
  [[14.35, -18.05, LINE_Z], 1.9],
  [[14.35, RAIL_TOP, LINE_Z], 1.5],
  [[12.6, RAIL_TOP, LINE_Z], 1.2],
  [[12.5, RAIL_TOP, 10.1], 0],
], 0.1);

/** Where a capsule rests, as distances along the line. */
const stopAt = (x: number, y: number, from = 0): number => nearestOn(LINE, [x, y, LINE_Z], from);
export const AT_GATE = stopAt(-5.75, -6.34);
export const AT_QUEUE = stopAt(10.75, -9.28, AT_GATE);
export const AT_WORKER = stopAt(-6.3, -13.63, AT_QUEUE);
export const AT_LEDGER = stopAt(6.4, -17.87, AT_WORKER);
export const LINE_END = LINE.length;

/** Length taken by one waiting capsule. Twelve fit inside the queue room. */
export const SLOT = 0.79;
/** Beyond the room they wait in the tunnel behind it, up to this many. */
export const QUEUE_SEEN = 16;

/** The rail leans towards the viewer, and faces him where it climbs or falls: sleepers and both rails stay readable. */
export function railUp(tangent: V3): V3 {
  const wish: V3 = [0, 1, 0.42];
  return normalize(add(wish, scale(tangent, -dot(wish, tangent))));
}
export const railSide = (tangent: V3): V3 => normalize(cross(tangent, railUp(tangent)));

/** The side chute of the gate, for messages already seen. */
const gateStop = LINE.at(AT_GATE).point;
export const CHUTE = roundedTrack([
  [gateStop, 0],
  [[gateStop[0] + 0.5, gateStop[1] - 0.25, LINE_Z + 0.3], 0.3],
  [[-3.6, -7.45, LINE_Z + 0.42], 0.6],
  [[-2.55, -7.55, LINE_Z + 0.42], 0],
], 0.08);

/** Which room a point is in, or null for tunnels and open air. */
export function roomAt(x: number, y: number): DugRoom | null {
  for (const name of ROOM_NAMES) {
    const r = ROOMS[name];
    if (x > r.x0 && x < r.x1 && y > r.floor && y < r.ceiling) return name;
  }
  return null;
}

/* ---------- the tunnels as a field of distances ---------- */

const TUNNEL_RADIUS = 0.7;

export interface Field {
  readonly columns: number;
  readonly rows: number;
  readonly cell: number;
  readonly x0: number;
  readonly y0: number;
  /** Signed distance to the nearest tunnel wall: negative inside, cut at FIELD_REACH. */
  readonly values: Float32Array;
  sample(x: number, y: number): number;
}
export const FIELD_REACH = 1.6;

/** Tunnels are the line with thickness, so the field comes from the line itself and never disagrees with it. */
export function* tunnelField(): Generator<void, Field> {
  const cell = 0.1;
  const x0 = -HALF - 0.4;
  const y0 = -21.6;
  const columns = Math.round((2 * HALF + 0.8) / cell) + 1;
  const rows = Math.round((0.4 - y0) / cell) + 1;
  const values = new Float32Array(columns * rows).fill(FIELD_REACH);
  const reach = Math.ceil((FIELD_REACH + TUNNEL_RADIUS) / cell);
  for (const [i, point] of LINE.points.entries()) {
    if (point[1] > -0.12) continue;
    if (i % 60 === 0) yield;
    const up = railUp(LINE.tangents[i] as V3);
    const [px, py] = [point[0] + up[0] * 0.2, point[1] + up[1] * 0.2];
    const [ci, cj] = [Math.round((px - x0) / cell), Math.round((py - y0) / cell)];
    for (let j = Math.max(0, cj - reach); j <= Math.min(rows - 1, cj + reach); j++) {
      for (let c = Math.max(0, ci - reach); c <= Math.min(columns - 1, ci + reach); c++) {
        const d = Math.hypot(x0 + c * cell - px, y0 + j * cell - py) - TUNNEL_RADIUS;
        if (d < (values[j * columns + c] as number)) values[j * columns + c] = d;
      }
    }
  }
  return {
    columns, rows, cell, x0, y0, values,
    sample(x, y) {
      const u = clamp((x - x0) / cell, 0, columns - 1.001);
      const v = clamp((y - y0) / cell, 0, rows - 1.001);
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const at = (a: number, b: number): number => values[b * columns + a] as number;
      return mix(mix(at(i, j), at(i + 1, j), u - i), mix(at(i, j + 1), at(i + 1, j + 1), u - i), v - j);
    },
  };
}

/** Stretches of a straight wall that the tunnels leave open. */
export function openings(field: Field, from: number, to: number, at: (t: number) => readonly [number, number]): [number, number][] {
  const found: [number, number][] = [];
  const step = 0.02;
  let start: number | null = null;
  for (let t = from; t <= to + step / 2; t += step) {
    const open = field.sample(...at(t)) < 0;
    if (open && start === null) start = t;
    if (!open && start !== null) { found.push([start, t]); start = null; }
  }
  if (start !== null) found.push([start, to]);
  return found;
}
