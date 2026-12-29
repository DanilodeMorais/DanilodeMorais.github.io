import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DELAY, RULES, SCENARIOS, VALUE, runReferee, runServer, valueAt, verdictOn, type Bid, type SupplierId } from '../../src/exhibits/logic/auction-referee.ts';
import { CLEAR, ORDER, POLICY, decide, limitOf, nextBid, type Situation } from '../../src/exhibits/logic/bid-gate.ts';
import { randomFrom } from '../../src/sim/random.ts';

/* ---------- auction-referee ---------- */

const between = (next: () => number, min: number, max: number): number => min + Math.floor(next() * (max - min + 1));
const SUPPLIERS: readonly SupplierId[] = ['A', 'B', 'C'];

function randomBids(seed: number): Bid[] {
  const next = randomFrom(seed);
  return SUPPLIERS.map((supplier) => ({ supplier, value: between(next, VALUE.min, VALUE.max + 3), pressedAt: between(next, -600, 40), delay: between(next, DELAY.min, DELAY.max) }));
}
const permutations = <T>(items: readonly T[]): T[][] =>
  items.length < 2 ? [[...items]] : items.flatMap((item, i) => permutations(items.filter((_, j) => j !== i)).map((rest) => [item, ...rest]));

test('referee: numbers have no gaps, values only improve, and nothing is accepted after the deadline', () => {
  for (let seed = 1; seed <= 5000; seed++) {
    const { attempts, best, deadline, winner } = runReferee(randomBids(seed));
    const accepted = attempts.filter((a) => a.refusal === null);
    assert.deepEqual(accepted.map((a) => a.number), accepted.map((_, i) => RULES.openingNumber + 1 + i), `seed ${seed}`);
    for (let i = 1; i < best.length; i++) assert.ok(best[i]!.value < best[i - 1]!.value, `seed ${seed}: best value went up`);
    for (let i = 1; i < deadline.length; i++) assert.ok(deadline[i]!.value >= deadline[i - 1]!.value, `seed ${seed}: deadline moved back`);
    for (const a of accepted) {
      assert.ok(a.clock < valueAt(deadline, a.lockedAt), `seed ${seed}: accepted after the deadline`);
      assert.ok(a.clock >= a.arrivesAt, `seed ${seed}: judged before it arrived`);
    }
    assert.equal(winner?.value ?? RULES.openingBest, Math.min(RULES.openingBest, ...accepted.map((a) => a.bid.value)), `seed ${seed}`);
  }
});

test('referee: the lock is held by one bid at a time and nobody waits without a reason', () => {
  for (let seed = 1; seed <= 2000; seed++) {
    const { attempts } = runReferee(randomBids(seed));
    attempts.forEach((a, i) => {
      const before = attempts[i - 1];
      if (before) assert.ok(a.lockedAt >= before.doneAt, `seed ${seed}: two bids inside the lock`);
      assert.equal(a.waited > 0, before !== undefined && before.doneAt > a.arrivesAt, `seed ${seed}`);
    });
  }
});

test('referee: every refusal is true at the moment it is given', () => {
  for (let seed = 1; seed <= 2000; seed++) {
    const { attempts, best, deadline } = runReferee(randomBids(seed));
    for (const a of attempts) {
      if (a.refusal === 'late') assert.ok(a.clock >= valueAt(deadline, a.lockedAt));
      if (a.refusal === 'not-better') assert.ok(a.bid.value >= valueAt(best, a.lockedAt));
    }
  }
});

test('referee: a bid that came in time is late when the end passes while it waits for the lock', () => {
  const delays = { A: 40, B: 400, C: 420 };
  const bids = SUPPLIERS.map((supplier) => ({ supplier, value: supplier === 'C' ? 94 : 96, pressedAt: -420, delay: delays[supplier] }));
  const [first, second, third] = runReferee(bids).attempts;
  assert.equal(first!.refusal, null);
  assert.equal(second!.refusal, 'not-better');
  assert.ok(third!.refusal === 'late' && third!.cameInTime && third!.waited > 0);

  assert.ok(runReferee(SCENARIOS.late).attempts.every((a) => a.refusal === 'late' && !a.cameInTime));
  for (let seed = 1; seed <= 2000; seed++) {
    for (const a of runReferee(randomBids(seed)).attempts) if (a.refusal === null) assert.ok(a.cameInTime, `seed ${seed}: saved, but it came after the end`);
  }
});

