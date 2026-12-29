import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { JunctionId, Route, StreetId } from '../../src/contracts.ts';
import {
  DEPARTURE, DEPOT, HOUSES, JUNCTIONS, MAX_STOPS, SCHOOL, SPACING, STREETS, TODAY,
  bestStreetToClose, clock, describeStreet, everyHouseReachable, findRoute, isBridge, nearestFirstRoute, streetBetween, streetsOf,
} from '../../src/sim/routing.ts';

/* ---------- an oracle that shares nothing with the code under test ---------- */

/** Floyd-Warshall in blocks. */
function blocksBetweenAll(closed: ReadonlySet<StreetId>): number[][] {
  const d = JUNCTIONS.map((_, a) => JUNCTIONS.map((__, b) => (a === b ? 0 : Infinity)));
  STREETS.forEach(([a, b], street) => { if (!closed.has(street)) { d[a]![b] = 1; d[b]![a] = 1; } });
  for (let k = 0; k < d.length; k++) for (let i = 0; i < d.length; i++) for (let j = 0; j < d.length; j++) d[i]![j] = Math.min(d[i]![j]!, d[i]![k]! + d[k]![j]!);
  return d;
}

function* permutations<T>(items: readonly T[]): Generator<T[]> {
  if (items.length === 0) yield [];
  for (const [i, item] of items.entries()) for (const rest of permutations(items.toSpliced(i, 1))) yield [item, ...rest];
}

function shortestTrip(stops: readonly JunctionId[], closed: ReadonlySet<StreetId>): number {
  const d = blocksBetweenAll(closed);
  let best = Infinity;
  for (const order of permutations(stops)) {
    let blocks = 0;
    let last = DEPOT;
    for (const next of [...order, SCHOOL]) { blocks += d[last]![next]!; last = next; }
    best = Math.min(best, blocks);
  }
  return best;
}

function randomSource(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 2 ** 32; };
}

function randomTown(seed: number): { stops: JunctionId[]; closed: Set<StreetId> } {
  const random = randomSource(seed * 7919);
  const density = random() * 0.35;
  return { stops: HOUSES.filter(() => random() < 0.75), closed: new Set([...STREETS.keys()].filter(() => random() < density)) };
}

const blocksOf = (route: Route): number => route.path.length - 1;

function assertDrivable(route: Route, stops: readonly JunctionId[], closed: ReadonlySet<StreetId>): void {
  assert.equal(route.path[0], DEPOT);
  assert.equal(route.path.at(-1), SCHOOL);
  assert.deepEqual([...route.order].sort(), [DEPOT, ...stops, SCHOOL].sort());
  for (let i = 1; i < route.path.length; i++) {
    const street = streetBetween(route.path[i - 1]!, route.path[i]!);
    assert.ok(street !== null && !closed.has(street), 'drives only on open streets');
  }
  let from = 0;
  for (const place of route.order) { from = route.path.indexOf(place, from); assert.ok(from >= 0, 'passes by the stops in the announced order'); }
  assert.equal(route.km, Number((blocksOf(route) * 0.4).toFixed(1)));
  assert.equal(route.minutes, Math.round(blocksOf(route) * 0.9 + stops.length));
}

/* ---------- the town ---------- */

test('the town keeps its shape: 6 by 5 junctions, 45 streets, 2 bridges', () => {
  assert.equal(JUNCTIONS.length, 30);
  assert.equal(STREETS.length, 45);
  assert.deepEqual([...STREETS.keys()].filter(isBridge).map((street) => STREETS[street]), [[13, 19], [16, 22]]);
  assert.deepEqual([JUNCTIONS[0], JUNCTIONS[29]], [[-12.5, -10], [12.5, 10]]);
  assert.deepEqual([DEPOT, SCHOOL, HOUSES], [24, 5, [19, 27, 23, 15, 6, 2]]);
  for (const [a, b] of STREETS) assert.equal(Math.hypot(JUNCTIONS[a]![0] - JUNCTIONS[b]![0], JUNCTIONS[a]![1] - JUNCTIONS[b]![1]), SPACING);
});

