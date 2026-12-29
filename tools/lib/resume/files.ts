/**
 * Where the resumes live. A release is printed once with Chrome (tools/resume.ts) and kept in the repository, so the build of the
 * site needs no browser. Drafts and tailored resumes go to out/, which Git ignores.
 */
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { Lang } from '../../../src/contracts.ts';
import { cases, others, site } from '../../../src/content/index.ts';
import { resumePage } from '../../../src/resume/page.ts';
import { buildResume, type CaseUrl, type Resume } from '../../../src/resume/resume.ts';
import { itemsOf, ResumeError, type ResumeData } from '../../../src/resume/schema.ts';
import { LANGS, ORIGIN, pathOf, type Resumes } from '../../../src/templates/site.ts';
import type { Output } from '../output.ts';
import { wordParts } from './docx.ts';

export const RELEASED = 'src/assets/resume';
export const DRAFTS = 'out/resume/draft';
/** The versions that are for their person only. */
export const PRIVATE = 'out/resume/private';
/** Where a release waits until every check has passed. */
export const STAGE = 'out/resume/release';
export const TAILORED = 'out/resume/tailored';
const MANIFEST = 'prints.json';

const FACES = [
  { file: 'BarlowCondensed-Bold', family: 'Barlow Condensed', weight: 700 },
  { file: 'BarlowCondensed-SemiBold', family: 'Barlow Condensed', weight: 600 },
  { file: 'Barlow-Regular', family: 'Barlow', weight: 400 },
  { file: 'Barlow-Medium', family: 'Barlow', weight: 500 },
] as const;

export const sha256 = (content: string | Uint8Array): string => createHash('sha256').update(content).digest('hex');

export const caseUrl: CaseUrl = (study, lang) => `${ORIGIN}${pathOf(`case:${study}`, lang, { site, cases, others })}`;

/** Every resume that the configuration asks for. */
export const allResumes = (data: ResumeData): readonly Resume[] => Object.values(data.config.versions).flatMap((version) => LANGS.flatMap((lang) => buildResume(data, version, lang, caseUrl) ?? []));

/** The ones that anybody may download. */
export const publicResumes = (data: ResumeData): readonly Resume[] => allResumes({ ...data, config: { ...data.config, versions: Object.fromEntries(Object.entries(data.config.versions).filter(([, version]) => !version.private)) } });

/** The page that gets printed, with its fonts and styles inside: it changes when anything that can be seen changes. */
export async function pageSource(root: string, resume: Resume): Promise<string> {
  const faces = await Promise.all(FACES.map(async ({ file, family, weight }) => {
    const font = await readFile(join(root, `src/assets/fonts/${file}.ttf`), 'base64');
    return `@font-face { font-family: "${family}"; font-weight: ${weight}; src: url(data:font/ttf;base64,${font}) }`;
  }));
  return resumePage(resume, `${faces.join('\n')}\n${await readFile(join(root, 'src/resume/resume.css'), 'utf8')}`).text;
}

/** Beside the released files: what each one was made from, and what came out. */
export type Manifest = Readonly<Record<string, { readonly source: string; readonly file: string }>>;
export const manifestFile = (root: string): string => join(root, RELEASED, MANIFEST);
export const readManifest = async (root: string): Promise<Manifest> => JSON.parse(await readFile(manifestFile(root), 'utf8')) as Manifest;

/** The hash of what each file of a resume is made from. The Word file counts before compression, which may differ between versions of Node. */
export const sourcesOf = async (root: string, resume: Resume): Promise<Readonly<Record<string, string>>> => ({
  [`${resume.file}.pdf`]: sha256(await pageSource(root, resume)),
  [`${resume.file}.docx`]: sha256(JSON.stringify([...wordParts(resume)])),
});

/** The facts that keep these resumes from being released, each with its question and the files that show it. */
export function pendingFacts(resumes: readonly Resume[]): readonly string[] {
  const found = new Map<string, { question: string; files: string[] }>();
  for (const { file, pending } of resumes) for (const { id, question = '' } of pending) found.set(id, { question, files: [...(found.get(id)?.files ?? []), file] });
  return [...found].map(([id, { question, files }]) => `${id} is not confirmed. ${question} (in ${files.length === resumes.length ? 'every resume' : files.join(', ')})`);
}

/** Why the released files are not what the data says today. Empty when they are. */
export async function releaseProblems(root: string, data: ResumeData): Promise<readonly string[]> {
  const pending = pendingFacts(allResumes(data));
  if (pending.length) return pending;
  const manifest = await readManifest(root);
  const expected = Object.assign({}, ...await Promise.all(publicResumes(data).map((resume) => sourcesOf(root, resume)))) as Record<string, string>;
  return [
    ...Object.entries(expected).filter(([file, source]) => manifest[file]?.source !== source).map(([file]) => `${file} ${manifest[file] ? 'was made before the last change' : 'was never made'}: run "npm run resume"`),
    ...Object.keys(manifest).filter((file) => !(file in expected)).map((file) => `${file} is no longer asked for: run "npm run resume"`),
  ];
}

/** Compares the data with the private map of evidence, a JSON object from id to what proves it. */
export function evidenceProblems(data: ResumeData, map: Readonly<Record<string, unknown>>): readonly string[] {
  const items = itemsOf(data);
  return [
    ...items.filter(({ id, status }) => status === 'confirmed' && !map[id]).map(({ id }) => `${id} is confirmed and the map says nothing that proves it`),
    ...Object.keys(map).filter((id) => !items.some((item) => item.id === id)).map((id) => `${id} is in the map and not in the data`),
  ];
}

/** Puts the last release where people download it, and returns what the links to it have to tell. */
export async function addResumes(root: string, data: ResumeData, output: Output): Promise<Resumes> {
  const directory = join(root, RELEASED);
  const manifest = await readManifest(root);
  const files = (await readdir(directory)).filter((name) => /\.(pdf|docx)$/.test(name));
  const strangers = files.filter((name) => !manifest[name]);
  if (strangers.length) throw new ResumeError(`${RELEASED} has files that no release made:`, strangers);
  for (const [name, { file }] of Object.entries(manifest)) {
    const content = await readFile(join(directory, name));
    if (sha256(content) !== file) throw new ResumeError(`${RELEASED} was changed by hand:`, [name]);
    output.add(`resume/${name}`, content);
  }
  const { formerFiles, versions } = data.config;
  // Addresses that may be in somebody's inbox open the resume of today.
  for (const [former, current] of Object.entries(formerFiles)) output.add(`resume/${former}`, await readFile(join(directory, current)));
  const released = (name: string): string | undefined => (manifest[name] ? `/resume/${name}` : undefined);
  const main = async (lang: Lang): Promise<Resumes[Lang]> => {
    const file = versions['main']?.files[lang] ?? '';
    const word = released(`${file}.docx`);
    return { url: `/resume/${basename(file)}.pdf`, kilobytes: Math.round((await readFile(join(directory, `${file}.pdf`))).length / 1000), ...(word && { word }) };
  };
  return {
    en: await main('en'), pt: await main('pt'),
    versions: Object.fromEntries(Object.entries(versions).map(([name, { files: names }]) => [name, Object.fromEntries(LANGS.flatMap((lang) => {
      const url = released(`${names[lang]}.pdf`);
      return url ? [[lang, url]] : [];
    }))])),
  };
}
