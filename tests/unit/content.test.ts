import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { cases, others, site } from '../../src/content/index.ts';
import type { CaseStudy, EvidenceScreen, Lang, Picture } from '../../src/contracts.ts';
import { streetName } from '../../src/client/words.ts';
import { loadData } from '../../src/resume/schema.ts';
import { ROWS, STREETS } from '../../src/sim/routing.ts';

const LANGS: readonly Lang[] = ['en', 'pt'];

/** Every string of a value with its path, such as `about.facts.0.term`. */
function strings(value: unknown, path = ''): { readonly path: string; readonly text: string }[] {
  if (typeof value === 'string') return [{ path, text: value }];
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, child]) => strings(child, path === '' ? key : `${path}.${key}`));
}

const everything = (lang: Lang) => strings({ site: site[lang], cases: cases[lang], others: others[lang] });

const label = (lang: Lang, path: string, text: string): string => `${lang} ${path}: "${text}"`;
const studies = LANGS.flatMap((lang) => cases[lang].map((study) => ({ lang, study })));

const ORDER: readonly CaseStudy['key'][] = ['school-transport', 'fleet-telemetry', 'public-auction', 'tender-assistant', 'offline-finance'];
const EXHIBITS = { 'school-transport': 'walking-area', 'fleet-telemetry': 'tracker-frames', 'public-auction': 'auction-referee', 'tender-assistant': 'bid-gate', 'offline-finance': 'two-phones' };

test('both languages have the same keys and the same list lengths', () => {
  const paths = (lang: Lang): string[] => everything(lang).map(({ path }) => path).sort();
  assert.deepEqual(paths('pt'), paths('en'));
});

test('no text is empty, padded or doubled in spaces', () => {
  for (const lang of LANGS) for (const { path, text } of everything(lang)) assert.ok(text.length > 0 && text === text.trim() && !text.includes('  '), label(lang, path, text));
});

test('prose is translated, not copied', () => {
  const portuguese = new Map(everything('pt').map(({ path, text }) => [path, text]));
  for (const { path, text } of everything('en')) if (text.split(' ').length > 5 && !path.endsWith('.stack')) assert.notEqual(portuguese.get(path), text, path);
});

test('placeholders are the same in both languages', () => {
  const holes = (text: string): string => (text.match(/\{\w+\}/g) ?? []).sort().join();
  const portuguese = new Map(everything('pt').map(({ path, text }) => [path, holes(text)]));
  for (const { path, text } of everything('en')) assert.equal(portuguese.get(path), holes(text), path);
});

test('the cases come in the agreed order, each with its own exhibit', () => {
  for (const lang of LANGS) assert.deepEqual(cases[lang].map((study) => study.key), ORDER);
  for (const { study } of studies) assert.equal(study.exhibit.id, EXHIBITS[study.key]);
});

