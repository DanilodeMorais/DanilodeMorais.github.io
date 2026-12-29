import assert from 'node:assert/strict';
import { test } from 'node:test';
import { depthAt } from '../../src/client/depth.ts';
import { clock, DEPARTURE, findRoute, TODAY } from '../../src/sim/routing.ts';

/** Six texts, 1000 px apart, after `scroll` pixels. */
const at = (scroll: number): number => depthAt([0, 1, 2, 3, 4, 5].map((level) => level * 1000 - scroll));

test('each text has its own depth', () => {
  for (let level = 0; level <= 5; level++) assert.equal(at(level * 1000), level);
});

test('the camera stays at the street above the first text and at the controls below the last', () => {
  assert.equal(at(-4000), 0);
  assert.equal(at(9000), 5);
});

test('it rests near a text and never goes back while the page goes down', () => {
  assert.equal(at(2200), 2);
  assert.equal(at(2800), 3);
  let before = 0;
  for (let scroll = 0; scroll <= 5000; scroll += 10) {
    const depth = at(scroll);
    assert.ok(depth >= before && depth - before < 0.05, `at ${scroll}`);
    before = depth;
  }
});

test('the trip of the hero arrives at 7:15', () => {
  const route = findRoute(TODAY, new Set());
  assert.ok(route);
  assert.equal(clock(DEPARTURE + route.minutes), '7:15');
});
