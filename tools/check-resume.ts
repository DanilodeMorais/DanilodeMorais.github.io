/**
 * Reads the finished resumes back and compares every word, link and colour with the data:
 *
 *   node tools/check-resume.ts            the released files, in src/assets/resume
 *   node tools/check-resume.ts --draft    the drafts, in out/resume/draft
 */
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { loadData, ResumeError } from '../src/resume/schema.ts';
import { openChrome } from '../tests/e2e/lib/chrome.ts';
import { checkFiles } from './lib/resume/check.ts';
import { allResumes, DRAFTS, publicResumes, RELEASED, releaseProblems } from './lib/resume/files.ts';
import { wordPages } from './lib/resume/print.ts';

const ROOT = resolve(import.meta.dirname, '..');
const { values: { draft } } = parseArgs({ options: { draft: { type: 'boolean', default: false } } });

try {
  const data = loadData();
  const old = draft ? [] : await releaseProblems(ROOT, data);
  if (old.length) throw new ResumeError('The released files are older than the data, so there is nothing to compare them with:', old);
  const directory = join(ROOT, draft ? DRAFTS : RELEASED);
  const chrome = await openChrome();
  try {
    const tab = await chrome.tab();
    const [problems, skipped] = [new Set<string>(), new Set<string>()];
    for (const resume of (draft ? allResumes : publicResumes)(data)) {
      const files = { pdf: join(directory, `${resume.file}.pdf`), docx: join(directory, `${resume.file}.docx`) };
      const verdict = await checkFiles(resume, files, await wordPages(tab, files.docx));
      verdict.problems.forEach((problem) => problems.add(problem));
      verdict.skipped.forEach((check) => skipped.add(check));
      console.log(`${verdict.problems.length ? 'WRONG' : 'ok   '} ${resume.file}`);
    }
    for (const check of skipped) console.log(`not done: ${check}`);
    if (problems.size) throw new ResumeError('The files do not say what the data says:', [...problems]);
  } finally {
    await chrome.close();
  }
} catch (error) {
  console.error(error instanceof ResumeError ? error.message : error);
  process.exitCode = 1;
}
