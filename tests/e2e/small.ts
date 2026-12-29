/** Windows, texts and connections that are not the usual ones. */
import { pause, type Tab } from './lib/chrome.ts';
import { expect } from './lib/lanes.ts';

/** A phone on its side, and a computer at 400%. */
const SMALL_WINDOWS = [[640, 360], [320, 256]] as const;

/** The panel with the buttons: whatever the window, nothing in it passes the right edge. */
export async function panelFitsSmallWindows(tab: Tab): Promise<void> {
  await tab.until(`document.querySelector('[data-log] li')`, 'the simulation to start');
  await tab.run(`document.documentElement.style.scrollBehavior = 'auto'`);
  for (const [width, height] of SMALL_WINDOWS) {
    await tab.resize({ width, height });
    await tab.run(`document.querySelector('.controls-bench').scrollIntoView()`);
    await pause(200);
    const cut = await tab.run<readonly string[]>(`[...document.querySelectorAll('.controls-bench :is(button, dt, dd, h3, p)')]
      .filter((element) => element.checkVisibility() && element.getBoundingClientRect().right > innerWidth + 1).map((element) => element.textContent.slice(0, 60))`);
    expect(cut.length === 0, `At ${width}x${height} these pass the edge: ${cut.join(' | ')}`);
  }
}

/** Reaching the menu by keyboard in the middle of a page must not move the page. */
export async function menuKeepsTheScroll(tab: Tab): Promise<void> {
  await tab.run(`document.documentElement.style.scrollBehavior = 'auto'`);
  await tab.run(`scrollTo({ top: 3500 })`);
  await pause(500);
  const before = await tab.run<number>('scrollY');
  await tab.run(`document.querySelector('.top-nav a').focus({ preventScroll: true })`);
  for (let press = 0; press < 4; press++) {
    await tab.key('Tab');
    await pause(120);
    const now = await tab.run<number>('scrollY');
    expect(Math.abs(now - before) <= 1, `Tab ${press + 1} in the menu moves the page from ${before} to ${now}`);
  }
}

/** Twice the usual text, as set in the browser. Lines grow and wrap; nothing leaves the page. */
export async function largeTextFits(tab: Tab): Promise<void> {
  const address = await tab.run<string>('location.href');
  await tab.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } });
  await tab.open(address);
  for (const [width, height] of [[1280, 800], [1024, 768], [390, 844]] as const) {
    await tab.resize({ width, height });
    await pause(250);
    const wide = await tab.run<number>('document.documentElement.scrollWidth');
    expect(wide <= width, `At ${width} px, the page is ${wide} px wide`);
    // The page clips what sticks out, so a cut word would not make it any wider.
    const cut = await tab.run<readonly string[]>(`[...document.querySelectorAll('[data-panel] *')].filter((element) => !element.children.length && element.textContent.trim() && element.getBoundingClientRect().right > innerWidth + 1).map((element) => element.textContent.trim())`);
    expect(cut.length === 0, `At ${width} px, the window cuts: ${cut.join(', ')}`);
  }
}

/** On a slow connection, what is already on the screen stays where it is while the rest arrives. */
export async function slowPageStaysPut(tab: Tab, addresses: readonly string[]): Promise<void> {
  await tab.send('Network.enable');
  await tab.send('Network.setCacheDisabled', { cacheDisabled: true });
  await tab.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 250_000, uploadThroughput: 90_000 });
  await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.shift = 0;
    new PerformanceObserver((list) => { for (const { value, hadRecentInput } of list.getEntries()) if (!hadRecentInput) window.shift += value; }).observe({ type: 'layout-shift', buffered: true });` });
  for (const address of addresses) {
    await tab.open(address);
    await pause(900);
    const shift = await tab.run<number>('window.shift');
    expect(shift < 0.01, `${address} moves by ${shift.toFixed(3)} while it loads`);
  }
}