test('referee: when everyone is in time, the lowest value wins whatever the arrival order', () => {
  const values = [97, 94, 96];
  for (const delays of permutations([60, 110, 160])) {
    const bids = SUPPLIERS.map((supplier, i) => ({ supplier, value: values[i]!, pressedAt: -420, delay: delays[i]! }));
    assert.equal(runReferee(bids).winner?.supplier, 'B', `delays ${delays}`);
  }
});

test('referee: with equal values the first to get the lock keeps the place', () => {
  for (const delays of permutations([60, 110, 160])) {
    const bids = SUPPLIERS.map((supplier, i) => ({ supplier, value: 95, pressedAt: -420, delay: delays[i]! }));
    const { attempts, winner } = runReferee(bids);
    assert.equal(winner?.supplier, SUPPLIERS[delays.indexOf(60)]);
    assert.equal(attempts.filter((a) => a.refusal === 'not-better').length, 2);
  }
});

test('both lanes depend on the bids, never on the order in which they are listed', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const bids = randomBids(seed);
    for (const order of permutations(bids)) {
      assert.deepEqual(runReferee(order), runReferee(bids), `seed ${seed}`);
      assert.deepEqual(runServer(order), runServer(bids), `seed ${seed}`);
    }
  }
});

test('server: each starting point shows the fault it is named after, and the referee does not have it', () => {
  const faults = (bids: readonly Bid[]): Set<string> => new Set(runServer(bids).attempts.flatMap((a) => a.faults));

  assert.ok(faults(SCENARIOS['lost-update']).has('lost-update'));
  assert.equal(runServer(SCENARIOS['lost-update']).winner?.value, 97);
  assert.equal(runReferee(SCENARIOS['lost-update']).winner?.value, 94);

  assert.ok(faults(SCENARIOS.tie).has('tie'));
  assert.ok(faults(SCENARIOS.tie).has('same-number'));
  assert.equal(runReferee(SCENARIOS.tie).attempts.filter((a) => a.refusal === null).length, 1);

  assert.ok(faults(SCENARIOS.late).has('late'));
  assert.equal(runReferee(SCENARIOS.late).winner, null);
});

test('server: the faults are found by looking at the result, not assumed', () => {
  // Far apart and early: reading and writing never overlap, so even the weak version behaves.
  const calm = [96, 95, 94].map((value, i) => ({ supplier: SUPPLIERS[i]!, value, pressedAt: -1400 + i * 300, delay: 40 }));
  assert.deepEqual(runServer(calm).attempts.flatMap((a) => a.faults), []);
  assert.equal(runServer(calm).winner?.value, runReferee(calm).winner?.value);

  for (let seed = 1; seed <= 3000; seed++) {
    const { attempts, best } = runServer(randomBids(seed));
    const rises = best.some((step, i) => i > 0 && step.value > best[i - 1]!.value);
    assert.equal(attempts.some((a) => a.faults.includes('lost-update')), rises, `seed ${seed}`);
    const numbers = attempts.flatMap((a) => (a.number === null ? [] : [a.number]));
    assert.equal(attempts.some((a) => a.faults.includes('same-number')), new Set(numbers).size < numbers.length, `seed ${seed}`);
  }
});

/** Three bids on the same screen, pressed together unless told otherwise. */
const judge = (values: readonly number[], delays: readonly number[], pressedAt = -900) => {
  const bids = values.map((value, i) => ({ supplier: SUPPLIERS[i]!, value, pressedAt, delay: delays[i]! }));
  return verdictOn(runServer(bids), runReferee(bids));
};

test('verdict: each scenario is called by its name', () => {
  const kinds = Object.values(SCENARIOS).map((bids) => verdictOn(runServer(bids), runReferee(bids)).kind);
  assert.deepEqual(new Set(kinds), new Set(['robbed', 'tie', 'reopened']));
  assert.deepEqual(judge([95, 95, 95], [40, 40, 40]), { kind: 'tie', value: 95, holders: 3 });
  assert.deepEqual(judge([96, 95, 95], [40, 40, 40]), { kind: 'tie', value: 95, holders: 2 });
});

