import { blob, round, type Point } from './line.ts';

/**
 * The drawing of the school transport case is computed, not sketched: a street mesh with a river and one bridge,
 * the shortest walk from the school to every corner, and the outline of what is really reachable within the limit.
 */
const COLUMNS = 12;
const ROWS = 10;
const STEP = 54;
export const LIMIT = 226;

export interface WalkingArea {
  readonly school: Point;
  readonly river: string;
  /** Streets that can be walked within the limit, and the ones that cannot, as SVG paths. */
  readonly near: string;
  readonly far: string;
  readonly outline: string;
  readonly homes: readonly (Point & { readonly inside: boolean })[];
}

interface Street {
  readonly a: number;
  readonly b: number;
  readonly length: number;
}

/** mulberry32: small, seeded, the same drawing on every build. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** The river bank: which side a point is on. It crosses the town from the top right to the bottom. */
const riverX = (y: number): number => 408 - 0.16 * y + 26 * Math.sin(y / 88);

export function walkingArea(): WalkingArea {
  const chance = random(11);
  const corners: Point[] = [];
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) corners.push({ x: 18 + column * STEP + (chance() - 0.5) * 20, y: 18 + row * STEP + (chance() - 0.5) * 20 });
  }
  const corner = (index: number): Point => corners[index] ?? { x: 0, y: 0 };
  const bridge = 4 * COLUMNS;
  const streets: Street[] = [];
  const join = (a: number, b: number): void => {
    const [from, to] = [corner(a), corner(b)];
    const crosses = from.x < riverX(from.y) !== to.x < riverX(to.y);
    const isBridge = a >= bridge && a < bridge + COLUMNS && b === a + 1;
    if (crosses ? isBridge : chance() > 0.14) streets.push({ a, b, length: Math.hypot(to.x - from.x, to.y - from.y) });
  };
  for (let index = 0; index < corners.length; index++) {
    if (index % COLUMNS < COLUMNS - 1) join(index, index + 1);
    if (index + COLUMNS < corners.length) join(index, index + COLUMNS);
  }

  const start = 4 * COLUMNS + 5;
  const walk = shortestWalks(corners.length, streets, start);
  const school = corner(start);
  const parts = { near: '', far: '' };
  const reached: Point[] = [];
  for (const { a, b, length } of streets) {
    const [from, to] = (walk[a] ?? 0) <= (walk[b] ?? 0) ? [a, b] : [b, a];
    const [p, q] = [corner(from), corner(to)];
    const share = Math.max(0, Math.min(1, (LIMIT - (walk[from] ?? Infinity)) / length));
    const cut = { x: p.x + (q.x - p.x) * share, y: p.y + (q.y - p.y) * share };
    if (share > 0) {
      parts.near += `M${round(p.x)} ${round(p.y)}L${round(cut.x)} ${round(cut.y)}`;
      reached.push(cut);
    }
    if (share < 1) parts.far += `M${round(cut.x)} ${round(cut.y)}L${round(q.x)} ${round(q.y)}`;
  }

  const river = Array.from({ length: 24 }, (_, index) => ({ x: riverX(index * 24 - 12), y: index * 24 - 12 }));
  return {
    school,
    river: `M${river.map((point) => `${round(point.x)} ${round(point.y)}`).join('L')}`,
    near: parts.near,
    far: parts.far,
    outline: blob(farthestPerSector(school, reached)),
    homes: homes(corners, streets, walk, school),
  };
}

function shortestWalks(count: number, streets: readonly Street[], start: number): readonly number[] {
  const walk = new Array<number>(count).fill(Infinity);
  walk[start] = 0;
  // Bellman-Ford: a hundred corners, once per build. Nothing faster is worth reading.
  for (let changed = true; changed; ) {
    changed = false;
    for (const { a, b, length } of streets) {
      for (const [from, to] of [[a, b], [b, a]] as const) {
        const through = (walk[from] ?? Infinity) + length;
        if (through < (walk[to] ?? Infinity) - 1e-9) {
          walk[to] = through;
          changed = true;
        }
      }
    }
  }
  return walk;
}

/** Looks from the school in every direction and keeps the farthest point that can be reached. */
function farthestPerSector(school: Point, reached: readonly Point[]): readonly Point[] {
  const SECTORS = 30;
  const best = new Map<number, { point: Point; distance: number }>();
  for (const point of reached) {
    const distance = Math.hypot(point.x - school.x, point.y - school.y);
    if (distance < 40) continue;
    const sector = Math.floor(((Math.atan2(point.y - school.y, point.x - school.x) + Math.PI) / (2 * Math.PI)) * SECTORS) % SECTORS;
    if (distance > (best.get(sector)?.distance ?? 0)) best.set(sector, { point, distance });
  }
  return [...best].sort(([a], [b]) => a - b).map(([, { point }]) => {
    const distance = Math.hypot(point.x - school.x, point.y - school.y);
    const grow = 1 + 9 / distance;
    return { x: school.x + (point.x - school.x) * grow, y: school.y + (point.y - school.y) * grow };
  });
}

/** Homes stand beside a street, inside the radius: that is where the circle and the real walk disagree. */
function homes(corners: readonly Point[], streets: readonly Street[], walk: readonly number[], school: Point): WalkingArea['homes'] {
  return streets.flatMap(({ a, b, length }, index) => {
    const [from, to] = [corners[a], corners[b]];
    if (!from || !to || index % 3 !== 0) return [];
    const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
    const straight = Math.hypot(middle.x - school.x, middle.y - school.y);
    if (straight > LIMIT - 8 || straight < 40) return [];
    const onFoot = Math.min(walk[a] ?? Infinity, walk[b] ?? Infinity) + length / 2;
    return [{ x: round(middle.x), y: round(middle.y), inside: onFoot <= LIMIT }];
  });
}
