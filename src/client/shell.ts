/**
 * The only script every page loads. It keeps the header honest (where am I, what ground is under me), keeps your place
 * when you change language, and asks for the heavy parts when they are close to the screen and the page has nothing better to do.
 */
import type { ExhibitContext } from '../contracts.ts';

const root = document.documentElement;
const all = <E extends HTMLElement = HTMLElement>(selector: string): readonly E[] => [...document.querySelectorAll<E>(selector)];

const context: ExhibitContext = {
  lang: root.lang.startsWith('pt') ? 'pt' : 'en',
  reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
};

/* ---------- the header ---------- */

/**
 * Calls back with the element that is under a line of the screen, `share` of the way down, whenever it changes.
 * Inside one another, the innermost counts; between two of them, the last one goes on.
 */
function follow(elements: readonly HTMLElement[], share: number, change: (element: HTMLElement) => void): void {
  const position = Math.round(share * 100);
  const under = new Set<Element>();
  const observer = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) under[isIntersecting ? 'add' : 'delete'](target);
    const innermost = elements.findLast((element) => under.has(element));
    if (innermost) change(innermost);
  }, { rootMargin: `-${position}% 0px -${99 - position}% 0px` });
  for (const element of elements) observer.observe(element);
}

function markCurrent(links: readonly HTMLElement[], current: (link: HTMLElement) => boolean): void {
  for (const link of links) {
    if (current(link)) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }
}

follow(all('body [data-ground]'), 0.13, ({ dataset }) => {
  if (dataset['ground']) root.dataset['ground'] = dataset['ground'];
});

const places = all('[data-nav]');
const sections = places.flatMap(({ dataset }) => all(`#${dataset['nav']}`));
if (sections.length) {
  follow([...sections, ...all('#hero, #habits, #resume')], 0.4, (section) => {
    root.dataset['place'] = section.id;
    markCurrent(places, ({ dataset }) => dataset['nav'] === section.id);
  });
}

const levels = all('[data-level-link]');
follow([...all('[data-level]'), ...all('[data-panel]')], 0.6, ({ dataset }) => markCurrent(levels, (link) => link.dataset['levelLink'] === (dataset['level'] ?? 'all')));

for (const link of all<HTMLAnchorElement>('[data-language]')) {
  link.addEventListener('click', () => {
    // The ids are the same in both languages, so the hash still means the same place. Whoever only scrolled has none.
    const level = levels.find((other) => other.hasAttribute('aria-current'))?.getAttribute('href');
    const place = root.dataset['place'];
    link.hash = place === 'engineering' && level ? level : place && place !== 'hero' ? place : location.hash;
  });
}

/* ---------- the heavy parts ---------- */

const loaded = new Promise<void>((resolve) => {
  if (document.readyState === 'complete') resolve();
  else addEventListener('load', () => resolve(), { once: true });
});
const idle = (): Promise<void> => new Promise((resolve) => {
  if ('requestIdleCallback' in window) requestIdleCallback(() => resolve(), { timeout: 1200 });
  else setTimeout(resolve, 200);
});

/** Runs once, when one of the elements comes near the screen. A part that fails leaves its still image or its text in place. */
function whenNear(elements: readonly HTMLElement[], start: (element: HTMLElement) => Promise<unknown>): void {
  const observer = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      void loaded.then(idle).then(() => start(target as HTMLElement)).catch((error: unknown) => console.warn(error));
    }
  }, { rootMargin: '80% 0px' });
  for (const element of elements) observer.observe(element);
}

/** An exhibit grows when it starts. Whoever asked for a place below it, and has not scrolled since, must still end there. */
let heading = location.hash !== '';
for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(type, () => { heading = false; }, { passive: true });
addEventListener('click', ({ target }) => { heading ||= target instanceof Element && target.closest('a[href^="#"]') !== null; });

let home: Promise<unknown> | undefined;
whenNear(all('[data-world]'), () => (home ??= import('./home.ts').then(({ mountHome }) => mountHome(context))));
whenNear(all('[data-exhibit]'), async (host) => {
  const { mountExhibit } = await import('../exhibits/index.ts');
  await mountExhibit(host, context);
  if (heading) document.getElementById(location.hash.slice(1))?.scrollIntoView();
});
whenNear(all('[data-creative-root]'), (page) => import('../creative/index.ts').then(({ mountCreative }) => mountCreative(page, context)));
