import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { describe, test } from 'node:test';
import { creativeCopy } from '../../src/creative/copy.ts';
import { createAutopilot, type Pilot } from '../../src/creative/game/autopilot.ts';
import { buildCourse } from '../../src/creative/game/course.ts';
import { PHYSICS_STEP, RIDE_SECONDS, Ride, type RideEvent } from '../../src/creative/game/ride.ts';
import { openingShot, restingShot, riderDistance } from '../../src/creative/opening/shots.ts';
import { writeName } from '../../src/creative/opening/lettering.ts';
import { LOWEST_QUALITY, QualityGovernor } from '../../src/creative/quality.ts';

const course = buildCourse();

/** Presses and lets go at random, the same way every time for the same seed. */
function randomPilot(seed: number): Pilot {
  let state = seed;
  let pressed = false;
  let stepsLeft = 0;
  return () => {
    if (stepsLeft-- === 0) {
      state = (state * 1664525 + 1013904223) >>> 0;
      stepsLeft = 12 + ((state >>> 8) % 70);
      pressed = !pressed;
    }
    return pressed;
  };
}

/** Knows what to do, but does it a little late, like a person. */
function latePilot(delay: number): Pilot {
  const pilot = createAutopilot(course, 'flips');
  const decisions: boolean[] = [];
  return (ride) => {
    decisions.push(pilot(ride));
    return decisions.length > delay / PHYSICS_STEP ? decisions.shift()! : false;
  };
}

/** Rides to the end of the clock, checking on every step that the numbers make sense. */
function rideWith(pilot: Pilot): { ride: Ride; events: RideEvent[]; steps: number } {
  const events: RideEvent[] = [];
  const ride = new Ride(course, (event) => events.push(event));
  let steps = 0;
  while (!ride.finished && steps < 100_000) {
    ride.step(pilot(ride));
    steps++;
    if (![...ride.position, ride.angle, ride.currentSpeed, ride.score].every(Number.isFinite)) assert.fail(`not a number at step ${steps}`);
  }
  return { ride, events, steps };
}

const average = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

describe('game rules', () => {
  const seeds = Array.from({ length: 12 }, (_, i) => (i + 1) * 7919);
  const styles: Record<string, Pilot[]> = {
    untouched: [() => false],
    held: [() => true],
    random: seeds.map(randomPilot),
    jumps: [createAutopilot(course, 'jumps')],
    flips: [createAutopilot(course, 'flips')],
    late: [0.15, 0.2, 0.25, 0.3].map(latePilot),
  };
  const results = Object.fromEntries(Object.entries(styles).map(([name, pilots]) => [name, pilots.map(rideWith)]));
  const score = (style: string): number => average(results[style]!.map(({ ride }) => ride.score));

  test('every ride lasts 45 seconds and ends before the track does', () => {
    for (const [style, rides] of Object.entries(results)) {
      for (const { ride, events, steps } of rides) {
        assert.ok(Math.abs(steps * PHYSICS_STEP - RIDE_SECONDS) < 0.02, `${style}: ${steps} steps`);
        assert.ok(ride.position[0] < course.endX - 25, `${style} reached ${ride.position[0]} of ${course.endX}`);
        assert.equal(events.filter(({ type }) => type === 'finish').length, 1);
      }
    }
  });

  test('playing better scores more', () => {
    assert.ok(score('jumps') > score('untouched') * 1.2);
    assert.ok(score('flips') > score('jumps'));
    assert.ok(score('flips') > score('random') * 1.5);
  });

  test('following the hints up to 0.3 s late still beats pressing at random', () => {
    assert.ok(score('late') > score('random'), `${score('late')} against ${score('random')}`);
  });

  test('the same presses give the same ride', () => {
    const [first, second] = [rideWith(randomPilot(42)), rideWith(randomPilot(42))];
    assert.deepEqual(first.events, second.events);
    assert.deepEqual(first.ride.position, second.ride.position);
  });

  test('the score never goes below zero and the combo stops at five', () => {
    const ride = new Ride(course);
    const pilot = createAutopilot(course, 'flips');
    while (!ride.finished) {
      ride.step(pilot(ride));
      assert.ok(ride.score >= 0 && ride.combo >= 1 && ride.combo <= 5);
    }
    assert.ok(ride.flips > 0);
  });
});

