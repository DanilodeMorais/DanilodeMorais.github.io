/**
 * Reads the finished files the way a program that receives resumes would, and returns everything that is not what the data says.
 * The text is taken out by other people's tools (pdftotext, textutil), because our own reader would forgive our own mistakes.
 */
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { COLOURS } from '../../../src/resume/look.ts';
import { linksOf, textOf, WORDS, type Resume } from '../../../src/resume/resume.ts';
import { drawingsIn, linksIn, pagesIn, textString, titlesIn } from './pdf.ts';
import { unzip } from './zip.ts';

export interface Files { readonly pdf: string; readonly docx: string }
export interface Verdict {
  readonly problems: readonly string[];
  /** Checks that this machine has no tool for. Said out loud, because a check that did not run proves nothing. */
  readonly skipped: readonly string[];
}

export async function checkFiles(resume: Resume, files: Files, wordPages: number | null): Promise<Verdict> {
  const [pdf, docx] = await Promise.all([readFile(files.pdf), readFile(files.docx)]);
  const [plain, rawOrder, boxes, word, wordIntact] = await Promise.all([
    output('pdftotext', '-enc', 'UTF-8', files.pdf, '-'), output('pdftotext', '-raw', '-enc', 'UTF-8', files.pdf, '-'), output('pdftotext', '-bbox', files.pdf, '-'),
    output('textutil', '-convert', 'txt', '-stdout', files.docx), output('unzip', '-t', files.docx),
  ]);
  const parts = unzip(docx);
  const texts = [['pdftotext', plain], ['pdftotext -raw', rawOrder], ['textutil', word]] as const;
  const name = (list: readonly string[], file: string): readonly string[] => list.map((problem) => `${resume.file}.${file}: ${problem}`);
  return {
    problems: [
      ...name(checkPdf(resume, pdf), 'pdf'),
      ...texts.flatMap(([tool, text]) => (text === null ? [] : name(checkText(resume, text), `${tool === 'textutil' ? 'docx' : 'pdf'}, ${tool}`))),
      ...(boxes === null ? [] : name(checkBoxes(boxes), 'pdf')),
      ...name(checkWord(resume, parts), 'docx'),
      ...name(wordIntact === null || wordIntact.includes('No errors detected') ? [] : ['unzip finds it damaged'], 'docx'),
      ...(plain === null ? [] : name(difference(wordsOf(resume, plain), wordsOf(resume, wordText(parts))), 'pdf and docx')),
      ...name(wordPages !== null && resume.pages !== null && wordPages > resume.pages ? [`takes about ${wordPages} pages, and the limit is ${resume.pages}`] : [], 'docx'),
    ],
    skipped: [
      ...(plain === null ? ['reading the PDFs (pdftotext is not here)'] : []), ...(word === null ? ['reading the Word files with textutil (macOS only)'] : []),
      ...(wordIntact === null ? ['testing the Word files with unzip'] : []), ...(wordPages === null ? ['counting the pages of the Word files (macOS and Chrome only)'] : []),
    ],
  };
}

