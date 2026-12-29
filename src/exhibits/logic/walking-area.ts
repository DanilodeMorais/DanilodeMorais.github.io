/**
 * How far can a child really walk?  A made-up town, in metres, y growing southwards.
 * Streets are a graph; a river and a highway cut it, with one crossing each.
 */

export interface Point {
  readonly x: number;
  readonly y: number;
}

export type StreetKind = 'street' | 'avenue' | 'bridge' | 'overpass';

export interface Street {
  readonly a: number;
  readonly b: number;
  readonly length: number;
  readonly kind: StreetKind;
}

export interface Town {
  readonly width: number;
  readonly height: number;
  readonly junctions: readonly Point[];
  readonly streets: readonly Street[];
  /** Index of the junction in front of the school. */
  readonly school: number;
  readonly river: readonly Point[];
  readonly highway: readonly Point[];
  readonly homes: readonly Point[];
}

export const RIVER_HALF_WIDTH = 62;
export const HIGHWAY_HALF_WIDTH = 38;
const WIDTH = 4800;
const HEIGHT = 4200;
const BLOCK = 236;

/* ---------- plane geometry ---------- */

export const distance = (p: Point, q: Point): number => Math.hypot(p.x - q.x, p.y - q.y);
const between = (p: Point, q: Point, t: number): Point => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });

function closestOn(p: Point, a: Point, b: Point): { readonly at: Point; readonly t: number; readonly distance: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  const at = between(a, b, t);
  return { at, t, distance: distance(p, at) };
}

function closestOnLine(p: Point, line: readonly Point[]): { readonly at: Point; readonly distance: number } {
  let best = { at: p, distance: Infinity };
  for (let i = 1; i < line.length; i += 1) {
    const found = closestOn(p, line[i - 1]!, line[i]!);
    if (found.distance < best.distance) best = found;
  }
  return best;
}

const side = (a: Point, b: Point, p: Point): number => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
function crosses(a: Point, b: Point, line: readonly Point[]): boolean {
  for (let i = 1; i < line.length; i += 1) {
    const c = line[i - 1]!;
    const d = line[i]!;
    if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
  }
  return false;
}

/** Ray casting: is the point inside the closed ring? */
export function inside(p: Point, ring: readonly Point[]): boolean {
  let result = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) result = !result;
  }
  return result;
}

/* ---------- the town ---------- */

