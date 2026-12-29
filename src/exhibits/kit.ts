/**
 * The bench every exhibit is built on: elements, controls, a visibility-aware clock and one clean-up registry.
 * Pure logic lives in ./logic; nothing here knows what is being simulated.
 */
import type { ExhibitContext, Lang } from '../contracts.ts';

/* ---------- lifetime ---------- */

/** Everything an exhibit starts is registered here, so that leaving the page ends all of it. */
export interface Scope {
  readonly disposed: boolean;
  add(cleanup: () => void): void;
  listen<K extends keyof GlobalEventHandlersEventMap>(
    target: EventTarget,
    type: K,
    handler: (event: GlobalEventHandlersEventMap[K]) => void,
    options?: AddEventListenerOptions,
  ): void;
  /** Like setTimeout, cancelled on dispose. Returns a function that cancels it earlier. */
  after(milliseconds: number, callback: () => void): () => void;
  dispose(): void;
}

export function createScope(): Scope {
  const cleanups = new Set<() => void>();
  let disposed = false;
  return {
    get disposed() {
      return disposed;
    },
    add(cleanup) {
      if (disposed) cleanup();
      else cleanups.add(cleanup);
    },
    listen(target, type, handler, options) {
      const listener = handler as EventListener;
      target.addEventListener(type, listener, options);
      cleanups.add(() => target.removeEventListener(type, listener, options));
    },
    after(milliseconds, callback) {
      const cancel = (): void => {
        clearTimeout(timer);
        cleanups.delete(cancel);
      };
      const timer = setTimeout(() => {
        cleanups.delete(cancel);
        callback();
      }, milliseconds);
      cleanups.add(cancel);
      return cancel;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const cleanup of [...cleanups].reverse()) cleanup();
      cleanups.clear();
    },
  };
}

/* ---------- elements ---------- */

export type Child = Node | string | null | undefined | false;
export type Attributes = Readonly<Record<string, string | number | boolean | null | undefined>>;

function setAttributes(node: Element, attributes: Attributes): void {
  for (const [name, value] of Object.entries(attributes)) {
    if (value === false || value === null || value === undefined) node.removeAttribute(name);
    else node.setAttribute(name, value === true ? '' : String(value));
  }
}

function append(node: Element, children: readonly Child[]): void {
  for (const child of children) if (child) node.append(child);
}

/** `el('p', { class: 'ex-note' }, 'text', otherNode)`. Values true/false add or drop the attribute; ARIA wants 'true'/'false' strings. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Attributes = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  setAttributes(node, attributes);
  append(node, children);
  return node;
}

/** The same for SVG. */
export function svg<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Attributes = {}, ...children: Child[]): SVGElementTagNameMap[K] {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  setAttributes(node, attributes);
  append(node, children);
  return node;
}

export function set(node: Element, attributes: Attributes): void {
  setAttributes(node, attributes);
}

