import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { test } from 'node:test';

/**
 * Words that must stay out of a public repository are private themselves, so the list lives elsewhere:
 *   PRIVATE_WORDS=/path/to/list npm test
 * One regular expression per line. Lines after `[everywhere]` apply to every text file, lines after `[content]` only to the texts of the site.
 */
const list = process.env['PRIVATE_WORDS'];
const ROOT = join(import.meta.dirname, '../..');
const TEXT = new Set(['.ts', '.css', '.md', '.json', '.svg', '.txt']);
const PUBLIC = ['src', 'tests', 'tools', 'docs', 'README.md', 'package.json'];

function filesUnder(path: string): string[] {
  if (extname(path)) return [path];
  return readdirSync(join(ROOT, path), { recursive: true, encoding: 'utf8' }).map((file) => join(path, file)).filter((file) => TEXT.has(extname(file)));
}

function sections(source: string): ReadonlyMap<string, readonly RegExp[]> {
  const found = new Map<string, RegExp[]>();
  let current = 'everywhere';
  for (const line of source.split('\n').map((text) => text.trim()).filter(Boolean)) {
    const heading = /^\[(everywhere|content)\]$/.exec(line)?.[1];
    if (heading) current = heading;
    else found.set(current, [...(found.get(current) ?? []), new RegExp(line, 'i')]);
  }
  return found;
}

test('no private word is published', { skip: list === undefined }, () => {
  const words = sections(readFileSync(list ?? '', 'utf8'));
  for (const file of PUBLIC.flatMap(filesUnder)) {
    const text = readFileSync(join(ROOT, file), 'utf8');
    const applied = [...(words.get('everywhere') ?? []), ...(file.startsWith(join('src', 'content')) ? (words.get('content') ?? []) : [])];
    for (const word of applied) assert.ok(!word.test(text), `${relative(ROOT, join(ROOT, file))}: ${word}`);
  }
});
