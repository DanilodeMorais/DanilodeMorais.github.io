/**
 * The town and the school run, with nothing about drawing.
 *
 * The bus leaves the depot, passes by every stop and ends at the school. With at most six houses the exact answer
 * is affordable: measure the shortest way between every pair of places, then compare every visiting order.
 */
import type { JunctionId, Route, StreetId } from '../contracts.ts';

export const COLUMNS = 6;
export const ROWS = 5;
/** Distance between neighbouring junctions, in world units. */
export const SPACING = 5;

/** The river runs between this row and the next one; only the bridges cross it. */
const RIVER_ROW = 2;
const BRIDGE_COLUMNS: readonly number[] = [1, 4];

const at = (column: number, row: number): JunctionId => row * COLUMNS + column;
const rowOf = (junction: JunctionId): number => Math.floor(junction / COLUMNS);
const zOfRow = (row: number): number => (row - (ROWS - 1) / 2) * SPACING;

/** World position [x, z] of every junction. */
export const JUNCTIONS: readonly (readonly [x: number, z: number])[] = Array.from(
  { length: COLUMNS * ROWS },
  (_, id) => [((id % COLUMNS) - (COLUMNS - 1) / 2) * SPACING, zOfRow(Math.floor(id / COLUMNS))] as const,
);

/** Both ends of every street, the lower junction first. The index in this list is the StreetId. */
export const STREETS: readonly (readonly [JunctionId, JunctionId])[] = layStreets();

function layStreets(): (readonly [JunctionId, JunctionId])[] {
  const streets: (readonly [JunctionId, JunctionId])[] = [];
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      if (column < COLUMNS - 1) streets.push([at(column, row), at(column + 1, row)]);
      const crossesRiver = row === RIVER_ROW;
      if (row < ROWS - 1 && (!crossesRiver || BRIDGE_COLUMNS.includes(column))) streets.push([at(column, row), at(column, row + 1)]);
    }
  }
  return streets;
}

export const DEPOT: JunctionId = at(0, 4);
export const SCHOOL: JunctionId = at(5, 0);
/** The junctions where a child may be waiting. */
export const HOUSES: readonly JunctionId[] = [at(1, 3), at(3, 4), at(5, 3), at(3, 2), at(0, 1), at(2, 0)];
/**
 * The trip the site starts with, and the one its first sentence is about: one child stays at home and the bus arrives at 7:15.
 * With this list, always driving to the closest stop takes longer than the best order, so the lab shows its point at once.
 */
export const TODAY: readonly JunctionId[] = HOUSES.filter((_, house) => house !== 1);
/** Minutes after midnight: the bus leaves the depot at 6:53. */
export const DEPARTURE = 6 * 60 + 53;
export const clock = (minutes: number): string => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
/** Centre line of the river. */
export const RIVER_Z = zOfRow(RIVER_ROW + 0.5);

export function isBridge(street: StreetId): boolean {
  const ends = STREETS[street];
  return ends !== undefined && rowOf(ends[0]) === RIVER_ROW && rowOf(ends[1]) === RIVER_ROW + 1;
}

/** The street that joins two neighbouring junctions, or null. */
export function streetBetween(a: JunctionId, b: JunctionId): StreetId | null {
  const street = STREETS.findIndex(([p, q]) => (p === a && q === b) || (p === b && q === a));
  return street < 0 ? null : street;
}

/* ---------- what people would call a street ---------- */

/** Something a street passes by. A house is its index in HOUSES. */
export type Landmark = { readonly place: 'house'; readonly house: number } | { readonly place: 'school' | 'depot' };

/** What is needed to name a street in any language. Houses are indexes in HOUSES; numbers count from 1, from the west. */
export type StreetDescription =
  | { readonly kind: 'row'; readonly house: number; readonly block: number; readonly blocks: number; readonly near: Landmark | null }
  | { readonly kind: 'cross'; readonly number: number; readonly from: number; readonly to: number }
  | { readonly kind: 'bridge'; readonly side: 'west' | 'east' };

/** Every row has somebody living on it, and carries the name of its first house. */
const ROW_NAMESAKES: readonly number[] = Array.from({ length: ROWS }, (_, row) => HOUSES.findIndex((house) => rowOf(house) === row));

function landmarkAt(junction: JunctionId): Landmark | null {
  if (junction === SCHOOL) return { place: 'school' };
  if (junction === DEPOT) return { place: 'depot' };
  const house = HOUSES.indexOf(junction);
  return house < 0 ? null : { place: 'house', house };
}

