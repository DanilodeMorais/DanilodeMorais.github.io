import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CapsuleView, Pipeline, PipelineLogEntry } from '../../src/contracts.ts';
import { AUTO_LIMIT, OPEN_LIMIT, createPipeline } from '../../src/sim/pipeline.ts';
import type { InspectablePipeline, StoredReport } from '../../src/sim/pipeline.ts';

function randomSource(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 2 ** 32; };
}

const stored = (pipeline: InspectablePipeline): StoredReport[] => pipeline.ledger().flat();

const placeOf = (capsule: CapsuleView): string => {
  assert.ok((capsule.room === null) !== (capsule.segment === null), 'a capsule is in a room or on a segment, never both');
  return capsule.segment ?? capsule.room ?? '';
};

/** Everything that must hold at any instant, whatever the visitor does. */
function assertSound(pipeline: InspectablePipeline, context: string): void {
  const { sent, accepted, duplicates, late, stored: count, pending } = pipeline.counters();
  assert.equal(accepted, count + pending, `${context}: accepted === stored + pending`);
  assert.ok(late <= accepted, context);

  const capsules = pipeline.capsules();
  assert.equal(new Set(capsules.map(({ id }) => id)).size, capsules.length, `${context}: one capsule, one id`);
  const arriving = capsules.filter((c) => c.segment === 'street>gate' || c.room === 'gate').length;
  assert.equal(sent, accepted + duplicates + arriving, `${context}: every message that left a bus is accounted for`);
  const held = capsules.filter((c) => c.kind !== 'decision' && ['gate>queue', 'queue', 'queue>worker', 'worker', 'worker>ledger', 'worker>queue'].includes(placeOf(c)));
  assert.equal(held.length, pending, `${context}: every pending report is on screen exactly once`);
  const slots = capsules.filter((c) => ['gate>queue', 'queue', 'worker>queue'].includes(placeOf(c))).map((c) => c.slot).sort((a, b) => a - b);
  assert.deepEqual(slots, slots.map((_, i) => i), `${context}: queue places have no gaps and no two capsules`);
  for (const c of capsules) assert.ok(c.progress >= 0 && c.progress <= 1, `${context}: progress ${c.progress}`);

  assert.ok(pipeline.log().length <= 40, context);
  const rows = stored(pipeline);
  assert.equal(rows.length, count, context);
  assert.equal(new Set(rows.map(({ event }) => event)).size, rows.length, `${context}: nothing stored twice`);
  for (const [bus, history] of pipeline.ledger().entries()) {
    for (const [i, row] of history.entries()) {
      assert.equal(row.bus, bus, context);
      if (i > 0) assert.ok(history[i - 1]!.deviceTime < row.deviceTime, `${context}: history of a bus is in device time`);
    }
  }
}

interface Session { repeated: number; late: number }

/** One random act of the visitor, or some time going by. */
function act(pipeline: Pipeline, random: () => number, session: Session): void {
  const choice = random();
  if (choice < 0.08) pipeline.send();
  else if (choice < 0.16) { pipeline.resendLast(); session.repeated++; }
  else if (choice < 0.24) { pipeline.sendLate(); session.late++; }
  else if (choice < 0.28) pipeline.burst(1 + Math.floor(random() * 6));
  else if (choice < 0.36) pipeline.setWorker(random() < 0.5);
  else if (choice < 0.44) pipeline.setLedger(random() < 0.5);
  else pipeline.step(random() < 0.8 ? random() * 0.8 : random() * 9);
}

test('any mix of commands and outages keeps the books straight, and nothing is lost', () => {
  let retries = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const pipeline = createPipeline({ seed });
    const random = randomSource(seed);
    const session = { repeated: 0, late: 0 };
    for (let i = 0; i < 120; i++) {
      act(pipeline, random, session);
      assertSound(pipeline, `seed ${seed}, act ${i}`);
    }
    pipeline.setWorker(true);
    pipeline.setLedger(true);
    pipeline.step(40); // what is still on the buses reaches the gate
    const { accepted } = pipeline.counters();
    pipeline.step(260);
    assertSound(pipeline, `seed ${seed}, at the end`);
    const counters = pipeline.counters();
    // Reports are numbered as they are made and reach the gate in that order, so the first `accepted` numbers must all be there.
    const events = new Set(stored(pipeline).map(({ event }) => event));
    for (let event = 1; event <= accepted; event++) assert.ok(events.has(event), `seed ${seed}: report ${event} was lost`);
    assert.equal(counters.duplicates, session.repeated, `seed ${seed}: every repeat was recognised, and only the repeats`);
    assert.equal(counters.late, session.late, `seed ${seed}: every late packet was accepted as late`);
    assert.ok(counters.pending <= 3, `seed ${seed}: the backlog is gone (${counters.pending} pending)`);
    retries += counters.retries;
  }
  assert.ok(retries > 400, `the outages really caused retries (${retries})`);
});

