/** What a visitor can do on the home page, checked through what the page shows. */
import { site } from '../../src/content/index.ts';
import { pause, type Tab } from './lib/chrome.ts';
import { expect } from './lib/lanes.ts';

const count = (tab: Tab, key: string): Promise<number> => tab.run<number>(`Number(document.querySelector('[data-count="${key}"]').textContent)`);
const text = (tab: Tab, selector: string): Promise<string> => tab.run<string>(`document.querySelector(${JSON.stringify(selector)}).textContent.trim()`);
const act = (name: string): string => `[data-act="${name}"]`;

/** Presses the controls only when the script behind them is there. */
const ready = (tab: Tab): Promise<void> => tab.until(`document.querySelector('[data-log] li')`, 'the simulation to start');

/** Watches the books for as long as a scenario runs: accepted is always stored plus waiting. */
async function audit(tab: Tab): Promise<() => Promise<void>> {
  await tab.run(`void (window.audit = { wrong: null, timer: setInterval(() => {
    const [accepted, stored, pending] = ['accepted', 'stored', 'pending'].map((key) => Number(document.querySelector('[data-count="' + key + '"]').textContent));
    if (accepted !== stored + pending || document.querySelector('[data-invariant]').hidden) window.audit.wrong ??= accepted + ' accepted, ' + stored + ' stored, ' + pending + ' waiting';
  }, 30) })`);
  return async () => {
    const wrong = await tab.run<string | null>('(clearInterval(window.audit.timer), window.audit.wrong)');
    expect(wrong === null, `The counters did not add up: ${wrong}`);
  };
}

export async function outageRecovers(tab: Tab): Promise<void> {
  await ready(tab);
  const settle = await audit(tab);
  const label = await text(tab, act('worker'));
  await tab.click(act('worker'));
  expect((await text(tab, act('worker'))) !== label, 'The button still offers to stop the worker');
  await tab.click(act('burst'));
  await tab.until(`Number(document.querySelector('[data-count="pending"]').textContent) >= 9`, 'nine reports to wait', 20_000);
  const stored = await count(tab, 'stored');
  await pause(1200);
  expect((await count(tab, 'stored')) === stored, 'Something was stored while the worker was stopped');
  await tab.until(`[...document.querySelectorAll('.stage .signs p')].some((sign) => sign.hasAttribute('data-stopped') && !sign.hidden)`, 'the drawing to say that the worker stopped');

  const copies = await count(tab, 'duplicates');
  await tab.click(act('duplicate'));
  await tab.until(`Number(document.querySelector('[data-count="duplicates"]').textContent) === ${copies + 1}`, 'the copy to be recognised');

  await tab.click(act('worker'));
  await tab.until(`Number(document.querySelector('[data-count="stored"]').textContent) >= ${stored + 9}`, 'the waiting reports to be stored', 30_000);
  await tab.until(`document.querySelector('[data-live]').textContent.includes(':')`, 'the result to be announced');
  await settle();

  await tab.click(act('reset'));
  expect((await count(tab, 'accepted')) === 0, 'Starting over keeps old counters');
}

export async function retriesAfterLedgerStops(tab: Tab): Promise<void> {
  await ready(tab);
  const settle = await audit(tab);
  const { stopLedger, startLedger } = site.pt.section.controls;
  expect((await text(tab, act('ledger'))) === stopLedger, 'The button does not offer to stop a ledger that is running');
  await tab.click(act('late'));
  await tab.click(act('ledger'));
  expect((await text(tab, act('ledger'))) === startLedger, 'The button does not offer to start the ledger again');
  await tab.until(`Number(document.querySelector('[data-count="late"]').textContent) === 1`, 'the late report to be recognised as late');
  await tab.until(`Number(document.querySelector('[data-count="retries"]').textContent) >= 2`, 'attempts to repeat', 20_000);
  const waiting = await count(tab, 'pending');
  const stored = await count(tab, 'stored');
  expect(waiting > 0, 'Nothing waits although the ledger is stopped');
  await tab.click(act('ledger'));
  await tab.until(`document.querySelector('[data-recovering]')`, 'the page to say that it is catching up');
  await tab.until(`!document.querySelector('[data-recovering]')`, 'everything that waited to be stored', 30_000);
  expect((await count(tab, 'stored')) >= stored + waiting, 'The page says that all is stored, and it is not');
  expect((await text(tab, '[data-live]')) === (await text(tab, '[data-invariant]')), 'The end of the recovery is not announced');
  await settle();
}

