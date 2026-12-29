import type { Point } from './line.ts';

export interface Box extends Point {
  readonly width: number;
  readonly height: number;
}

/**
 * Finds a path of horizontal and vertical stretches for each connection of a diagram.
 * It is Dijkstra on a sparse grid (a few lanes between the boxes and a few through their centres), where a turn,
 * a crossing and a shared stretch cost extra. Diagrams stay tidy when the content changes, and nobody nudges coordinates.
 */
const TURN = 46;
const CROSSING = 60;
const SHARED = 9;
const CLEARANCE = 13;
const LANE = 20;

interface Wire {
  readonly from: Box;
  readonly to: Box;
}

/** Right, down, left, up: a direction is an index here, and its opposite is two steps away. */
const MOVES: readonly (readonly [number, number])[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];

export function route(wires: readonly Wire[], boxes: readonly Box[], page: { readonly width: number; readonly height: number }): readonly (readonly Point[])[] {
  const xs = lanes(boxes.map((box) => [box.x, box.x + box.width]), page.width);
  const ys = lanes(boxes.map((box) => [box.y, box.y + box.height]), page.height);
  const used: (readonly [Point, Point])[] = [];
  const result = new Map<Wire, readonly Point[]>();
  // Short connections first: they have the fewest ways to go, the long ones find a way around.
  const span = ({ from, to }: Wire): number => Math.abs(from.x - to.x) + Math.abs(from.y - to.y);
  for (const wire of [...wires].sort((a, b) => span(a) - span(b))) {
    const path = search(wire, boxes, xs, ys, used);
    path.slice(1).forEach((point, index) => used.push([path[index] as Point, point]));
    result.set(wire, path);
  }
  return wires.map((wire) => result.get(wire) ?? []);
}

/** Coordinates a line may run along: through the boxes near their centre, and in lanes in every free band between them. */
function lanes(ranges: readonly (readonly [number, number])[], size: number): readonly number[] {
  const found = new Set<number>();
  for (const [start, end] of ranges) for (const shift of [-18, 0, 18]) found.add(Math.round((start + end) / 2 + shift));
  const edges = [...new Set([0, size, ...ranges.flat()])].sort((a, b) => a - b);
  edges.slice(1).forEach((end, index) => {
    const start = edges[index] ?? 0;
    if (ranges.some(([from, to]) => from < end && start < to)) return;
    const count = Math.max(1, Math.floor((end - start - CLEARANCE) / LANE));
    for (let lane = 0; lane < count; lane++) found.add(Math.round((start + end) / 2 + (lane - (count - 1) / 2) * LANE));
  });
  return [...found].sort((a, b) => a - b);
}

function search({ from, to }: Wire, boxes: readonly Box[], xs: readonly number[], ys: readonly number[], used: readonly (readonly [Point, Point])[]): readonly Point[] {
  const point = (state: number): Point => ({ x: xs[Math.floor(state / 4) % xs.length] ?? 0, y: ys[Math.floor(state / 4 / xs.length)] ?? 0 });
  const cost = new Map<number, number>();
  const previous = new Map<number, number>();
  const open = new Set<number>();
  const reach = (state: number, value: number, through?: number): void => {
    if (value >= (cost.get(state) ?? Infinity)) return;
    cost.set(state, value);
    open.add(state);
    if (through !== undefined) previous.set(state, through);
  };

  xs.forEach((x, column) => ys.forEach((y, row) => {
    if (!inside({ x, y }, from, 0)) return;
    // Leaving away from the middle of a side is allowed, and slightly worse than leaving from it.
    const offCentre = Math.min(Math.abs(x - from.x - from.width / 2), Math.abs(y - from.y - from.height / 2));
    if (Math.abs(x - from.x - from.width / 2) <= 18 && Math.abs(y - from.y - from.height / 2) <= 18) for (const direction of [0, 1, 2, 3]) reach((row * xs.length + column) * 4 + direction, offCentre);
  }));

  while (open.size) {
    let current = -1;
    for (const state of open) if (current < 0 || (cost.get(state) ?? 0) < (cost.get(current) ?? 0)) current = state;
    open.delete(current);
    const here = point(current);
    if (inside(here, to, 0)) return trace(current, previous, point, from, to);
    const cell = Math.floor(current / 4);
    const [column, row] = [cell % xs.length, Math.floor(cell / xs.length)];
    MOVES.forEach(([dx, dy], direction) => {
      if (((current % 4) + 2) % 4 === direction) return;
      const [nextColumn, nextRow] = [column + dx, row + dy];
      if (nextColumn < 0 || nextRow < 0 || nextColumn >= xs.length || nextRow >= ys.length) return;
      const next = (nextRow * xs.length + nextColumn) * 4 + direction;
      const there = point(next);
      const turned = direction !== current % 4;
      if (turned && inside(here, from, 0)) return;
      if (boxes.some((box) => box !== from && box !== to && crosses(here, there, box))) return;
      const walked = Math.abs(there.x - here.x) + Math.abs(there.y - here.y);
      reach(next, (cost.get(current) ?? 0) + walked + (turned ? TURN : 0) + busy(here, there, used, from, to), current);
    });
  }
  return [];
}