test('same seed and same calls, same story; another seed, another one', () => {
  const play = (seed: number): unknown => {
    const pipeline = createPipeline({ seed });
    const random = randomSource(99);
    const session = { repeated: 0, late: 0 };
    const story: unknown[] = [];
    for (let i = 0; i < 300; i++) { act(pipeline, random, session); story.push(structuredClone(pipeline.capsules().map((c) => [c.id, placeOf(c), c.progress, c.slot, c.kind])), { ...pipeline.counters() }, pipeline.log().at(-1)); }
    return story;
  };
  assert.deepEqual(play(5), play(5));
  assert.notDeepEqual(play(5), play(6));
});

test('the frame rate does not change what happens', () => {
  // Steps that are exact in binary, so the clock itself adds no rounding.
  const play = (dt: number): unknown => {
    const pipeline = createPipeline({ seed: 3 });
    const advance = (seconds: number): void => { for (let t = 0; t < seconds; t += dt) pipeline.step(dt); };
    advance(6); pipeline.burst(7); pipeline.sendLate(); advance(4); pipeline.setLedger(false); advance(13); pipeline.resendLast();
    pipeline.setWorker(false); advance(5); pipeline.setLedger(true); pipeline.setWorker(true); advance(30);
    return { counters: pipeline.counters(), log: pipeline.log(), ledger: pipeline.ledger() };
  };
  const expected = play(1);
  for (const dt of [1 / 4, 1 / 64, 1 / 128]) assert.deepEqual(play(dt), expected);
});

test('reset is a new beginning, machines running', () => {
  const pipeline = createPipeline({ seed: 8 });
  pipeline.burst(9); pipeline.step(7); pipeline.setWorker(false); pipeline.setLedger(false); pipeline.step(9);
  pipeline.reset();
  const fresh = createPipeline({ seed: 8 });
  assert.ok(pipeline.workerRunning && pipeline.ledgerRunning);
  assert.equal(pipeline.counters().sent, 0);
  assert.equal(pipeline.capsules().length, 0);
  for (const p of [pipeline, fresh]) { p.step(25); p.sendLate(); p.step(5); }
  assert.deepEqual(pipeline.ledger(), fresh.ledger());
  assert.deepEqual(pipeline.log(), fresh.log());
});

/* ---------- one idea at a time ---------- */

/** Steps in small frames and collects every log entry, also the ones the pipeline has already forgotten. */
function watch(pipeline: Pipeline, seconds: number, onFrame: () => void = () => {}): PipelineLogEntry[] {
  const seen: PipelineLogEntry[] = [];
  let last = pipeline.log().at(-1);
  for (let t = 0; t < seconds; t += 1 / 64) {
    pipeline.step(1 / 64);
    const log = pipeline.log();
    seen.push(...log.slice(last === undefined ? 0 : log.indexOf(last) + 1));
    last = log.at(-1);
    onFrame();
  }
  return seen;
}

test('a duplicate gets the number the report already has, leaves by the other door and stores nothing', () => {
  const pipeline = createPipeline();
  pipeline.send();
  pipeline.resendLast();
  const doors = new Set<string>();
  const entries = watch(pipeline, 4, () => { for (const c of pipeline.capsules()) if (c.kind === 'duplicate') doors.add(placeOf(c)); });
  const [accepted, duplicate] = entries.filter(({ code }) => code === 'accepted' || code === 'duplicate');
  assert.equal(accepted?.code, 'accepted');
  assert.equal(duplicate?.code, 'duplicate');
  assert.equal(duplicate?.event, accepted?.event);
  assert.deepEqual([...doors], ['street>gate', 'gate', 'gate>out']);
});

