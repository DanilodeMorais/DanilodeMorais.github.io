import { html, raw, type Markup } from '../templates/html.ts';
import { COLOURS } from './look.ts';
import { WORDS, type Entry, type Line, type Resume, type Run } from './resume.ts';

/**
 * The page that Chrome prints. One column, read from top to bottom, with ordinary headings, paragraphs and lists: what a
 * screen reader, a copy and paste and an applicant tracking system all get is what the eye gets.
 */
export function resumePage(resume: Resume, css: string): Markup {
  const { locale, about, name, contacts, title, sections, pending, lang } = resume;
  const words = WORDS[lang];
  const margin = (place: string, colour: string, content: string): string => `@page { @${place} { color: ${colour}; content: ${content} } }`;
  return html`<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<title>${about.title}</title>
<style>:root { ${raw(Object.entries(COLOURS).map(([key, value]) => `--${key}: ${value}`).join('; '))} }
${raw(css)}
${raw(margin('bottom-right', COLOURS.quiet, `"${name.text}, ${words.page} " counter(page)`))}
${pending.length > 0 && raw(margin('top-right', COLOURS.line, `"${words.draft}"`))}</style>
</head>
<body>
<header>
<h1>${mark(name)}</h1>
${contacts.map((runs) => html`<p>${runs.map(print)}</p>\n`)}<p class="role">${print(title)}</p>
</header>
${sections.map(({ id, heading, lines, entries }) => html`<section id="${id}">
<h2>${heading}</h2>
${paragraphs(lines)}${entries.map(article)}</section>
`)}</body>
</html>
`;
}

/** An entry stays on one page, unless it has more lines than this: moving it whole would leave half a page empty. */
const LONG = 8;

const article = ({ name, period, lines }: Entry): Markup => html`<article${lines.length > LONG && raw(' class="long"')}>
<div class="title"><h3>${mark(name)}</h3> <p>${print(period)}</p></div>
${paragraphs(lines)}</article>
`;

/** Points that follow each other are one list. */
function paragraphs(lines: readonly Line[]): Markup {
  return html`${lines.map(({ look, runs }, index) => (look === 'point'
    ? html`${lines[index - 1]?.look !== 'point' && raw('<ul>\n')}<li>${runs.map(print)}</li>\n${lines[index + 1]?.look !== 'point' && raw('</ul>\n')}`
    : html`<p class="${look}">${runs.map(print)}</p>\n`))}`;
}

/**
 * A word with a hyphen gets a span, which keeps it on one line: a program that reads the PDF would make "gapfree" of a broken
 * "gap-free". Titles go without it, because Chrome would cut their bookmark there, and they fit on one line.
 */
function print({ url, strong, ...run }: Run): Markup {
  const words = html`${run.text.split(/(\S*[\p{L}\p{N}]-[\p{L}\p{N}]\S*)/u).map((piece, index) => (index % 2 ? html`<span>${piece}</span>` : piece))}`;
  const marked = mark(run, words);
  const weighed = strong ? html`<b>${marked}</b>` : marked;
  return url ? html`<a href="${url}">${weighed}</a>` : weighed;
}

/** Only drafts have marks. */
const mark = ({ text, pending }: Omit<Run, 'url' | 'strong'>, words: Markup = html`${text}`): Markup => (pending ? html`<mark>${words}</mark>` : words);
