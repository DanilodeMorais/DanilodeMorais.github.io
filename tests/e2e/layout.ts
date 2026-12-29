/** What only the browser can measure: where things land, and what stands behind the words. */
import { pause, type Tab } from './lib/chrome.ts';
import { expect } from './lib/lanes.ts';

/** The short, wide windows where the first words and the town come closest: a small laptop and two phones on their side. */
const SHORT_WINDOWS = [[720, 450], [844, 390], [932, 430]] as const;

/** Hides the first words, looks at what was behind each line, and expects nothing but sky. */
export async function heroKeepsClearOfTheTown(tab: Tab): Promise<void> {
  for (const [width, height] of SHORT_WINDOWS) {
    await tab.resize({ width, height });
    await tab.until(`document.querySelector('.descent').dataset.worldReady !== undefined`, 'the drawing');
    await tab.run(`document.querySelector('.hero-sky').style.visibility = 'hidden'`);
    await pause(600);
    const picture = (await tab.picture()).toString('base64');
    const covered = await tab.run<readonly string[]>(`(async () => {
      const bytes = Uint8Array.from(atob(${JSON.stringify(picture)}), (letter) => letter.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const pen = new OffscreenCanvas(image.width, image.height).getContext('2d', { willReadFrequently: true });
      pen.drawImage(image, 0, 0);
      const covered = [];
      for (const words of document.querySelectorAll('.hero-sky .hero-name, .hero-sky .hero-role, .hero-sky .hero-line')) {
        const range = document.createRange();
        range.selectNodeContents(words);
        for (const { left, top, width, height } of range.getClientRects()) {
          const { data } = pen.getImageData(left, top, width, height);
          for (let i = 0; i < data.length; i += 4) {
            if (Math.abs(data[i] - data[0]) + Math.abs(data[i + 1] - data[1]) + Math.abs(data[i + 2] - data[2]) > 24) { covered.push(words.textContent); break; }
          }
        }
      }
      return covered;
    })()`);
    await tab.run(`document.querySelector('.hero-sky').style.visibility = ''`);
    expect(covered.length === 0, `At ${width}x${height} the town stands behind: ${covered.join(', ')}`);
  }
}

/** In a window taller than wide the drawing passes behind the texts, whatever its width. Each one needs its own ground. */
export async function tallWindowsKeepTextLegible(tab: Tab): Promise<void> {
  await tab.until(`document.querySelector('.descent').dataset.worldReady !== undefined`, 'the drawing');
  const bare = await tab.run<readonly string[]>(`[...document.querySelectorAll('.level')].filter((level) => getComputedStyle(level.querySelector('.level-text')).backgroundColor === 'rgba(0, 0, 0, 0)').map(({ id }) => id)`);
  expect(bare.length === 0, `No ground behind the text of ${bare.join(', ')}`);
}

/** The first button leads to the title of the projects, in full, under the header. */
export async function workLandsOnItsTitle(tab: Tab): Promise<void> {
  await tab.run(`document.documentElement.style.scrollBehavior = 'auto'`);
  await tab.click('.hero a[href="#work"]');
  await tab.until(`(() => {
    const title = document.querySelector('#work h2').getBoundingClientRect();
    return title.top >= document.querySelector('.top').getBoundingClientRect().bottom && title.bottom <= innerHeight / 2;
  })()`, 'the title of the projects in the upper half of the screen');
}

/** Two blocks of one page may be apart only if the strip between them has the colour of one of them. */
export async function noStrayStrips(tab: Tab): Promise<void> {
  const strips = await tab.run<readonly string[]>(`(() => {
    const colour = (element) => {
      const { backgroundColor } = getComputedStyle(element);
      return backgroundColor === 'rgba(0, 0, 0, 0)' && element.parentElement ? colour(element.parentElement) : backgroundColor;
    };
    const page = document.querySelector('.case');
    const blocks = [...page.children].filter((block) => block.getBoundingClientRect().height > 0);
    return blocks.slice(1).flatMap((block, index) => {
      const above = blocks[index];
      const gap = block.getBoundingClientRect().top - above.getBoundingClientRect().bottom;
      return gap > 1 && ![colour(above), colour(block)].includes(colour(page)) ? [gap + ' px above ' + block.outerHTML.slice(0, 80)] : [];
    });
  })()`);
  expect(strips.length === 0, `A strip of another colour:\n${strips.join('\n')}`);
}
