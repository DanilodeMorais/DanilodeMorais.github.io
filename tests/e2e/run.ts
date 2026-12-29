/**
 * Opens the built site in the installed Google Chrome and uses it:  npm run build && npm run test:e2e
 * CHROME=/path/to/chrome picks another one. A word on the command line runs only the checks whose name contains it.
 */
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { cases, others, site } from '../../src/content/index.ts';
import { allPages, LANGS, pathOf } from '../../src/templates/site.ts';
import { openChrome, type Tab, type TabOptions } from './lib/chrome.ts';
import {
  creativePlays, demoCanBeStopped, descentWaits, exhibitResponds, exhibitResponses, openingPauses, phonesLoseMessages,
} from './exhibits.ts';
import {
  controlsStayPut, keyboardReachesEverything, languageKeepsThePlace, motionStops, noScript, outageRecovers, retriesAfterLedgerStops,
  routeChanges, stillPicture, townAnswersTheMouse, worksWithoutWebGl,
} from './home.ts';
import { heroKeepsClearOfTheTown, noStrayStrips, tallWindowsKeepTextLegible, workLandsOnItsTitle } from './layout.ts';
import { expect, runLanes, type Check } from './lib/lanes.ts';
import { languageKeepsPageAndHash, picturesArrive, resumeInOnePress, resumeLinksOpen } from './reader.ts';
import { resumesReadBack } from './resume.ts';
import { largeTextFits, menuKeepsTheScroll, panelFitsSmallWindows, slowPageStaysPut } from './small.ts';

const content = { site, cases, others };
/** Each page is visited three times. After the visit the window takes the other widths, and nothing may scroll sideways. */
const SCREENS = [
  { width: 360, height: 740, then: [320, 375, 390, 430] },
  { width: 768, height: 1024, then: [1024] },
  { width: 1440, height: 900, then: [1920, 2560] },
] as const;

const server = spawn(process.execPath, [join(import.meta.dirname, '../../tools/serve.ts'), '--port', '0'], { stdio: ['ignore', 'pipe', 'inherit'] });
process.once('exit', () => server.kill());
const origin = await new Promise<string>((done) => server.stdout.once('data', (data: Buffer) => done(data.toString().trim().replace(/\/$/, ''))));
const started = performance.now();
const chrome = await openChrome();
/** The same browser on a machine that cannot draw in 3D. */
const plain = await openChrome('--disable-3d-apis');

/** Gives a check a tab of its own and fails it when the page complained about anything. */
const on = (browser: typeof chrome, name: string, path: string, options: TabOptions, use: (tab: Tab) => Promise<void>): Check => ({
  name,
  async run() {
    const tab = await browser.tab(options);
    try {
      await tab.open(`${origin}${path}`);
      await use(tab);
      expect(tab.errors.length === 0, `The console says:\n${[...new Set(tab.errors)].join('\n')}`);
    } finally {
      await tab.close();
    }
  },
});

/** Passes by everything, so that whatever starts when it comes near has started, and measures the width on the way. */
async function walk(tab: Tab, { width, height, then }: (typeof SCREENS)[number]): Promise<void> {
  await tab.run(`(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.7) {
      scrollTo({ top: y, behavior: 'instant' });
      await new Promise((done) => setTimeout(done, 25));
    }
  })()`);
  await tab.until(`[...document.querySelectorAll('[data-exhibit]')].every((host) => host.querySelector('.ex, button, input'))`, 'the exhibit to start');
  await picturesArrive(tab);
  for (const w of [width, ...then]) {
    if (w !== width) await tab.resize({ width: w, height });
    const wide = await tab.run<string | null>(`(() => {
      if (document.documentElement.scrollWidth <= innerWidth && innerWidth === ${w}) return null;
      const culprit = [...document.querySelectorAll('main *')].find((element) => element.getBoundingClientRect().right > ${w} + 1);
      return innerWidth + ' px wide, scrolls to ' + document.documentElement.scrollWidth + ', first past the edge: ' + (culprit?.outerHTML.slice(0, 160) ?? 'unknown');
    })()`);
    expect(wide === null, `At ${w} px: ${wide}`);
  }
}

const pages = LANGS.flatMap((lang) => allPages(content).map((page) => ({ page, lang, path: pathOf(page, lang, content) })));
const visits = SCREENS.flatMap((screen) => pages.map(({ path }) => on(chrome, `${path} at ${screen.width}`, path, screen, (tab) => walk(tab, screen))));
const lost: Check = {
  name: 'an unknown address shows the 404 page',
  async run() {
    const tab = await chrome.tab({ width: 360, height: 740 });
    try {
      await tab.open(`${origin}/work/nothing-here/`);
      expect((await tab.run<string>('document.querySelector("h1").textContent')) === site.en.notFound.title, 'It has another title');
      await tab.resize({ width: 320, height: 640 });
      expect(await tab.run('document.documentElement.scrollWidth <= 320'), 'It scrolls sideways at 320 px');
      const ground = (name: string): string => `document.documentElement.dataset.ground === '${name}'`;
      await tab.run('scrollTo(0, document.documentElement.scrollHeight)');
      await tab.until(ground('ink'), 'the ground of the title block');
      await tab.run('scrollTo(0, 0)');
      await tab.until(ground('air'), 'daylight again at the top');
    } finally {
      await tab.close();
    }
  },
};