/** Rows run from west to east, cross streets join two rows, and the two that cross the river are bridges. */
export function describeStreet(street: StreetId): StreetDescription {
  const ends = STREETS[street];
  if (!ends) throw new RangeError(`There is no street ${street}`);
  const [from, to] = ends;
  const number = (from % COLUMNS) + 1;
  if (isBridge(street)) return { kind: 'bridge', side: number <= COLUMNS / 2 ? 'west' : 'east' };
  const namesake = (junction: JunctionId): number => ROW_NAMESAKES[rowOf(junction)] ?? -1;
  if (rowOf(from) !== rowOf(to)) return { kind: 'cross', number, from: namesake(from), to: namesake(to) };
  return { kind: 'row', house: namesake(from), block: number, blocks: COLUMNS - 1, near: landmarkAt(from) ?? landmarkAt(to) };
}

/* ---------- shortest paths ---------- */

/** Costs are whole numbers, so equal trips compare as equal. A bridge weighs a hair more: it only decides ties. */
const BLOCK_COST = 1000;
const BRIDGE_EXTRA = 1;

const KM_PER_BLOCK = 0.4;
const MINUTES_PER_BLOCK = 0.9;
const MINUTES_PER_STOP = 1;

const NO_CLOSURES: ReadonlySet<StreetId> = new Set();

interface Neighbour { readonly to: JunctionId; readonly street: StreetId; readonly cost: number }

const NEIGHBOURS: readonly (readonly Neighbour[])[] = JUNCTIONS.map((_, from) =>
  STREETS.flatMap(([a, b], street) => {
    if (a !== from && b !== from) return [];
    return [{ to: a === from ? b : a, street, cost: BLOCK_COST + (isBridge(street) ? BRIDGE_EXTRA : 0) }];
  }),
);

interface ShortestPaths { readonly cost: readonly number[]; readonly previous: readonly JunctionId[] }

/** Dijkstra from one junction to all the others. Thirty junctions: a plain scan beats a heap. */
function shortestPaths(from: JunctionId, closed: ReadonlySet<StreetId>): ShortestPaths {
  const cost = JUNCTIONS.map(() => Infinity);
  const previous = JUNCTIONS.map(() => -1);
  const open = new Set(JUNCTIONS.keys());
  cost[from] = 0;
  for (;;) {
    let nearest = -1;
    let nearestCost = Infinity;
    for (const junction of open) {
      const c = cost[junction] ?? Infinity;
      if (c < nearestCost) { nearest = junction; nearestCost = c; }
    }
    if (nearest < 0) return { cost, previous };
    open.delete(nearest);
    for (const next of NEIGHBOURS[nearest] ?? []) {
      if (closed.has(next.street)) continue;
      const through = nearestCost + next.cost;
      if (through < (cost[next.to] ?? Infinity)) { cost[next.to] = through; previous[next.to] = nearest; }
    }
  }
}

/* ---------- the trip ---------- */

/** Above this the number of orders explodes (10! is 3.6 million) and comparing them all stops being the right tool. */
export const MAX_STOPS = 9;

/** Same stops, same answer: the order in which the visitor switched them on must not change a tie. */
function normaliseStops(stops: Iterable<JunctionId>): JunctionId[] {
  const rank = (stop: JunctionId): number => { const house = HOUSES.indexOf(stop); return house < 0 ? HOUSES.length + stop : house; };
  const unique = [...new Set(stops)].filter((stop) => stop !== DEPOT && stop !== SCHOOL);
  for (const stop of unique) if (JUNCTIONS[stop] === undefined) throw new RangeError(`There is no junction ${stop}`);
  return unique.sort((a, b) => rank(a) - rank(b));
}

/** Shortest paths from every place of the trip, indexed like `places`. */
interface Survey { readonly places: readonly JunctionId[]; readonly from: readonly ShortestPaths[] }

function survey(places: readonly JunctionId[], closed: ReadonlySet<StreetId>): Survey {
  return { places, from: places.map((place) => shortestPaths(place, closed)) };
}

const costBetween = ({ places, from }: Survey, a: number, b: number): number => from[a]?.cost[places[b] ?? -1] ?? Infinity;

/** Turns a visiting order (indexes into the survey) into the trip street by street. */
function drive({ places, from }: Survey, order: readonly number[], compared: number): Route {
  const start = places[order[0] ?? 0] ?? DEPOT;
  const path: JunctionId[] = [start];
  for (let leg = 1; leg < order.length; leg++) {
    const origin = order[leg - 1] ?? 0;
    const previous = from[origin]?.previous ?? [];
    const steps: JunctionId[] = [];
    for (let junction = places[order[leg] ?? 0] ?? -1; junction >= 0 && junction !== places[origin]; junction = previous[junction] ?? -1) steps.push(junction);
    path.push(...steps.reverse());
  }
  const blocks = path.length - 1;
  const stops = order.length - 2;
  return {
    path,
    order: order.map((index) => places[index] ?? DEPOT),
    km: Math.round(blocks * KM_PER_BLOCK * 10) / 10,
    minutes: Math.round(blocks * MINUTES_PER_BLOCK + stops * MINUTES_PER_STOP),
    compared,
  };
}

