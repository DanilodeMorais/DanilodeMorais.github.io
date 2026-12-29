/**
 * Compares the first version of APEX DESCENT with the final one.
 * The real control is an <input type="range"> that covers the picture, so touch, mouse, keyboard and
 * screen readers all work the way they always do. The canvas only draws what the input says.
 */
import type { CreativeCopy } from '../copy.ts';
import { fitCanvas, h, pixelDensity } from '../dom.ts';
import { createFrameLoop } from '../frame-loop.ts';
import { clamp, smoothstep } from '../geometry/numbers.ts';
import { loadBitmap, media, SCENES, type SceneName } from '../media.ts';
import { drawRibbon, type Point } from './ribbon.ts';

export interface Evolution {
  readonly element: HTMLElement;
  dispose(): void;
}

export interface EvolutionOptions {
  readonly copy: CreativeCopy;
  readonly reducedMotion: boolean;
}

interface Pair {
  first: ImageBitmap | null;
  final: ImageBitmap | null;
}

const LINE = '#d9330f';
const SLIDER_STEPS = 100;
const HANDLE_RADIUS = 27;

/** A weight on a spring. Slightly underdamped springs are what makes the line feel like a rope. */
class Spring {
  value: number;
  velocity = 0;
  private readonly stiffness: number;
  private readonly damping: number;
  constructor(value: number, stiffness: number, damping: number) {
    this.value = value;
    this.stiffness = stiffness;
    this.damping = damping;
  }
  /** Moves in small fixed steps, so a slow frame cannot make it explode. */
  advance(goal: number, dt: number): void {
    const pieces = Math.max(1, Math.ceil(dt / 0.008));
    const step = dt / pieces;
    for (let i = 0; i < pieces; i++) {
      this.velocity += ((goal - this.value) * this.stiffness - this.velocity * this.damping) * step;
      this.value += this.velocity * step;
    }
  }
  isResting(goal: number): boolean {
    return Math.abs(goal - this.value) + Math.abs(this.velocity) < 0.0008;
  }
}

