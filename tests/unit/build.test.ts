import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { before, describe, test } from 'node:test';
import type { Lang } from '../../src/contracts.ts';
import type { Content } from '../../src/templates/site.ts';
import { cases, others, site } from '../../src/content/index.ts';
import { html, json, raw } from '../../src/templates/html.ts';
import { allPages, LANGS, ORIGIN, pathOf } from '../../src/templates/site.ts';
import { crc, trackerMessage } from '../../src/templates/figures.ts';
import { route, type Box } from '../../src/templates/route-edges.ts';
import { LIMIT, walkingArea } from '../../src/templates/walking-area.ts';
import { assemble, BuildError } from '../../tools/build.ts';
import { checkPages } from '../../tools/lib/check-pages.ts';
import { readManifest } from '../../tools/lib/resume/files.ts';
import { loadData } from '../../src/resume/schema.ts';

const ROOT = join(import.meta.dirname, '../..');
const content: Content = { site, cases, others };

describe('templates', () => {
  test('escape everything that is not markup', () => {
    assert.equal(html`<p title="${'"a" & b'}">${'<script>'}</p>`.text, '<p title="&quot;a&quot; &amp; b">&lt;script&gt;</p>');
    assert.equal(html`${[html`<i>${1}</i>`, null, false, undefined, raw('<b></b>')]}`.text, '<i>1</i><b></b>');
  });
  test('data for the client cannot close its own script element', () => {
    const data = { text: '</script><script>alert(1)</script>' };
    assert.ok(!json(data).text.includes('<'));
    assert.deepEqual(JSON.parse(json(data).text), data);
  });
});

