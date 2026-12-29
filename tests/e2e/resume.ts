/** Prints a real resume, reads it back with the checker, and then breaks it on purpose in the ways that matter. */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Resume } from '../../src/resume/resume.ts';
import { loadData } from '../../src/resume/schema.ts';
import { checkFiles, checkPdf } from '../../tools/lib/resume/check.ts';
import { allResumes, pageSource } from '../../tools/lib/resume/files.ts';
import { describe, titlesIn } from '../../tools/lib/resume/pdf.ts';
import { makeResumes, printPage } from '../../tools/lib/resume/print.ts';
import type { Chrome } from './lib/chrome.ts';
import { expect } from './lib/lanes.ts';

const ROOT = resolve(import.meta.dirname, '../..');

export async function resumesReadBack(chrome: Chrome): Promise<void> {
  const [resume] = allResumes(loadData());
  expect(resume, 'the configuration has no resume');
  const directory = await mkdtemp(join(tmpdir(), 'resume-'));
  const tab = await chrome.tab();
  try {
    const problems = await makeResumes(tab, ROOT, [resume], directory, () => {});
    expect(problems.length === 0, problems.join('\n'));
    const files = { pdf: join(directory, `${resume.file}.pdf`), docx: join(directory, `${resume.file}.docx`) };
    const first = await readFile(files.pdf);

    await makeResumes(tab, ROOT, [resume], directory, () => {});
    expect(first.equals(await readFile(files.pdf)), 'the same words made two different PDFs');

    const page = await pageSource(ROOT, resume);
    const skill = resume.sections[1]?.lines[0]?.runs[2]?.text ?? '';
    expect(skill, 'the resume shows no skill');
    const tampered = async (from: string, to: string): Promise<string> => {
      expect(page.includes(from), `the page has no ${from}`);
      const pdf = describe(await printPage(tab, page.replace(from, to)), resume.about);
      await writeFile(files.pdf, pdf);
      return (await checkFiles(resume, files, null)).problems.join('\n');
    };
    expect(/colour that is not/.test(await tampered('</header>', '<p style="color: #fff">Kubernetes</p></header>')), 'white text was accepted');
    expect(/colour that is not/.test(await tampered(skill, `<span style="color: #fefefe">${skill}</span>`)), 'almost white text was accepted');
    expect(/https:\/\/example\.com/.test(await tampered('href="https://github.com/', 'href="https://example.com/')), 'another link was accepted');

    // The rest needs pdftotext, and a machine without it says so when it makes the resumes.
    if ((await checkFiles(resume, files, null)).skipped.some((check) => check.includes('pdftotext'))) return;
    expect(/the text changes after/.test(await tampered(skill, `${skill}, Kafka`)), 'another word was accepted');
    expect(/too small/.test(await tampered(skill, `<small style="font-size: 2pt">${skill}</small>`)), 'tiny text was accepted');
    const [, second, third] = resume.sections;
    expect(second && third, 'the resume has too few sections');
    const swapped: Resume = { ...resume, sections: resume.sections.map((section) => (section === second ? third : section === third ? second : section)) };
    await writeFile(files.pdf, first);
    expect(/the sections are/.test((await checkFiles(swapped, files, null)).problems.join('\n')), 'sections in another order were accepted');
    expect(checkPdf(resume, first).length === 0 && titlesIn(first).length > 0, 'the good file is no longer good');
  } finally {
    await tab.close();
    await rm(directory, { recursive: true, force: true });
  }
}