test('verdict: "the right winner, by luck" is only said when both announce the same supplier', () => {
  const seen = new Set<string>();
  for (let seed = 1; seed <= 5000; seed++) {
    const bids = randomBids(seed), server = runServer(bids), referee = runReferee(bids);
    const verdict = verdictOn(server, referee);
    const sharedNumber = server.attempts.some(({ faults }) => faults.includes('same-number'));
    seen.add(verdict.kind);
    if (verdict.kind === 'luck') assert.ok(sharedNumber && server.winner?.supplier === referee.winner?.supplier, `seed ${seed}`);
    if (verdict.kind === 'numbers') assert.ok(sharedNumber && server.winner?.supplier !== referee.winner?.supplier, `seed ${seed}`);
    if (verdict.kind === 'robbed') assert.ok(verdict.bid.value < server.winner!.value, `seed ${seed}`);
    if (verdict.kind === 'fine') assert.deepEqual(server.attempts.filter(({ refusal }) => refusal === null).flatMap(({ faults }) => faults), [], `seed ${seed}`);
  }
  for (const kind of ['luck', 'robbed', 'tie', 'reopened', 'fine']) assert.ok(seen.has(kind), `no history ends in "${kind}"`);
});

/* ---------- bid-gate ---------- */

const CHOICES: { readonly [K in keyof Situation]: readonly Situation[K][] } = {
  humanCheck: [false, true, null],
  roomOpen: [true, false, null],
  armed: [true, false, null],
  leading: [false, true, null],
  reference: [10000, 0, NaN, null],
  best: [8400, 7550, 7549, 4999, 0, NaN, null],
  limitShare: [75, 0, null],
  secondsLeft: [20, 30, 31, 3, 2, 0, NaN, null],
  readBack: ['same', 'different', null],
};

function* everySituation(): Generator<Situation> {
  const keys = Object.keys(CHOICES) as (keyof Situation)[];
  const total = keys.reduce((product, key) => product * CHOICES[key].length, 1);
  for (let n = 0; n < total; n++) {
    let rest = n;
    const entries = keys.map((key) => {
      const options = CHOICES[key];
      const value = options[rest % options.length];
      rest = Math.floor(rest / options.length);
      return [key, value];
    });
    yield Object.fromEntries(entries) as Situation;
  }
}

/** Written apart from the implementation, in one breath, as a person would state the rule. */
const mayBeSent = (s: Situation): boolean =>
  s.humanCheck === false && s.roomOpen === true && s.armed === true && s.leading === false && s.readBack === 'same' &&
  s.reference === 10000 && s.limitShare === 75 && (s.best === 8400 || s.best === 7550) && (s.secondsLeft === 20 || s.secondsLeft === 30 || s.secondsLeft === 3);

test('gate: in every combination, a bid is sent only when all the conditions hold', () => {
  let sent = 0, total = 0;
  for (const situation of everySituation()) {
    const { outcome } = decide(situation);
    total++;
    if (outcome === 'sent') sent++;
    assert.equal(outcome === 'sent', mayBeSent(situation), JSON.stringify(situation));
  }
  assert.equal(total, 3 ** 4 * 4 * 7 * 3 * 8 * 3);
  assert.equal(sent, 6);
});

test('gate: the checks run in the declared order and the first failure decides', () => {
  assert.equal(ORDER.length, new Set(ORDER).size);
  for (const situation of everySituation()) {
    const { passed, stoppedAt } = decide(situation);
    assert.deepEqual(passed, ORDER.slice(0, passed.length));
    assert.equal(stoppedAt, ORDER[passed.length] ?? null);
  }
});

test('gate: a bid that is not sent always says why, and a bid that is sent has nothing to explain', () => {
  for (const situation of everySituation()) {
    const { outcome, reason, stoppedAt } = decide(situation);
    assert.equal(reason === null, outcome === 'sent');
    assert.equal(stoppedAt === null, outcome === 'sent');
  }
});

test('gate: whatever the assistant cannot tell is handed to a person', () => {
  for (const key of Object.keys(CLEAR) as (keyof Situation)[]) {
    const { outcome } = decide({ ...CLEAR, [key]: null });
    assert.equal(outcome, 'person', key);
  }
});

test('gate: it waits quietly only when it already leads or it is too early', () => {
  assert.equal(decide({ ...CLEAR, leading: true }).outcome, 'waiting');
  assert.equal(decide({ ...CLEAR, secondsLeft: POLICY.earliest + 1 }).outcome, 'waiting');
  assert.equal(decide({ ...CLEAR, secondsLeft: POLICY.latest - 1 }).outcome, 'person');
});

test('gate: the limit is never crossed, not even by a cent', () => {
  for (let reference = 6000; reference <= 14000; reference += 37) {
    for (let best = 3000; best <= 14000; best += 113) {
      const situation = { ...CLEAR, reference, best, limitShare: 73 };
      if (decide(situation).outcome !== 'sent') continue;
      assert.ok(nextBid(situation)! * 100 >= reference * 73);
      assert.ok(nextBid(situation)! >= limitOf(situation)!);
    }
  }
});
