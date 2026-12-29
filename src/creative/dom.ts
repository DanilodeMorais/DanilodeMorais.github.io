type Child = Node | string;

/** Creates an element. `attributes` are plain HTML attributes; `true` writes an empty one and `false` leaves it out. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Readonly<Record<string, string | number | boolean>> = {},
  ...children: readonly Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value !== false) element.setAttribute(name, value === true ? '' : String(value));
  }
  element.append(...children);
  return element;
}

/** Drawing size of a canvas: its size on the page times the pixel density, which is capped. Returns false when it has no size. */
export function fitCanvas(canvas: HTMLCanvasElement, density: number): boolean {
  const width = Math.round(canvas.clientWidth * density);
  const height = Math.round(canvas.clientHeight * density);
  if (!width || !height) return false;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  return true;
}

/** Phones get lighter geometry and smaller pictures. Decided once: rotating the phone does not change it. */
export const isSmallScreen = (): boolean => Math.min(innerWidth, innerHeight) < 600;

export const pixelDensity = (cap: number): number => Math.min(devicePixelRatio || 1, cap);

/** Puts a full-screen section exactly on the screen. `scrollIntoView` would leave room for the page header, and cut its bottom. */
export const showWhole = (section: HTMLElement): void => scrollTo({ top: scrollY + section.getBoundingClientRect().top, behavior: 'instant' });
