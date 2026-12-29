/** Three engineering notes under the game. Each one has a small instrument fed by the running code, not by an illustration. */
import type { CreativeCopy } from '../copy.ts';
import { h } from '../dom.ts';
import type { GameReading } from '../game/game.ts';
import type { Track } from '../geometry/track.ts';
import { writeName } from '../opening/lettering.ts';
import { LOWEST_QUALITY, QUALITY_STEP } from '../quality.ts';
import { nextTask } from '../render/slices.ts';

export interface Notes {
  readonly element: HTMLElement;
  update(reading: GameReading): void;
}

const SVG = 'http://www.w3.org/2000/svg';
function svg(tag: string, attributes: Readonly<Record<string, string | number>>, ...children: readonly Node[]): SVGElement {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  element.append(...children);
  return element;
}
const instrument = (width: number, height: number, ...children: readonly Node[]): SVGElement =>
  svg('svg', { viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true', class: 'cr-instrument' }, ...children);

const WIDTH = 320;
const HEIGHT = 96;
/** Slice of time shown in the first instrument, in seconds. */
const SHOWN_SECONDS = 0.15;

/** Steps of physics above, frames of drawing below, on the same ruler of time. */
function paceInstrument(): { readonly element: SVGElement; show(framesPerSecond: number): void } {
  const marks = (perSecond: number, y1: number, y2: number): string => {
    let path = '';
    const count = Math.round(perSecond * SHOWN_SECONDS);
    for (let i = 0; i <= count; i++) path += `M${((i / count) * (WIDTH - 6) + 3).toFixed(1)} ${y1}V${y2}`;
    return path;
  };
  const frames = svg('path', { class: 'cr-mark-strong', d: marks(60, 48, 88) });
  return {
    element: instrument(WIDTH, HEIGHT, svg('path', { class: 'cr-mark', d: marks(120, 16, 40) }), frames),
    show: (framesPerSecond) => frames.setAttribute('d', marks(Math.max(10, framesPerSecond), 48, 88)),
  };
}

/** One bar per resolution the governor can choose. The one in use is lit. */
function sharpnessInstrument(): { readonly element: SVGElement; show(scale: number): void } {
  const scales: number[] = [];
  for (let scale = 1; scale >= LOWEST_QUALITY; scale *= QUALITY_STEP) scales.push(scale);
  const room = WIDTH / scales.length;
  const bars = scales.map((scale, i) => {
    const height = scale * (HEIGHT - 12);
    return svg('rect', { class: 'cr-bar', x: i * room + 2, y: HEIGHT - 4 - height, width: scale * (room - 8), height });
  });
  return {
    element: instrument(WIDTH, HEIGHT, ...bars),
    show(current) {
      bars.forEach((bar, i) => bar.classList.toggle('cr-bar-on', Math.abs(scales[i]! - current) < 0.01));
    },
  };
}

/** The curve of the opening itself, seen from the front, with a mark at equal distances along it. */
function drawCurve(figure: SVGElement, { points }: Track): void {
  const from = points.findIndex((point) => point.position[0] > -1.6);
  const shown = points.slice(from, points.findLastIndex((point) => point.position[0] < 9.6));
  const place = ([x, y]: readonly [number, number, number]): string => `${((x + 1.7) * 28).toFixed(1)} ${(78 - y * 28).toFixed(1)}`;
  const outline = shown.filter((_, i) => i % 6 === 0).map((point) => place(point.position));
  const marks = shown.filter((_, i) => i % 40 === 0).map((point) => {
    const [x, y] = place(point.position).split(' ');
    return svg('circle', { class: 'cr-dot', cx: x!, cy: y!, r: 1.7 });
  });
  figure.replaceChildren(svg('path', { class: 'cr-line', d: `M${outline.join('L')}` }), ...marks);
}

export function createNotes(copy: CreativeCopy): Notes {
  const text = copy.notes;
  const number = new Intl.NumberFormat(copy.locale);
  const percent = new Intl.NumberFormat(copy.locale, { style: 'percent' });
  const pace = paceInstrument();
  const sharpness = sharpnessInstrument();
  const curve = instrument(WIDTH, HEIGHT);
  sharpness.show(1);

  const paceReading = h('p', { class: 'cr-reading' }, text.waiting);
  const sharpnessReading = h('p', { class: 'cr-reading' }, text.waiting);
  const curveReading = h('p', { class: 'cr-reading' });
  const note = ({ title, text: body }: { title: string; text: string }, figure: SVGElement, reading: HTMLElement): HTMLElement =>
    h('li', {}, figure, reading, h('h3', {}, title), h('p', {}, body));

  const element = h('section', { class: 'cr-notes', 'aria-labelledby': 'descent-notes-title' },
    h('h2', { id: 'descent-notes-title' }, text.title),
    h('ul', {},
      note(text.pace, pace.element, paceReading),
      note(text.sharpness, sharpness.element, sharpnessReading),
      note(text.curve, curve, curveReading)));

  // Writing the name takes a few milliseconds and nobody reads the notes first: it can wait for the page to be up.
  void nextTask().then(() => {
    const track = writeName(['danilo']);
    drawCurve(curve, track);
    curveReading.textContent = text.curve.reading(number.format(track.points.length));
  });

  return {
    element,
    update({ steps, frames, scale }) {
      paceReading.textContent = text.pace.reading(number.format(steps), number.format(frames));
      sharpnessReading.textContent = text.sharpness.reading(percent.format(scale));
      pace.show(frames);
      sharpness.show(scale);
    },
  };
}
