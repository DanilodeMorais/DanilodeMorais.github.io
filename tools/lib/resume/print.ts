/** Prints a resume with the installed Chrome, and measures its Word file. */
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import type { Resume } from '../../../src/resume/resume.ts';
import type { Tab } from '../../../tests/e2e/lib/chrome.ts';
import { checkFiles } from './check.ts';
import { wordFile } from './docx.ts';
import { pageSource } from './files.ts';
import { describe, doubledTitles, pagesIn } from './pdf.ts';

/** Prints the page. A title that Chrome would carry to the next page is sent there first, or its bookmark would say it twice. */
export async function printPdf(tab: Tab, root: string, resume: Resume): Promise<Buffer> {
  await show(tab, await pageSource(root, resume));
  for (let attempt = 0; attempt < 10; attempt++) {
    const pdf = await print(tab);
    const [moved] = doubledTitles(pdf);
    if (moved === undefined) return describe(pdf, resume.about);
    const found = await tab.run<boolean>(`(() => {
      const title = [...document.querySelectorAll('h2, h3')].find((heading) => heading.textContent === ${JSON.stringify(moved)} && !heading.closest('.page-top'));
      (title?.closest('article') ?? title?.closest('section'))?.classList.add('page-top');
      return Boolean(title);
    })()`);
    if (!found) throw new Error(`"${moved}" is written twice in the bookmarks of ${resume.file}`);
  }
  throw new Error(`The pages of ${resume.file} do not settle`);
}

/** Prints a page exactly as it is. */
export async function printPage(tab: Tab, page: string): Promise<Buffer> {
  await show(tab, page);
  return print(tab);
}

async function show(tab: Tab, page: string): Promise<void> {
  const { frameTree } = await tab.send('Page.getFrameTree') as { frameTree: { frame: { id: string } } };
  await tab.send('Page.setDocumentContent', { frameId: frameTree.frame.id, html: page });
  const missing = await tab.run<readonly string[]>(`Promise.all([...document.fonts].map((font) => font.load())).then((fonts) => fonts.filter(({ status }) => status !== 'loaded').map(({ family }) => family))`);
  if (missing.length || tab.errors.length) throw new Error(`The page did not load well: ${[...missing, ...tab.errors].join(', ')}`);
}

async function print(tab: Tab): Promise<Buffer> {
  const { data } = await tab.send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true, generateTaggedPDF: true, generateDocumentOutline: true });
  return Buffer.from(String(data), 'base64');
}

/** Writes both files of each resume, reads them back, tells one line about each, and returns every problem. */
export async function makeResumes(tab: Tab, root: string, resumes: readonly Resume[], directory: string, tell: (line: string) => void): Promise<readonly string[]> {
  await mkdir(directory, { recursive: true });
  const found: string[] = [];
  for (const resume of resumes) {
    const files = { pdf: join(directory, `${resume.file}.pdf`), docx: join(directory, `${resume.file}.docx`) };
    const [pdf, docx] = [await printPdf(tab, root, resume), wordFile(resume)];
    await writeFile(files.pdf, pdf);
    await writeFile(files.docx, docx);
    const pages = await wordPages(tab, files.docx);
    const { problems, skipped } = await checkFiles(resume, files, pages);
    found.push(...problems);
    tell(`${problems.length ? 'WRONG' : 'ok   '} ${resume.file}: PDF ${pagesIn(pdf)} pages, ${kilobytes(pdf)}; Word ${pages === null ? '' : `about ${pages} pages, `}${kilobytes(docx)}${skipped.map((check) => `; not done: ${check}`).join('')}`);
  }
  return found;
}

const kilobytes = ({ length }: Buffer): string => `${(length / 1000).toFixed(1)} kB`;

/**
 * How many pages a Word file takes, or null where it cannot be known. macOS turns the file into a page of its own (it is what
 * Quick Look shows) and Chrome prints that. The lines break as in Word, because the type has the same widths; the space between
 * them is a little larger, so the answer can be too many and not too few.
 */
export async function wordPages(tab: Tab, docx: string): Promise<number | null> {
  const directory = await mkdtemp(join(tmpdir(), 'word-'));
  try {
    await promisify(execFile)('qlmanage', ['-p', '-o', directory, docx]);
    const page = await readFile(join(directory, `${basename(docx)}.qlpreview`, 'Preview.html'), 'utf8');
    const sheet = 'body { margin: 0 !important } body > div { min-height: 0 !important; padding-top: 0 !important; padding-bottom: 0 !important; overflow: visible !important } @page { size: 595px 842px; margin: 37px 0 }';
    return pagesIn(await printPage(tab, page.replace('</head>', `<style>${sheet}</style></head>`)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
