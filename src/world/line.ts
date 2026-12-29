/** The orange line: the rail below ground, and the bus route drawn on the streets. */
import type { JunctionId, Route, StreetId } from '../contracts.ts';
import { JUNCTIONS, STREETS } from '../sim/routing.ts';
import { CHUTE, LINE, RAIL_TOP, ROOMS, railSide, railUp, roomAt, type DugRoom } from './layout.ts';
import { add, dot, lerp3, nearestOn, roundedTrack, scale, type Track, type V3 } from './math.ts';
import { Mesh, Surface, shade } from './mesh.ts';
import { PALETTE as C } from './palette.ts';

const GAUGE = 0.27;
const BEAM_WIDE = 0.11;
const BEAM_HIGH = 0.25;
const SLEEPER_EVERY = 0.34;

/** Extrudes a rectangle along the track between two samples. Offsets: `side` from the middle, `low` and `high` from the rail top. */
function stretch(m: Mesh, track: Track, i: number, j: number, side: number, half: number, low: number, high: number, color: V3, surface: Surface): void {
  const corner = (k: number, s: number, u: number): V3 => {
    const t = track.tangents[k] as V3;
    return add(add(track.points[k] as V3, scale(railSide(t), s)), scale(railUp(t), u));
  };
  const [l, r] = [side - half, side + half];
  m.quad(corner(i, r, high), corner(j, r, high), corner(j, l, high), corner(i, l, high), color, surface);
  m.quad(corner(i, l, low), corner(j, l, low), corner(j, r, low), corner(i, r, low), color, surface);
  m.quad(corner(i, r, low), corner(j, r, low), corner(j, r, high), corner(i, r, high), color, surface);
  m.quad(corner(j, l, low), corner(i, l, low), corner(i, l, high), corner(j, l, high), color, surface);
}

/** Every piece of rail goes into the mesh of the place it is in, so each room lights its own stretch. */
export function layRail(meshFor: (room: DugRoom | null, y: number) => Mesh): void {
  const { points, tangents, step } = LINE;
  let start = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[start] as V3;
    const p = points[i] as V3;
    const next = points[i + 1];
    const here = roomAt(p[0], p[1]);
    const straight = dot(tangents[start] as V3, tangents[i] as V3) > 0.99985;
    if (next && straight && i - start < 12 && roomAt(next[0], next[1]) === here && (next[1] > -0.1) === (p[1] > -0.1)) continue;
    const m = meshFor(roomAt((a[0] + p[0]) / 2, (a[1] + p[1]) / 2), p[1]);
    for (const s of [-GAUGE, GAUGE]) stretch(m, LINE, start, i, s, BEAM_WIDE / 2, -BEAM_HIGH, 0, C.line, Surface.line);
    start = i;
  }
  for (let d = 0.1; d < LINE.length; d += SLEEPER_EVERY) {
    const i = Math.round(d / step);
    const { point, tangent } = LINE.at(d);
    const m = meshFor(roomAt(point[0], point[1]), point[1]);
    const side = railSide(tangent);
    const up = railUp(tangent);
    const at = ([x, y, z]: V3): V3 => add(add(add(point, scale(tangent, x)), scale(up, y - 0.17)), scale(side, z));
    m.block(at, 0.15, 0.07, 0.62, shade(C.sleeper, 0.88 + ((i * 7) % 5) * 0.045), Surface.matte);
  }
}

/** Timber legs under the rail inside a room. */
export function railLegs(m: Mesh, room: DugRoom, positions: readonly number[]): void {
  const box = ROOMS[room];
  for (const x of positions) {
    const d = nearestOn(LINE, [x, (box.floor + box.ceiling) / 2, 11.75]);
    let best = d;
    for (let k = 0; k < LINE.points.length; k++) {
      const p = LINE.points[k] as V3;
      if (roomAt(p[0], p[1]) === room && Math.abs(p[0] - x) < 0.06) { best = k * LINE.step; break; }
    }
    const { point, tangent } = LINE.at(best);
    const under = add(point, scale(railUp(tangent), -BEAM_HIGH - 0.02));
    const side = railSide(tangent);
    m.beam(add(under, scale(side, -0.42)), add(under, scale(side, 0.42)), 0.16, 0.12, C.wood);
    for (const s of [-1, 1]) m.beam([x + 0.0, box.floor, under[2] + s * 0.5], add(under, scale(side, s * 0.3)), 0.13, 0.13, C.woodDark);
    m.beam([x, box.floor + (under[1] - box.floor) * 0.42, under[2] - 0.42], [x, box.floor + (under[1] - box.floor) * 0.42, under[2] + 0.42], 0.07, 0.09, C.woodDark);
  }
}

/** The steel slide where duplicates leave. */
export function layChute(m: Mesh): void {
  const from = Math.round(0.35 / CHUTE.step);
  for (let i = from; i < CHUTE.points.length - 1; i += 2) {
    const j = Math.min(CHUTE.points.length - 1, i + 2);
    stretch(m, CHUTE, i, j, 0, 0.3, -0.05, 0, C.steel, Surface.gloss);
    for (const s of [-0.32, 0.32]) stretch(m, CHUTE, i, j, s, 0.025, -0.06, 0.2, C.iron, Surface.gloss);
  }
}

/* ---------- the bus route ---------- */