export async function routeChanges(tab: Tab): Promise<void> {
  await tab.run(`document.querySelector('.route').scrollIntoView({ behavior: 'instant' })`);
  await tab.until(`document.querySelectorAll('[data-street]').length === 45 && document.querySelector('.route-map').dataset.worldReady !== undefined`, 'the route lab to start');
  const arrival = (): Promise<string> => text(tab, '[data-out="arrival"]');
  expect((await arrival()) === '7:15', `The bus arrives at ${await arrival()}`);

  await tab.click(act('close-street'));
  // The sentence comes a frame after the numbers, so that a screen reader notices it.
  await tab.until(`/ [1-9]\\d* min/.test(document.querySelector('[data-out="message"]').textContent)`, 'the difference to be announced');
  expect((await arrival()) > '7:15', 'Closing the worst street does not make the trip longer');
  expect((await tab.run('document.querySelectorAll(\'[data-street][aria-pressed="true"]\').length')) === 1, 'The closed street is not marked in the list');
  await tab.click(act('reopen'));
  expect((await arrival()) === '7:15', 'Reopening does not bring the first trip back');

  await tab.click('[data-stop="1"]');
  expect((await text(tab, '[data-out="compared"]')) === '720', 'Six stops are not 720 orders');
  expect((await text(tab, '[data-out="greedy"]')) !== (await text(tab, '[data-out="best"]')), 'With six stops the nearest-first trip should be longer');

  // Everybody stays at home but one: a trip needs somebody to pick up.
  const riding = `[...document.querySelectorAll('[data-stop][aria-pressed="true"]')]`;
  const riders = await tab.run<number>(`(${riding}.forEach((button) => button.click()), ${riding}.length)`);
  expect(riders === 1, `The bus goes out for ${riders} children`);
  await tab.run(`document.querySelectorAll('[data-stop][aria-pressed="false"]').forEach((button) => button.click())`);

  // From the list, and past the point where somebody would be cut off.
  await tab.run(`document.querySelector('.route-streets').open = true`);
  await tab.run(`document.querySelectorAll('[data-street]').forEach((button) => button.click())`);
  expect(await tab.run(`document.querySelector('[data-street][aria-pressed="false"]') !== null`), 'Every street could be closed');
}

export async function townAnswersTheMouse(tab: Tab): Promise<void> {
  await tab.run(`document.querySelector('.route').scrollIntoView({ behavior: 'instant' })`);
  await tab.until(`document.querySelector('.route-map').dataset.worldReady !== undefined`, 'the town to appear');
  await pause(300);
  const box = await tab.run<{ x: number; y: number; width: number; height: number }>(`document.querySelector('.route-map canvas').getBoundingClientRect().toJSON()`);
  for (const [x, y] of [[0.5, 0.62], [0.45, 0.7], [0.55, 0.45], [0.4, 0.55]] as const) {
    await tab.clickAt(box.x + box.width * x, box.y + box.height * y);
    if (await tab.run('document.querySelector(\'[data-street][aria-pressed="true"]\') !== null')) return;
  }
  expect(false, 'Four clicks on the town and no street closed');
}

/** Tabs through the whole page. Everything that can be used must get the focus, and must be visible when it has it. */
export async function keyboardReachesEverything(tab: Tab): Promise<void> {
  if (await tab.run('document.querySelector("[data-log]") !== null')) await ready(tab);
  await tab.run(`(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.7) { scrollTo({ top: y, behavior: 'instant' }); await new Promise((done) => setTimeout(done, 60)); } scrollTo({ top: 0, behavior: 'instant' }); })()`);
  await tab.until(`document.querySelector('[data-street], .ex')`, 'the interactive parts to start');
  await tab.run(`document.documentElement.style.scrollBehavior = 'auto'`);
  const total = await tab.run<number>(`(() => {
    window.pending = new Set([...document.querySelectorAll('a[href], button, input, select, summary, [tabindex="0"]')].filter((element) => !element.disabled && element.tabIndex >= 0 && element.checkVisibility({ visibilityProperty: true })));
    // One stop is enough for a group of radio buttons.
    for (const radio of [...window.pending]) if (radio.type === 'radio' && !radio.checked) window.pending.delete(radio);
    return window.pending.size;
  })()`);
  const hidden: string[] = [];
  for (let press = 0; press < total + 12; press++) {
    await tab.key('Tab');
    const problem = await tab.run<string | null>(`new Promise((done) => requestAnimationFrame(() => {
      const element = document.activeElement;
      window.pending.delete(element);
      if (!element || element === document.body) return done(null);
      const box = element.getBoundingClientRect(), [x, y] = [box.left + Math.min(box.width / 2, 40), box.top + box.height / 2];
      const top = document.elementFromPoint(x, y);
      const label = element.closest('label');
      done(top && (element.contains(top) || top.contains(element) || label?.contains(top)) ? null : element.outerHTML.slice(0, 110) + ' under ' + (top?.outerHTML.slice(0, 80) ?? 'nothing, at ' + Math.round(y)));
    }))`);
    if (problem) hidden.push(problem);
    if ((await tab.run<number>('window.pending.size')) === 0) break;
  }
  const left = await tab.run<readonly string[]>('[...window.pending].map((element) => element.outerHTML.slice(0, 110))');
  expect(left.length === 0, `${left.length} of ${total} never got the focus:\n${left.slice(0, 6).join('\n')}`);
  expect(hidden.length === 0, `Focused but out of sight:\n${hidden.slice(0, 6).join('\n')}`);
}

