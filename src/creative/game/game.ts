/** The game on the page: one button, a score, a canyon. The rules live in ride.ts and the drawing in render/. */
import type { CreativeCopy, Hint } from '../copy.ts';
import { fitCanvas, h, isSmallScreen, pixelDensity, showWhole } from '../dom.ts';
import { createFrameLoop, LONGEST_FRAME } from '../frame-loop.ts';
import { loadRiderSheet, media } from '../media.ts';
import { QualityGovernor } from '../quality.ts';
import { createRenderer, FULLY_ASSEMBLED, type Renderer, type Structure } from '../render/renderer.ts';
import { nextTask } from '../render/slices.ts';
import { createAutopilot, type Pilot } from './autopilot.ts';
import { buildCourse, type Course } from './course.ts';
import { Dust } from './dust.ts';
import { listenToOneButton } from './one-button.ts';
import { METRES_PER_UNIT, PHYSICS_STEP, Ride, RIDE_SECONDS, type RideEvent } from './ride.ts';
import { ChaseCamera, FOV, riderPose, SUN, SUN_RADIUS } from './shots.ts';
import { createSound } from './sound.ts';

type Mode = 'menu' | 'playing' | 'over';

/** What the game measured about itself in the last second. */
export interface GameReading {
  readonly steps: number;
  readonly frames: number;
  /** Share of the full resolution, 0 to 1. */
  readonly scale: number;
}

export interface Game {
  readonly element: HTMLElement;
  /** Builds the canyon if it is not there yet. Resolves to false when this browser cannot show it. */
  prepare(): Promise<boolean>;
  /** Moves the keyboard to the button that starts the game. */
  focus(): void;
  dispose(): void;
}

export interface GameOptions {
  readonly copy: CreativeCopy;
  readonly reducedMotion: boolean;
  readonly onReady: () => void;
  readonly onPlaying: (playing: boolean) => void;
  readonly onReading: (reading: GameReading) => void;
}

const RECORD_KEY = 'descent-record';
const RING_RADIUS = 0.72;
/** Beginners get instructions during this first part of the ride. */
const LESSON_SECONDS = 14;
/** Shortest time a hint stays, so quick changes can be read. */
const HINT_SECONDS = 0.22;
const NOTICE_MS = 1500;
/** With reduced motion the menu shows this moment of the demo: the bike in the air. */
const STILL_SECONDS = 3.1;

function readRecord(): number {
  try {
    return Number(localStorage.getItem(RECORD_KEY)) || 0;
  } catch {
    return 0; // storage may be blocked, for example in private windows
  }
}

function saveRecord(points: number): void {
  try {
    localStorage.setItem(RECORD_KEY, String(points));
  } catch {
    // the record then lasts until the page closes
  }
}

