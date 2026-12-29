/** One thing to do in each exhibit, by keyboard, and the proof that it answered: its words change. */
import { pause, type Tab } from './lib/chrome.ts';
import { expect } from './lib/lanes.ts';

/** Case study: the control to focus and the key to press on it. */
export const exhibitResponses: Readonly<Record<string, readonly [selector: string, key: string]>> = {
  'school-transport': ['input[type="range"]', 'ArrowLeft'],
  'fleet-telemetry': ['input[type="range"]', 'ArrowRight'],
  'public-auction': ['input[type="range"]', 'ArrowRight'],
  'tender-assistant': ['input[type="range"]', 'ArrowLeft'],
  'offline-finance': ['[role="switch"], input[type="checkbox"]', ' '],
};

export async function exhibitResponds(tab: Tab, key: string): Promise<void> {
  const [selector, press] = exhibitResponses[key] ?? ['', ''];
  await tab.run(`document.querySelector('[data-exhibit]').scrollIntoView({ behavior: 'instant' })`);
  await tab.until(`document.querySelector('[data-exhibit]').querySelector(${JSON.stringify(selector)})`, 'its controls');
  const words = (): Promise<string> => tab.run<string>(`(() => { const host = document.querySelector('[data-exhibit]'); return host.innerText + [...host.querySelectorAll('input')].map((input) => input.value + input.checked).join(); })()`);
  const before = await words();
  await tab.run(`document.querySelector('[data-exhibit]').querySelector(${JSON.stringify(selector)}).focus()`);
  for (let i = 0; i < 3; i++) await tab.key(press);
  await pause(300);
  expect((await words()) !== before, 'Nothing changed');
}

export async function creativePlays(tab: Tab): Promise<void> {
  await tab.until(`document.querySelector('.cr-game-actions button')`, 'the game');
  await tab.run(`document.querySelector('.cr-game-actions button').focus()`);
  await tab.key('Enter');
  await tab.until(`document.querySelector('[data-creative-root]').hasAttribute('data-playing')`, 'the game to start');
  await tab.key(' ');
  await pause(1200);
  await tab.key('Escape');
  await tab.until(`!document.querySelector('[data-creative-root]').hasAttribute('data-playing')`, 'the game to stop');
}

/** Whoever arrives by keyboard may read before pressing: the button stays, and Enter still starts the ride. */
export async function descentWaits(tab: Tab): Promise<void> {
  const button = '.cr-opening-foot button';
  await tab.until(`document.querySelector('${button}')`, 'the opening');
  await tab.run(`scrollBy({ top: innerHeight, behavior: 'instant' })`);
  await tab.run(`document.querySelector('${button}').focus({ focusVisible: true })`);
  await pause(3000);
  expect(await tab.run(`document.activeElement === document.querySelector('${button}') && document.activeElement.checkVisibility({ visibilityProperty: true, opacityProperty: true })`), 'The button left while it had the focus');
  const start = await tab.run<number>('scrollY');
  await tab.key('Enter');
  await tab.until(`scrollY > ${start} + 100`, 'the ride to start');
}