test('the full run is the one the site has always shown', () => {
  const route = findRoute(HOUSES);
  assert.ok(route);
  assert.deepEqual(route.path, [24, 18, 19, 20, 21, 27, 21, 22, 23, 22, 16, 15, 9, 8, 7, 6, 0, 1, 2, 3, 4, 5]);
  assert.deepEqual([route.km, route.minutes, route.compared], [8.4, 25, 720]);
  assert.equal(nearestFirstRoute(HOUSES)?.minutes, 27);
});

test('today the bus arrives at 7:15, and the best order beats nearest-first even after closing streets', () => {
  const closed = new Set<StreetId>();
  for (let closures = 0; closures <= 3; closures++) {
    const route = findRoute(TODAY, closed);
    const greedy = nearestFirstRoute(TODAY, closed);
    assert.ok(route && greedy);
    if (closures === 0) assert.deepEqual([clock(DEPARTURE + route.minutes), route.minutes, greedy.minutes], ['7:15', 22, 26]);
    assert.ok(greedy.minutes > route.minutes, `after ${closures} closures`);
    const street = bestStreetToClose(route, TODAY, closed);
    assert.ok(street !== null);
    closed.add(street);
  }
});

/* ---------- the names of the streets ---------- */

const between = (a: JunctionId, b: JunctionId): StreetId => {
  const street = streetBetween(a, b);
  assert.ok(street !== null, `${a} and ${b} are neighbours`);
  return street;
};

test('a row carries the name of its first house and counts its blocks from the west', () => {
  assert.deepEqual(describeStreet(between(0, 1)), { kind: 'row', house: 5, block: 1, blocks: 5, near: null });
  assert.deepEqual(describeStreet(between(1, 2)), { kind: 'row', house: 5, block: 2, blocks: 5, near: { place: 'house', house: 5 } });
  assert.deepEqual(describeStreet(between(4, 5)), { kind: 'row', house: 5, block: 5, blocks: 5, near: { place: 'school' } });
  assert.deepEqual(describeStreet(between(24, 25)), { kind: 'row', house: 1, block: 1, blocks: 5, near: { place: 'depot' } });
  assert.deepEqual(describeStreet(between(22, 23)), { kind: 'row', house: 0, block: 5, blocks: 5, near: { place: 'house', house: 2 } }, 'the second house of a row is a landmark, not its name');
});

test('the river is crossed by a west and an east bridge, and the other cross streets join two rows', () => {
  assert.deepEqual([describeStreet(between(13, 19)), describeStreet(between(16, 22))], [{ kind: 'bridge', side: 'west' }, { kind: 'bridge', side: 'east' }]);
  assert.deepEqual(describeStreet(between(0, 6)), { kind: 'cross', number: 1, from: 5, to: 4 });
  assert.deepEqual(describeStreet(between(23, 29)), { kind: 'cross', number: 6, from: 0, to: 1 });
});

test('no two streets share a description, and every house in one exists', () => {
  const descriptions = [...STREETS.keys()].map(describeStreet);
  assert.equal(new Set(descriptions.map((description) => JSON.stringify(description))).size, STREETS.length);
  for (const description of descriptions) {
    const houses = description.kind === 'row' ? [description.house] : description.kind === 'cross' ? [description.from, description.to] : [];
    for (const house of houses) assert.ok(HOUSES[house] !== undefined);
  }
  assert.throws(() => describeStreet(STREETS.length), RangeError);
});

/* ---------- the search ---------- */

