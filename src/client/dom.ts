/** The few DOM helpers of the home page. A missing element is a mistake in the template, so it fails at once and by name. */

export function one<E extends HTMLElement = HTMLElement>(selector: string, parent: ParentNode = document): E {
  const element = parent.querySelector<E>(selector);
  if (!element) throw new Error(`The page has no "${selector}"`);
  return element;
}

export const all = <E extends HTMLElement = HTMLElement>(selector: string, parent: ParentNode = document): readonly E[] => [...parent.querySelectorAll<E>(selector)];

/** Writes only what changed: counters are asked to refresh many times a second and most of them did not move. */
export function write(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** Calls back when an element enters or leaves the screen, `margin` early. Returns the way to stop. */
export function watch(element: HTMLElement, margin: string, change: (visible: boolean) => void): () => void {
  const observer = new IntersectionObserver((entries) => change(entries.at(-1)?.isIntersecting ?? false), { rootMargin: margin });
  observer.observe(element);
  return () => observer.disconnect();
}
