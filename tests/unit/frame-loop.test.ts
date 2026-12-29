import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { createScope, frameLoop } from '../../src/exhibits/kit.ts';

/** The parts of a browser that the clock of a drawing needs, moved by hand. */
let now = 0;
let frame: ((time: number) => void) | null = null;
const real = globalThis.performance.now;

beforeEach(() => {
  now = 1000;
  frame = null;
  performance.now = () => now;
  Object.assign(globalThis, {
    document: Object.assign(new EventTarget(), { hidden: false }),
    requestAnimationFrame: (callback: (time: number) => void) => { frame = callback; return 1; },
    cancelAnimationFrame: () => { frame = null; },
    IntersectionObserver: class {
      private readonly callback: (entries: readonly { isIntersecting: boolean }[]) => void;
      constructor(callback: (entries: readonly { isIntersecting: boolean }[]) => void) { this.callback = callback; }
      observe(): void { this.callback([{ isIntersecting: true }]); }
      disconnect(): void {}
    },
  });
});
afterEach(() => { performance.now = real; });

/** Draws the next frame with the time that the browser puts on it. */
function draw(time: number): void {
  const callback = frame;
  frame = null;
  callback?.(time);
}

test('the clock of a drawing never runs backwards, even when the frame is older than the click', () => {
  const steps: number[] = [];
  const loop = frameLoop(createScope(), {} as Element, (dt) => { steps.push(dt); });
  loop.start();
  draw(now - 12);
  draw(now + 4);
  draw(now + 20);
  assert.equal(steps[0], 0);
  assert.ok(steps.every((dt) => dt >= 0));
  assert.ok(Math.abs(steps[2]! - 0.016) < 1e-9);
});

test('a drawing that was away does not leap, and stops when it says that it is done', () => {
  const steps: number[] = [];
  const loop = frameLoop(createScope(), {} as Element, (dt) => { steps.push(dt); return steps.length < 3; });
  loop.start();
  draw(now + 16);
  draw(now + 60_000);
  assert.ok(steps.every((dt) => dt <= 0.1));
  draw(now + 60_016);
  assert.equal(loop.running, false);
  assert.equal(frame, null);
});
