/** The resumes are printed once with Chrome (tools/resume.ts) and kept as PDFs, so the build itself needs no browser. */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { Lang, Localized } from '../../src/contracts.ts';
import { cases, others, site } from '../../src/content/index.ts';
import { RESUME_PATHS, resumes } from '../../src/resume/resume.ts';
import { resumePage } from '../../src/resume/template.ts';
import { ORIGIN, pathOf, type Download } from '../../src/templates/site.ts';
import type { Output } from './output.ts';

const FACES = [
  { file: 'BarlowCondensed-Bold', family: 'Barlow Condensed', weight: 700 },
  { file: 'BarlowCondensed-SemiBold', family: 'Barlow Condensed', weight: 600 },
  { file: 'Barlow-Regular', family: 'Barlow', weight: 400 },
  { file: 'Barlow-Medium', family: 'Barlow', weight: 500 },
] as const;

export const sha256 = (content: string | Uint8Array): string => createHash('sha256').update(content).digest('hex');

/** Written beside the PDFs: what each one was printed from, and what came out. */
export type Prints = Localized<{ readonly page: string; readonly pdf: string }>;

const folder = (root: string): string => join(root, 'src/assets/resume');
export const resumeFile = (root: string, lang: Lang): string => join(folder(root), basename(RESUME_PATHS[lang]));
export const printsFile = (root: string): string => join(folder(root), 'prints.json');

/** The page that gets printed, with its fonts and styles inside: its hash changes when anything that can be seen changes. */
export async function resumeSource(root: string, lang: Lang): Promise<string> {
  const faces = await Promise.all(FACES.map(async ({ file, family, weight }) => {
    const font = await readFile(join(root, `src/assets/fonts/${file}.ttf`), 'base64');
    return `@font-face { font-family: "${family}"; font-weight: ${weight}; src: url(data:font/ttf;base64,${font}) }`;
  }));
  const css = await readFile(join(root, 'src/resume/resume.css'), 'utf8');
  return resumePage(resumes[lang], `${faces.join('\n')}\n${css}`, (study) => `${ORIGIN}${pathOf(`case:${study}`, lang, { site, cases, others })}`).text;
}

/** Puts both PDFs where RESUME_PATHS says, and returns what the links to them have to tell. */
export async function addResumes(root: string, output: Output): Promise<Localized<Download>> {
  const add = async (lang: Lang): Promise<Download> => {
    const pdf = await readFile(resumeFile(root, lang));
    output.add(RESUME_PATHS[lang].slice(1), pdf);
    return { url: RESUME_PATHS[lang], kilobytes: Math.round(pdf.length / 1000) };
  };
  return { en: await add('en'), pt: await add('pt') };
}
