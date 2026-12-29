/**
 * Renders the pictures the page shows before the model is ready, or instead of it.
 * Usage: node tools/world-preview/stills.ts   (needs cwebp and ffmpeg)
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openBrowser } from './browser.ts';

const root = join(import.meta.dirname, '../..');
const raw = join(root, '.cache/world/stills');
const out = join(root, 'src/assets/img/stills');
for (const folder of [raw, out]) mkdirSync(folder, { recursive: true });

/**
 * The model takes the place of these pictures while somebody is looking, so nothing may move: same moment, and the proportions
 * of the drawing in a browser window with its bars (1440x900 to 1920x950, and the usual phones). In the map of the lab the town
 * touches the margins on all four sides, so the picture shrunk into any frame is within a few pixels of what the camera draws there.
 */
const STILLS = [
  { name: 'hero-wide.webp', width: 1600, height: 914, query: 'depth=0&opening', limit: 90_000 },
  { name: 'hero-tall.webp', width: 900, height: 1500, query: 'depth=0&opening', limit: 90_000 },
  { name: 'hero-tall-small.webp', width: 640, height: 1067, query: 'depth=0&opening', limit: 55_000 },
  { name: 'section-wide.webp', width: 1600, height: 914, query: 'depth=5', limit: 90_000 },
  { name: 'section-tall.webp', width: 900, height: 1500, query: 'depth=5', limit: 90_000 },
  { name: 'town.webp', width: 1240, height: 960, query: 'mode=town', limit: 90_000 },
] as const;

const browser = await openBrowser();
try {
  for (const { name, width, height, query, limit } of STILLS) {
    const source = join(raw, `${name}.png`);
    const small = join(raw, `${name}.small.png`);
    const target = join(out, name);
    // Drawn at twice the size and reduced: finer edges, and less for the codec to keep.
    writeFileSync(source, await browser.shoot({ width, height, ratio: 2, query: `${query}&still` }));
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', source, '-vf', `scale=${width}:${height}:flags=lanczos`, small]);
    // The best quality that fits.
    let quality = 90;
    do { quality -= 1; execFileSync('cwebp', ['-quiet', '-m', '6', '-sharp_yuv', '-q', String(quality), small, '-o', target]); } while (statSync(target).size > limit && quality > 30);
    console.log(name, `quality ${quality}, ${Math.round(statSync(target).size / 1024)} KB`);
  }
} finally {
  for (const error of new Set(browser.errors)) console.log('ERROR', error);
  await browser.close();
}
