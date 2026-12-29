/**
 * The few things Chrome does not let a page decide about its PDF. Chrome writes the title and the language, but it also signs
 * the file with its version, the operating system and the hour, and it has no place for an author or a subject.
 */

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
