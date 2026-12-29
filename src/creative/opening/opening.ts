/** The first screen: ties scrolling to the ride along the name and to the crossing of the "o". */
import type { CreativeCopy } from '../copy.ts';
import { fitCanvas, h, isSmallScreen, pixelDensity } from '../dom.ts';
import { createFrameLoop } from '../frame-loop.ts';
import { clamp, ease } from '../geometry/numbers.ts';
import { loadBitmap, loadRiderSheet, media } from '../media.ts';
import { QualityGovernor } from '../quality.ts';
import { createRenderer, type Renderer, type Structure } from '../render/renderer.ts';
import { nextTask } from '../render/slices.ts';
import { writeName, type NameTrack } from './lettering.ts';
import { FOV, openingPortal, openingShot, restingShot, riderDistance, type RestingShot } from './shots.ts';

export interface Opening {
  readonly element: HTMLElement;
  /** The game covers this picture once the visitor has gone through the "o". From then on there is nothing to draw here. */
  setCovered(covered: boolean): void;
  dispose(): void;
}

export interface OpeningOptions {
  readonly copy: CreativeCopy;
  readonly reducedMotion: boolean;
  /** `h1` when the page has no other main title. */
  readonly titleTag: 'h1' | 'h2';
  readonly onSkip: () => void;
  /** Called when the visitor arrives at the end of the crossing, and when he goes back. */
  readonly onArrival: (arrived: boolean) => void;
  /** Called when the opening is only a picture: there is no crossing to do. */
  readonly onStill: () => void;
}

const BOARD_SPACING = 0.088;
/** Seconds the track takes to build itself, and then the rider to arrive. */
const BUILD_SECONDS = 2.6;
const ENTRANCE_SECONDS = 2.3;
const ENTRANCE_DISTANCE = 3.4;
/** Seconds of the ride when the button does the scrolling. */
const RIDE_SECONDS = 15;

/** On a tall screen the title of the page stands on the first pixels of the sky. */
const PAGE_TITLE = 64;

type Shape = 'wide' | 'tall';
const ROWS: Readonly<Record<Shape, readonly string[]>> = { wide: ['danilo'], tall: ['da', 'ni', 'lo'] };
const screenShape = (): Shape => (innerWidth / innerHeight < 0.8 ? 'tall' : 'wide');

/** Scrolling ends on whole pixels, so the last one may never be reached exactly. */
const ARRIVED = 0.998;
const FILM = { load: 0.3, rewind: 0.62, play: 0.72 } as const;
/** Parts of the ride during which each plate is shown. */
const PLATES = [[0.2, 0.36], [0.4, 0.55], [0.59, 0.72]] as const;

/** Any of these means the visitor wants the page back while the button is scrolling it. */
const TAKEOVER_EVENTS = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;

/** Phones only show the first sentence; the plates along the ride say the rest. */
function sentences(text: string): readonly [string, string] {
  const cut = text.search(/[.?] /) + 1;
  return [text.slice(0, cut), text.slice(cut)];
}