export function mountGame(host: HTMLElement, { copy, reducedMotion, onReady, onPlaying, onReading }: GameOptions): Game {
  const text = copy.game;
  const listeners = new AbortController();
  const { signal } = listeners;
  const number = new Intl.NumberFormat(copy.locale, { maximumFractionDigits: 0 });

  /* ---------- markup ---------- */

  const canvas = h('canvas', { tabindex: -1, role: 'img', 'aria-label': text.scene });
  const playButton = h('button', { type: 'button', class: 'cr-button' }, text.play);
  const title = h('h2', { id: 'descent-game-title' }, text.title);
  const steps = text.steps.map(([gesture, effect]) => h('li', {}, h('b', {}, gesture), ` ${effect}`));
  const controls = h('p', { class: 'cr-game-controls' }, text.controls[matchMedia('(hover: hover)').matches ? 'mouse' : 'touch']);
  const menu = h('div', { class: 'cr-game-menu' },
    title,
    h('ul', { class: 'cr-game-steps' }, ...steps),
    h('div', { class: 'cr-game-actions' }, playButton, h('a', { href: '#descent-evolution', class: 'cr-button cr-button-quiet' }, text.carryOn)),
    controls);

  const score = h('b', {}, '0');
  const combo = h('i');
  const clock = h('p', { class: 'cr-hud-clock' }, String(RIDE_SECONDS));
  const timeBar = h('div', { class: 'cr-hud-time' });
  const hud = h('div', { class: 'cr-hud', 'aria-hidden': 'true' }, timeBar, h('p', { class: 'cr-hud-score' }, score, combo), clock);
  const notices = h('div', { class: 'cr-notices', 'aria-hidden': 'true' });
  const hint = h('p', { class: 'cr-hint', 'aria-hidden': 'true' });
  const soundButton = h('button', { type: 'button', 'aria-pressed': 'false' }, text.sound);
  const quitButton = h('button', { type: 'button' }, text.quit);
  const tools = h('div', { class: 'cr-game-tools' }, soundButton, quitButton);

  const demoButton = h('button', { type: 'button' }, text.stopDemo);
  const demoTools = h('div', { class: 'cr-game-tools cr-demo-tools' }, demoButton);

  const total = h('b', {}, '0');
  const summary = h('p', { role: 'status' });
  const againButton = h('button', { type: 'button', class: 'cr-button' }, text.again);
  const result = h('div', { class: 'cr-game-result' },
    h('p', { class: 'cr-game-total' }, total, ` ${text.points}`),
    summary,
    h('div', { class: 'cr-game-actions' }, againButton, h('a', { href: '#descent-evolution', class: 'cr-button cr-button-quiet' }, text.toEvolution)));

  const section = h('section', { class: 'cr-game', id: 'descent-game', 'aria-labelledby': 'descent-game-title', 'data-mode': 'menu' },
    canvas, menu, ...(reducedMotion ? [] : [demoTools]), hud, notices, hint, tools, result);
  section.style.setProperty('--cr-still', `url("${media.canyonStill}")`);
  host.replaceChildren(section);

  /* ---------- state ---------- */

  const small = isSmallScreen();
  const quality = new QualityGovernor();
  const camera = new ChaseCamera();
  const dust = new Dust();
  const sound = createSound();
  let mode: Mode = 'menu';
  let renderer: Renderer | null = null;
  let course: Course | null = null;
  let tracks: Structure[] = [];
  let rings: Structure[] = [];
  let ride: Ride | null = null;
  let demoPilot: Pilot = () => false;
  let teacher: Pilot | null = null;
  let demoStopped = reducedMotion;
  let record = readRecord();
  let time = 0;
  let unplayedTime = 0;
  let shownScore = 0;
  let disposed = false;

  const button = listenToOneButton(canvas, () => mode === 'playing', signal);

  function setMode(next: Mode): void {
    mode = next;
    section.dataset.mode = next;
    onPlaying(next === 'playing');
  }

  function newRide(listener?: (event: RideEvent) => void): void {
    if (!course) return;
    ride = new Ride(course, listener);
    demoPilot = createAutopilot(course, 'flips');
    camera.reset();
    dust.clear();
    unplayedTime = 0;
    shownScore = 0;
    button.release();
  }

  /* ---------- what happens in the ride becomes words, dust and sound ---------- */

  function announce(words: string, tone: 'plain' | 'big' = 'plain'): void {
    const notice = h('p', { class: `cr-notice-${tone}` }, words);
    notices.append(notice);
    while (notices.childElementCount > 3) notices.firstElementChild?.remove();
    setTimeout(() => notice.remove(), NOTICE_MS);
  }

  function react(event: RideEvent): void {
    if (!ride) return;
    const [x, y] = ride.position;
    switch (event.type) {
      case 'jump':
        sound.play('jump');
        break;
      case 'flip':
        announce(`${text.flips[Math.min(event.flips, 3) - 1]}  +${event.gained}`, 'big');
        sound.play('flip');
        break;
      case 'ring':
        announce(`+${event.gained}`);
        dust.puff(10, 1.6, [x, y + 0.4, 0], ride.speed);
        sound.play('ring');
        break;
      case 'clean-landing':
        announce(`${text.cleanLanding}  +${event.gained}`);
        break;
      case 'touchdown':
        camera.jolt(Math.min(0.6, event.impact * 0.09));
        dust.puff(Math.min(16, 3 + Math.floor(event.impact * 3)), 0.5 + event.impact * 0.12, ride.position, ride.speed);
        sound.play('touchdown', Math.min(1, event.impact / 5));
        break;
      case 'crash':
        announce(event.lost > 0 ? `${text.crash[event.cause]}  −${event.lost}` : text.crash[event.cause]);
        camera.jolt(1);
        dust.puff(26, 2, ride.position, ride.speed);
        sound.play('crash');
        break;
      case 'finish':
        finish(ride);
        break;
    }
  }

  /* ---------- playing ---------- */

  async function play(): Promise<void> {
    playButton.textContent = text.preparing;
    playButton.setAttribute('aria-disabled', 'true');
    const ready = await prepare();
    playButton.textContent = text.play;
    playButton.removeAttribute('aria-disabled');
    if (!ready || !course || disposed) return;

    newRide(react);
    teacher = record ? null : createAutopilot(course, 'flips');
    notices.replaceChildren();
    showHint(null);
    setMode('playing');
    sound.resume();
    canvas.focus({ preventScroll: true });
    showWhole(section);
    loop.request();
  }

  function finish(done: Ride): void {
    setMode('over');
    const isRecord = done.score > record;
    if (isRecord) {
      record = done.score;
      saveRecord(record);
    }
    total.textContent = number.format(done.score);
    const speed = number.format(done.topSpeed * METRES_PER_UNIT * 3.6);
    const facts = text.summary({ metres: number.format(done.metres), flips: done.flips, speed });
    summary.textContent = `${facts} ${isRecord ? text.newRecord : text.record(number.format(record))}`;
    // The finger may still be pressing: wait a moment before offering the button that starts again.
    setTimeout(() => {
      if (mode === 'over') againButton.focus({ preventScroll: true });
    }, 700);
  }

  function quit(moveFocus: boolean): void {
    if (mode !== 'playing') return;
    setMode('menu');
    sound.pause();
    newRide();
    if (moveFocus) playButton.focus({ preventScroll: true });
    loop.request();
  }

  for (const starter of [playButton, againButton]) starter.addEventListener('click', () => void play(), { signal });
  quitButton.addEventListener('click', () => quit(true), { signal });
  demoButton.addEventListener('click', () => {
    demoStopped = !demoStopped;
    demoButton.textContent = demoStopped ? text.startDemo : text.stopDemo;
    loop.request();
  }, { signal });
  // The browser would centre a focused button, and that scrolls the game back into the opening, which hides these buttons.
  for (const group of [tools, demoTools]) group.addEventListener('focusin', () => showWhole(section), { signal });
  soundButton.addEventListener('click', () => {
    soundButton.setAttribute('aria-pressed', String(sound.toggle()));
    if (mode === 'playing') sound.resume();
  }, { signal });
  addEventListener('keydown', (event) => {
    if (event.key === 'Escape') quit(true);
  }, { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) sound.pause();
    else if (mode === 'playing') sound.resume();
  }, { signal });

  /* ---------- the lesson: on the first ride, the game says when to press ---------- */

  let shownHint: Hint | null = null;
  let hintSince = 0;
  function showHint(next: Hint | null): void {
    shownHint = next;
    hintSince = time;
    hint.textContent = next ? text.hints[next] : '';
    hint.dataset.hint = next ?? '';
  }
  function teach(current: Ride): void {
    let next: Hint | null = null;
    if (teacher && current.timeLeft > RIDE_SECONDS - LESSON_SECONDS && !current.crash) {
      const press = teacher(current);
      if (current.grounded) next = press ? 'hold' : 'release';
      else if (press) next = 'flip';
      else if (current.spin > 1) next = 'release';
    }
    if (next !== shownHint && time - hintSince > HINT_SECONDS) showHint(next);
    // The hint lights up while the visitor does what it says.
    hint.classList.toggle('cr-followed', shownHint !== null && button.held === (shownHint !== 'release'));
  }

  /* ---------- every frame ---------- */

  /** The second being measured. A stall, or coming back to the page, starts it again. */
  const second = { played: 0, steps: 0, frames: 0 };
  function measureItself(steps: number, dt: number): void {
    const stalled = dt >= LONGEST_FRAME;
    if (!stalled) {
      second.played += dt;
      second.steps += steps;
      second.frames++;
      if (second.played < 1) return;
      onReading({ steps: Math.round(second.steps / second.played), frames: Math.round(second.frames / second.played), scale: quality.scale });
    }
    Object.assign(second, { played: 0, steps: 0, frames: 0 });
  }

  /** Physics always advances in steps of 1/120 s. The time that does not fill a step waits for the next frame. */
  function advance(current: Ride, dt: number): number {
    const pressed = (): boolean => (mode === 'playing' ? button.held : mode === 'menu' && demoPilot(current));
    let steps = 0;
    for (unplayedTime += dt; unplayedTime >= PHYSICS_STEP; unplayedTime -= PHYSICS_STEP) {
      current.step(pressed());
      steps++;
    }
    return steps;
  }

  function updateHud(current: Ride, dt: number): void {
    shownScore += (current.score - shownScore) * Math.min(1, dt * 12);
    score.textContent = number.format(shownScore);
    combo.textContent = current.combo > 1 ? `×${current.combo}` : '';
    clock.textContent = `${Math.ceil(current.timeLeft)} s`;
    timeBar.style.scale = `${current.timeLeft / RIDE_SECONDS} 1`;
  }

  function draw(current: Ride, dt: number): void {
    if (!renderer || !course) return;
    if (current.grounded && current.speed > 4.5 && Math.random() < dt * (current.held ? 40 : 16)) dust.puff(1, 0.45, current.position, current.speed);
    dust.advance(dt);
    const { eye, target, tall } = camera.view(current, { aspect: canvas.width / canvas.height, menu: mode !== 'playing', time, dt });
    const from = eye[0] - 6;
    const to = eye[0] + (tall ? 44 : 30);
    const inView = (structure: Structure): boolean => structure.endX > from && structure.startX < to;
    renderer.draw({
      eye,
      target,
      fov: FOV,
      shiftY: 0,
      sun: SUN,
      sunRadius: SUN_RADIUS,
      time,
      assembled: FULLY_ASSEMBLED,
      structures: [...tracks.filter(inView), ...rings.filter((ring, i) => !current.ringsTaken.has(i) && inView(ring))],
      rider: riderPose(current, time),
      floor: course.floorAt(eye[0] + 8),
      dust: dust.data(),
    });
  }

  function frame(dt: number, now: number): boolean {
    if (!renderer || !ride) return false;
    const resting = demoStopped && mode === 'menu';
    if (!resting) {
      time += dt;
      const steps = advance(ride, dt);
      measureItself(steps, dt);
      if (mode === 'menu' && ride.finished) newRide(); // the demo starts over
    }
    draw(ride, dt);
    if (mode === 'playing') {
      teach(ride);
      updateHud(ride, dt);
      sound.wind(ride.currentSpeed, ride.grounded);
    }
    if (quality.sample(dt, now)) measure();
    return !resting;
  }
  const loop = createFrameLoop(section, frame);

  function measure(): void {
    if (renderer) fitCanvas(canvas, pixelDensity(small ? 2 : 1.75) * quality.scale);
  }
  const resizes = new ResizeObserver(() => {
    measure();
    loop.request();
  });
  resizes.observe(canvas);

  /* ---------- building the canyon ---------- */

  function showUnavailable(): void {
    section.classList.add('cr-unavailable');
    title.textContent = text.unavailable.title;
    controls.textContent = text.unavailable.text;
  }

  async function build(): Promise<boolean> {
    const sheet = loadRiderSheet(small).catch((error: unknown) => {
      console.warn(error); // playable without the picture of the rider, so this does not stop the game
      return null;
    });
    const made = await createRenderer(canvas, { world: 'canyon', light: small }).catch((error: unknown) => {
      console.warn(error);
      return null;
    });
    if (disposed || !made) {
      made?.dispose();
      if (!made) showUnavailable();
      return false;
    }
    renderer = made; // from here on, dispose() frees it
    await nextTask();
    if (disposed) return false;
    course ??= buildCourse();
    tracks = [];
    for (const stretch of course.stretches) {
      await nextTask(8); // one stretch at a time, so the page keeps scrolling
      if (disposed) return false;
      tracks.push(made.addTrack({ ...stretch, floorAt: course.floorAt }, small ? 0.13 : 0.1));
    }
    rings = course.rings.map(([x, y]) => made.addRing(x, y, RING_RADIUS));
    const picture = await sheet;
    if (disposed) return false;
    if (picture) made.setRider(picture);
    await nextTask(); // the first picture is the slowest one to draw
    if (disposed) return false;
    if (!ride) {
      newRide();
      if (reducedMotion) advance(ride!, STILL_SECONDS);
    }
    measure();
    draw(ride!, 0);
    section.classList.add('cr-ready');
    loop.request();
    onReady();
    return true;
  }
  let building: Promise<boolean> | null = null;
  const prepare = (): Promise<boolean> => (building ??= build());

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    quit(false);
    renderer = null;
    section.classList.remove('cr-ready');
  }, { signal });
  canvas.addEventListener('webglcontextrestored', () => {
    building = build();
  }, { signal });

  // The canyon is built when the visitor is on the way to it, not when the page opens.
  const approach = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) void prepare();
  }, { rootMargin: '220% 0px' });
  approach.observe(section);
  // Leaving in the middle of a ride ends it: nobody wants to lose points to a game that is not on the screen.
  const presence = new IntersectionObserver((entries) => {
    if (entries.at(-1)?.isIntersecting === false) quit(false);
  });
  presence.observe(section);

  return {
    element: section,
    prepare,
    focus: () => playButton.focus({ preventScroll: true }),
    dispose() {
      disposed = true;
      listeners.abort();
      loop.dispose();
      resizes.disconnect();
      approach.disconnect();
      presence.disconnect();
      sound.dispose();
      renderer?.dispose();
      renderer = null;
      section.remove();
    },
  };
}