/** Writes only when the text changed: no wasted layout inside frame loops. */
export function write(node: Node, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

/** Diagonal hatching, the drawing convention for cut ground. Use as fill="url(#id)". Sizes are in user units. */
export function hatch(id: string, options: { readonly gap?: number; readonly width?: number; readonly colour?: string } = {}): SVGPatternElement {
  const gap = options.gap ?? 8;
  return svg(
    'pattern',
    { id, width: gap, height: gap, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
    svg('line', { x1: 0, y1: 0, x2: 0, y2: gap, stroke: options.colour ?? 'var(--ex-faint)', 'stroke-width': options.width ?? 1.5 }),
  );
}

let sequence = 0;
/** Unique within the page, for label/for, aria-describedby and SVG references. */
export function uid(prefix = 'ex'): string {
  sequence += 1;
  return `${prefix}-${sequence}`;
}

/* ---------- the page around the exhibit ---------- */

/**
 * Puts the exhibit in place of the static alternative and puts the alternative back on dispose.
 * Returns the root (`.ex .ex-<name>`), which carries the exhibit's colours and type.
 */
export function openExhibit(scope: Scope, host: HTMLElement, name: string, label: string): HTMLElement {
  const alternative = [...host.childNodes];
  const root = el('div', { class: `ex ex-${name}`, role: 'group', 'aria-label': label });
  host.replaceChildren(root);
  scope.add(() => host.replaceChildren(...alternative));
  return root;
}

export type ColourName = 'air' | 'ink' | 'deep' | 'line' | 'lamp' | 'paper';
const FALLBACK: Readonly<Record<ColourName, string>> = { air: '#dfeae9', ink: '#0d3145', deep: '#08222f', line: '#d9330f', lamp: '#ffd166', paper: '#fff6e6' };

/** Palette for Canvas 2D, read from the page's custom properties. In SVG and CSS use var(--lamp) directly. */
export function colours(host: Element): Record<ColourName, string> {
  const style = getComputedStyle(host);
  const read = (name: ColourName): string => style.getPropertyValue(`--${name}`).trim() || FALLBACK[name];
  return { air: read('air'), ink: read('ink'), deep: read('deep'), line: read('line'), lamp: read('lamp'), paper: read('paper') };
}

/* ---------- words and numbers ---------- */

/** `const t = strings(context, { en: {…}, pt: {…} })`: both languages must have the same shape. */
export function strings<T>(context: Pick<ExhibitContext, 'lang'>, table: { readonly en: T; readonly pt: NoInfer<T> }): T {
  return table[context.lang];
}

export interface Numbers {
  /** 1234.5 → "1,234.5" / "1.234,5" */
  decimal(value: number, digits?: number): string;
  /** Metres below 1 km, kilometres above. Never more than the real distance. */
  distance(metres: number): string;
  /** Integer cents of real. */
  money(cents: number): string;
}

export function numbers(lang: Lang): Numbers {
  const locale = lang === 'pt' ? 'pt-BR' : 'en-GB';
  const decimal = (value: number, digits = 0): string => value.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace('-', '\u2212');
  return {
    decimal,
    // Cut, not rounded: 1,997 m shown as 2.00 km would contradict a limit of 2 km.
    distance: (metres) => (metres < 1000 ? `${decimal(Math.floor(metres))}\u00a0m` : `${decimal(Math.floor(metres / 10) / 100, 2)}\u00a0km`),
    money: (cents) => `R$\u00a0${decimal(cents / 100, 2)}`,
  };
}

/* ---------- controls: real HTML, 44 px, keyboard for free ---------- */

export interface ButtonOptions {
  readonly label: string;
  readonly onPress: () => void;
  /** 'primary' is the one action the visitor should try first. */
  readonly kind?: 'primary' | 'plain';
  /** When the visible label is not enough on its own. */
  readonly describe?: string;
}

export function button(scope: Scope, options: ButtonOptions): HTMLButtonElement {
  const node = el('button', { type: 'button', class: `ex-button${options.kind === 'primary' ? ' ex-button-primary' : ''}`, 'aria-label': options.describe }, options.label);
  scope.listen(node, 'click', options.onPress);
  return node;
}

export interface Control<T> {
  readonly element: HTMLElement;
  readonly value: T;
  /** Changes what is shown without calling back. */
  set(value: T): void;
}

/** An on/off switch. */
export function toggle(scope: Scope, options: { readonly label: string; readonly value: boolean; readonly onChange: (value: boolean) => void }): Control<boolean> {
  const input = el('input', { type: 'checkbox', role: 'switch', class: 'ex-switch-input' });
  input.checked = options.value;
  const element = el('label', { class: 'ex-switch' }, input, el('span', { class: 'ex-switch-track', 'aria-hidden': 'true' }), el('span', { class: 'ex-switch-label' }, options.label));
  scope.listen(input, 'change', () => options.onChange(input.checked));
  return {
    element,
    get value() {
      return input.checked;
    },
    set(value) {
      input.checked = value;
    },
  };
}

export interface RangeOptions {
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly value: number;
  /** Text shown beside the label and read by screen readers. */
  readonly format: (value: number) => string;
  readonly onInput: (value: number) => void;
}

export function range(scope: Scope, options: RangeOptions): Control<number> {
  const id = uid('ex-range');
  const input = el('input', { type: 'range', id, class: 'ex-range-input', min: options.min, max: options.max, step: options.step });
  // An <output> is a live region, and the slider already says its own value.
  const output = el('output', { for: id, class: 'ex-range-value', 'aria-live': 'off' });
  const show = (): void => {
    const value = input.valueAsNumber;
    write(output, options.format(value));
    input.setAttribute('aria-valuetext', options.format(value));
    input.style.setProperty('--at', String((value - options.min) / (options.max - options.min)));
  };
  input.value = String(options.value);
  show();
  scope.listen(input, 'input', () => {
    show();
    options.onInput(input.valueAsNumber);
  });
  return {
    element: el('div', { class: 'ex-range' }, el('label', { for: id, class: 'ex-label' }, options.label), output, input),
    get value() {
      return input.valueAsNumber;
    },
    set(value) {
      input.value = String(value);
      show();
    },
  };
}

export interface SegmentedOptions<T extends string> {
  readonly label: string;
  readonly choices: readonly { readonly value: T; readonly label: string }[];
  readonly value: T;
  readonly onChange: (value: T) => void;
}

/** One of a few: radio buttons drawn as one bar. */
export function segmented<T extends string>(scope: Scope, options: SegmentedOptions<T>): Control<T> {
  const name = uid('ex-choice');
  const inputs = options.choices.map((choice) => {
    const input = el('input', { type: 'radio', name, value: choice.value });
    input.checked = choice.value === options.value;
    scope.listen(input, 'change', () => {
      if (input.checked) options.onChange(choice.value);
    });
    return { choice, input };
  });
  return {
    element: el(
      'fieldset',
      { class: 'ex-segmented' },
      el('legend', { class: 'ex-label' }, options.label),
      el('div', { class: 'ex-segmented-bar' }, ...inputs.map(({ choice, input }) => el('label', {}, input, el('span', {}, choice.label)))),
    ),
    get value() {
      return inputs.find(({ input }) => input.checked)?.choice.value ?? options.value;
    },
    set(value) {
      for (const { choice, input } of inputs) input.checked = choice.value === value;
    },
  };
}

/** Long enough for a screen reader to finish the value of a slider before the result is announced. */
const ANNOUNCE_DELAY = 900;

/** A visually hidden polite live region. Quick successive messages collapse into the last one. */
export function liveRegion(scope: Scope): { readonly element: HTMLElement; say(text: string): void } {
  const element = el('p', { class: 'ex-hidden', role: 'status', 'aria-live': 'polite' });
  let cancel: (() => void) | null = null;
  return {
    element,
    say(text) {
      cancel?.();
      cancel = scope.after(ANNOUNCE_DELAY, () => write(element, text));
    },
  };
}

/* ---------- time ---------- */

export interface FrameLoop {
  readonly running: boolean;
  start(): void;
  stop(): void;
}

/**
 * Calls back once per frame with the seconds elapsed (at most 0.1), and only while the element is on screen
 * and the tab is visible. Return false from the callback to stop. Under reduced motion do not start it on
 * your own: show the final state instead.
 */
export function frameLoop(scope: Scope, element: Element, callback: (dt: number) => boolean | void): FrameLoop {
  let wanted = false;
  let onScreen = false;
  let handle = 0;
  let last = 0;
  const tick = (now: number): void => {
    handle = 0;
    // A frame is stamped before the click that asked for it: never step backwards.
    const dt = Math.min(0.1, Math.max(0, now - last) / 1000);
    last = now;
    if (callback(dt) === false) wanted = false;
    schedule();
  };
  const schedule = (): void => {
    if (wanted && onScreen && !document.hidden && !scope.disposed) {
      if (handle === 0) {
        if (performance.now() - last > 200) last = performance.now();
        handle = requestAnimationFrame(tick);
      }
    } else if (handle !== 0) {
      cancelAnimationFrame(handle);
      handle = 0;
    }
  };
  const observer = new IntersectionObserver((entries) => {
    onScreen = entries.at(-1)?.isIntersecting ?? false;
    schedule();
  });
  observer.observe(element);
  document.addEventListener('visibilitychange', schedule);
  scope.add(() => {
    wanted = false;
    observer.disconnect();
    document.removeEventListener('visibilitychange', schedule);
    cancelAnimationFrame(handle);
  });
  return {
    get running() {
      return wanted;
    },
    start() {
      if (!wanted) last = performance.now();
      wanted = true;
      schedule();
    },
    stop() {
      wanted = false;
      schedule();
    },
  };
}

/** Eases 0 to 1, for state changes that travel. */
export const ease = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

/* ---------- drawing that adapts to its width ---------- */

/**
 * Keeps `--u` on an SVG equal to the user units in one CSS pixel, so that text and marks can keep a constant
 * size on screen: `font-size: calc(14px * var(--u))`, `r="calc(...)"`. Also reports the scale.
 */
export function trackScale(scope: Scope, node: SVGSVGElement, onChange?: (unitsPerPixel: number) => void): void {
  let previous = 0;
  const observer = new ResizeObserver(() => {
    const width = node.clientWidth || node.getBoundingClientRect().width;
    if (width === 0) return;
    const units = node.viewBox.baseVal.width / width;
    if (Math.abs(units - previous) < 1e-6) return;
    previous = units;
    node.style.setProperty('--u', String(units));
    onChange?.(units);
  });
  observer.observe(node);
  scope.add(() => observer.disconnect());
}

/** One-finger drag that works for mouse, pen and touch. Positions are client coordinates. */
export function draggable(
  scope: Scope,
  target: Element,
  handlers: { readonly start?: (x: number, y: number) => void; readonly move: (x: number, y: number) => void; readonly end?: () => void },
): void {
  let active: number | null = null;
  scope.listen(target, 'pointerdown', (event) => {
    if (active !== null || event.button !== 0) return;
    active = event.pointerId;
    target.setPointerCapture(event.pointerId);
    handlers.start?.(event.clientX, event.clientY);
  });
  scope.listen(target, 'pointermove', (event) => {
    if (event.pointerId === active) handlers.move(event.clientX, event.clientY);
  });
  const finish = (event: PointerEvent): void => {
    if (event.pointerId !== active) return;
    active = null;
    handlers.end?.();
  };
  scope.listen(target, 'pointerup', finish);
  scope.listen(target, 'pointercancel', finish);
}
