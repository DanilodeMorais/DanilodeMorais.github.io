/**
 * Photographs the first screen of the built site for the cards other sites show when somebody shares the link.
 * Usage: npm run build && node tools/share-images.ts && npm run build
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openChrome, pause } from '../tests/e2e/lib/chrome.ts';

/** The card is shorter than any screen: only the two halves of the sentence and the drawing between them stay. */
const CARD = `
  .top, .levels, .motion, .hero-more { display: none !important }
  .descent { margin-top: 0 }
  .stage, .hero { top: 0 !important; height: 630px !important; min-height: 630px !important }
  .hero-sky { padding: 2.6rem 3.5rem 0 !important }
  .hero-ground { padding: 1.6rem 3.5rem 2.4rem !important }
  .hero h1 { font-size: 36px !important }
  .hero-sky .hero-line, .hero-ground .hero-line { font-size: 76px !important }`;

const server = spawn(process.execPath, [join(import.meta.dirname, 'serve.ts'), '--port', '0'], { stdio: ['ignore', 'pipe', 'inherit'] });
const origin = await new Promise<string>((done) => server.stdout.once('data', (data: Buffer) => done(data.toString().trim().replace(/\/$/, ''))));
const chrome = await openChrome();
try {
  for (const [lang, path] of [['en', '/'], ['pt', '/pt/']] as const) {
    const tab = await chrome.tab({ width: 1200, height: 630 });
    await tab.open(`${origin}${path}`);
    await tab.until(`document.querySelector('[data-world-ready]')`, 'the drawing');
    await tab.run(`{ const sheet = new CSSStyleSheet(); sheet.replaceSync(${JSON.stringify(CARD)}); document.adoptedStyleSheets = [sheet]; scrollTo(0, 0); }`);
    await pause(1500);
    const picture = await tab.picture({ quality: 84 });
    writeFileSync(join(import.meta.dirname, `../src/assets/img/share-${lang}.jpg`), picture);
    console.log(`share-${lang}.jpg ${Math.round(picture.length / 1024)} KB`);
    await tab.close();
  }
} finally {
  await chrome.close();
  server.kill();
}