test('equals brute force over random closures, and is never worse than nearest-first', () => {
  let reachable = 0;
  let better = 0;
  for (let seed = 1; seed <= 600; seed++) {
    const { stops, closed } = randomTown(seed);
    const expected = shortestTrip(stops, closed);
    const route = findRoute(stops, closed);
    const greedy = nearestFirstRoute(stops, closed);
    if (expected === Infinity) { assert.equal(route, null, `seed ${seed}`); assert.equal(greedy, null, `seed ${seed}`); continue; }
    assert.ok(route && greedy, `seed ${seed}`);
    reachable++;
    assert.equal(blocksOf(route), expected, `seed ${seed}`);
    assertDrivable(route, stops, closed);
    assertDrivable(greedy, stops, closed);
    assert.ok(blocksOf(greedy) >= blocksOf(route), `seed ${seed}`);
    if (blocksOf(greedy) > blocksOf(route)) better++;
  }
  assert.ok(reachable > 200 && reachable < 600, `both cases are exercised (${reachable})`);
  assert.ok(better > 50, `comparing every order pays off (${better})`);
});

test('says how many orders it really compared', () => {
  const factorial = (n: number): number => (n < 2 ? 1 : n * factorial(n - 1));
  for (let n = 0; n <= HOUSES.length; n++) assert.equal(findRoute(HOUSES.slice(0, n))?.compared, factorial(n));
  assert.equal(nearestFirstRoute(HOUSES)?.compared, 1);
});

test('the answer does not depend on the order in which stops were added, nor on repeats', () => {
  const expected = findRoute(HOUSES);
  for (const order of [HOUSES.toReversed(), [...HOUSES, ...HOUSES], [DEPOT, SCHOOL, ...HOUSES]]) assert.deepEqual(findRoute(order), expected);
});

test('prefers the way with fewer bridges between trips of equal length', () => {
  const crossings = streetsOf(findRoute([])!).filter(isBridge).length;
  assert.equal(crossings, 1);
});

test('returns null when somewhere cannot be reached', () => {
  const bridges = new Set([...STREETS.keys()].filter(isBridge));
  assert.equal(findRoute(HOUSES, bridges), null);
  assert.equal(findRoute([], bridges), null, 'the school is across the river');
  assert.equal(nearestFirstRoute([], bridges), null);
  assert.equal(everyHouseReachable(bridges), false);
  const aroundHouse = new Set([...STREETS.keys()].filter((street) => STREETS[street]!.includes(27)));
  assert.equal(findRoute([27], aroundHouse), null);
  assert.equal(nearestFirstRoute([27], aroundHouse), null);
  assert.ok(findRoute([19], aroundHouse), 'the others still get their bus');
});

test('refuses what it cannot answer exactly', () => {
  assert.throws(() => findRoute(Array.from({ length: MAX_STOPS + 1 }, (_, i) => i + 6)), RangeError);
  assert.throws(() => findRoute([99]), RangeError);
});

/* ---------- closing a street ---------- */

test('the street it closes is on the trip, isolates nobody and costs the most', () => {
  let found = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const { stops, closed } = randomTown(seed);
    const route = findRoute(stops, closed);
    if (route === null || !everyHouseReachable(closed)) continue;
    const candidates = new Set(streetsOf(route).slice(2));
    const minutesWithout = (street: StreetId): number => {
      const without = new Set(closed).add(street);
      return HOUSES.every((house) => findRoute([house], without) !== null) ? findRoute(stops, without)?.minutes ?? -1 : -1;
    };
    const longest = Math.max(-1, ...[...candidates].map(minutesWithout));
    const street = bestStreetToClose(route, stops, closed);
    if (street === null) { assert.equal(longest, -1, `seed ${seed}`); continue; }
    found++;
    assert.ok(candidates.has(street) && !closed.has(street));
    assert.ok(everyHouseReachable(new Set(closed).add(street)), `seed ${seed}: nobody is isolated, on the list or not`);
    assert.equal(minutesWithout(street), longest, `seed ${seed}`);
  }
  assert.ok(found > 30, `${found}`);
});

test('closing street after street ends in null and never strands a house, not even one without a stop today', () => {
  for (const stops of [HOUSES, [19], [2, 6], []]) {
    const closed = new Set<StreetId>();
    for (;;) {
      const route = findRoute(stops, closed);
      assert.ok(route);
      const street = bestStreetToClose(route, stops, closed);
      if (street === null) break;
      closed.add(street);
      assert.ok(everyHouseReachable(closed));
    }
    assert.ok(closed.size > 5);
  }
});