const study = (key: string, lang: 'en' | 'pt' = 'en'): string => pathOf(`case:${key}` as (typeof pages)[number]['page'], lang, content);
const behaviour: readonly Check[] = [
  on(chrome, 'pipeline: the worker stops, reports wait, nothing is lost', '/', {}, outageRecovers),
  on(chrome, 'route lab: a closed street changes the trip', '/pt/', {}, routeChanges),
  on(chrome, 'route lab: pointing at a street in the drawing closes it', '/', {}, townAnswersTheMouse),
  ...Object.keys(exhibitResponses).map((key) => on(chrome, `exhibit responds: ${key}`, study(key), { width: 1024, height: 768 }, (tab) => exhibitResponds(tab, key))),
  on(chrome, 'the game starts and stops with the keyboard', pathOf('creative', 'en', content), {}, creativePlays),
  on(chrome, 'the descent waits for the keyboard', pathOf('creative', 'en', content), {}, descentWaits),
  on(chrome, 'the opening can be paused', pathOf('creative', 'pt', content), {}, openingPauses),
  on(chrome, 'the game behind the menu can be stopped with the keyboard', pathOf('creative', 'en', content), { width: 1280, height: 720 }, demoCanBeStopped),
  on(chrome, 'phones: what is lost on the way is told and sent again', study('offline-finance'), { width: 1024, height: 768 }, phonesLoseMessages),
];
const layout: readonly Check[] = [
  on(chrome, 'short windows: the town stays clear of the first words', '/', { width: 720, height: 450 }, heroKeepsClearOfTheTown),
  on(chrome, 'half of a monitor: every level has ground behind its text', '/', { width: 960, height: 970 }, tallWindowsKeepTextLegible),
  ...([[1440, 900], [390, 844]] as const).map(([width, height]) => on(chrome, `the first button lands on the title of the projects at ${width}`, '/pt/', { width, height }, workLandsOnItsTitle)),
  ...cases.en.map(({ key }) => on(chrome, `no stray strips between blocks: ${key}`, study(key), {}, noStrayStrips)),
  ...LANGS.map((lang) => on(chrome, `small windows: the panel keeps inside, ${lang}`, pathOf('home', lang, content), {}, panelFitsSmallWindows)),
  ...['/', '/pt/', study('public-auction'), study('fleet-telemetry', 'pt')].map((path) => on(chrome, `text at 200% fits: ${path}`, path, {}, largeTextFits)),
];
const reader: readonly Check[] = [
  ...['/', '/pt/', study('school-transport'), study('public-auction', 'pt'), pathOf('creative', 'en', content)].map((path) => on(chrome, `both resumes in one press: ${path}`, path, {}, resumeInOnePress)),
  ...['/', '/pt/', study('tender-assistant'), pathOf('creative', 'pt', content)].map((path) => on(chrome, `every link to a resume opens the file it names: ${path}`, path, {}, resumeLinksOpen)),
  ...(['resume', 'evidence', 'tests'] as const).map((id) => on(chrome, `the language switch of a case keeps the page and #${id}`, `${study('fleet-telemetry')}#${id}`, {}, (tab) =>
    languageKeepsPageAndHash(tab, `${study('fleet-telemetry', 'pt')}#${id}`, 'pt'))),
  { name: 'a resume is printed, read back, and refused when somebody changes it', run: () => resumesReadBack(chrome) },
  on(chrome, 'the language switch of the home page keeps #resume', '/pt/#resume', {}, (tab) => languageKeepsPageAndHash(tab, '/#resume', 'en')),
];
const slow: readonly Check[] = LANGS.map((lang) => on(chrome, `slow connection: nothing moves while a page loads, ${lang}`, '/', { width: 390, height: 844 }, (tab) =>
  slowPageStaysPut(tab, pages.filter((page) => page.lang === lang).map(({ path }) => origin + path))));
const access: readonly Check[] = [
  on(chrome, 'pipeline: the ledger stops, attempts repeat, nothing is lost', '/pt/', { width: 390, height: 844 }, retriesAfterLedgerStops),
  on(chrome, 'the controls stay put when the drawing arrives', '/', { width: 390, height: 844 }, controlsStayPut),
  on(chrome, 'keyboard: every control of the home page, always in sight', '/', {}, keyboardReachesEverything),
  on(chrome, 'keyboard: every control of a case', study('public-auction'), {}, keyboardReachesEverything),
  on(chrome, 'keyboard: every control on a phone', '/pt/', { width: 360, height: 740 }, keyboardReachesEverything),
  ...([[1280, 720], [390, 844]] as const).map(([width, height]) => on(chrome, `keyboard: the menu does not move the page at ${width}`, '/', { width, height }, menuKeepsTheScroll)),
  on(chrome, 'the language switch keeps the place', '/#lab', {}, languageKeepsThePlace),
  on(chrome, 'a button stops the drawings and starts them again', '/', {}, motionStops),
  on(chrome, 'reduced motion: the picture stands still and the controls work', '/', { reducedMotion: true }, stillPicture),
];
const without: readonly Check[] = [
  on(plain, 'no WebGL: stills, and controls that work', '/', {}, worksWithoutWebGl),
  on(plain, 'no WebGL: the creative page keeps its stills', pathOf('creative', 'en', content), {}, (tab) => walk(tab, SCREENS[2])),
  on(chrome, 'no JavaScript: the page can be read', '/', {}, noScript),
];

const only = process.argv[2] ?? '';
const half = Math.ceil(visits.length / 2);
let good = false;
try {
  const lanes = [visits.slice(0, half), visits.slice(half), behaviour, [...access, lost], [...layout, ...without], [...slow, ...reader]];
  good = await runLanes(lanes.map((checks) => checks.filter(({ name }) => name.includes(only))));
  console.log(`${((performance.now() - started) / 1000).toFixed(0)} s`);
} finally {
  await Promise.all([chrome.close(), plain.close()]);
}
// The server is still listening and would keep this process running.
process.exit(good ? 0 : 1);