describe('the built site', () => {
  let files: ReadonlyMap<string, Buffer>;
  const read = (path: string): string => files.get(path)?.toString() ?? assert.fail(`${path} was not built`);
  before(async () => {
    files = (await assemble(content)).output.files;
  });

  test('has every page in both languages, and the files a host expects', () => {
    for (const lang of LANGS) for (const page of allPages(content)) read(`${pathOf(page, lang, content).slice(1)}index.html`);
    for (const path of ['404.html', 'robots.txt', 'sitemap.xml', '.nojekyll', 'favicon.svg', 'apple-touch-icon.png', 'assets/OFL.txt']) assert.ok(files.has(path), path);
    assert.match(read('en/index.html'), /http-equiv="refresh" content="0; url=\/"/);
  });

  test('links each page to its translation, and back', () => {
    for (const page of allPages(content)) {
      const [en, pt] = [pathOf(page, 'en', content), pathOf(page, 'pt', content)];
      for (const path of [en, pt]) {
        const source = read(`${path.slice(1)}index.html`);
        assert.ok(source.includes(`<link rel="canonical" href="${ORIGIN}${path}">`), `canonical of ${path}`);
        for (const [locale, address] of [['en', en], ['pt-BR', pt], ['x-default', en]]) assert.ok(source.includes(`hreflang="${locale}" href="${ORIGIN}${address}"`), `${locale} on ${path}`);
        assert.ok(source.includes(`href="${path === en ? pt : en}" hreflang`), `language switch on ${path}`);
      }
    }
  });

  test('allows its own inline style and no inline script', () => {
    const source = read('index.html');
    const style = /<style>([\s\S]*?)<\/style>/.exec(source)?.[1] ?? '';
    const hash = createHash('sha256').update(style).digest('base64');
    assert.ok(source.includes(`&#39;sha256-${hash}&#39;`), 'the hash in the policy is the hash of the style');
    for (const [tag] of source.matchAll(/<script[^>]*>/g)) assert.match(tag, / src=| type="application\/(ld\+)?json"/);
  });

  test('gives the simulation every control it needs', () => {
    const source = read('index.html');
    for (const act of ['send', 'duplicate', 'late', 'burst', 'worker', 'ledger', 'reset', 'close-street', 'reopen']) assert.match(source, new RegExp(`<button[^>]* data-act="${act}"`));
    for (const counter of Object.keys(site.en.section.controls.counters)) assert.ok(source.includes(`data-count="${counter}"`), counter);
    for (const room of ['street', 'gate', 'queue', 'worker', 'ledger']) assert.match(source, new RegExp(`<section[^>]* data-level="${room}"`));
    for (const output of ['arrival', 'km', 'minutes', 'compared', 'greedy', 'best', 'message']) assert.ok(source.includes(`data-out="${output}"`), output);
    assert.equal(source.match(/data-stop="/g)?.length, site.en.lab.route.stopNames.length);
  });

  test('offers both resumes on every page, each in its own language, and every other file of the release', async () => {
    const release = await readManifest(ROOT);
    const { main, master, ...roles } = loadData().config.versions;
    assert.ok(main && master);
    for (const file of Object.values(master.files)) for (const [path, body] of files) assert.ok(!path.includes(file) && !(path.endsWith('.html') && body.toString().includes(file)), `${path} has the private ${file}`);
    // A file that the last release did not have yet gets no link. Once it is released, every page has to offer it.
    const others = (lang: Lang): readonly string[] => [...Object.values(main.files).map((file) => `${file}.docx`), ...Object.values(roles).map(({ files }) => `${files[lang]}.pdf`)].filter((file) => release[file]).sort();
    for (const lang of LANGS) for (const page of allPages(content)) {
      const path = pathOf(page, lang, content);
      const [, foot = ''] = read(`${path.slice(1)}index.html`).split('id="resume"');
      const buttons = [...foot.matchAll(/<a class="button" href="([^"]+)"[^>]* lang="([^"]+)" download><span>([^<]+)</g)].map(([, ...parts]) => parts);
      const both: readonly (readonly string[])[] = [[`/resume/${main.files.en}.pdf`, 'en', 'Download Resume — English'], [`/resume/${main.files.pt}.pdf`, 'pt-BR', 'Baixar Currículo — Português']];
      assert.deepEqual(buttons, lang === 'en' ? both : both.toReversed(), path);
      const quiet = foot.match(/<p class="block-more">.*?<\/p>/g)?.join('') ?? '';
      assert.deepEqual([...quiet.matchAll(/href="\/resume\/([^"]+)"/g)].map(([, file]) => file).sort(), others(lang), path);
    }
  });

  test('puts valid structured data on every page', () => {
    for (const [path, body] of files) {
      if (!path.endsWith('.html')) continue;
      for (const [, data = ''] of body.toString().matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)) assert.equal(JSON.parse(data)['@context'], 'https://schema.org', path);
    }
  });
});

describe('the page checks', () => {
  const page = (body: string): readonly string[] => checkPages(new Map([['index.html', Buffer.from(body)], ['a.png', Buffer.from('')]]));
  const cases: readonly (readonly [string, string, RegExp])[] = [
    ['a broken link', '<h1>a</h1><a href="/missing/">b</a>', /does not exist/],
    ['a broken fragment', '<h1>a</h1><a href="#missing">b</a>', /id that does not exist/],
    ['a missing asset', '<h1>a</h1><img alt="" src="/b.png">', /does not exist/],
    ['a skipped heading level', '<h1>a</h1><h3>b</h3>', /<h3> comes after <h1>/],
    ['a repeated id', '<h1 id="a">a</h1><p id="a">b</p>', /used twice/],
    ['a wrong nesting', '<h1>a</h1><p><div>b</div></p>', /<div> inside <p>/],
    ['elements closed out of order', '<h1><b>a</h1></b>', /closes/],
    ['a style attribute, which the policy blocks', '<h1 style="color:red">a</h1>', /blocked by the content policy/],
    ['an image without alt', '<h1>a</h1><img src="/a.png">', /no alt/],
    ['a link without words', '<h1 id="a">a</h1><a href="#a"><b></b></a>', /has no words/],
  ];
  for (const [name, body, expected] of cases) test(`find ${name}`, () => assert.match(page(body).join('\n'), expected));
  test('accept a good page', () => assert.deepEqual(page('<h1 id="a">a</h1><p>b <a href="#a">c</a></p><img src="/a.png" alt="">'), []));
});

describe('the drawings', () => {
  test('the tracker message carries a real checksum', () => {
    const bytes = trackerMessage().flatMap((part) => part.bytes);
    // The login example of the public GT06 protocol document ends in 8C DD.
    assert.deepEqual(bytes.slice(-4, -2), [0x8c, 0xdd]);
    assert.equal(crc([...'123456789'].map((digit) => digit.charCodeAt(0))), 0x906e);
  });
  test('the walking area is smaller than the circle, and some homes are only inside the circle', () => {
    const { homes, school } = walkingArea();
    assert.ok(homes.some((home) => home.inside) && homes.some((home) => !home.inside));
    for (const home of homes) assert.ok(Math.hypot(home.x - school.x, home.y - school.y) <= LIMIT);
  });
  test('the connections of a diagram never go through a box', () => {
    const boxes: readonly Box[] = [0, 1, 2].flatMap((column) => [0, 1].map((row) => ({ x: 20 + column * 200, y: 20 + row * 140, width: 120, height: 60 })));
    const wires = boxes.flatMap((from) => boxes.filter((to) => to !== from).map((to) => ({ from, to }))).slice(0, 9);
    const paths = route(wires, boxes, { width: 560, height: 240 });
    paths.forEach((path, index) => {
      assert.ok(path.length >= 2);
      path.slice(1).forEach((to, step) => {
        const from = path[step] ?? to;
        assert.ok(from.x === to.x || from.y === to.y, 'only horizontal and vertical');
        for (const box of boxes) {
          if (box === wires[index]?.from || box === wires[index]?.to) continue;
          const through = Math.min(from.x, to.x) < box.x + box.width && Math.max(from.x, to.x) > box.x && Math.min(from.y, to.y) < box.y + box.height && Math.max(from.y, to.y) > box.y;
          assert.ok(!through, 'goes through a box');
        }
      });
    });
  });
});

test('a build with a problem stops before anything is written', async () => {
  const [first, ...rest] = content.cases.en;
  assert.ok(first);
  const broken: Content = { ...content, cases: { ...content.cases, en: [{ ...first, summary: '' }, ...rest] } };
  await assert.rejects(assemble(broken), (error) => error instanceof BuildError && /cases\[0\]\.summary: empty/.test(error.message));
});