test('slugs are unique and safe in a URL', () => {
  for (const lang of LANGS) {
    const slugs = [...cases[lang].map((study) => study.slug), site[lang].creative.slug];
    for (const slug of slugs) assert.match(slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.equal(new Set(slugs).size, slugs.length);
  }
});

test('cases have the agreed amount of each thing', () => {
  const between = (count: number, low: number, high: number, what: string): void => assert.ok(count >= low && count <= high, `${what}: ${count}`);
  for (const { lang, study } of studies) {
    const at = `${lang} ${study.key}`;
    between(study.decisions.length, 3, 4, `${at} decisions`);
    between(study.facts.length, 3, 5, `${at} facts`);
    between(study.architecture.diagram.nodes.length, 5, 9, `${at} nodes`);
    between(study.limits.length, 2, 4, `${at} limits`);
    between(study.mainStack.length, 4, 6, `${at} main stack`);
    between(study.concepts?.length ?? 0, 4, 8, `${at} concepts`);
    between(study.reliability.length, 3, 4, `${at} security`);
    between(study.failure?.length ?? 0, 3, 4, `${at} failures`);
    between(study.evidence?.length ?? 0, 1, 2, `${at} screens`);
    between(study.testRun?.stops.length ?? 0, 3, 3, `${at} test stops`);
    for (const screen of study.evidence ?? []) between(screen.notes.length, 2, 4, `${at} notes`);
  }
  for (const lang of LANGS) {
    between(others[lang].length, 5, 7, `${lang} others`);
    assert.equal(site[lang].habits.items.length, 4);
    between(site[lang].about.paragraphs.length, 3, 4, `${lang} about`);
    const { stopNames, streetNames } = site[lang].lab.route;
    assert.equal(stopNames.length, 6, 'one name per house of the town');
    assert.equal(streetNames.near.length, stopNames.length, 'one place per house');
    assert.equal(streetNames.row.length, ROWS, 'one name per row of the town');
  }
});

test('the home page only names technologies that the case lists', () => {
  for (const { lang, study } of studies) for (const name of study.mainStack) assert.ok(study.stack.includes(name), `${lang} ${study.key}: ${name}`);
});

test('a place in a street name matches the child it belongs to', () => {
  for (const lang of LANGS) {
    const { stopNames, streetNames } = site[lang].lab.route;
    stopNames.forEach((name, index) => assert.ok(streetNames.near[index]?.includes(name), `${lang} ${name}`));
    assert.equal(new Set(streetNames.row).size, streetNames.row.length);
  }
});

test('every street of the town has a name of its own', () => {
  for (const lang of LANGS) {
    const names = STREETS.map((_, street) => streetName(site[lang].lab.route, street));
    assert.equal(new Set(names).size, STREETS.length, lang);
    for (const name of names) assert.doesNotMatch(name, /undefined|[{}]/);
  }
});

test('diagrams are sound: unique nodes, one per cell, and no edge to nowhere', () => {
  for (const { lang, study } of studies) {
    const { nodes, edges } = study.architecture.diagram;
    const at = `${lang} ${study.key}`;
    const ids = new Set(nodes.map((node) => node.id));
    assert.equal(ids.size, nodes.length, at);
    assert.equal(new Set(nodes.map((node) => `${node.column},${node.row}`)).size, nodes.length, `${at}: two nodes in one cell`);
    for (const node of nodes) {
      assert.ok(Number.isInteger(node.column) && node.column >= 0 && node.column <= 3 && Number.isInteger(node.row) && node.row >= 0 && node.row <= 2, `${at} ${node.id}`);
      assert.ok(edges.some((edge) => edge.from === node.id || edge.to === node.id), `${at}: ${node.id} is not connected`);
    }
    for (const edge of edges) assert.ok(ids.has(edge.from) && ids.has(edge.to) && edge.from !== edge.to, `${at}: ${edge.from} to ${edge.to}`);
  }
});

test('both languages draw the same diagram and count the same things', () => {
  cases.en.forEach((english, index) => {
    const portuguese = cases.pt[index];
    assert.ok(portuguese);
    const shape = (study: CaseStudy) => study.architecture.diagram.nodes.map(({ id, kind, column, row }) => ({ id, kind, column, row }));
    const links = (study: CaseStudy) => study.architecture.diagram.edges.map(({ from, to }) => `${from}>${to}`);
    assert.deepEqual(shape(portuguese), shape(english));
    assert.deepEqual(links(portuguese), links(english));
    assert.deepEqual(portuguese.facts.map((fact) => fact.value), english.facts.map((fact) => fact.value));
  });
});

const screens = studies.flatMap(({ lang, study }) => (study.evidence ?? []).map((screen) => ({ at: `${lang} ${study.key}`, screen })));

test('every note points at a place inside its picture, on both crops', () => {
  for (const { at, screen } of screens) {
    if (screen.narrow) assert.equal(screen.narrow.marks.length, screen.notes.length, `${at}: one place per note on the narrow crop`);
    for (const { x, y } of [...screen.notes, ...(screen.narrow?.marks ?? [])]) assert.ok(x > 0 && x < 100 && y > 0 && y < 100, `${at}: ${x}, ${y}`);
  }
});

/** Size and chunk names of a WebP file, read from its header. */
function inspectWebp(name: string): { readonly bytes: number; readonly width: number; readonly height: number; readonly chunks: readonly string[] } {
  const file = readFileSync(join(import.meta.dirname, '../../src/assets/img', name));
  assert.equal(`${file.toString('latin1', 0, 4)} ${file.toString('latin1', 8, 12)}`, 'RIFF WEBP', name);
  const chunks: string[] = [];
  for (let at = 12; at < file.length; at += 8 + file.readUInt32LE(at + 4) + (file.readUInt32LE(at + 4) % 2)) chunks.push(file.toString('latin1', at, at + 4));
  assert.equal(chunks[0], 'VP8 ', `${name} is a plain lossy picture`);
  return { bytes: file.length, width: file.readUInt16LE(26) & 0x3fff, height: file.readUInt16LE(28) & 0x3fff, chunks };
}

test('the screens are light, carry no metadata and have the size the page reserves', () => {
  const pictures = (screen: EvidenceScreen): readonly Picture[] => (screen.narrow ? [screen, screen.narrow] : [screen]);
  for (const picture of screens.flatMap(({ screen }) => pictures(screen))) {
    const found = inspectWebp(picture.image);
    assert.ok(found.bytes < 90 * 1024, `${picture.image}: ${found.bytes} bytes`);
    assert.deepEqual([found.width, found.height], [picture.width, picture.height], picture.image);
    assert.deepEqual(found.chunks, ['VP8 '], picture.image);
  }
});

test('both languages show the same screens, marked in the same places', () => {
  const places = (study: CaseStudy | undefined) => study?.evidence?.map(({ width, height, notes, narrow }) => ({ width, height, notes: notes.map(({ x, y }) => [x, y]), narrow: narrow?.marks }));
  cases.en.forEach((english, index) => assert.deepEqual(places(cases.pt[index]), places(english), english.key));
});

test('a test run has the same numbers in both languages and never hides a failure', () => {
  const digits = (text: string): readonly string[] => text.match(/\d+/g) ?? [];
  const plain = (text: string): string => text.replace(/(\d)[.,](?=\d{3})/g, '$1');
  cases.en.forEach((english, index) => {
    const [first, second] = [english.testRun, cases.pt[index]?.testRun];
    assert.ok(first && second, english.key);
    assert.deepEqual(digits(plain(second.totals)), digits(plain(first.totals)), english.key);
    assert.deepEqual(second.stops.map((stop) => plain(stop.value)), first.stops.map((stop) => plain(stop.value)), english.key);
    const [passed, total] = digits(plain(first.totals));
    if (total !== undefined && passed !== total) for (const run of [first, second]) assert.doesNotMatch(run.failed, /^(Nothing failed|Nada falhou)/, english.key);
  });
});

test('short things stay short', () => {
  const most = (text: string, limit: number, at: string): void => assert.ok(text.length <= limit, `${at} has ${text.length} of ${limit}: "${text}"`);
  for (const { lang, study } of studies) {
    const at = `${lang} ${study.key}`;
    for (const node of study.architecture.diagram.nodes) {
      most(node.label, 21, `${at} node`);
      if (node.note !== undefined) most(node.note, 24, `${at} note`);
    }
    for (const edge of study.architecture.diagram.edges) if (edge.label !== undefined) most(edge.label, 11, `${at} edge`);
    for (const fact of study.facts) { most(fact.value, 6, `${at} fact`); most(fact.label, 72, `${at} fact label`); }
    for (const decision of study.decisions) most(decision.title, 52, `${at} decision`);
    for (const { caption, alt, notes } of study.evidence ?? []) {
      most(caption, 180, `${at} caption`);
      most(alt, 340, `${at} alternative text`);
      for (const note of notes) most(note.text, 150, `${at} note on a screen`);
    }
    if (study.testRun) {
      most(study.testRun.totals, 32, `${at} totals`);
      for (const stop of study.testRun.stops) { most(stop.value, 7, `${at} stop`); most(stop.label, 100, `${at} stop label`); }
    }
    for (const line of [...study.reliability, ...(study.failure ?? []), ...study.limits]) most(line, 200, `${at} item`);
    most(study.title, 48, `${at} title`);
    most(study.summary, 160, `${at} summary`);
  }
  for (const lang of LANGS) {
    const { meta, nav, section, creative } = site[lang];
    most(meta.title, 60, `${lang} title`);
    most(creative.meta.title, 60, `${lang} creative title`);
    most(meta.description, 160, `${lang} description`);
    most(creative.meta.description, 160, `${lang} creative description`);
    for (const word of [nav.work, nav.engineering, nav.lab, nav.about, nav.contact, nav.otherLanguage]) most(word, 12, `${lang} nav`);
    for (const level of Object.values(section.levels)) { most(level.name, 10, `${lang} room`); most(level.text, 330, `${lang} room text`); }
    const { controls } = section;
    most(section.toControls, 32, `${lang} shortcut`);
    for (const button of [controls.send, controls.duplicate, controls.late, controls.burst, controls.stopWorker, controls.startWorker, controls.stopLedger, controls.startLedger, controls.reset]) most(button, 24, `${lang} button`);
  }
});

test('clichés and leftovers are absent', () => {
  const unwanted: readonly RegExp[] = [
    /passionate|apaixonad/i, /seamless/i, /leverag|alavanca/i, /cutting-?edge|de ponta\b/i, /state of the art/i, /world-class/i, /robust/i, /inovador/i, /soluções/i,
    // Paths, addresses and leftovers.
    /\/Users\//, /https?:/, /@/, /\bTODO\b|\bXXX\b|[Ll]orem/,
  ];
  for (const lang of LANGS) for (const { path, text } of everything(lang)) for (const pattern of unwanted) assert.doesNotMatch(text, pattern, label(lang, path, text));
});

test('a dash separates the name in the page titles and the language of a resume, and appears nowhere else', () => {
  const allowed = /^site\.((creative\.)?meta\.title|titleBlock\.download\.(en|pt))$/;
  for (const lang of LANGS) for (const { path, text } of everything(lang)) if (!allowed.test(path)) assert.doesNotMatch(text, /[—–]/, label(lang, path, text));
});

test('a limit shared by several systems is told once', () => {
  for (const lang of LANGS) {
    const confessing = cases[lang].filter((study) => study.limits.some((limit) => /row-level security|segurança por linha/i.test(limit)));
    assert.deepEqual(confessing.map((study) => study.key), ['public-auction']);
  }
});

test('“production” is only mentioned to say that it is not there, or what is missing', () => {
  const allowed = /not in production|não est(á|ão) em produção|conditions for production|para entrar em produção|production-like|parecidos com os de produção/;
  for (const lang of LANGS) for (const { path, text } of everything(lang)) if (/\bproduction\b|produção/i.test(text)) assert.match(text, allowed, label(lang, path, text));
});

test('three systems are in use and none of them is called finished; the other two say that they are not in use', () => {
  const inUse: readonly CaseStudy['key'][] = ['school-transport', 'fleet-telemetry', 'tender-assistant'];
  for (const { lang, study } of studies) {
    const [used, unused] = lang === 'en' ? [/^In use and still in development\./, /not in (use|production)/] : [/^Em uso e ainda em desenvolvimento\./, /não está em produção|sem uso real/];
    assert.match(study.status, inUse.includes(study.key) ? used : unused, `${lang} ${study.key}`);
  }
});

test('the site and the resumes agree on what is in use and on the languages he speaks', () => {
  const { projects, languages } = loadData();
  for (const { lang, study } of studies) {
    const stage = projects.find((project) => project.study === study.key)?.stage[lang] ?? '';
    const inUse = /^(In use|Em uso)/;
    assert.equal(inUse.test(stage), inUse.test(study.status), `${lang} ${study.key}: the site says "${study.status}" and the resumes "${stage}"`);
  }
  // The sentences may differ. The language and the level may not.
  const levels = (text: string): string => [text.split(/[: ]/)[0], ...(text.match(/\b[ABC][12]\b|nativ[eo]|fluent\w*|intermedi\w+|self-assessed|autoavaliação/gi) ?? [])].join(' ').toLowerCase();
  for (const lang of LANGS) for (const facts of [site[lang].about.facts, site[lang].titleBlock.facts]) {
    const said = facts.find(({ term }) => /^(Languages|Idiomas)$/.test(term))?.details ?? [];
    assert.deepEqual(said.map(levels), languages.map(({ text, level }) => levels(`${text[lang]}: ${level[lang]}`)), lang);
  }
});

test('the title block names every resume made for a specific role', () => {
  const versions = Object.keys(loadData().config.versions).filter((version) => version !== 'main' && version !== 'master');
  for (const lang of LANGS) assert.deepEqual(Object.keys(site[lang].titleBlock.versions.names).sort(), versions.sort(), lang);
});