/** What a tool prints, or null when it is not installed. A tool that fails says why. */
async function output(tool: string, ...words: readonly string[]): Promise<string | null> {
  try {
    return (await promisify(execFile)(tool, words, { maxBuffer: 1 << 26 })).stdout;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** Lines as people read them: without the bullets, and without what a page repeats in its margins. */
function linesOf({ name, lang }: Resume, text: string): readonly string[] {
  const { page, draft } = WORDS[lang];
  return text.split(/[\n\f\r]+/).map((line) => line.replace(/^\s*•\s*/, '').replace(/\s+/g, ' ').trim())
    .filter((line) => line && line !== draft && !(line.startsWith(`${name.text}, ${page} `) && /^\d+$/.test(line.slice(name.text.length + page.length + 3))));
}
const wordsOf = (resume: Resume, text: string): readonly string[] => linesOf(resume, text).join(' ').split(' ').filter(Boolean);

/** Where two texts stop being the same, with enough around it to find the place. */
function difference(expected: readonly string[], found: readonly string[]): readonly string[] {
  const at = Array.from({ length: Math.max(expected.length, found.length) }).findIndex((_, index) => expected[index] !== found[index]);
  if (at < 0) return [];
  const some = (words: readonly string[], from: number, to: number): string => words.slice(Math.max(0, from), to).join(' ') || 'nothing';
  return [`the text changes after "${some(expected, at - 5, at)}": expected "${some(expected, at, at + 6)}", found "${some(found, at, at + 6)}"`];
}

/** Replacement marks, private characters, ligatures, soft hyphens, invisible spaces and control codes: signs of a font or an encoding that broke. */
const BROKEN = /[\u0000-\u0008\u000b\u000e-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufb00-\ufb06\ufeff\ufffd\ue000-\uf8ff]/u;

/** Every word of the document, in its order, and nothing else. */
export function checkText(resume: Resume, text: string): readonly string[] {
  const lines = linesOf(resume, text);
  const flat = ` ${lines.join(' ')} `;
  const [broken] = BROKEN.exec(text) ?? [];
  const headings = resume.sections.map(({ heading }) => heading);
  const alone = lines.filter((line) => headings.includes(line));
  const things = [resume.name, resume.title, ...resume.contacts.flat(), ...resume.sections.flatMap(({ entries }) => entries.flatMap(({ name, period }) => [name, period])), ...resume.sections.filter(({ id }) => id === 'skills').flatMap((section) => section.lines.flatMap((line) => line.runs))];
  return [
    ...(broken ? [`has a broken character, U+${broken.codePointAt(0)?.toString(16).toUpperCase().padStart(4, '0')}`] : []),
    ...(alone.join() === headings.join() ? [] : [`the sections are ${alone.join(', ') || 'not there'}, and should be ${headings.join(', ')}`]),
    ...(lines[0] === resume.name.text ? [] : [`starts with "${lines[0] ?? ''}" and not with the name`]),
    ...things.map((run) => run.text.trim()).filter((thing) => !flat.includes(thing)).map((thing) => `"${thing}" cannot be read`),
    ...difference(textOf(resume).join(' ').split(' '), wordsOf(resume, text)),
  ];
}

/** Words outside the sheet or too small to read are a way of hiding text. */
export function checkBoxes(boxes: string): readonly string[] {
  return boxes.split('<page ').slice(1).flatMap((page) => {
    const [width = 0, height = 0] = [...page.matchAll(/^width="([\d.]+)" height="([\d.]+)"/g)].flatMap(([, w, h]) => [Number(w), Number(h)]);
    return [...page.matchAll(/xMin="(-?[\d.]+)" yMin="(-?[\d.]+)" xMax="(-?[\d.]+)" yMax="(-?[\d.]+)">(.*?)<\/word>/g)].flatMap(([, x0, y0, x1, y1, word]) => {
      if (Number(x0) < 0 || Number(y0) < 0 || Number(x1) > width || Number(y1) > height) return [`"${word}" is outside the page`];
      return Number(y1) - Number(y0) < 8 ? [`"${word}" is too small to read`] : [];
    });
  });
}

const allowed = (resume: Resume): readonly string[] => Object.entries(COLOURS).filter(([use]) => use !== 'pending' || resume.pending.length > 0).map(([, colour]) => colour);

export function checkPdf(resume: Resume, pdf: Uint8Array): readonly string[] {
  const text = Buffer.from(pdf).toString('latin1');
  const [pages, titles] = [pagesIn(pdf), titlesIn(pdf)];
  const expected = resume.sections.flatMap(({ heading, entries }) => [heading, ...entries.map(({ name }) => name.text)]);
  const { title, author, subject } = resume.about;
  const embedded = text.match(/\/FontFile2 /g)?.length ?? 0;
  return [
    ...(resume.pages !== null && pages > resume.pages ? [`has ${pages} pages, and the limit is ${resume.pages}`] : []),
    ...(/\/MediaBox \[0 0 59[45][.\d]* 84[12][.\d]*\]/.test(text) ? [] : ['is not A4']),
    ...(embedded > 0 && embedded === text.match(/\/FontDescriptor\n?\/|\/Type \/FontDescriptor/g)?.length ? [] : ['has a font that is not embedded']),
    ...expected.filter((name) => titles.filter((found) => found === name).length !== 1).map((name) => `"${name}" is not exactly once in the bookmarks`),
    ...(linksIn(pdf).join('\n') === linksOf(resume).join('\n') ? [] : [`opens ${linksIn(pdf).join(', ') || 'nothing'}, and should open ${linksOf(resume).join(', ')}`]),
    ...[title, author, subject].filter((value) => !text.includes(textString(value))).map((value) => `does not say about itself "${value}"`),
    ...(text.includes(`/Lang (${resume.locale})`) ? [] : ['does not declare its language']),
    ...(text.includes('/MarkInfo') && text.includes('/Outlines') ? [] : ['has no tags or no bookmarks']),
    ...(text.match(/Mozilla|HeadlessChrome|Skia|\/(?:Creator|Producer|CreationDate|ModDate|Keywords)\b|\/Users\/|file:/g) ?? []).map((trace) => `says "${trace}" about the machine that made it`),
    ...drawingsIn(pdf).flatMap((drawing) => checkDrawing(resume, drawing)),
    ...(drawingsIn(pdf).length ? [] : ['has no drawing with text']),
    ...[...text.matchAll(/\/(ca|CA) (0?\.\d+|0)\b/g)].map(([found]) => `has something transparent (${found})`),
  ];
}

/** Text in a colour that is not one of ours, or drawn in a way that shows nothing, was put there for a machine. */
export function checkDrawing(resume: Resume, drawing: string): readonly string[] {
  const near = (colour: string, parts: readonly number[]): boolean => parts.every((part, index) => Math.abs(part - Number.parseInt(colour.slice(1 + index * 2, 3 + index * 2), 16) / 255) < 0.003);
  const colours = [...drawing.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) rg\b/g)].filter(([, ...parts]) => !allowed(resume).some((colour) => near(colour, parts.slice(0, 3).map(Number)))).map(([found]) => found);
  const others = drawing.match(/(?<=\s)[\d.]+ g\b|(?:[\d.]+ ){4}k\b|\bscn\b/g) ?? [];
  const hidden = drawing.match(/\b[37] Tr\b/g) ?? [];
  return [...new Set([...colours, ...others].map((colour) => `uses a colour that is not in look.ts (${colour})`)), ...new Set(hidden.map((mode) => `has invisible text (${mode})`))];
}

