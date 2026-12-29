/**
 * Arranges a resume for one job:
 *
 *   node tools/tailor.ts job.txt                    English, from the closest version
 *   node tools/tailor.ts job.txt --lang pt          Portuguese
 *   node tools/tailor.ts job.txt --base backend     from the version you prefer
 *   node tools/tailor.ts job.txt --draft            with the facts that still wait for an answer, marked
 *
 * It writes a PDF, a Word file and a report to out/resume/tailored/<name of the text file>, which Git ignores.
 * It only chooses and orders confirmed facts. What the job asks for and the data does not have is reported as a gap.
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, parse, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { Lang } from '../src/contracts.ts';
import others from '../src/resume/data/requirement-terms.json' with { type: 'json' };
import { buildResume, type Resume } from '../src/resume/resume.ts';
import { loadData, ResumeError, type Version } from '../src/resume/schema.ts';
import { LANGS } from '../src/templates/site.ts';
import { openChrome, type Tab } from '../tests/e2e/lib/chrome.ts';
import { caseUrl, TAILORED } from './lib/resume/files.ts';
import { pagesIn } from './lib/resume/pdf.ts';
import { makeResumes, printPdf } from './lib/resume/print.ts';
import { arrange, closestVersion, confirmedOnly, emptySections, readJob, report, SIZES } from './lib/resume/tailor.ts';

const ROOT = resolve(import.meta.dirname, '..');

type Size = (typeof SIZES)[number];
interface Arrangement { readonly version: Version; readonly resume: Resume }

async function tailor(): Promise<void> {
  const { values, positionals: [path] } = parseArgs({ allowPositionals: true, options: { lang: { type: 'string', default: 'en' }, base: { type: 'string' }, draft: { type: 'boolean', default: false } } });
  if (!path) throw new ResumeError('Which job?', ['node tools/tailor.ts job.txt [--lang pt] [--base backend] [--draft]']);
  const lang = LANGS.find((known): known is Lang => known === values.lang);
  if (!lang) throw new ResumeError('Unknown language:', [`"${values.lang}" is not one of ${LANGS.join(', ')}`]);

  const all = loadData();
  const data = values.draft ? all : confirmedOnly(all);
  const reading = readJob(await readFile(path, 'utf8'), data, others);
  const name = values.base ?? closestVersion(data, reading);
  const base = data.config.versions[name];
  if (!base) throw new ResumeError('Unknown version:', [`"${name}" is not one of ${Object.keys(data.config.versions).join(', ')}`]);

  const directory = join(ROOT, TAILORED, parse(path).name);
  // Some versions exist in one language only. Here the person chooses it.
  const file = base.files[lang] ?? data.config.versions['main']?.files[lang];
  if (!file) throw new Error(`No file name for "${lang}"`);
  const compose = (size: Size): Arrangement => {
    const version = { ...arrange(data, base, reading, size), files: { [lang]: file }, pages: 2 };
    const resume = buildResume(data, version, lang, caseUrl);
    if (!resume) throw new Error(`"${name}" does not exist in "${lang}"`);
    return { version, resume };
  };
  const tell = async ({ version, resume }: Arrangement): Promise<void> => {
    const text = report(reading, version, resume, all, name);
    await writeFile(join(directory, 'report.txt'), text);
    console.log(text);
  };
  const [largest] = SIZES;
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { recursive: true });
  const empty = emptySections(compose(largest).resume);
  if (empty.length) {
    await tell(compose(largest));
    throw new ResumeError('No resume was made, only the report:', empty.map((heading) => `"${heading}" would be empty, because nothing in it is confirmed. --draft shows how it would look`));
  }
  const chrome = await openChrome();
  try {
    const tab = await chrome.tab();
    const chosen = await fitting(tab, compose);
    await tell(chosen);
    const problems = await makeResumes(tab, ROOT, [chosen.resume], directory, console.log);
    if (problems.length) throw new ResumeError('The files have problems:', problems);
    console.log(`${directory.slice(ROOT.length + 1)}/`);
  } finally {
    await chrome.close();
  }
}

/** The largest arrangement that fits its pages. */
async function fitting(tab: Tab, compose: (size: Size) => Arrangement): Promise<Arrangement> {
  for (const size of SIZES) {
    const arrangement = compose(size);
    if (pagesIn(await printPdf(tab, ROOT, arrangement.resume)) <= (arrangement.resume.pages ?? Infinity)) return arrangement;
  }
  throw new ResumeError('It does not fit:', ['even the shortest arrangement takes more pages than the limit']);
}

try {
  await tailor();
} catch (error) {
  console.error(error instanceof ResumeError ? error.message : error);
  process.exitCode = 1;
}