const inside = (point: Point, box: Box, margin: number): boolean => point.x > box.x - margin && point.x < box.x + box.width + margin && point.y > box.y - margin && point.y < box.y + box.height + margin;

const crosses = (a: Point, b: Point, box: Box): boolean =>
  Math.min(a.x, b.x) < box.x + box.width + CLEARANCE && Math.max(a.x, b.x) > box.x - CLEARANCE && Math.min(a.y, b.y) < box.y + box.height + CLEARANCE && Math.max(a.y, b.y) > box.y - CLEARANCE;

/** What it costs to cross or to run along the lines already drawn. Under the two boxes it costs nothing: nobody sees it. */
function busy(a: Point, b: Point, used: readonly (readonly [Point, Point])[], from: Box, to: Box): number {
  if ((inside(a, from, 0) && inside(b, from, 0)) || (inside(a, to, 0) && inside(b, to, 0))) return 0;
  let extra = 0;
  const horizontal = a.y === b.y;
  for (const [p, q] of used) {
    const parallel = horizontal === (p.y === q.y);
    const along = horizontal ? Math.min(Math.max(a.x, b.x), Math.max(p.x, q.x)) - Math.max(Math.min(a.x, b.x), Math.min(p.x, q.x)) : Math.min(Math.max(a.y, b.y), Math.max(p.y, q.y)) - Math.max(Math.min(a.y, b.y), Math.min(p.y, q.y));
    if (parallel) {
      const apart = horizontal ? Math.abs(a.y - p.y) : Math.abs(a.x - p.x);
      if (apart < 15 && along > 0) extra += along * SHARED;
    } else {
      const meets = horizontal
        ? between(p.x, a.x, b.x) && between(a.y, p.y, q.y)
        : between(p.y, a.y, b.y) && between(a.x, p.x, q.x);
      if (meets) extra += CROSSING;
    }
  }
  return extra;
}

const between = (value: number, a: number, b: number): boolean => value >= Math.min(a, b) && value <= Math.max(a, b);

/** Walks back from the goal, drops the points that are not corners, and cuts the ends at the walls of the two boxes. */
function trace(goal: number, previous: ReadonlyMap<number, number>, point: (state: number) => Point, from: Box, to: Box): readonly Point[] {
  const points: Point[] = [];
  for (let state: number | undefined = goal; state !== undefined; state = previous.get(state)) points.unshift(point(state));
  const start = points.findLastIndex((candidate) => inside(candidate, from, 0));
  const path = points.slice(start);
  const [first, second] = path;
  const last = path.at(-1);
  const beforeLast = path.at(-2);
  if (!first || !second || !last || !beforeLast) return path;
  path[0] = wall(first, second, from);
  path[path.length - 1] = wall(last, beforeLast, to);
  return path.filter((corner, index) => {
    const [a, b] = [path[index - 1], path[index + 1]];
    return !a || !b || !((a.x === corner.x && corner.x === b.x) || (a.y === corner.y && corner.y === b.y));
  });
}

/** Where the stretch from inside a box to outside goes through its wall. */
function wall(within: Point, outside: Point, box: Box): Point {
  if (outside.x === within.x) return { x: within.x, y: outside.y > within.y ? box.y + box.height : box.y };
  return { x: outside.x > within.x ? box.x + box.width : box.x, y: within.y };
}
