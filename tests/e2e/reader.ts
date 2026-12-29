/** The two things a recruiter opens: the title block with the resumes, and the real screens of a system. */
import type { Lang } from '../../src/contracts.ts';
import type { Tab } from './lib/chrome.ts';
import { expect } from './lib/lanes.ts';

const FIRST_SCREENS = [[320, 568], [375, 667], [390, 844], [430, 932], [1024, 768], [1440, 900]] as const;

/** From the first screen, whatever its size, one press on the header reaches both resumes. Both answer with a PDF. */
export async function resumeInOnePress(tab: Tab): Promise<void> {
  const address = await tab.run<string>('location.href');
  for (const [width, height] of FIRST_SCREENS) {
    await tab.resize({ width, height });
    await tab.open(address);
    await tab.run(`document.documentElement.style.scrollBehavior = 'auto'`);
    const [x, y, inside] = await tab.run<[number, number, boolean]>(`(() => {
      const { left, right, top, bottom, width, height } = document.querySelector('.top-resume').getBoundingClientRect();
      return [left + width / 2, top + height / 2, scrollY === 0 && left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight && height >= 24];
    })()`);
    expect(inside, `At ${width}x${height} the link to the resume is not on the first screen`);
    await tab.clickAt(x, y);
    await tab.until(`location.hash === '#resume' && (() => {
      const header = document.querySelector('.top').getBoundingClientRect().bottom;
      return [...document.querySelectorAll('.block-files a')].every((link) => {
        const { top, bottom } = link.getBoundingClientRect();
        return top >= header && bottom <= innerHeight;
      });
    })()`, `both resumes on the screen at ${width}x${height}`);
  }
  const wrong = await tab.run<readonly string[]>(`Promise.all([...document.querySelectorAll('.block-files a')].map(async (link) => {
    const answer = await fetch(link.href);
    const start = new TextDecoder('latin1').decode((await answer.arrayBuffer()).slice(0, 5));
    return answer.ok && answer.headers.get('content-type') === 'application/pdf' && start === '%PDF-' ? '' : link.href + ' answers ' + answer.status + ' ' + answer.headers.get('content-type');
  })).then((answers) => answers.filter(Boolean))`);
  expect(wrong.length === 0, wrong.join('\n'));
}

/** Whoever changes language at the title block, or in the middle of a case, stays on that page and at that place. */
export async function languageKeepsPageAndHash(tab: Tab, there: string, lang: Lang): Promise<void> {
  await tab.click('[data-language]');
  await tab.until(`location.pathname + location.hash === ${JSON.stringify(there)} && document.documentElement.lang.startsWith('${lang}')`, `${there} in the other language`);
  await tab.until(`document.querySelector(location.hash)?.getBoundingClientRect().top < innerHeight / 2`, `the page to go to ${there}`);
}

/** Every picture of the page has arrived, keeps the place that was reserved for it, and can be read without being seen. */
export async function picturesArrive(tab: Tab): Promise<void> {
  await tab.until(`[...document.querySelectorAll('main img')].filter((image) => image.checkVisibility()).every((image) => image.complete && image.naturalWidth > 0)`, 'every picture to load');
  const wrong = await tab.run<readonly string[]>(`Promise.all([...document.querySelectorAll('.plate')].map(async (plate) => {
    const image = plate.querySelector('img'), open = plate.querySelector('a');
    const { width, height } = image.getBoundingClientRect();
    const crop = [...plate.querySelectorAll('source')].find(({ media }) => matchMedia(media).matches) ?? image;
    const reserved = crop.getAttribute('width') / crop.getAttribute('height');
    const letters = [...plate.querySelectorAll('.marks')].filter((marks) => marks.checkVisibility()).flatMap((marks) => [...marks.querySelectorAll('text')]);
    return [
      Math.abs(reserved - image.naturalWidth / image.naturalHeight) > 0.01 && 'the place reserved has another shape',
      Math.abs(width / height - reserved) > 0.02 && 'it is drawn out of proportion',
      image.alt.length < 20 && 'no alternative text',
      letters.length !== plate.querySelectorAll('li').length && letters.length + ' letters for ' + plate.querySelectorAll('li').length + ' notes',
      !(await fetch(open.href, { method: 'HEAD' })).ok && 'the full picture does not open',
    ].filter(Boolean).map((problem) => image.currentSrc + ': ' + problem);
  })).then((lists) => lists.flat())`);
  expect(wrong.length === 0, wrong.join('\n'));
}
