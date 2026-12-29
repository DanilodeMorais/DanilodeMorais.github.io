/**
 * Prints both resumes with the installed Chrome:  node tools/resume.ts
 * Run it after changing anything in src/resume/, and commit the PDFs. A test fails when somebody forgets.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { resumes } from '../src/resume/resume.ts';
import { LANGS, PERSON } from '../src/templates/site.ts';
import { openChrome, type Tab } from '../tests/e2e/lib/chrome.ts';
import { describe } from './lib/pdf.ts';
import { printsFile, resumeFile, resumeSource, sha256, type Prints } from './lib/resumes.ts';

const ROOT = resolve(import.meta.dirname, '..');

async function print(tab: Tab, page: string): Promise<Buffer> {
  const { frameTree } = await tab.send('Page.getFrameTree') as { frameTree: { frame: { id: string } } };
  await tab.send('Page.setDocumentContent', { frameId: frameTree.frame.id, html: page });
  const missing = await tab.run<readonly string[]>(`Promise.all([...document.fonts].map((font) => font.load())).then((fonts) => fonts.filter(({ status }) => status !== 'loaded').map(({ family }) => family))`);
  if (missing.length || tab.errors.length) throw new Error(`The page did not load well: ${[...missing, ...tab.errors].join(', ')}`);
  const { data } = await tab.send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true, generateTaggedPDF: true, generateDocumentOutline: true });
  return Buffer.from(String(data), 'base64');
}

const chrome = await openChrome();
try {
  const prints: Partial<Record<keyof Prints, Prints[keyof Prints]>> = {};
  for (const lang of LANGS) {
    const page = await resumeSource(ROOT, lang);
    const tab = await chrome.tab();
    const pdf = describe(await print(tab, page), { title: resumes[lang].title, author: PERSON.name, subject: resumes[lang].subject });
    await tab.close();
    const file = resumeFile(ROOT, lang);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, pdf);
    prints[lang] = { page: sha256(page), pdf: sha256(pdf) };
    console.log(`${file.slice(ROOT.length + 1)} ${(pdf.length / 1000).toFixed(1)} kB`);
  }
  await writeFile(printsFile(ROOT), `${JSON.stringify(prints, null, 2)}\n`);
} finally {
  await chrome.close();
}
