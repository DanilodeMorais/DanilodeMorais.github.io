/** Takes pictures of the world. Usage: node tools/world-preview/look.ts <label> <sizes> <queries…>, for example: r1 1440x900,390x844 depth=0 depth=3 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openBrowser } from './browser.ts';

const [label = 'look', sizes = '1440x900', ...queries] = process.argv.slice(2);
const out = join(import.meta.dirname, '../../.cache/world', label);
mkdirSync(out, { recursive: true });
const browser = await openBrowser();
try {
  for (const size of sizes.split(',')) {
    const [width = 1440, height = 900, ratio = 1] = size.split('x').map(Number);
    for (const query of queries) {
      const name = `${size}-${query.replace(/[^a-z0-9.]+/gi, '_')}.png`;
      writeFileSync(join(out, name), await browser.shoot({ width, height, ratio, query }));
      console.log(name, JSON.stringify(await browser.evaluate('({ ready: Math.round(window.readyAfter), tasks: window.tasks, frames: window.frames?.(), title: document.title })')));
    }
  }
} finally {
  for (const error of new Set(browser.errors)) console.log('ERROR', error);
  await browser.close();
}