test('a late packet goes to its place in the history, not to the end', () => {
  const pipeline = createPipeline();
  pipeline.step(20);
  pipeline.sendLate();
  const entries = watch(pipeline, 20);
  const event = entries.find(({ code }) => code === 'late')?.event;
  const history = pipeline.ledger().find((rows) => rows.some((row) => row.event === event));
  const index = history?.findIndex((row) => row.event === event) ?? -1;
  assert.ok(history && index >= 0 && index < history.length - 1);
  assert.ok(history.slice(index + 1).some((row) => row.storedAt < history[index]!.storedAt), 'a newer position had been stored before it');
});

test('with the ledger down, attempts wait 2, 4, 8 and then 8 seconds, nothing is stored and nothing is dropped', () => {
  const pipeline = createPipeline();
  pipeline.setLedger(false);
  const entries = watch(pipeline, 60);
  assert.equal(pipeline.counters().stored, 0);
  const waits = entries.filter(({ code, event }) => code === 'backoff' && event === 1).map(({ wait }) => wait);
  assert.deepEqual(waits.slice(0, 4), [2, 4, 8, 8]);
  const claims = entries.filter(({ code, event }) => code === 'claimed' && event === 1).map(({ at }) => at);
  const failures = entries.filter(({ code, event }) => code === 'failed' && event === 1).map(({ at }) => at);
  for (let i = 1; i < claims.length; i++) assert.ok(claims[i]! - failures[i - 1]! >= waits[i - 1]! - 1e-9, 'the wait is respected');
  const { accepted } = pipeline.counters();
  pipeline.setLedger(true);
  pipeline.step(60);
  assert.ok(pipeline.counters().stored >= accepted);
});

test('a ledger that stops with a report on its way turns it back, and does not store it', () => {
  const pipeline = createPipeline();
  const travelling = (): CapsuleView | undefined => pipeline.capsules().find((c) => c.segment === 'worker>ledger');
  while (!(travelling() && travelling()!.progress > 0.5)) pipeline.step(1 / 64);
  const { id, progress } = travelling()!;
  pipeline.setLedger(false);
  assert.ok(Math.abs(travelling()!.progress - progress) < 1e-9, 'without a jump');
  pipeline.step(0.25);
  assert.ok(travelling()!.progress < progress);
  pipeline.setLedger(true); // too late for this attempt
  const entries = watch(pipeline, 2);
  assert.deepEqual(entries.filter(({ code }) => code === 'failed').length, 1);
  assert.equal(pipeline.capsules().find((c) => c.id === id)?.room, 'queue');
  assert.equal(pipeline.counters().stored, 0);
  pipeline.step(20);
  assert.ok(stored(pipeline).some(({ event, attempts }) => event === 1 && attempts === 2));
});

test('what a dead worker had claimed comes back when its lease runs out, even if another run started before', () => {
  for (const restartAfter of [0, 1, 20]) {
    const pipeline = createPipeline();
    while (!pipeline.capsules().some((c) => c.room === 'worker')) pipeline.step(1 / 64);
    pipeline.setWorker(false);
    const entries = watch(pipeline, restartAfter);
    pipeline.setWorker(true);
    entries.push(...watch(pipeline, 20));
    const story = entries.filter(({ event }) => event === 1).map(({ code }) => code);
    assert.deepEqual(story, ['failed', 'claimed', 'stored'], `restart after ${restartAfter} s`);
    assert.equal(stored(pipeline).find(({ event }) => event === 1)?.attempts, 2);
  }
});

test('a row is claimed by one hand at a time, and a live worker never loses its lease', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const pipeline = createPipeline({ seed });
    const random = randomSource(seed);
    const holding = new Set<number>();
    for (let i = 0; i < 40; i++) {
      if (random() < 0.4) pipeline.setLedger(random() < 0.5);
      if (random() < 0.2) pipeline.burst(3);
      const entries = watch(pipeline, 1);
      for (const [n, { code, event = 0 }] of entries.entries()) {
        if (code === 'claimed') { assert.ok(!holding.has(event), `seed ${seed}: report ${event} claimed twice`); holding.add(event); }
        if (code === 'failed') { assert.equal(entries[n + 1]?.code, 'backoff', `seed ${seed}: failed because of the ledger, not of the lease`); holding.delete(event); }
        if (code === 'stored') holding.delete(event);
        assert.ok(holding.size <= 2, `seed ${seed}`);
      }
    }
  }
});

