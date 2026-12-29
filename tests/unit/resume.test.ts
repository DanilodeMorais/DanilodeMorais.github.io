import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { RESUME_PATHS, resumes, type Resume } from '../../src/resume/resume.ts';
import { monthIn } from '../../src/resume/template.ts';
import { LANGS, LOCALE, PERSON } from '../../src/templates/site.ts';
import { Output } from '../../tools/lib/output.ts';
import { describe as describePdf, linksIn, textString } from '../../tools/lib/pdf.ts';
import { addResumes, printsFile, resumeFile, resumeSource, sha256, type Prints } from '../../tools/lib/resumes.ts';

const ROOT = join(import.meta.dirname, '../..');
const REPRINT = 'the resumes changed: run "node tools/resume.ts" and commit src/assets/resume/';

/** Titles of the document and of its bookmarks. Chrome writes the ones with accents in UTF-16. */
const titlesIn = (pdf: string): readonly string[] => [...pdf.matchAll(/\/Title (?:\((.*)\)|<FEFF([\dA-F]+)>)/g)]
  .map(([, plain, wide = '']) => plain ?? Buffer.from(wide, 'hex').swap16().toString('utf16le'));

for (const lang of LANGS) {
  describe(`the resume in "${lang}"`, async () => {
    const [page, pdf, prints] = await Promise.all([resumeSource(ROOT, lang), readFile(resumeFile(ROOT, lang)), readFile(printsFile(ROOT), 'utf8')]);
    const text = pdf.toString('latin1');

    test('was printed after the last change', () => {
      const expected = (JSON.parse(prints) as Prints)[lang];
      assert.equal(sha256(page), expected.page, REPRINT);
      assert.equal(sha256(pdf), expected.pdf, `${RESUME_PATHS[lang]} is not the file that tools/resume.ts wrote`);
    });

    test('fits in two pages and 150 kB', () => {
      assert.equal(text.match(/\/Type \/Page\b/g)?.length, 2);
      assert.ok(pdf.length < 150_000, `${pdf.length} bytes`);
    });

    test('has one bookmark for each system, with its name written once', () => {
      const titles = titlesIn(text);
      for (const { name } of resumes[lang].work) assert.equal(titles.filter((title) => title === name).length, 1, name);
      assert.deepEqual(titles.filter((title) => title.slice(title.length / 2) === title.slice(0, title.length / 2)), []);
    });

    test('opens the same addresses as the page it was printed from', () => {
      const addresses = [...page.matchAll(/ href="([^"]+)"/g)].map(([, url = '']) => url);
      assert.ok(addresses.includes(PERSON.github) && addresses.includes(PERSON.linkedin) && addresses.includes(`mailto:${PERSON.email}`));
      assert.deepEqual(linksIn(pdf), [...new Set(addresses)]);
    });

    test('says who it is about and in which language, and nothing about the machine that made it', () => {
      for (const value of [resumes[lang].title, PERSON.name, resumes[lang].subject]) assert.ok(text.includes(textString(value)), value);
      assert.ok(text.includes(`/Lang (${LOCALE[lang]})`), 'language');
      assert.ok(text.includes('/MarkInfo') && text.includes('/Outlines'), 'tags and outline');
      assert.doesNotMatch(text, /Mozilla|Chrome|Skia|\/(Creator|Producer|CreationDate|ModDate)\b|\/Users\/|file:/);
    });
  });
}

test('both languages list the same work, in the same order, with the same figures', () => {
  // 1,092 and 1.092 are the same figure.
  const figures = (text: string): readonly string[] => (text.replace(/(?<=\d)[.,](?=\d{3})/g, '').match(/\d+/g) ?? []).sort();
  const outline = ({ summary, skills, work, education }: Resume): object => ({
    summary: summary.length,
    skills: skills.length,
    work: work.map(({ from, to, study, source, points }) => ({ from, to, study, source, points: points.map(figures) })),
    education: education.map(({ year, school }) => ({ year, school: figures(school) })),
  });
  assert.deepEqual(outline(resumes.pt), outline(resumes.en));
});

test('months are written the way each language expects', () => {
  assert.equal(monthIn('en', '2025-08'), 'Aug 2025');
  assert.equal(monthIn('pt', '2025-08'), '08/2025');
});

test('the site serves both files under their public names', async () => {
  const output = new Output();
  await addResumes(ROOT, output);
  assert.deepEqual([...output.files.keys()], LANGS.map((lang) => RESUME_PATHS[lang].slice(1)));
});

test('describing a PDF keeps its table of objects correct', () => {
  const objects = ['<</Creator (a long signature that has to go)>>', '<</Type /Catalog>>', '<</Kept true>>'];
  let file = '%PDF-1.4\n';
  const offsets = objects.map((body, index) => {
    const start = file.length;
    file += `${index + 1} 0 obj\n${body}\nendobj\n`;
    return `${String(start).padStart(10, '0')} 00000 n \n`;
  });
  file += `xref\n0 4\n0000000000 65535 f \n${offsets.join('')}trailer\n<</Size 4\n/Root 2 0 R\n/Info 1 0 R>>\nstartxref\n${file.length}\n%%EOF\n`;

  const text = describePdf(Buffer.from(file, 'latin1'), { title: 'Currículo', author: 'A', subject: 'B' }).toString('latin1');
  const table = Number(/startxref\n(\d+)/.exec(text)?.[1]);
  assert.ok(text.startsWith('xref', table));
  [...text.slice(table).matchAll(/^(\d{10}) 00000 n/gm)].forEach(([, offset], index) => assert.ok(text.startsWith(`${index + 1} 0 obj`, Number(offset))));
  assert.ok(text.includes(textString('Currículo')) && text.includes('/DisplayDocTitle true') && text.includes('<</Kept true>>'));
  assert.ok(!text.includes('signature'));
});
