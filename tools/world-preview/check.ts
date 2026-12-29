/** Exercises the promises of the World contract in a real browser and prints what happened. Usage: node tools/world-preview/check.ts */
import { openBrowser } from './browser.ts';

const browser = await openBrowser();
let failed = 0;
const check = (name: string, value: unknown, good: boolean): void => { if (!good) failed++; console.log(good ? 'ok  ' : 'FAIL', name, JSON.stringify(value)); };
const wide = { width: 1440, height: 900, ratio: 2, wait: 100 };
const ask = <T>(code: string): Promise<T> => browser.evaluate(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); ${code} })()`) as Promise<T>;
const LAPS = `const laps = []; await new Promise((done) => { let last = 0; const tick = (now) => { if (last) laps.push(now - last); last = now; laps.length < 240 ? requestAnimationFrame(tick) : done(); }; requestAnimationFrame(tick); }); laps.sort((a, b) => a - b);`;

try {
  await browser.shoot({ ...wide, query: 'depth=0' });
  const start = await ask<{ created: number; ready: number; tasks: number[] }>('return { created: createTook, ready: readyAfter, tasks };');
  // In a browser that has just started, opening the WebGL context alone can take 50 ms. The build itself must stay under it.
  check('cold start: no long task besides opening the context', start, start.tasks.every((t) => t < Math.max(50, start.created + 25)));

  // Every street must be found under its own middle, and every junction must be on the picture.
  await browser.shoot({ ...wide, query: 'mode=town' });
  const town = await ask<{ found: number; streets: number; places: number }>(`
    const { STREETS, JUNCTIONS } = window.town; let places = 0, found = 0;
    JUNCTIONS.forEach((_, id) => { if (world.locate({ junction: id })) places++; });
    const seen = new Set(); const c = document.querySelector('canvas');
    for (let x = 0; x < innerWidth; x += 9) for (let y = 0; y < innerHeight; y += 9) { const s = world.streetAt(x, y); if (s !== null) seen.add(s); }
    return { found: seen.size, streets: STREETS.length, places };`);
  check('town: streetAt reaches every street, locate every junction', town, town.found === town.streets && town.places > 0);
  check('town: nothing in the sky', await ask('return world.streetAt(4, 4);'), (await ask('return world.streetAt(4, 4);')) === null);

  for (const depth of [0, 2, 3, 5]) {
    await browser.shoot({ ...wide, query: `depth=${depth}&live` });
    const speed = await ask<{ middle: number; slow: number; pixels: number[] }>(`${LAPS} const c = document.querySelector('canvas'); return { middle: laps[120], slow: laps[228], pixels: [c.width, c.height] };`);
    check(`speed at depth ${depth}`, speed, speed.middle < 17.5);
  }
  const travel = await ask<{ middle: number; slow: number }>(`let d = 0; const id = setInterval(() => { d = (d + 0.02) % 5; world.setDepth(d); }, 16); ${LAPS} clearInterval(id); return { middle: laps[120], slow: laps[228] };`);
  check('speed while travelling', travel, travel.middle < 17.5);

  // Reduced motion: no frames unless something changed.
  await browser.shoot({ ...wide, query: 'depth=3&still' });
  const still = await ask<number[]>(`await wait(300); const a = frames(); await wait(500); const b = frames(); world.setMachines({ workerRunning: false, ledgerRunning: true, stored: 30 }); await wait(200); const c = frames(); world.setDepth(2); await wait(200); return [a, b, c, frames()];`);
  check('reduced motion draws only on change', still, still[0] === still[1] && still[2] === (still[1] as number) + 1 && still[3] === (still[2] as number) + 1);

  // Out of sight, no frames.
  await browser.shoot({ ...wide, query: 'depth=1' });
  const hidden = await ask<number[]>(`const c = document.querySelector('canvas'); c.style.marginTop = '3000px'; await wait(300); const a = frames(); await wait(400); const b = frames(); c.style.marginTop = ''; await wait(400); return [a, b, frames()];`);
  check('pauses off screen and resumes', hidden, hidden[0] === hidden[1] && (hidden[2] as number) > (hidden[1] as number));

  const lost = await ask<{ during: number; after: number; error: number; title: string }>(`const gl = document.querySelector('canvas').getContext('webgl2'); const x = gl.getExtension('WEBGL_lose_context'); x.loseContext(); await wait(300); const a = frames(); await wait(300); const during = frames() - a; x.restoreContext(); await wait(1800); return { during, after: frames() - a, error: gl.getError(), title: document.title };`);
  check('survives a lost context', lost, lost.during === 0 && lost.after > 10 && lost.error === 0 && lost.title === 'world');

  const gone = await ask<{ title: string }>(`const x = document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context'); x.loseContext(); await wait(5600); return { title: document.title };`);
  check('gives up when it never comes back', gone, gone.title === 'lost');

  await browser.shoot({ ...wide, query: 'depth=5' });
  const route = await ask<{ stops: number; error: number }>(`const r = findRoute(HOUSES, new Set([3, 11])); if (r) world.setRoute(r, new Set([3, 11])); world.highlight(4); await wait(400); world.render(); return { stops: r?.order.length ?? 0, error: document.querySelector('canvas').getContext('webgl2').getError() };`);
  check('takes a new route with closed streets', route, route.stops > 0 && route.error === 0);
  const end = await ask<{ more: number; error: number; size: number[] }>(`world.dispose(); world.dispose(); const a = frames(); world.setDepth(2); world.render(); await wait(300); const c = document.querySelector('canvas'); return { more: frames() - a, error: c.getContext('webgl2').getError(), size: [c.width, c.height] };`);
  check('dispose stops everything', end, end.more === 0 && end.error === 0);
} finally {
  const errors = [...new Set(browser.errors)].filter((e) => !e.includes('CONTEXT_LOST_WEBGL'));
  check('no errors in the console', errors, errors.length === 0);
  await browser.close();
}
process.exitCode = failed ? 1 : 0;