test('capsules move along the line without jumping', () => {
  const next: Record<string, readonly string[]> = {
    'street>gate': ['gate'], gate: ['gate>out', 'gate>queue'], 'gate>out': [], 'gate>queue': ['queue'], queue: ['queue>worker'],
    'queue>worker': ['worker'], worker: ['worker>ledger', 'worker>queue'], 'worker>queue': ['queue'],
    'worker>ledger': ['ledger', 'worker', 'worker>queue'], ledger: ['ledger>street'], 'ledger>street': ['street'], street: [],
  };
  for (let seed = 1; seed <= 20; seed++) {
    const pipeline = createPipeline({ seed });
    const random = randomSource(seed + 500);
    const session = { repeated: 0, late: 0 };
    const before = new Map<number, { place: string; progress: number }>();
    for (let i = 0; i < 100; i++) {
      if (i % 2 === 0) act({ ...pipeline, step: () => {} } as Pipeline, random, session);
      watch(pipeline, 0.75, () => {
        const alive = new Set<number>();
        for (const capsule of pipeline.capsules()) {
          alive.add(capsule.id);
          const place = placeOf(capsule);
          const previous = before.get(capsule.id);
          if (previous === undefined) assert.equal(place, 'street>gate');
          else if (previous.place === place) assert.ok(Math.abs(capsule.progress - previous.progress) < 0.03, `${place} ${previous.progress} to ${capsule.progress}`);
          else {
            assert.ok(next[previous.place]?.includes(place), `${previous.place} to ${place}`);
            assert.ok(capsule.progress < 0.03, `${place} starts at ${capsule.progress}`);
          }
          before.set(capsule.id, { place, progress: capsule.progress });
        }
        for (const id of [...before.keys()]) {
          if (alive.has(id)) continue;
          assert.ok(['gate>out', 'street'].includes(before.get(id)!.place), 'disappears only at an exit');
          before.delete(id);
        }
      });
    }
  }
});

/* ---------- limits ---------- */

test('the buses alone report about every 2.2 s and never pile up more than their limit', () => {
  const quiet = createPipeline();
  quiet.step(220);
  assert.ok(Math.abs(quiet.counters().sent - 100) <= 4, `${quiet.counters().sent} reports in 220 s`);
  assert.ok(quiet.counters().pending <= 3);
  for (const stop of [(p: Pipeline) => p.setWorker(false), (p: Pipeline) => p.setLedger(false)]) {
    const pipeline = createPipeline();
    stop(pipeline);
    let most = 0;
    for (let minute = 0; minute < 30; minute++) { pipeline.step(60); most = Math.max(most, pipeline.counters().pending); }
    assert.equal(most, AUTO_LIMIT);
  }
});

test('a visitor who keeps clicking meets a ceiling, not a frozen page', () => {
  const pipeline = createPipeline();
  pipeline.setWorker(false);
  for (let i = 0; i < 50; i++) { pipeline.burst(40); pipeline.send(); pipeline.resendLast(); pipeline.sendLate(); }
  pipeline.step(60);
  assert.ok(pipeline.counters().pending <= OPEN_LIMIT);
  assert.ok(pipeline.capsules().length <= OPEN_LIMIT);
  assertSound(pipeline, 'after 50 rounds of clicks');
});

test('strange numbers do nothing', () => {
  const pipeline = createPipeline();
  for (const n of [NaN, Infinity, -1, 0]) { pipeline.step(n); pipeline.burst(n); }
  assert.equal(pipeline.counters().sent, 0);
});

test('a command shows at once, and an idle frame hands out the same objects', () => {
  const pipeline = createPipeline();
  pipeline.send();
  assert.equal(pipeline.counters().sent, 1);
  assert.equal(pipeline.capsules().length, 1);
  const before = [pipeline.capsules(), pipeline.capsules()[0], pipeline.counters(), pipeline.log()];
  pipeline.step(1 / 64);
  assert.ok([pipeline.capsules(), pipeline.capsules()[0], pipeline.counters(), pipeline.log()].every((item, i) => item === before[i]));
});
