import { ORIGIN } from '../../src/templates/site.ts';

/**
 * Reads the finished pages the way a strict browser would and returns every problem: broken links, missing files,
 * elements closed out of order, repeated ids, headings that skip a level, controls without a name, anything the content policy would block.
 */
export function checkPages(files: ReadonlyMap<string, Buffer>): readonly string[] {
  const pages = new Map([...files].filter(([path]) => path.endsWith('.html')).map(([path, content]) => [path, readPage(content.toString())]));
  return [...pages].flatMap(([path, page]) => [
    ...page.problems,
    ...page.links.flatMap((link) => checkLink(link, path, pages, files)),
  ].map((problem) => `${path}: ${problem}`));
}

interface Page {
  readonly ids: ReadonlySet<string>;
  readonly links: readonly string[];
  readonly problems: readonly string[];
}

const VOID = new Set(['meta', 'link', 'img', 'br', 'source', 'input', 'hr', 'wbr']);
/** Elements that may only hold words, and the ones that count as words here. */
const WORDS_ONLY = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'summary', 'button', 'dt', 'figcaption']);
const BLOCK = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'dl', 'div', 'section', 'article', 'figure', 'table', 'details', 'nav', 'header', 'footer', 'main']);
const INTERACTIVE = new Set(['a', 'button', 'summary']);
const TAG = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:\s+[^\s=>/]+(?:="[^"]*")?)*)\s*(\/?)>/g;
const ATTRIBUTE = /([^\s=]+)(?:="([^"]*)")?/g;
const CONTROL = /<(a|button|summary)\b([^>]*)>([\s\S]*?)<\/\1>/g;

function readPage(source: string): Page {
  const ids = new Set<string>();
  const links: string[] = [];
  const problems: string[] = [];
  const open: string[] = [];
  let heading = 0;
  // What is inside a script or a style is not markup.
  for (const [, closing, name = '', rest = '', selfClosing] of source.replace(/(<(script|style)\b[^>]*>)[\s\S]*?(?=<\/\2>)/g, '$1').matchAll(TAG)) {
    if (!name) continue;
    if (closing) {
      const expected = open.pop();
      if (expected !== name) problems.push(`</${name}> closes <${expected ?? 'nothing'}>`);
      continue;
    }
    const attributes = new Map([...rest.matchAll(ATTRIBUTE)].map(([, key = '', value = '']) => [key, value.replaceAll('&amp;', '&')]));
    problems.push(...checkElement(name, attributes, open, ids));
    const id = attributes.get('id');
    if (id) ids.add(id);
    links.push(...linksOf(name, attributes));
    if (/^h[1-6]$/.test(name)) {
      const level = Number(name[1]);
      if (level > heading + 1) problems.push(`<h${level}> comes after <h${heading}>`);
      heading = level;
    }
    if (!VOID.has(name) && !selfClosing) open.push(name);
  }
  if (open.length) problems.push(`never closed: ${open.join(', ')}`);
  const titles = source.match(/<h1\b/g)?.length ?? 0;
  if (titles !== 1 && !source.includes('http-equiv="refresh"')) problems.push(`${titles} <h1> elements`);
  return { ids, links, problems: [...problems, ...nameless(source)] };
}

/** Links and buttons that a screen reader could only call "link" or "button". A hidden one gets its name from the script that shows it. */
function nameless(source: string): readonly string[] {
  return [...source.matchAll(CONTROL)]
    .filter(([, , attributes = '', content = '']) => !/ aria-label="[^"]| hidden\b/.test(attributes) && !/ alt="[^"]/.test(content) && content.replace(/<[^>]*>/g, '').trim() === '')
    .map(([, name = '', attributes = '']) => `<${name}${attributes}> has no words`);
}

function checkElement(name: string, attributes: ReadonlyMap<string, string>, open: readonly string[], ids: ReadonlySet<string>): readonly string[] {
  const problems: string[] = [];
  const id = attributes.get('id');
  if (id !== undefined && ids.has(id)) problems.push(`id "${id}" is used twice`);
  if (name === 'img' && !attributes.has('alt')) problems.push('an <img> has no alt');
  const parent = open.findLast((element) => WORDS_ONLY.has(element));
  if (parent && BLOCK.has(name)) problems.push(`<${name}> inside <${parent}>`);
  if (INTERACTIVE.has(name) && open.some((element) => INTERACTIVE.has(element))) problems.push(`<${name}> inside another control`);
  if ((name === 'li') !== ['ul', 'ol'].includes(open.at(-1) ?? '') && (name === 'li' || ['ul', 'ol'].includes(open.at(-1) ?? ''))) if (name !== 'template') problems.push(`<${name}> inside <${open.at(-1)}>`);
  for (const key of attributes.keys()) if (key === 'style' || key.startsWith('on')) problems.push(`${key}="…" on <${name}> would be blocked by the content policy`);
  return problems;
}

function linksOf(name: string, attributes: ReadonlyMap<string, string>): readonly string[] {
  const property = attributes.get('property') ?? attributes.get('name') ?? '';
  const values = [attributes.get('href'), attributes.get('src'), attributes.get('poster'), ...(attributes.get('srcset') ?? '').split(',').map((part) => part.trim().split(/\s+/)[0])];
  if (name === 'meta' && /^(og:(image|url)|twitter:image)$/.test(property)) values.push(attributes.get('content'));
  return values.filter((value): value is string => Boolean(value));
}

function checkLink(link: string, from: string, pages: ReadonlyMap<string, Page>, files: ReadonlyMap<string, Buffer>): readonly string[] {
  const base = new URL(from.replace(/index\.html$/, ''), `${ORIGIN}/`);
  const url = new URL(link, base);
  if (url.origin !== ORIGIN) return [];
  const path = decodeURIComponent(url.pathname).slice(1);
  const file = path === '' || path.endsWith('/') ? `${path}index.html` : path;
  if (!files.has(file)) return [`"${link}" does not exist`];
  const fragment = decodeURIComponent(url.hash.slice(1));
  return fragment && !pages.get(file)?.ids.has(fragment) ? [`"${link}" points to an id that does not exist`] : [];
}
