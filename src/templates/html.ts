/**
 * Templates are plain functions that return Markup. Everything interpolated into html`…` is escaped,
 * unless it is Markup itself, so forgetting to escape is not possible: only raw() opts out, and it is easy to search for.
 */
export class Markup {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
  toString(): string {
    return this.text;
  }
}

export type Value = Markup | string | number | false | null | undefined | readonly Value[];

const ENTITIES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const escape = (text: string): string => text.replace(/[&<>"']/g, (character) => ENTITIES[character] ?? character);

function print(value: Value): string {
  if (value === false || value === null || value === undefined) return '';
  if (value instanceof Markup) return value.text;
  if (typeof value === 'string') return escape(value);
  if (typeof value === 'number') return String(value);
  return value.map(print).join('');
}

export function html(strings: TemplateStringsArray, ...values: readonly Value[]): Markup {
  return new Markup(strings.reduce((text, part, index) => text + print(values[index - 1]) + part));
}

/** Same thing; the name tells the reader (and the editor) that the content is SVG. */
export const svg = html;

/** Marks text as already safe. Only for text this repository generates, never for content. */
export const raw = (text: string): Markup => new Markup(text);

/** Data for the client, inside a script element that the browser does not execute. */
export const json = (data: unknown): Markup => raw(JSON.stringify(data).replaceAll('<', '\\u003c'));