/** Small deterministic generator (mulberry32): the same town on every visit. */
function generator(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function curve(length: number, at: (t: number) => Point): readonly Point[] {
  return Array.from({ length }, (_, i) => at(i / (length - 1)));
}

export function buildTown(): Town {
  const random = generator(715);
  const river = curve(40, (t) => ({ x: 3420 - 620 * Math.sin(t * Math.PI * 0.96) + 130 * Math.sin(t * 9.5) + 260 * t * t, y: -60 + t * (HEIGHT + 120) }));
  const highway = curve(24, (t) => ({ x: -60 + t * (WIDTH + 120), y: 3030 + 150 * Math.sin(t * 3.4 + 0.3) - 260 * t }));
  const wetOrPaved = (p: Point): boolean => closestOnLine(p, river).distance < RIVER_HALF_WIDTH + 34 || closestOnLine(p, highway).distance < HIGHWAY_HALF_WIDTH + 34;
  const east = (p: Point): boolean => p.x > closestOnLine(p, river).at.x;
  const south = (p: Point): boolean => p.y > closestOnLine(p, highway).at.y;

  // A street grid that grew by hand: slightly turned, slightly bent.
  const columns = Math.ceil(WIDTH / BLOCK) + 2;
  const rows = Math.ceil(HEIGHT / BLOCK) + 2;
  const ids = new Map<string, number>();
  const junctions: Point[] = [];
  for (let row = -1; row < rows; row += 1) {
    for (let column = -1; column < columns; column += 1) {
      const gx = column * BLOCK;
      const gy = row * BLOCK;
      const p = {
        x: gx + gy * 0.07 - 150 + 70 * Math.sin(gy / 640) + (random() - 0.5) * 46,
        y: gy - gx * 0.06 + 90 + 60 * Math.sin(gx / 720 + 1) + (random() - 0.5) * 46,
      };
      const margin = 50;
      if (p.x < margin || p.y < margin || p.x > WIDTH - margin || p.y > HEIGHT - margin) continue;
      // Beyond both barriers there are only fields.
      if (wetOrPaved(p) || (east(p) && south(p))) continue;
      ids.set(`${column},${row}`, junctions.length);
      junctions.push(p);
    }
  }

  const streets: Street[] = [];
  const connect = (a: number | undefined, b: number | undefined, kind: StreetKind): void => {
    if (a === undefined || b === undefined) return;
    const p = junctions[a]!;
    const q = junctions[b]!;
    if ((kind === 'street' || kind === 'avenue') && (crosses(p, q, river) || crosses(p, q, highway))) return;
    streets.push({ a, b, length: distance(p, q), kind });
  };
  for (let row = -1; row < rows; row += 1) {
    for (let column = -1; column < columns; column += 1) {
      const here = ids.get(`${column},${row}`);
      const acrossIsAvenue = row === 9 || row === 4 || row === 15;
      const downIsAvenue = column === 8 || column === 3 || column === 16;
      // Some blocks are double: a street is missing.
      if (acrossIsAvenue || random() > 0.2) connect(here, ids.get(`${column + 1},${row}`), acrossIsAvenue ? 'avenue' : 'street');
      if (downIsAvenue || random() > 0.2) connect(here, ids.get(`${column},${row + 1}`), downIsAvenue ? 'avenue' : 'street');
      if (column - row === -1 && column < 8 && column > 1) connect(here, ids.get(`${column + 1},${row + 1}`), 'avenue');
    }
  }

  /** The single way over a barrier: the closest pair of junctions on both banks near a chosen place. */
  const crossing = (line: readonly Point[], near: Point, kind: 'bridge' | 'overpass'): void => {
    let best: readonly [number, number, number] | null = null;
    junctions.forEach((p, a) => {
      if (distance(p, near) > 420) return;
      junctions.forEach((q, b) => {
        if (b <= a || distance(q, near) > 420 || !crosses(p, q, line)) return;
        const score = distance(p, q) + 0.8 * distance(between(p, q, 0.5), near);
        if (!best || score < best[2]) best = [a, b, score];
      });
    });
    const [a, b] = best ?? [undefined, undefined];
    connect(a, b, kind);
  };
  crossing(river, closestOnLine({ x: 2800, y: 1900 }, river).at, 'bridge');
  crossing(highway, closestOnLine({ x: 1080, y: 3150 }, highway).at, 'overpass');

  const wanted = { x: 2010, y: 2180 };
  const school = junctions.reduce((best, p, i) => (distance(p, wanted) < distance(junctions[best]!, wanted) ? i : best), 0);

  const homes: Point[] = [];
  const town: Town = { width: WIDTH, height: HEIGHT, junctions, streets, school, river, highway, homes };
  const reachable = shortestWalks(town, true).metres;
  for (let tries = 0; tries < 4000 && homes.length < 120; tries += 1) {
    const street = streets[Math.floor(random() * streets.length)]!;
    const a = junctions[street.a]!;
    const b = junctions[street.b]!;
    if (street.kind === 'bridge' || street.kind === 'overpass' || reachable[street.a] === Infinity) continue;
    const on = between(a, b, 0.25 + random() * 0.5);
    const which = random() > 0.5 ? 1 : -1;
    const home = { x: on.x + (which * 62 * (b.y - a.y)) / street.length, y: on.y - (which * 62 * (b.x - a.x)) / street.length };
    if (home.x < 90 || home.y < 90 || home.x > WIDTH - 90 || home.y > HEIGHT - 90 || wetOrPaved(home)) continue;
    if (distance(home, junctions[school]!) < 260 || homes.some((other) => distance(other, home) < 205)) continue;
    homes.push(home);
  }
  return town;
}

/* ---------- walking ---------- */

export interface Walks {
  /** Metres from the school to every junction; Infinity when there is no way on foot. */
  readonly metres: readonly number[];
  readonly previous: readonly number[];
}

/** Dijkstra from the school. A closed bridge is simply not a street. */
export function shortestWalks(town: Town, bridgeOpen: boolean): Walks {
  const neighbours: { readonly to: number; readonly length: number }[][] = town.junctions.map(() => []);
  for (const { a, b, length, kind } of town.streets) {
    if (kind === 'bridge' && !bridgeOpen) continue;
    neighbours[a]!.push({ to: b, length });
    neighbours[b]!.push({ to: a, length });
  }
  const metres = town.junctions.map(() => Infinity);
  const previous = town.junctions.map(() => -1);
  const open = new Set([town.school]);
  metres[town.school] = 0;
  while (open.size > 0) {
    let here = -1;
    for (const candidate of open) if (here < 0 || metres[candidate]! < metres[here]!) here = candidate;
    open.delete(here);
    for (const { to, length } of neighbours[here]!) {
      const total = metres[here]! + length;
      if (total < metres[to]!) {
        metres[to] = total;
        previous[to] = here;
        open.add(to);
      }
    }
  }
  return { metres, previous };
}

/** A stretch of street walked within the limit, from the end nearer to the school. */
export interface Stretch {
  readonly from: Point;
  readonly to: Point;
}

/** Every path that leaves the school, cut at exactly `limit` metres. */
export function reach(town: Town, walks: Walks, limit: number, bridgeOpen = true): readonly Stretch[] {
  const stretches: Stretch[] = [];
  for (const { a, b, length, kind } of town.streets) {
    if (kind === 'bridge' && !bridgeOpen) continue;
    const p = town.junctions[a]!;
    const q = town.junctions[b]!;
    const fromA = Math.max(0, Math.min(length, limit - walks.metres[a]!));
    const fromB = Math.max(0, Math.min(length, limit - walks.metres[b]!));
    if (fromA + fromB >= length) {
      stretches.push(fromA >= fromB ? { from: p, to: q } : { from: q, to: p });
      continue;
    }
    if (fromA > 0) stretches.push({ from: p, to: between(p, q, fromA / length) });
    if (fromB > 0) stretches.push({ from: q, to: between(q, p, fromB / length) });
  }
  return stretches;
}

export const SECTOR_DEGREES = 5;

/** The farthest walked point in each 5-degree sector around the school, in order: the stored polygon. */
export function walkingArea(centre: Point, stretches: readonly Stretch[]): readonly Point[] {
  const sectors = 360 / SECTOR_DEGREES;
  const farthest: ({ readonly at: Point; readonly away: number; readonly bearing: number } | undefined)[] = new Array(sectors).fill(undefined);
  for (const { from, to } of stretches) {
    const steps = Math.max(1, Math.ceil(distance(from, to) / 12));
    for (let i = 0; i <= steps; i += 1) {
      const at = between(from, to, i / steps);
      const away = distance(centre, at);
      if (away < 1) continue;
      const bearing = (Math.atan2(at.y - centre.y, at.x - centre.x) * 180) / Math.PI + 180;
      const sector = Math.min(sectors - 1, Math.floor(bearing / SECTOR_DEGREES));
      if (away > (farthest[sector]?.away ?? 0)) farthest[sector] = { at, away, bearing };
    }
  }
  return farthest.filter((entry) => entry !== undefined).sort((p, q) => p.bearing - q.bearing).map(({ at }) => at);
}

export interface Journey {
  readonly straight: number;
  /** null when there is no way on foot. */
  readonly walking: number | null;
  /** From the school to the door. Empty when there is no way. */
  readonly path: readonly Point[];
}

/** From the door to the nearest street that can be reached without swimming, then along the streets. */
export function journey(town: Town, walks: Walks, home: Point): Journey {
  const straight = distance(town.junctions[town.school]!, home);
  let nearest: { readonly street: Street; readonly at: Point; readonly t: number; readonly distance: number } | null = null;
  for (const street of town.streets) {
    if (street.kind === 'bridge' || street.kind === 'overpass') continue;
    const a = town.junctions[street.a]!;
    const b = town.junctions[street.b]!;
    const found = closestOn(home, a, b);
    if (found.distance >= (nearest?.distance ?? Infinity)) continue;
    if (crosses(home, found.at, town.river) || crosses(home, found.at, town.highway)) continue;
    nearest = { street, ...found };
  }
  if (!nearest) return { straight, walking: null, path: [] };
  const { street, at, t } = nearest;
  const viaA = walks.metres[street.a]! + t * street.length;
  const viaB = walks.metres[street.b]! + (1 - t) * street.length;
  const walking = Math.min(viaA, viaB) + nearest.distance;
  if (walking === Infinity) return { straight, walking: null, path: [] };
  const path: Point[] = [home, at];
  for (let i = viaA <= viaB ? street.a : street.b; i >= 0; i = walks.previous[i]!) path.push(town.junctions[i]!);
  return { straight, walking, path: path.reverse() };
}

/** Transport is for whoever has to walk `limit` metres or more, or cannot walk there at all. */
export const entitled = (walking: number | null, limit: number): boolean => walking === null || walking >= limit;

export interface Verdict {
  readonly home: Point;
  readonly entitled: boolean;
  /** What the plain circle would answer. */
  readonly circle: boolean;
  /** What the stored polygon answers. */
  readonly area: boolean;
}

export type Agreement = 'all' | 'circleWrong' | 'outlineWrong' | 'bothWrong';

/** Which of the two shortcuts gives this home a different answer from the walk along the streets. */
export function agreement({ entitled: truth, circle, area }: Omit<Verdict, 'home'>): Agreement {
  if (circle === truth) return area === truth ? 'all' : 'outlineWrong';
  return area === truth ? 'circleWrong' : 'bothWrong';
}

export interface Measured {
  readonly home: Point;
  readonly straight: number;
  readonly walking: number | null;
}

/** Distances of every home. They change with the bridge, not with the limit. */
export function measure(town: Town, walks: Walks): readonly Measured[] {
  return town.homes.map((home) => {
    const { straight, walking } = journey(town, walks, home);
    return { home, straight, walking };
  });
}

export function judge(homes: readonly Measured[], area: readonly Point[], limit: number): readonly Verdict[] {
  return homes.map(({ home, straight, walking }) => ({ home, entitled: entitled(walking, limit), circle: straight >= limit, area: !inside(home, area) }));
}

/** Keeps a dragged home on dry land: out of the river, off the highway, inside the map. */
export function settle(town: Town, wish: Point, from?: Point): Point {
  let p = { x: Math.max(80, Math.min(town.width - 80, wish.x)), y: Math.max(80, Math.min(town.height - 80, wish.y)) };
  for (const [line, half] of [[town.river, RIVER_HALF_WIDTH + 40], [town.highway, HIGHWAY_HALF_WIDTH + 40]] as const) {
    const { at, distance: away } = closestOnLine(p, line);
    if (away >= half) continue;
    // Coming from one bank by keyboard, a step into the water lands on the other bank.
    const crossingOver = from !== undefined && distance(from, wish) > 1;
    const towards = crossingOver ? { x: wish.x - from.x, y: wish.y - from.y } : { x: p.x - at.x, y: p.y - at.y };
    const size = Math.hypot(towards.x, towards.y) || 1;
    let push = half - away;
    let candidate = p;
    for (; push < half * 6; push += 10) {
      candidate = { x: p.x + (towards.x / size) * push, y: p.y + (towards.y / size) * push };
      if (closestOnLine(candidate, line).distance >= half) break;
    }
    p = candidate;
  }
  return { x: Math.max(80, Math.min(town.width - 80, p.x)), y: Math.max(80, Math.min(town.height - 80, p.y)) };
}