export function mountEvolution(host: HTMLElement, { copy, reducedMotion }: EvolutionOptions): Evolution {
  const text = copy.evolution;
  const listeners = new AbortController();
  const { signal } = listeners;

  /* ---------- markup ---------- */

  const canvas = h('canvas', { 'aria-hidden': 'true' });
  const slider = h('input', { type: 'range', min: 0, max: SLIDER_STEPS, value: 50, 'aria-label': text.slider });
  const firstLabel = h('b', { class: 'cr-version cr-version-first', 'aria-hidden': 'true' }, text.first);
  const finalLabel = h('b', { class: 'cr-version cr-version-final', 'aria-hidden': 'true' }, text.final);
  const frameBox = h('div', { class: 'cr-comparison' }, canvas, firstLabel, finalLabel, slider);
  const change = h('p', { class: 'cr-change', 'aria-live': 'polite' });
  const buttons = new Map<SceneName, HTMLButtonElement>(
    SCENES.map((name) => [name, h('button', { type: 'button', 'aria-pressed': 'false' }, text.scene[name].name)]),
  );
  const section = h('section', { class: 'cr-evolution', id: 'descent-evolution', 'aria-labelledby': 'descent-evolution-title' },
    h('header', {}, h('h2', { id: 'descent-evolution-title' }, text.title), h('p', {}, text.text)),
    h('p', { class: 'cr-drag' }, text.drag),
    frameBox,
    h('div', { class: 'cr-evolution-foot' },
      h('div', { class: 'cr-scenes', role: 'group', 'aria-label': text.scenes }, ...buttons.values()),
      change,
      h('p', { class: 'cr-facts' }, text.facts)));
  host.replaceChildren(section);

  /* ---------- state ---------- */

  const pairs = new Map<SceneName, Pair>();
  let scene: SceneName = SCENES[0];
  let leaving: SceneName | null = null;
  /** Cross-fade between two scenes, 0 to 1. */
  let blend = 1;
  let touched = false;
  let disposed = false;
  const line = new Spring(0.9, 190, 20);
  /** The line bends against the movement, like a rope being pulled by the middle. */
  const bend = new Spring(0, 120, 7);

  function load(name: SceneName): void {
    if (pairs.has(name)) return;
    const pair: Pair = { first: null, final: null };
    pairs.set(name, pair);
    for (const version of ['first', 'final'] as const) {
      loadBitmap(media.scene(name, version)).then((picture) => {
        if (disposed) return picture.close();
        pair[version] = picture;
        loop.request();
      }, (error: unknown) => {
        console.warn(error);
        pairs.delete(name); // so choosing the scene again tries again
      });
    }
  }

  function describe(): void {
    slider.setAttribute('aria-valuetext', text.sliderValue(Number(slider.value)));
  }

  function choose(name: SceneName): void {
    if (name !== scene) {
      leaving = scene;
      blend = reducedMotion ? 1 : 0;
    }
    scene = name;
    for (const [other, button] of buttons) button.setAttribute('aria-pressed', String(other === name));
    change.textContent = text.scene[name].change;
    load(name);
    loop.request();
  }

  /* ---------- drawing ---------- */

  /** Until the visitor takes the line, scrolling draws it back like a curtain: that is how it asks to be dragged. */
  function openWithScroll(): void {
    const box = frameBox.getBoundingClientRect();
    const seen = clamp((innerHeight - box.top) / (innerHeight + box.height * 0.4), 0, 1);
    const value = String(Math.round(SLIDER_STEPS * (0.94 - 0.44 * smoothstep(0, 1, seen))));
    if (value === slider.value) return;
    slider.value = value;
    describe();
  }

  function cover(g: CanvasRenderingContext2D, picture: ImageBitmap | null | undefined, width: number, height: number, shift = 0): void {
    if (!picture) return;
    const scale = Math.max(width / picture.width, height / picture.height) * 1.03;
    const w = picture.width * scale;
    const t = picture.height * scale;
    g.drawImage(picture, (width - w) / 2 + shift, (height - t) / 2, w, t);
  }

  function drawSide(g: CanvasRenderingContext2D, edge: readonly Point[], version: 'first' | 'final', width: number, height: number): void {
    const wall = version === 'first' ? 0 : width;
    g.save();
    g.beginPath();
    g.moveTo(wall, -20);
    for (const [x, y] of edge) g.lineTo(x, y);
    g.lineTo(wall, height + 20);
    g.closePath();
    g.clip();
    if (leaving && blend < 1) {
      cover(g, pairs.get(leaving)?.[version], width, height);
      g.globalAlpha = blend;
    }
    const parallax = (0.5 - line.value) * width * 0.02;
    cover(g, pairs.get(scene)?.[version], width, height, version === 'first' ? parallax : -parallax);
    g.restore();
  }

  function drawHandle(g: CanvasRenderingContext2D, x: number, y: number): void {
    g.save();
    g.fillStyle = LINE;
    g.shadowColor = 'rgb(0 0 0 / .4)';
    g.shadowBlur = 12;
    g.beginPath();
    g.arc(x, y, HANDLE_RADIUS, 0, Math.PI * 2);
    g.fill();
    g.shadowBlur = 0;
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.lineCap = g.lineJoin = 'round';
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(x + side * 7, y - 7);
      g.lineTo(x + side * 14, y);
      g.lineTo(x + side * 7, y + 7);
      g.stroke();
    }
    g.restore();
  }

  function frame(dt: number): boolean {
    const density = pixelDensity(2);
    const g = canvas.getContext('2d');
    if (!g || !fitCanvas(canvas, density)) return false;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!touched && !reducedMotion) openWithScroll();

    const goal = Number(slider.value) / SLIDER_STEPS;
    if (reducedMotion) line.value = goal;
    else {
      line.advance(goal, dt);
      bend.advance(-line.velocity * 0.5, dt);
      blend = Math.min(1, blend + dt * 2.6);
    }

    const x = line.value * width;
    const sag = clamp(bend.value, -1, 1) * width * 0.12;
    const wave = Math.min(26, width * 0.03);
    const edge = Array.from({ length: 41 }, (_, i): Point => {
      const u = i / 40;
      return [x + sag * Math.sin(u * Math.PI) + Math.sin(u * 5 + 0.6) * wave, -20 + u * (height + 40)];
    });

    g.setTransform(density, 0, 0, density, 0, 0);
    g.clearRect(0, 0, width, height);
    drawSide(g, edge, 'first', width, height);
    drawSide(g, edge, 'final', width, height);
    drawRibbon(g, edge, Math.min(26, 16 + width * 0.008));
    drawHandle(g, edge[20]![0], height / 2);

    // Each label leaves when the line comes to cover it.
    firstLabel.style.opacity = String(clamp((x - firstLabel.offsetLeft - firstLabel.offsetWidth) / 24, 0, 1));
    finalLabel.style.opacity = String(clamp((finalLabel.offsetLeft - x) / 24, 0, 1));
    return !reducedMotion && !(line.isResting(goal) && bend.isResting(0) && blend === 1);
  }
  const loop = createFrameLoop(frameBox, frame, '15% 0px');

  /* ---------- wiring ---------- */

  for (const type of ['input', 'pointerdown', 'keydown'] as const) {
    slider.addEventListener(type, () => {
      touched = true;
      describe();
      loop.request();
    }, { signal });
  }
  for (const [name, button] of buttons) {
    button.addEventListener('click', () => choose(name), { signal });
    for (const intent of ['pointerenter', 'focus'] as const) button.addEventListener(intent, () => load(name), { signal });
  }
  if (!reducedMotion) addEventListener('scroll', loop.request, { passive: true, signal });
  const resizes = new ResizeObserver(() => loop.request());
  resizes.observe(canvas);

  // The first pair of pictures is only fetched when this part of the page is about one screen away.
  const approach = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    approach.disconnect();
    choose(scene);
  }, { rootMargin: '100% 0px' });
  approach.observe(section);
  change.textContent = text.scene[scene].change;
  buttons.get(scene)!.setAttribute('aria-pressed', 'true');
  describe();

  return {
    element: section,
    dispose() {
      disposed = true;
      listeners.abort();
      loop.dispose();
      resizes.disconnect();
      approach.disconnect();
      for (const { first, final } of pairs.values()) {
        first?.close();
        final?.close();
      }
      section.remove();
    },
  };
}