const LANE = 0.27;
const RIBBON = 0.19;
type P2 = readonly [number, number];
const flat = ([x, z]: P2): V3 => [x, RAIL_TOP - 0.035, z];

/** Drives on the right-hand side and rounds the corners, so that a street used twice shows two lines. */
export function routeTrack(path: readonly JunctionId[]): Track {
  const at = path.map((id): P2 => JUNCTIONS[id] ?? [0, 0]);
  const toward = (a: P2, b: P2): P2 => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };
  const lane = (p: P2, d: P2, ahead: number): V3 => flat([p[0] - d[1] * LANE + d[0] * ahead, p[1] + d[0] * LANE + d[1] * ahead]);
  const corners: [V3, number][] = [];
  at.forEach((p, i) => {
    const before = at[i - 1];
    const after = at[i + 1];
    const d0 = before && toward(before, p);
    const d1 = after && toward(p, after);
    if (!d0 && d1) corners.push([flat(p), 0], [lane(p, d1, 0.7), 0.3]);
    else if (d0 && !d1) corners.push([lane(p, d0, 0), 0]);
    else if (d0 && d1) {
      const turn = d0[0] * d1[0] + d0[1] * d1[1];
      if (turn < -0.5) corners.push([lane(p, d0, 0.28), 0.26], [flat([p[0] - d1[1] * LANE + d0[0] * 0.28, p[1] + d1[0] * LANE + d0[1] * 0.28]), 0.26]);
      else if (turn < 0.5) corners.push([flat([p[0] - (d0[1] + d1[1]) * LANE, p[1] + (d0[0] + d1[0]) * LANE]), 0.42]);
    }
  });
  if (corners.length < 2) corners.push([add(corners[0]?.[0] ?? [0, 0, 0], [0.1, 0, 0]), 0]);
  return roundedTrack(corners, 0.06);
}

/** Triangles follow the order of the trip: drawing the first n of them shows the line up to there. */
export function routeRibbon(track: Track, lift = 0): Mesh {
  const m = new Mesh();
  const { points, tangents } = track;
  const across = (k: number, s: number, y: number): V3 => {
    const t = tangents[k] as V3;
    const p = points[k] as V3;
    return [p[0] - t[2] * s, p[1] + y + lift, p[2] + t[0] * s];
  };
  for (let i = 0; i < points.length - 1; i++) {
    const j = i + 1;
    m.quad(across(i, RIBBON, 0), across(j, RIBBON, 0), across(j, -RIBBON, 0), across(i, -RIBBON, 0), C.line, Surface.line);
    for (const s of [1, -1]) {
      const q: [V3, V3, V3, V3] = [across(i, s * RIBBON, -0.045), across(j, s * RIBBON, -0.045), across(j, s * RIBBON, 0), across(i, s * RIBBON, 0)];
      if (s > 0) m.quad(...q, C.line, Surface.line); else m.quad(q[1], q[0], q[3], q[2], C.line, Surface.line);
    }
    // A tie on half of the steps; the empty ones keep every step the same number of vertices.
    const wide = i % 4 < 2 ? RIBBON * 0.6 : 0;
    m.quad(across(i, wide, 0.006), across(j, wide, 0.006), across(j, -wide, 0.006), across(i, -wide, 0.006), C.sleeper);
  }
  return m;
}

/** Where the bus stops: distance along the track of every place visited, in order. */
export function stopsAlong(route: Route, track: Track): Map<JunctionId, number> {
  const stops = new Map<JunctionId, number>();
  let from = 0;
  let next = 1;
  for (const id of route.path) {
    const [x, z] = JUNCTIONS[id] ?? [0, 0];
    let best = from;
    let near = Infinity;
    for (let i = Math.round(from / track.step); i < track.points.length; i++) {
      const p = track.points[i] as V3;
      const d = Math.hypot(p[0] - x, p[2] - z);
      if (d < near - 1e-6) { near = d; best = i * track.step; }
      if (near < 0.6 && d > 1.5) break;
    }
    from = best;
    while (route.order[next] === id && !stops.has(id)) { stops.set(id, best); next++; }
  }
  return stops;
}

/** A pale lid over one street, for the street under the pointer. */
export function streetLid(id: StreetId): Mesh {
  const m = new Mesh();
  const ends = STREETS[id];
  if (!ends) return m;
  const [ax, az] = JUNCTIONS[ends[0]] ?? [0, 0];
  const [bx, bz] = JUNCTIONS[ends[1]] ?? [0, 0];
  const across = az === bz;
  const long = Math.abs(bx - ax) + Math.abs(bz - az) - 1.25;
  m.box((ax + bx) / 2, 0.03, (az + bz) / 2, across ? long : 1.25, 0.032, across ? 1.25 : long, C.lamp, { surface: Surface.window });
  return m;
}

/** The route pinned on the workshop wall. `spot` turns town coordinates into a place on the paper. */
export function mapThread(path: readonly JunctionId[], spot: (x: number, z: number) => V3): Mesh {
  const m = new Mesh();
  for (let i = 1; i < path.length; i++) {
    const a = JUNCTIONS[path[i - 1] as number] ?? [0, 0];
    const b = JUNCTIONS[path[i] as number] ?? [0, 0];
    const [p, q] = [spot(a[0], a[1]), spot(b[0], b[1])];
    m.beam(lerp3(p, q, -0.06), lerp3(p, q, 1.06), 0.03, 0.055, C.line, Surface.line);
  }
  return m;
}