describe('opening', () => {
  const layouts = [
    { track: writeName(['danilo']), rows: 1, frame: { aspect: 1.6, tall: false, coveredTop: 0, coveredBottom: 0.35 } },
    { track: writeName(['da', 'ni', 'lo']), rows: 3, frame: { aspect: 390 / 844, tall: true, coveredTop: 0, coveredBottom: 0.35 } },
  ];

  for (const { track, rows, frame } of layouts) {
    test(`the name on ${rows} row(s) is one line with evenly spaced points`, () => {
      assert.equal(track.lines.length, rows);
      for (let i = 1; i < track.points.length; i++) {
        const [a, b] = [track.points[i - 1]!, track.points[i]!];
        const gap = Math.hypot(...a.position.map((value, axis) => value - b.position[axis]!));
        assert.ok(Math.abs(gap - track.step) < track.step * 0.05, `gap ${gap} at point ${i}`);
        assert.ok(Math.abs(Math.hypot(...b.normal) - 1) < 1e-6);
        assert.ok(b.normal.reduce((sum, value, axis) => sum + value * a.normal[axis]!, 0) > 0.8, `the board flips over at point ${i}`);
      }
    });

    test(`scrolling moves the rider forward and the camera without jumps, on ${rows} row(s)`, () => {
      const rest = restingShot(track, frame);
      const shotAt = (progress: number) => openingShot(track, rest, frame.tall, { progress, distance: riderDistance(track, rest, progress), riderVisible: true, lean: [0, 0] });
      let distance = riderDistance(track, rest, 0);
      let { eye } = shotAt(0);
      for (let i = 1; i <= 1000; i++) {
        const next = riderDistance(track, rest, i / 1000);
        const shot = shotAt(i / 1000);
        assert.ok(next >= distance);
        assert.ok(Math.hypot(...shot.eye.map((value, axis) => value - eye[axis]!)) < 0.5, `camera jump at ${i / 10}%`);
        distance = next;
        eye = shot.eye;
      }
      assert.ok(Math.hypot(eye[0] - track.hole[0], eye[1] - track.hole[1]) < 0.01, 'ends in the middle of the "o"');
    });
  }
});

describe('quality governor', () => {
  /** Runs `seconds` of frames whose duration depends on the resolution, and returns every scale it passed through. */
  function run(frameTime: (scale: number) => number, seconds: number): number[] {
    const governor = new QualityGovernor();
    const scales = [1];
    for (let now = 0; now < seconds; now += frameTime(governor.scale)) {
      if (governor.sample(frameTime(governor.scale), now * 1000)) scales.push(governor.scale);
    }
    return scales;
  }

  test('leaves a fast device alone', () => assert.deepEqual(run(() => 1 / 60, 60), [1]));

  test('lowers the resolution only until the frames fit', () => {
    const scales = run((scale) => Math.max(1 / 60, 0.03 * scale * scale), 60);
    assert.equal(scales.length, 2);
    assert.ok(scales.at(-1)! < 1);
  });

  test('never goes below the lowest quality', () => {
    assert.ok(Math.min(...run((scale) => 0.2 * scale * scale, 120)) >= LOWEST_QUALITY);
  });

  test('gives the resolution back when the screen is capped at 30 frames', () => {
    const scales = run(() => 1 / 30, 120);
    assert.equal(scales.at(-1), 1);
    assert.equal(scales.length, 5, 'three steps down, one back up, then it stops trying');
  });
});

describe('copy', () => {
  const texts = (value: unknown): string[] =>
    typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(texts) : [];

  test('both languages have the same number of texts and none is empty', () => {
    const [en, pt] = [texts(creativeCopy('en')), texts(creativeCopy('pt'))];
    assert.equal(en.length, pt.length);
    for (const text of [...en, ...pt]) assert.ok(text.trim());
  });
});

test('every file the module asks for exists', () => {
  const folder = new URL('../../src/creative/media/', import.meta.url);
  const files = ['rider', 'rider-small', 'canyon', 'opening-wide', 'opening-tall', ...['start', 'jump', 'village', 'finish'].flatMap((scene) => [`${scene}-first`, `${scene}-final`])];
  for (const file of files) assert.ok(existsSync(new URL(`${file}.webp`, folder)), file);
  assert.ok(existsSync(new URL('canyon.mp4', folder)));
});
