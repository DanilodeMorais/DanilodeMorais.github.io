/** Values that sit exactly on a limit, where a sentence on the page and the rule behind it could part ways. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fill, savedSentence } from '../../src/client/words.ts';
import { site } from '../../src/content/index.ts';
import { numbers } from '../../src/exhibits/kit.ts';
import { CLEAR, decide, shareOfReference } from '../../src/exhibits/logic/bid-gate.ts';
import { buildStream, receive } from '../../src/exhibits/logic/tracker-frames.ts';
import { createBudget } from '../../src/exhibits/logic/two-phones.ts';
import { SECTOR_DEGREES, buildTown, entitled, shortestWalks, walkingArea, reach } from '../../src/exhibits/logic/walking-area.ts';
import { DEPOT, TODAY, findRoute, nearestFirstRoute } from '../../src/sim/routing.ts';
import { AUTO_LIMIT, createPipeline } from '../../src/sim/pipeline.ts';

test('walking area: a home exactly at the limit gets the bus, one step nearer does not, and the number shown agrees', () => {
  assert.equal(entitled(2000, 2000), true);
  assert.equal(entitled(1999.99, 2000), false);
  assert.equal(entitled(null, 2000), true);
  for (const lang of ['en', 'pt'] as const) {
    const { distance, money } = numbers(lang);
    const limit = distance(2000);
    for (const metres of [1990.1, 1995, 1997, 1999.99]) assert.notEqual(distance(metres), limit, `${metres} m`);
    assert.equal(distance(2009), limit);
    assert.notEqual(distance(999.9), distance(1000));
    assert.match(money(18425), /184[.,]25$/);
  }
});

test('walking area: the page says 5-degree sectors, and the town fills all 72 of them', () => {
  assert.equal(SECTOR_DEGREES, 5);
  const town = buildTown();
  assert.equal(walkingArea(town.junctions[town.school]!, reach(town, shortestWalks(town, true), 2000)).length, 72);
});

test('gate: half of the reference is still believable, a cent less is not, and the share is never a point short', () => {
  assert.notEqual(decide({ ...CLEAR, best: 5000 }).reason, 'best-not-credible');
  assert.equal(decide({ ...CLEAR, best: 4999 }).reason, 'best-not-credible');
  for (let best = 30; best <= 140; best++) assert.equal(shareOfReference({ ...CLEAR, best: best * 100 }), best, `${best} of 100`);
});

test('tracker: a message whose start was taken is lost for that reason, even if one of its bytes is also damaged', () => {
  const stream = buildStream({ noise: false, damaged: 30 });
  const { fates } = receive(stream, 10, 99, 2);
  assert.deepEqual(fates.map(({ fate, robbed }) => [fate, robbed]).slice(0, 4), [['read', false], ['lost', true], ['read', false], ['lost', true]]);
  assert.equal(receive(buildStream({ noise: false, damaged: 18 }), 10, 99, 0).fates[1]!.robbed, false);
});

test('two phones: both deleting the same bill is an agreement, not a conflict', () => {
  const budget = createBudget();
  budget.act('ana', 'delete', 'internet');
  budget.act('leo', 'delete', 'internet');
  for (const phone of ['ana', 'leo', 'ana'] as const) { budget.push(phone); budget.answer(phone); }
  assert.ok(budget.converged() && budget.serverBills()[1]!.deleted);
  assert.deepEqual(budget.journal(), []);
  assert.equal(budget.settled().length, 2);
});

test('route lab: equal trips are called a tie, in both languages', () => {
  const [one] = TODAY;
  const best = findRoute([one ?? DEPOT])!;
  for (const { lab: { route } } of [site.en, site.pt]) {
    assert.equal(savedSentence(route, best, nearestFirstRoute([one ?? DEPOT])!), route.tie);
    assert.equal(savedSentence(route, findRoute(TODAY)!, nearestFirstRoute(TODAY)!), fill(route.saved, { n: nearestFirstRoute(TODAY)!.minutes - findRoute(TODAY)!.minutes }));
  }
});

test('pipeline: a first attempt is not a retry, and the worker is faster than the buses', () => {
  const pipeline = createPipeline();
  pipeline.step(600);
  assert.equal(pipeline.counters().retries, 0);
  assert.ok(pipeline.counters().pending <= 3);
  // One report every 1.4 s: twelve of them take between 15 and 20 s.
  pipeline.setWorker(false);
  pipeline.step(120);
  assert.equal(pipeline.counters().pending, AUTO_LIMIT);
  pipeline.setWorker(true);
  while (!pipeline.recovery()!.done) pipeline.step(1 / 16);
  assert.ok(pipeline.recovery()!.seconds > 15 && pipeline.recovery()!.seconds < 20, `${pipeline.recovery()!.seconds} s`);
});
