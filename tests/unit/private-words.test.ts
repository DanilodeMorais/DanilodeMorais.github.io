import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { describe, test } from 'node:test';
import { cases, others, site } from '../../src/content/index.ts';
import { assemble } from '../../tools/build.ts';
import { unzip } from '../../tools/lib/resume/zip.ts';

/**
 * Words that must stay out of a public repository are private themselves, so the list lives elsewhere:
 *   PRIVATE_WORDS=/path/to/list npm test
 * One regular expression per line, under the heading that says where it is forbidden:
 *   [everywhere]       every text file, the released resumes and the built pages
 *   [outside resumes]  the same, except the data of the resumes and the files made from it. A resume may name an employer; the site does not
 *   [content]          only the texts of the site
 */
const HEADINGS = ['everywhere', 'outside resumes', 'content'] as const;
type Heading = (typeof HEADINGS)[number];
type Words = ReadonlyMap<Heading, readonly RegExp[]>;

const list = process.env['PRIVATE_WORDS'];
const ROOT = join(import.meta.dirname, '../..');
const TEXT = new Set(['.ts', '.css', '.md', '.json', '.svg', '.txt']);
const PUBLIC = ['src', 'tests', 'tools', 'docs', 'README.md', 'package.json'];
/** The only places where a resume may say more than the site. The code beside the data is not one of them. */
const RESUMES = /^(src\/resume\/data|src\/assets\/resume)\//;

function readList(source: string): Words {
  const found = new Map<Heading, RegExp[]>();
  let current: Heading = 'everywhere';
  for (const line of source.split('\n').map((text) => text.trim()).filter(Boolean)) {
    // As an expression, a heading with a typing error would match almost anything.
    const heading = /^\[(.*)\]$/.exec(line)?.[1];
    if (heading === undefined) found.set(current, [...(found.get(current) ?? []), new RegExp(line, 'i')]);
    else current = HEADINGS.find((name) => name === heading) ?? assert.fail(`[${heading}] is not a heading of the list`);
  }
  return found;
}

/** The words of the list that a file may not have and has. */
function forbidden(words: Words, file: string, text: string): readonly string[] {
  const applied = HEADINGS.filter((heading) => heading === 'everywhere' || (heading === 'content' ? file.startsWith('src/content/') : !RESUMES.test(file)));
  return applied.flatMap((heading) => words.get(heading) ?? []).filter((word) => word.test(text.normalize('NFC'))).map((word) => `${file}: ${word}`);
}

function filesUnder(path: string): readonly string[] {
  if (extname(path)) return [path];
  return readdirSync(join(ROOT, path), { recursive: true, encoding: 'utf8' }).map((file) => `${path}/${file.replaceAll('\\', '/')}`);
}

describe('the check of private words', () => {
  const words = readList('secret\n[outside resumes]\nacme works\n[content]\nsynergy');
  test('lets the resumes name an employer', () => {
    for (const file of ['src/resume/data/experience.json', 'src/assets/resume/Resume_EN.docx']) assert.deepEqual(forbidden(words, file, 'Acme Works'), []);
  });
  test('refuses the same name everywhere else', () => {
    for (const file of ['src/content/site.en.ts', 'src/resume/resume.ts', 'src/templates/people.ts', 'tests/unit/resume.test.ts', 'docs/architecture.md', 'README.md', 'built/index.html', 'built/resume/data/a.html']) {
      assert.equal(forbidden(words, file, 'at Acme Works.').length, 1, file);
    }
  });
  test('refuses the other words in the resumes too', () => {
    for (const file of ['src/resume/data/projects.json', 'src/assets/resume/Resume_EN.docx']) assert.equal(forbidden(words, file, 'Secret').length, 1, file);
  });
  test('keeps the rules of the prose for the prose', () => {
    assert.equal(forbidden(words, 'src/content/site.en.ts', 'synergy').length, 1);
    assert.deepEqual(forbidden(words, 'src/world/town.ts', 'synergy'), []);
  });
  test('stops at a heading it does not know', () => assert.throws(() => readList('[outside resume]\nacme'), /is not a heading/));
});

test('no private word is published', { skip: list === undefined }, async () => {
  const words = readList(readFileSync(list ?? '', 'utf8'));
  const problems: string[] = [];
  for (const file of PUBLIC.flatMap(filesUnder)) {
    if (TEXT.has(extname(file))) problems.push(...forbidden(words, file, readFileSync(join(ROOT, file), 'utf8')));
    // A PDF has the words of its Word file: the checker of the resumes compares them.
    if (extname(file) === '.docx') problems.push(...forbidden(words, file, [...unzip(readFileSync(join(ROOT, file))).values()].join('\n').replace(/<[^>]*>/g, '')));
  }
  // The site reads its contacts from the data of the resumes, so what it publishes is looked at as well.
  for (const [path, body] of (await assemble({ site, cases, others })).output.files) {
    if (/\.(html|js|css|xml|txt|svg)$/.test(path)) problems.push(...forbidden(words, `built/${path}`, body.toString()));
  }
  assert.deepEqual(problems, []);
});