export function mountOpening(host: HTMLElement, { copy, reducedMotion, titleTag, onSkip, onArrival, onStill }: OpeningOptions): Opening {
  const text = copy.opening;
  const listeners = new AbortController();
  const { signal } = listeners;

  /* ---------- markup ---------- */

  const canvas = h('canvas', { role: 'img', 'aria-label': text.scene });
  const [invitation, detail] = sentences(text.text);
  const paragraph = h('p', {}, invitation, h('span', { class: 'cr-more' }, detail));
  const rideButton = h('button', { type: 'button', class: 'cr-button' }, text.ride);
  const skipLink = h('a', { href: '#descent-game', class: 'cr-button cr-button-quiet cr-skip' }, text.skip);
  const pauseButton = h('button', { type: 'button', class: 'cr-pause' });
  const title = h('div', { class: 'cr-opening-title' }, h(titleTag, { id: 'descent-title' }, text.title), paragraph);
  const plates = h('ul', { class: 'cr-plates', 'aria-hidden': 'true' });
  const stage = h('div', { class: 'cr-stage' }, canvas, skipLink, pauseButton, plates, h('div', { class: 'cr-opening-foot' }, title, rideButton));
  const section = h('section', { class: 'cr-opening', id: 'descent-opening', 'aria-labelledby': 'descent-title', 'data-part': 'name' }, stage);
  host.replaceChildren(section);

  skipLink.addEventListener('click', (event) => {
    event.preventDefault();
    onSkip();
  }, { signal });

  // Whatever the page has above the opening pushes its words down. Large screens raise them by the same height.
  const raiseWords = (): void => section.style.setProperty('--cr-headroom', `${section.getBoundingClientRect().top + scrollY}px`);
  raiseWords(); // the observer comes a frame later, and the words would jump
  const headroom = new ResizeObserver(raiseWords);
  headroom.observe(document.body);
  signal.addEventListener('abort', () => headroom.disconnect());

  /** The opening as a picture: with reduced motion or without WebGL. */
  function showStill(): void {
    section.classList.add('cr-still');
    pauseButton.remove();
    paragraph.textContent = text.stillText;
    skipLink.textContent = text.toGame;
    canvas.replaceWith(h('picture', { class: 'cr-poster' },
      h('source', { srcset: media.openingTall, media: '(max-aspect-ratio: 4/5)' }),
      h('img', { src: media.openingWide, alt: text.scene, decoding: 'async' })));
    onStill();
  }
  if (reducedMotion) {
    showStill();
    return {
      element: section,
      setCovered() {},
      dispose() {
        listeners.abort();
        section.remove();
      },
    };
  }

  /* ---------- state ---------- */

  const small = isSmallScreen();
  const quality = new QualityGovernor();
  const pointer: [number, number] = [0, 0];
  const lean: [number, number] = [0, 0];
  let renderer: Renderer | null = null;
  let track: NameTrack | null = null;
  let structure: Structure | null = null;
  let rest: RestingShot | null = null;
  let shape: Shape | null = null;
  const names: Partial<Record<Shape, NameTrack>> = {};

  let progress = 0;
  let time = 0;
  let assembled = 0;
  let entrance = 0;
  let covered = false;
  /** Clouds and snow stand still; the ride still follows the scroll. */
  let paused = false;
  let arrived = false;
  let disposed = false;

  /** Writes the name for the shape of the screen and finds the camera that shows all of it. */
  function measure(): void {
    if (!renderer || !fitCanvas(canvas, pixelDensity(small ? 2 : 1.75) * quality.scale)) return;
    const wanted = screenShape();
    const isTall = wanted === 'tall';
    if (wanted !== shape) {
      shape = wanted;
      if (structure) renderer.remove(structure);
      track = names[shape] ??= writeName(ROWS[shape]);
      structure = renderer.addTrack(track, BOARD_SPACING);
      const parts = structure.boxes.toLocaleString(copy.locale);
      plates.replaceChildren(...text.plates(parts).map((plate) => h('li', {}, h('b', {}, plate.title), h('span', {}, plate.text))));
    }
    const height = canvas.clientHeight;
    const textHeight = stage.getBoundingClientRect().bottom - title.getBoundingClientRect().top;
    rest = restingShot(track!, {
      aspect: canvas.width / canvas.height,
      tall: isTall,
      coveredTop: isTall ? PAGE_TITLE / height : 0,
      coveredBottom: isTall ? (textHeight + 26) / height : 0,
    });
  }

  /* ---------- the film inside the "o" ---------- */

  let film: HTMLVideoElement | null = null;
  let filmTime = -1;
  /** The canyon only starts to move when the camera comes close, once per visit to that part of the ride. */
  function runFilm(): void {
    if (!film) {
      if (progress < FILM.load) return;
      film = h('video', { playsinline: true, preload: 'auto', src: media.canyonFilm });
      film.muted = true;
    }
    if (progress > FILM.play && film.paused && !film.ended) film.play().catch(() => {}); // refused by the browser: the still picture stays
    if (progress < FILM.rewind && film.currentTime > 0) {
      film.pause();
      film.currentTime = 0;
    }
    const hasNewPicture = film.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !film.seeking && film.currentTime !== filmTime;
    if (hasNewPicture && progress > FILM.rewind) {
      filmTime = film.currentTime;
      renderer?.setPortalPicture(film);
    }
  }

  /* ---------- every frame ---------- */

  const scrolled = (): number => {
    const value = clamp(-section.getBoundingClientRect().top / (section.offsetHeight - stage.offsetHeight), 0, 1);
    return value > ARRIVED ? 1 : value;
  };

  function announce(): void {
    const plate = PLATES.findIndex(([from, to]) => progress > from && progress < to);
    section.dataset.part = progress < 0.03 ? 'name' : progress >= ARRIVED ? 'end' : plate >= 0 ? `plate-${plate + 1}` : 'ride';
    const nowArrived = progress > 0.97;
    if (nowArrived === arrived) return;
    arrived = nowArrived;
    onArrival(arrived);
  }

  function frame(dt: number, now: number): boolean {
    if (!renderer || !track || !rest || !structure) return false;
    if (!paused) time += dt;
    assembled += (dt * (track.length + 3)) / BUILD_SECONDS;
    if (assembled > 6) entrance = Math.min(1, entrance + dt / ENTRANCE_SECONDS);

    const goal = scrolled();
    const jumped = Math.abs(goal - progress) > 0.3; // a link or the keyboard: be there, do not fly through everything
    progress = jumped || Math.abs(goal - progress) < 1e-4 ? goal : progress + (goal - progress) * ease(9, dt);
    lean[0] += (pointer[0] - lean[0]) * ease(4, dt);
    lean[1] += (pointer[1] - lean[1]) * ease(4, dt);
    if (quality.sample(dt, now)) measure();

    announce();
    runFilm();
    const distance = riderDistance(track, rest, progress) - (1 - entrance) * ENTRANCE_DISTANCE;
    const riderVisible = entrance > 0 && assembled > distance + 1.5;
    const portal = openingPortal(track, assembled);
    renderer.draw({
      ...openingShot(track, rest, shape === 'tall', { progress, distance, riderVisible, lean }),
      fov: FOV,
      sun: rest.sun,
      sunRadius: rest.sunRadius,
      time,
      assembled,
      structures: [structure],
      ...(portal && { portal }),
    });
    if (covered) return progress !== goal;
    const filming = !!film && !film.paused && !film.ended;
    return !paused || filming || progress !== goal || entrance < 1 || assembled < track.length + BOARD_SPACING;
  }
  const loop = createFrameLoop(section, frame);

  /* ---------- building the world, and building it again if the context is lost ---------- */

  async function build(): Promise<void> {
    // Apart from the rest, so that no single task is long enough to be felt.
    await nextTask();
    names[screenShape()] ??= writeName(ROWS[screenShape()]);
    const made = await createRenderer(canvas, { world: 'clouds', light: small }).catch((error: unknown) => {
      console.warn(error);
      return null;
    });
    if (disposed) {
      made?.dispose();
      return;
    }
    if (!made) {
      showStill();
      return;
    }
    renderer = made;
    shape = null;
    structure = null;
    measure();
    section.classList.add('cr-ready');
    loop.request();
    const [rider, still] = await Promise.allSettled([loadRiderSheet(small), loadBitmap(media.canyonStill)]);
    if (renderer !== made) return;
    if (rider.status === 'fulfilled') made.setRider(rider.value);
    if (still.status === 'fulfilled' && filmTime < 0) made.setPortalPicture(still.value);
    loop.request();
  }
  void build();

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault(); // without this the browser never gives it back
    renderer = null;
    filmTime = -1;
    section.classList.remove('cr-ready'); // shows the picture behind the canvas until the world is built again
    stage.style.backgroundImage = `url("${shape === 'tall' ? media.openingTall : media.openingWide}")`;
  }, { signal });
  canvas.addEventListener('webglcontextrestored', () => void build(), { signal });

  /* ---------- scrolling, pointer and the button that rides by itself ---------- */

  addEventListener('scroll', loop.request, { passive: true, signal });
  const resizes = new ResizeObserver(() => {
    measure();
    loop.request();
  });
  resizes.observe(canvas);
  resizes.observe(title);
  if (matchMedia('(hover: hover)').matches) {
    addEventListener('pointermove', (event) => {
      pointer[0] = (event.clientX / innerWidth) * 2 - 1;
      pointer[1] = (event.clientY / innerHeight) * 2 - 1;
    }, { passive: true, signal });
  }

  const showPause = (): void => {
    pauseButton.toggleAttribute('data-still', paused);
    pauseButton.ariaLabel = pauseButton.title = paused ? copy.game.startDemo : copy.game.stopDemo;
  };
  showPause();
  pauseButton.addEventListener('click', () => {
    paused = !paused;
    showPause();
    loop.request();
  }, { signal });

  let autoRide = 0;
  const stopAutoRide = (): void => cancelAnimationFrame(autoRide);
  for (const type of TAKEOVER_EVENTS) addEventListener(type, stopAutoRide, { passive: true, signal });
  rideButton.addEventListener('click', () => {
    stopAutoRide();
    const from = scrollY;
    const to = from + section.getBoundingClientRect().bottom - stage.offsetHeight;
    const startedAt = performance.now();
    const duration = 1000 * RIDE_SECONDS * (1 - progress) + 500;
    const advance = (now: number): void => {
      const u = clamp((now - startedAt) / duration, 0, 1);
      const softened = (u * u * (3 - 2 * u) + u) / 2; // leaves and arrives gently, without a slow middle
      scrollTo({ top: from + (to - from) * softened, behavior: 'instant' });
      if (u < 1) autoRide = requestAnimationFrame(advance);
    };
    autoRide = requestAnimationFrame(advance);
  }, { signal });

  return {
    element: section,
    setCovered(value) {
      covered = value;
      if (!covered) loop.request();
    },
    dispose() {
      disposed = true;
      listeners.abort();
      stopAutoRide();
      loop.dispose();
      resizes.disconnect();
      film?.pause();
      film?.removeAttribute('src');
      film?.load();
      renderer?.dispose();
      renderer = null;
      section.remove();
    },
  };
}
