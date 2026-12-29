/** Private page to look at the world while building it. Not part of the site. */
import type { CapsuleView, World } from '../../src/contracts.ts';
import { HOUSES, JUNCTIONS, STREETS, TODAY, findRoute } from '../../src/sim/routing.ts';
import { createPipeline } from '../../src/sim/pipeline.ts';
import { createWorld } from '../../src/world/index.ts';

const query = new URLSearchParams(location.search);
const canvas = document.querySelector('canvas') as HTMLCanvasElement;
const started = performance.now();
const tasks: number[] = [];
new PerformanceObserver((list) => { for (const e of list.getEntries()) tasks.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: true });

const make = (id: number, over: Partial<CapsuleView>): CapsuleView => ({ id, room: null, segment: null, progress: 0, slot: 0, kind: 'position', attempt: 1, ...over });
/** A fixed moment of the pipeline that shows every kind of capsule and every place. */
const MOMENT: readonly CapsuleView[] = [
  make(1, { segment: 'street>gate', progress: 0.3 }),
  make(2, { segment: 'street>gate', progress: 0.62 }),
  make(3, { room: 'gate' }),
  make(4, { segment: 'gate>out', progress: 0.72, kind: 'duplicate' }),
  make(5, { segment: 'gate>queue', progress: 0.55 }),
  ...[0, 1, 2, 3, 4, 5, 6].map((slot) => make(10 + slot, { room: 'queue', slot, kind: slot === 3 ? 'late' : 'position', attempt: slot === 1 ? 3 : 1 })),
  make(20, { segment: 'queue>worker', progress: 0.45 }),
  make(21, { room: 'worker' }),
  make(22, { segment: 'worker>ledger', progress: 0.52, kind: 'late' }),
  make(23, { room: 'ledger' }),
  make(24, { segment: 'ledger>street', progress: 0.45, kind: 'decision' }),
  make(25, { segment: 'ledger>street', progress: 0.12, kind: 'decision' }),
];

/** What the site shows first: the same traffic, already running for the same time, as in src/client/bench.ts. */
function openingMoment(): readonly CapsuleView[] {
  const pipeline = createPipeline({ seed: 715 });
  pipeline.step(9);
  return pipeline.capsules();
}

const before = performance.now();
const world = createWorld(canvas, { mode: query.get('mode') === 'town' ? 'town' : 'section', reducedMotion: query.has('still'), onLost: () => { document.title = 'lost'; } }) as World;
Object.assign(window, { createTook: performance.now() - before });
if (!world) document.title = 'no-webgl';
else {
  world.setDepth(Number(query.get('depth') ?? 0));
  const route = findRoute(TODAY);
  if (route) world.setRoute(route, new Set());
  world.setMachines({ workerRunning: !query.has('worker-off'), ledgerRunning: !query.has('ledger-off'), stored: Number(query.get('stored') ?? 30) });
  if (query.has('live')) {
    const pipeline = createPipeline();
    let sent = 0;
    world.onFrame((dt) => {
      pipeline.step(dt);
      if ((sent += dt) > 1.1) { sent = 0; pipeline.send(); }
      world.setCapsules(pipeline.capsules());
      world.setMachines({ workerRunning: pipeline.workerRunning, ledgerRunning: pipeline.ledgerRunning, stored: pipeline.counters().stored });
    });
    Object.assign(window, { pipeline });
  } else world.setCapsules(query.has('opening') ? openingMoment() : MOMENT);
  let ready = false;
  let frames = 0;
  world.onFrame(() => { frames++; if (!ready) { ready = true; Object.assign(window, { readyAfter: performance.now() - started }); } });
  Object.assign(window, { world, tasks, frames: () => frames, findRoute, HOUSES, town: { JUNCTIONS, STREETS } });
}
