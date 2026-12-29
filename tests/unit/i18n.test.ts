import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { cases, others, site } from '../../src/content/index.ts';
import type { Content } from '../../src/templates/site.ts';
import { checkContent } from '../../tools/lib/check-content.ts';

const content: Content = { site, cases, others };

describe('translations', () => {
  test('the content is complete in both languages', () => assert.deepEqual(checkContent(content), []));

  test('an empty text is found', () => {
    const pt = { ...site.pt, hero: { ...site.pt.hero, line: ' ' } };
    assert.deepEqual(checkContent({ ...content, site: { ...site, pt } }), ['site.hero.line: empty']);
  });

  test('a sentence left in English is found', () => {
    const pt = { ...site.pt, about: { ...site.pt.about, paragraphs: site.en.about.paragraphs } };
    assert.ok(checkContent({ ...content, site: { ...site, pt } }).every((problem) => /^site\.about\.paragraphs.*not translated/.test(problem)));
    assert.ok(checkContent({ ...content, site: { ...site, pt } }).length > 0);
  });

  test('a list with a missing item is found', () => {
    const problems = checkContent({ ...content, others: { ...others, pt: others.pt.slice(1) } });
    assert.ok(problems.some((problem) => /items in English/.test(problem)));
  });

  test('case studies in a different order are found', () => {
    const problems = checkContent({ ...content, cases: { ...cases, pt: [...cases.pt].reverse() } });
    assert.ok(problems.some((problem) => /same position/.test(problem)));
  });

  test('the slugs fit in an address', () => {
    for (const study of [...cases.en, ...cases.pt]) assert.match(study.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.equal(new Set(cases.en.map((study) => study.slug)).size, cases.en.length);
  });

  test('the same place has the same id in both languages', () => {
    // The language switch keeps the hash, which only works if ids never come from translated words.
    assert.deepEqual(cases.en.map((study) => study.exhibit.id), cases.pt.map((study) => study.exhibit.id));
  });
});