export async function languageKeepsThePlace(tab: Tab): Promise<void> {
  await tab.click('[data-language]');
  await tab.until(`location.pathname === '/pt/' && location.hash === '#lab' && document.documentElement.lang === 'pt-BR'`, 'the same place in Portuguese');

  // Whoever only scrolled has nothing in the address, and still keeps the place.
  await tab.open(`${await tab.run<string>('location.origin')}/pt/`);
  await tab.run(`document.querySelector('#level-queue .level-text').scrollIntoView({ block: 'center', behavior: 'instant' })`);
  await tab.until(`document.querySelector('[href="#level-queue"][aria-current]')`, 'the page to notice the level');
  await tab.run(`document.querySelector('[data-language]').click()`);
  await tab.until(`location.pathname === '/' && location.hash === '#level-queue'`, 'the same level in English');
}

/** Two pictures of the same place, a second apart, are the same picture. */
async function expectStill(tab: Tab, where: string): Promise<Buffer> {
  await pause(500);
  const first = await tab.picture();
  await pause(1300);
  expect(first.equals(await tab.picture()), `Something moves in ${where}`);
  return first;
}

export async function stillPicture(tab: Tab): Promise<void> {
  await tab.until(`document.querySelector('.descent').dataset.worldReady !== undefined`, 'the drawing');
  const street = await expectStill(tab, 'the street');
  await tab.run(`document.querySelector('#level-queue').scrollIntoView()`);
  expect(!street.equals(await expectStill(tab, 'the queue')), 'The camera did not go down');
  const sent = await count(tab, 'sent');
  await tab.click(act('burst'));
  await tab.until(`Number(document.querySelector('[data-count="sent"]').textContent) > ${sent + 8}`, 'the reports to leave');
}

export async function worksWithoutWebGl(tab: Tab): Promise<void> {
  expect(await tab.run(`document.createElement('canvas').getContext('webgl2') === null`), 'This browser can draw in 3D, so the check proves nothing');
  await ready(tab);
  expect(await tab.run(`document.querySelector('.descent').dataset.worldReady === undefined && document.querySelector('.stage img').naturalWidth > 0`), 'The still is not there');
  await tab.click(act('worker'));
  await tab.click(act('burst'));
  await tab.until(`Number(document.querySelector('[data-count="pending"]').textContent) >= 9`, 'nine reports to wait', 20_000);
  await tab.click(act('worker'));
  const stored = await count(tab, 'stored');
  await tab.until(`Number(document.querySelector('[data-count="stored"]').textContent) >= ${stored + 3}`, 'the worker to go on', 15_000);
  await tab.click(act('close-street'));
  expect((await text(tab, '[data-out="arrival"]')) > '7:15', 'The route lab does not answer');
}

export async function noScript(tab: Tab): Promise<void> {
  await tab.send('Emulation.setScriptExecutionDisabled', { value: true });
  await tab.send('Page.reload');
  await pause(700);
  const { nodes } = (await tab.send('Accessibility.getFullAXTree')) as { nodes: readonly { role?: { value: string }; name?: { value: string } }[] };
  const headings = nodes.filter(({ role }) => role?.value === 'heading').map(({ name }) => name?.value);
  expect(headings.length > 25, `Only ${headings.length} headings can be read without JavaScript`);
}

/** Everybody can stop the drawings, not only who asked the system for less motion. */
export async function motionStops(tab: Tab): Promise<void> {
  await tab.until(`!document.querySelector('.hero [data-motion]').hidden`, 'the button');
  const name = await tab.run<string>(`document.querySelector('.hero [data-motion]').ariaLabel`);
  await tab.click('.hero [data-motion]');
  await tab.run('scrollTo({ top: 0, behavior: "instant" })');
  await expectStill(tab, 'the street after the button');
  expect((await tab.run<string>(`document.querySelector('.hero [data-motion]').ariaLabel`)) !== name, 'The button keeps its name');
  await tab.click('.hero [data-motion]');
  await pause(200);
  const before = await tab.picture();
  await pause(500);
  expect(!before.equals(await tab.picture()), 'It does not start again');
}

/** Whoever goes straight to the controls may press before the drawing is ready: nothing may move under the finger. */
export async function controlsStayPut(tab: Tab): Promise<void> {
  await tab.run(`document.documentElement.style.scrollBehavior = 'auto'`);
  await tab.run(`document.querySelector('#controls').scrollIntoView()`);
  await tab.until(`document.querySelector('.descent').dataset.worldReady !== undefined`, 'the drawing');
  // Both arrangements in one go: the next frame of the drawing would put the mark back.
  const moved = await tab.run<number>(`(() => {
    const top = () => document.querySelector('[data-act="ledger"]').offsetTop, drawn = top();
    delete document.querySelector('.descent').dataset.worldReady;
    return drawn - top();
  })()`);
  expect(Math.abs(moved) <= 1, `The buttons move ${moved} px when the drawing appears`);
}