/** Everything the body of our Word files is made of. A table, a text box, a picture or hidden text would need something else. */
const BODY = new Set(['document', 'body', 'p', 'pPr', 'pStyle', 'keepNext', 'r', 'rPr', 'rStyle', 'b', 'shd', 't', 'tab', 'hyperlink', 'sectPr', 'headerReference', 'footerReference', 'pgSz', 'pgMar', 'titlePg']);

const plainText = (xml: string): string => xml.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const paragraphsOf = (body: string): readonly { readonly style: string; readonly text: string }[] => [...body.matchAll(/<w:p>(.*?)<\/w:p>/gs)].map(([, content = '']) => ({
  style: /<w:pStyle w:val="(\w+)"/.exec(content)?.[1] ?? '',
  text: plainText([...content.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:tab\/>/g)].map(([, text]) => text ?? '\t').join('')),
}));
const wordText = (parts: ReadonlyMap<string, string>): string => paragraphsOf(parts.get('word/document.xml') ?? '').map(({ text }) => text).join('\n');

export function checkWord(resume: Resume, parts: ReadonlyMap<string, string>): readonly string[] {
  const part = (name: string): string => parts.get(name) ?? '';
  const [body, core] = [part('word/document.xml'), part('docProps/core.xml')];
  const paragraphs = paragraphsOf(body);
  const styled = (style: string): readonly string[] => paragraphs.filter((paragraph) => paragraph.style === style).map(({ text }) => text.split('\t')[0] ?? '');
  const targets = new Map([...part('word/_rels/document.xml.rels').matchAll(/Id="([^"]+)" Type="[^"]+\/hyperlink" Target="([^"]+)"/g)].map(([, id = '', url = '']) => [id, plainText(url)]));
  const opened = [...new Set([...body.matchAll(/<w:hyperlink r:id="([^"]+)"/g)].map(([, id = '']) => targets.get(id) ?? `nothing (${id})`))];
  const everything = [...parts.values()].join('\n');
  const points = resume.sections.flatMap(({ lines, entries }) => [...lines, ...entries.flatMap((entry) => entry.lines)]).filter(({ look }) => look === 'point').length;
  const { title, author, subject } = resume.about;
  const same = (found: readonly string[], expected: readonly string[], what: string): readonly string[] => (found.join('\n') === expected.join('\n') ? [] : [`${what}: found ${found.join(', ') || 'nothing'}, expected ${expected.join(', ')}`]);
  return [
    ...checkText(resume, wordText(parts)),
    ...[...new Set([...body.matchAll(/<(\w+:)?(\w+)/g)].filter(([, space, element = '']) => space !== 'w:' || !BODY.has(element)).map(([tag]) => tag))].map((tag) => `${tag}> has no place in a resume`),
    ...same(styled('Title'), [resume.name.text], 'the name'),
    ...same(styled('Subtitle'), [resume.title.text], 'the title'),
    ...same(styled('Heading1'), resume.sections.map(({ heading }) => heading), 'the headings'),
    ...same(styled('Heading2'), resume.sections.flatMap(({ entries }) => entries.map(({ name }) => name.text)), 'the headings of jobs, projects and courses'),
    ...(styled('ListBullet').length === points && /<w:numFmt w:val="bullet"\/>/.test(part('word/numbering.xml')) ? [] : ['the points are not a real list']),
    ...same(opened, linksOf(resume), 'the links'),
    ...[['title', title], ['subject', subject], ['creator', author], ['language', resume.locale]].filter(([key, value]) => plainText(core.match(new RegExp(`<dc:${key}>(.*?)</dc:${key}>`))?.[1] ?? '') !== value).map(([key]) => `does not say its ${key} well`),
    ...(core.match(/<(cp:keywords|cp:lastModifiedBy|dcterms:\w+|dc:description)\b/g) ?? []).map((tag) => `${tag}> is left in the metadata`),
    ...(part('word/styles.xml').includes(`<w:lang w:val="${resume.locale}"`) ? [] : ['does not declare its language']),
    ...[...parts.keys()].filter((name) => /app\.xml|custom|media|embeddings|comments|vba/i.test(name)).map((name) => `carries ${name}`),
    ...(everything.match(/<w:(?:vanish|specVanish|webHidden|ins|del|cols)\b|\/Users\/|w:rsid\w*/g) ?? []).map((trace) => `has ${trace}`),
    ...[...new Set([...everything.matchAll(/w:(?:val|fill|color)="([\dA-F]{6})"/g)].map(([, colour = '']) => colour))].filter((colour) => !allowed(resume).some((ours) => ours.slice(1).toUpperCase() === colour)).map((colour) => `uses a colour that is not in look.ts (${colour})`),
    ...[...everything.matchAll(/<w:sz w:val="(\d+)"/g)].filter(([, size]) => Number(size) < 16).map(([, size]) => `has text of ${Number(size) / 2} points`),
  ];
}
