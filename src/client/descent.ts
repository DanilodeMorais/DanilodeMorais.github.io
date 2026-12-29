/** The section drawing behind the first part of the page: scrolling moves the camera, the simulation moves the capsules. */
import type { World } from '../contracts.ts';
import { TODAY, findRoute } from '../sim/routing.ts';
import { textBeside } from '../world/camera.ts';
import { createWorld } from '../world/index.ts';
import type { Bench } from './bench.ts';
import { depthAt } from './depth.ts';
import { all, one, watch, write } from './dom.ts';
import type { Motion } from './motion.ts';

/** With a still drawing, or without one, the simulation advances in steps of this many seconds. */
const STILL_STEP = 1;
const PLAIN_STEP = 0.25;
/** Then it also comes to rest: this many seconds after the last button, or when an outage has been worked off. */
const ATTENTION = 15;

export function mountDescent(host: HTMLElement, bench: Bench, motion: Motion): void {
  const canvas = one<HTMLCanvasElement>('[data-world="section"]', host);
  const readDepth = depthReader(host);
  const readDrop = dropReader(host);
  const place = placeSigns(host, canvas, bench);
  let seen = true;
  let nearBench = false;
  watch(host, '0px', (visible) => { seen = visible; });
  watch(one('[data-panel]', host), '0px', (visible) => { nearBench = visible; });

  let attention = 0;
  bench.onAct(() => { attention = ATTENTION; });
  /** Without a moving picture nothing runs by itself: the numbers only change after the visitor pressed something. */
  const stepAfterAct = (dt: number): boolean => {
    if ((attention <= 0 && !bench.recovering) || document.hidden) return false;
    attention -= dt;
    bench.step(dt);
    return true;
  };

  const world = createWorld(canvas, { mode: 'section', reducedMotion: motion.reduced, onLost: withoutDrawing });
  if (!world) return withoutDrawing();
  motion.govern(world);

  const route = findRoute(TODAY);
  if (route) world.setRoute(route, new Set());

  let depth = 0;
  const draw = (): void => {
    depth = motion.still ? Math.round(readDepth()) : readDepth();
    world.setDepth(depth, motion.still ? 0 : readDrop());
    host.toggleAttribute('data-whole', depth > 4.35);
    world.setCapsules(bench.pipeline.capsules());
    const { workerRunning, ledgerRunning } = bench.pipeline;
    world.setMachines({ workerRunning, ledgerRunning, stored: bench.pipeline.counters().stored });
  };
  draw();
  world.onFrame((dt) => {
    host.dataset['worldReady'] = '';
    if (!motion.still) {
      bench.step(dt);
      draw();
    }
    // The names stand where the picture was last drawn, and this runs before drawing: a picture that jumps needs them after.
    if (motion.still) requestAnimationFrame(() => place(world, depth));
    else place(world, depth);
  });

  // While it stands still, the picture is composed again when the page stops at another level, and next to the controls
  // once a second after a button was pressed, because the visitor is waiting for the outcome.
  const redraw = (): void => { if (motion.still) draw(); };
  addEventListener('scroll', redraw, { passive: true });
  bench.onAct(redraw);
  setInterval(() => {
    if (motion.still && nearBench && stepAfterAct(STILL_STEP)) draw();
  }, STILL_STEP * 1000);

  function withoutDrawing(): void {
    delete host.dataset['worldReady'];
    setInterval(() => { if (seen) stepAfterAct(PLAIN_STEP); }, PLAIN_STEP * 1000);
  }
}

/** Reads the scroll position as a depth. Beside the drawing a text is read in the middle of the screen; under it, lower. */
function depthReader(host: HTMLElement): () => number {
  const texts = all('[data-level] .level-text', host);
  const panel = one('[data-panel]', host);
  return () => {
    const height = innerHeight;
    const line = height * (textBeside() ? 0.52 : 0.74);
    const distances = texts.map((text) => {
      const { top, height: size } = text.getBoundingClientRect();
      return top + size / 2 - line;
    });
    distances.push(panel.getBoundingClientRect().top - height * (textBeside() ? 0.12 : 0.3));
    return depthAt(distances);
  };
}

/** In a tall window the whole section comes in with the panel and stops where the controls need it. */
function dropReader(host: HTMLElement): () => number {
  const panel = one('[data-panel]', host);
  return () => (textBeside() ? 0 : Math.min(0.5, Math.max(-0.6, panel.getBoundingClientRect().top / innerHeight - 0.12)));
}

/** The names of the rooms, written on the drawing while the whole section is in view, each with what matters there. */
function placeSigns(host: HTMLElement, canvas: HTMLElement, { pipeline, words }: Bench): (world: World, depth: number) => void {
  const board = document.createElement('div');
  board.className = 'signs';
  board.ariaHidden = 'true';
  board.hidden = true;
  const signs = (['gate', 'queue', 'worker', 'ledger'] as const).map((room) => {
    const element = document.createElement('p');
    board.append(element);
    return { room, element, name: one(`#level-${room} .level-name`, host).textContent ?? '' };
  });
  canvas.after(board);

  return (world, depth) => {
    board.hidden = depth < 4.7;
    if (board.hidden) return;
    const waiting = pipeline.capsules().filter(({ room }) => room === 'queue').length;
    for (const { room, element, name } of signs) {
      const at = world.locate({ sign: room });
      element.hidden = at === null;
      if (at) element.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
      const stopped = (room === 'worker' && !pipeline.workerRunning) || (room === 'ledger' && !pipeline.ledgerRunning);
      write(element, stopped ? words.log[`${room}-down`] : room === 'queue' && waiting > 0 ? `${name}: ${waiting}` : name);
      element.toggleAttribute('data-stopped', stopped);
    }
  };
}
