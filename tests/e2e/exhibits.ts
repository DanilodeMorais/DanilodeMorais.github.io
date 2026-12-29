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

/** The opening moves by itself for more than five seconds, so there is a button, and it must stop everything. */
export async function openingPauses(tab: Tab): Promise<void> {
  await tab.until(`document.querySelector('.cr-pause')`, 'the button');
  // The entrance: letters and road being put together.
  await pause(6000);
  const moves = async (): Promise<boolean> => {
    const before = await tab.picture();
    await pause(700);
    return !before.equals(await tab.picture());
  };
  expect(await moves(), 'The opening does not move, so the check proves nothing');
  const name = await tab.run<string>(`document.querySelector('.cr-pause').ariaLabel`);
  await tab.click('.cr-pause');
  await tab.run(`document.activeElement.blur()`);
  await pause(1200);
  expect(!(await moves()), 'The opening goes on after the pause');
  expect((await tab.run<string>(`document.querySelector('.cr-pause').ariaLabel`)) !== name, 'The button keeps its name');
  await tab.click('.cr-pause');
  await pause(300);
  expect(await moves(), 'It does not start again');
}

/** Behind the menu the game plays by itself. The next Tab after the menu must reach the button that stops it. */
export async function demoCanBeStopped(tab: Tab): Promise<void> {
  const last = '.cr-game-menu a[href="#descent-evolution"]';
  await tab.until(`document.querySelector('${last}')`, 'the menu of the game');
  await tab.run(`document.querySelector('${last}').focus()`);
  await pause(900);
  await tab.key('Tab');
  await pause(900);
  const seen = `(() => {
    const button = document.activeElement, box = button.getBoundingClientRect();
    return button.closest('.cr-demo-tools') !== null && button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
  })()`;
  expect(await tab.run(seen), 'The focus went to ' + (await tab.run<string>('document.activeElement.outerHTML.slice(0, 100)')));
  const name = await tab.run<string>('document.activeElement.textContent');
  await tab.key('Enter');
  expect((await tab.run<string>('document.activeElement.textContent')) !== name, 'It does not answer');
}

const spoken = `document.querySelector('[data-exhibit] [aria-live]').textContent`;
const press = (words: string): string => `[...document.querySelectorAll('[data-exhibit] :is(button, label)')].find((element) => element.textContent.includes(${JSON.stringify(words)})).click()`;

/** An answer that is lost is told, and signal cut on the way takes the message with it: the phone still has it. */
export async function phonesLoseMessages(tab: Tab): Promise<void> {
  await tab.run(`document.querySelector('[data-exhibit]').scrollIntoView({ behavior: 'instant' })`);
  await tab.until(`document.querySelector('.p-ana input')`, 'the two phones');
  const signal = `document.querySelector('.p-ana .p-head input').click()`;
  await tab.run(signal);
  await tab.until(`!document.querySelector('.p-ana-line .p-capsule').hidden`, 'the message to leave');
  await tab.run(signal);
  await pause(1200);
  expect(await tab.run(`document.querySelector('.p-ana-line .p-capsule').hidden`), 'The message goes on without signal');
  expect(await tab.run(`document.querySelector('.p-ana .p-id') !== null && document.querySelector('.p-server .p-paid') === null`), 'The server got a message that never arrived');

  await tab.run(press('Lose the next answer'));
  await tab.run(signal);
  await tab.until(`document.querySelector('.p-server .p-paid')`, 'the server to do the work');
  await tab.until(`${spoken}.includes('never reached Ana')`, 'the lost answer to be announced');
  expect(await tab.run(`document.querySelector('.p-ana .p-sent') !== null && !document.querySelector('.p-ana .p-head input').checked`), 'The phone does not know that it has no answer');
  await tab.run(signal);
  await tab.until(`document.querySelector('.p-ana .p-id') === null`, 'the repeated message to be answered');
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
