/**
 * The few things Chrome does not let a page decide about its PDF. Chrome writes the title and the language, but it also signs
 * the file with its version, the operating system and the hour, and it has no place for an author or a subject.
 */
import { inflateSync } from 'node:zlib';

export interface Description {
  readonly title: string;
  readonly author: string;
  readonly subject: string;
}

/** Replaces everything the file says about itself with the description, and asks readers to show the title instead of the file name. */
export function describe(pdf: Uint8Array, { title, author, subject }: Description): Buffer {
  // One character per byte, so that positions in the text are positions in the file.
  let text = Buffer.from(pdf).toString('latin1');
  text = replaceObject(text, reference(text, 'Info'), () => `<</Title ${textString(title)}\n/Author ${textString(author)}\n/Subject ${textString(subject)}>>`);
  text = replaceObject(text, reference(text, 'Root'), (body) => (body.includes('/ViewerPreferences') ? body : body.replace('<<', '<</ViewerPreferences <</DisplayDocTitle true>>\n')));
  return Buffer.from(text, 'latin1');
}

/** The addresses the links of the file open, in reading order and without repetition. */
export function linksIn(pdf: Uint8Array): readonly string[] {
  const text = Buffer.from(pdf).toString('latin1');
  return [...new Set([...text.matchAll(/\/URI \(([^)]*)\)/g)].map(([, url = '']) => url))];
}

/** Titles of the document and of its bookmarks, in the order of the file. Chrome writes the ones with accents in UTF-16. */
export function titlesIn(pdf: Uint8Array): readonly string[] {
  return [...Buffer.from(pdf).toString('latin1').matchAll(/\/Title (?:\((.*)\)|<FEFF([\dA-F]+)>)/g)]
    .map(([, plain, wide = '']) => plain?.replace(/\\([()\\])/g, '$1') ?? Buffer.from(wide, 'hex').swap16().toString('utf16le'));
}

/** A title that had to move to the next page is written twice in one bookmark. Returns what it should say. */
export const doubledTitles = (pdf: Uint8Array): readonly string[] => titlesIn(pdf).flatMap((title) => (title.length > 1 && title.slice(title.length / 2) === title.slice(0, title.length / 2) ? [title.slice(title.length / 2)] : []));

export const pagesIn = (pdf: Uint8Array): number => Buffer.from(pdf).toString('latin1').match(/\/Type \/Page\b/g)?.length ?? 0;

/** The drawing instructions of the pages: where a PDF says the colour and the kind of every text. */
export function drawingsIn(pdf: Uint8Array): readonly string[] {
  const text = Buffer.from(pdf).toString('latin1');
  return [...text.matchAll(/stream\r?\n/g)].flatMap(({ index, 0: mark }) => {
    const start = index + mark.length;
    try {
      const drawing = inflateSync(Buffer.from(text.slice(start, text.indexOf('endstream', start)), 'latin1')).toString('latin1');
      return /\bBT\b/.test(drawing) && /\bT[jJ]\b/.test(drawing) ? [drawing] : [];
    } catch {
      return []; // Not compressed, or a font.
    }
  });
}

/** Text in a PDF is either Latin or UTF-16 that starts with a byte order mark. The second one holds any name. */
export const textString = (text: string): string => `<${Buffer.from(`\ufeff${text}`, 'utf16le').swap16().toString('hex').toUpperCase()}>`;

function reference(text: string, key: 'Info' | 'Root'): number {
  const id = new RegExp(`trailer[\\s\\S]*/${key} (\\d+) 0 R`).exec(text)?.[1];
  if (!id) throw new Error(`The PDF has no /${key}`);
  return Number(id);
}

/** A PDF ends with a table of where each object starts. When one changes its length, everything after it moves. */
function replaceObject(text: string, id: number, edit: (body: string) => string): string {
  const [table = '', first] = /xref\n(\d+) \d+\n(?:\d{10} \d{5} [fn] ?\r?\n)+/.exec(text) ?? [];
  const start = text.indexOf(`\n${id} 0 obj\n`) + 1;
  const open = start + `${id} 0 obj\n`.length;
  const close = text.indexOf('\nendobj', open);
  if (first !== '0' || start === 0 || close < 0) throw new Error(`Object ${id} is not written the way Chrome writes PDFs`);

  const body = edit(text.slice(open, close));
  const shift = body.length - (close - open);
  const moved = table.replace(/^(\d{10})(?= \d{5} n)/gm, (offset) => String(Number(offset) + (Number(offset) > start ? shift : 0)).padStart(10, '0'));
  return (text.slice(0, open) + body + text.slice(close))
    .replace(table, () => moved)
    .replace(/startxref\n(\d+)/, (_, offset: string) => `startxref\n${Number(offset) + shift}`);
}
