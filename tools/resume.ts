/**
 * Makes the resumes from src/resume/data, as PDF (printed by the installed Chrome) and as Word files.
 *
 *   node tools/resume.ts            the release: src/assets/resume, to be committed. Refused while a fact is pending.
 *                                   A version marked "private" goes to out/resume/private instead, which Git ignores.
 *   node tools/resume.ts --draft    everything as it is, with the pending facts marked, in out/resume/draft
 *   node tools/resume.ts --verify   says whether the released files are what the data says today. Prints nothing.
 *
 * A release asks for EVIDENCE_MAP, the path of the private JSON that says what proves each fact.
 */
import { cp, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { loadData, ResumeError } from '../src/resume/schema.ts';
import { openChrome } from '../tests/e2e/lib/chrome.ts';
import { allResumes, DRAFTS, evidenceProblems, manifestFile, pendingFacts, PRIVATE, publicResumes, RELEASED, releaseProblems, sha256, sourcesOf, STAGE } from './lib/resume/files.ts';
import { makeResumes } from './lib/resume/print.ts';

const ROOT = resolve(import.meta.dirname, '..');
const { values: { draft, verify } } = parseArgs({ options: { draft: { type: 'boolean', default: false }, verify: { type: 'boolean', default: false } } });

/** Copies the files that passed every check over the last release, and takes away the ones nobody asks for any more. */
async function release(files: readonly string[], sources: Readonly<Record<string, string>>): Promise<void> {
  const directory = join(ROOT, RELEASED);
  await mkdir(directory, { recursive: true });
  const manifest: Record<string, { source: string; file: string }> = {};
  for (const name of files) {
    await cp(join(ROOT, STAGE, name), join(directory, name));
    manifest[name] = { source: sources[name] ?? '', file: sha256(await readFile(join(directory, name))) };
  }
  for (const name of await readdir(directory)) if (/\.(pdf|docx)$/.test(name) && !files.includes(name)) await rm(join(directory, name));
  await writeFile(manifestFile(ROOT), `${JSON.stringify(manifest, null, 2)}\n`);
}

try {
  const data = loadData();
  const resumes = allResumes(data);
  const pending = pendingFacts(resumes);
  if (verify) {
    const problems = await releaseProblems(ROOT, data);
    if (problems.length) throw new ResumeError('The resumes cannot go out like this:', problems);
    console.log(`${RELEASED}: ${publicResumes(data).length * 2} files, all of them made from the data of today`);
  } else {
    if (!draft) {
      if (pending.length) throw new ResumeError('Nothing was made, because some facts still wait for an answer ("npm run resume -- --draft" prints them marked):', pending);
      const map = process.env['EVIDENCE_MAP'];
      if (!map) throw new ResumeError('Nothing was made:', ['a release needs EVIDENCE_MAP, the path of the private map that says what proves each fact']);
      const unproved = evidenceProblems(data, JSON.parse(await readFile(map, 'utf8')) as Record<string, unknown>);
      if (unproved.length) throw new ResumeError('Nothing was made, because some facts have no evidence:', unproved);
    }
    const directory = join(ROOT, draft ? DRAFTS : STAGE);
    await rm(directory, { recursive: true, force: true });
    const chrome = await openChrome();
    const problems = await makeResumes(await chrome.tab(), ROOT, resumes, directory, console.log).finally(() => chrome.close());
    if (problems.length) throw new ResumeError(`The files in ${draft ? DRAFTS : STAGE} have problems:`, problems);
    if (draft) console.log([`${DRAFTS}: drafts, for reading only.`, ...pending].join('\n  '));
    else {
      const sources = Object.assign({}, ...await Promise.all(publicResumes(data).map((resume) => sourcesOf(ROOT, resume)))) as Record<string, string>;
      await release(Object.keys(sources).sort(), sources);
      for (const name of Object.keys(sources)) await rm(join(directory, name));
      await rm(join(ROOT, PRIVATE), { recursive: true, force: true });
      await rename(directory, join(ROOT, PRIVATE));
      console.log(`${RELEASED}: released. Commit it.\n${PRIVATE}: ${(await readdir(join(ROOT, PRIVATE))).join(', ') || 'nothing'}. Not published.`);
    }
  }
} catch (error) {
  console.error(error instanceof ResumeError ? error.message : error);
  process.exitCode = 1;
}
