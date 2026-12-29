import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPipeline } from '../../src/sim/pipeline.ts';

test('an outage has an end: everything that waited is stored, and the visitor sees it within 20 s', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const pipeline = createPipeline({ seed });
    pipeline.step(9);
    assert.equal(pipeline.recovery(), null, 'nothing to recover from yet');
    if (seed % 2) pipeline.setLedger(false); else pipeline.setWorker(false);
    pipeline.burst(seed % 10);
    pipeline.step(3 + (seed % 40));
    assert.equal(pipeline.recovery(), null, 'no recovery while a machine is stopped');
    const waiting = pipeline.counters().pending;
    const before = pipeline.counters().stored;
    pipeline.setLedger(true);
    pipeline.setWorker(true);
    if (waiting === 0) { assert.equal(pipeline.recovery(), null); continue; }
    assert.deepEqual(pipeline.recovery(), { waited: waiting, stored: 0, seconds: 0, done: false });
    let last = 0;
    while (!pipeline.recovery()!.done) {
      pipeline.step(1 / 16);
      const now = pipeline.recovery()!;
      assert.ok(now.stored >= last && now.stored <= now.waited);
      last = now.stored;
      assert.ok(now.seconds < 20, `seed ${seed}: ${now.waited} reports took more than 20 s`);
    }
    assert.ok(pipeline.counters().stored >= before + waiting);
    const { seconds } = pipeline.recovery()!;
    pipeline.step(30);
    assert.equal(pipeline.recovery()!.seconds, seconds, 'the clock of a finished recovery stands still');
    pipeline.setWorker(false);
    assert.equal(pipeline.recovery(), null, 'a new outage ends the old story');
    pipeline.reset();
    assert.equal(pipeline.recovery(), null);
  }
});