/**
 * The best trip: every visiting order is compared, with no pruning, so `compared` is the real number (6 stops: 720).
 * Returns null when a stop or the school cannot be reached.
 */
export function findRoute(stops: Iterable<JunctionId>, closed: ReadonlySet<StreetId> = NO_CLOSURES): Route | null {
  const visits = normaliseStops(stops);
  if (visits.length > MAX_STOPS) throw new RangeError(`At most ${MAX_STOPS} stops, got ${visits.length}`);
  const places = survey([DEPOT, ...visits, SCHOOL], closed);
  const school = visits.length + 1;
  const legs = places.places.map((_, a) => places.places.map((__, b) => costBetween(places, a, b)));

  const order = [0];
  const visited = new Set<number>();
  let best: number[] | null = null;
  let bestCost = Infinity;
  let compared = 0;
  const extend = (last: number, cost: number): void => {
    if (visited.size === visits.length) {
      compared++;
      const total = cost + (legs[last]?.[school] ?? Infinity);
      if (total < bestCost) { bestCost = total; best = [...order, school]; }
      return;
    }
    for (let next = 1; next < school; next++) {
      if (visited.has(next)) continue;
      visited.add(next);
      order.push(next);
      extend(next, cost + (legs[last]?.[next] ?? Infinity));
      order.pop();
      visited.delete(next);
    }
  };
  extend(0, 0);
  return best === null ? null : drive(places, best, compared);
}

/** What most people would do by hand: always go to the closest stop left. One order, no comparison. */
export function nearestFirstRoute(stops: Iterable<JunctionId>, closed: ReadonlySet<StreetId> = NO_CLOSURES): Route | null {
  const visits = normaliseStops(stops);
  const places = survey([DEPOT, ...visits, SCHOOL], closed);
  const school = visits.length + 1;
  const left = new Set(visits.map((_, index) => index + 1));
  const order = [0];
  let last = 0;
  while (left.size > 0) {
    let nearest = -1;
    let nearestCost = Infinity;
    for (const candidate of left) {
      const cost = costBetween(places, last, candidate);
      if (cost < nearestCost) { nearest = candidate; nearestCost = cost; }
    }
    if (nearest < 0) return null;
    left.delete(nearest);
    order.push(nearest);
    last = nearest;
  }
  if (costBetween(places, last, school) === Infinity) return null;
  order.push(school);
  return drive(places, order, 1);
}

/** The streets of a trip in driving order. A street driven twice appears twice. */
export function streetsOf(route: Route): StreetId[] {
  const streets: StreetId[] = [];
  for (let i = 1; i < route.path.length; i++) {
    const street = streetBetween(route.path[i - 1] ?? -1, route.path[i] ?? -1);
    if (street !== null) streets.push(street);
  }
  return streets;
}

/** Whether every house, on today's list or not, and the school can still be reached. */
export function everyHouseReachable(closed: ReadonlySet<StreetId>): boolean {
  const { cost } = shortestPaths(DEPOT, closed);
  return [...HOUSES, SCHOOL].every((place) => cost[place] !== Infinity);
}

/** The bus has just left: closing a street under its wheels shows nothing, so the first two are left alone. */
const STREETS_LEFT_ALONE = 2;

/**
 * The street on the trip whose closing costs the most minutes while every house can still be reached.
 * Ties go to the one the bus meets first. Null when each one left is the only way to somewhere.
 *
 * Checking that the trip still exists is enough for the houses without a stop today too: a street that is the only way
 * to a house leads nowhere else, so a shortest trip drives it only to serve a stop beyond it.
 */
export function bestStreetToClose(route: Route, stops: Iterable<JunctionId>, closed: ReadonlySet<StreetId> = NO_CLOSURES): StreetId | null {
  const visits = normaliseStops(stops);
  let best: StreetId | null = null;
  let longest = -Infinity;
  for (const street of new Set(streetsOf(route).slice(STREETS_LEFT_ALONE))) {
    if (closed.has(street)) continue;
    const detour = findRoute(visits, new Set(closed).add(street));
    if (detour !== null && detour.minutes > longest) { longest = detour.minutes; best = street; }
  }
  return best;
}
