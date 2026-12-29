import type { Lang } from '../contracts.ts';
import { html, raw, type Markup } from '../templates/html.ts';
import { LOCALE, ORIGIN, PERSON } from '../templates/site.ts';
import type { Month, Resume, Work } from './resume.ts';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The forms that people and resume readers expect: "Sep 2026" in English, "09/2026" in Portuguese. */
export function monthIn(lang: Lang, month: Month): string {
  const [year = '', number = ''] = month.split('-');
  return lang === 'en' ? `${MONTHS[Number(number) - 1]} ${year}` : `${number}/${year}`;
}

/** How many systems the first page holds. */
const FIRST_PAGE = 2;

const periodOf = (lang: Lang, { from, to }: Work): string => [from, ...(to ? [to] : [])].map((month) => monthIn(lang, month)).join(' – ');

/** An address without the parts nobody reads aloud. */
const bare = (url: string): string => url.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '');
const link = (url: string, text = bare(url)): Markup => html`<a href="${url}">${text}</a>`;

const titleRow = (name: string, period: string): Markup => html`<div class="title"><h3>${name}</h3> <p>${period}</p></div>`;

/**
 * One column, read from top to bottom, with ordinary headings, paragraphs and lists: what a screen reader,
 * a copy and paste and an applicant tracking system all get is what the eye gets.
 * `caseUrl` answers with the full address of a case study.
 */
export function resumePage(resume: Resume, css: string, caseUrl: (study: NonNullable<Work['study']>) => string): Markup {
  const { lang, headings, labels } = resume;
  return html`<!doctype html>
<html lang="${LOCALE[lang]}">
<head>
<meta charset="utf-8">
<title>${resume.title}</title>
<style>${raw(css)}
@page { @bottom-right { content: "${PERSON.name}, ${labels.page} " counter(page) } }</style>
</head>
<body>
<header>
<h1>${PERSON.name}</h1>
<p class="role">${resume.role}</p>
</header>
<section class="contact">
<h2>${headings.contact}</h2>
<p>${resume.place} | ${labels.portfolio}: ${link(`${ORIGIN}${lang === 'en' ? '/' : '/pt/'}`)}</p>
<p>${labels.email}: ${link(`mailto:${PERSON.email}`, PERSON.email)} | ${labels.phone}: ${link(`tel:${PERSON.phone.replace(/[^+\d]/g, '')}`, PERSON.phone)}</p>
<p>GitHub: ${link(PERSON.github)} | LinkedIn: ${link(PERSON.linkedin)}</p>
</section>
<section>
<h2>${headings.summary}</h2>
${resume.summary.map((paragraph) => html`<p>${paragraph}</p>\n`)}</section>
<section>
<h2>${headings.skills}</h2>
<ul>
${resume.skills.map(({ area, list }) => html`<li><b>${area}:</b> ${list}</li>\n`)}</ul>
</section>
<section>
<h2>${headings.work}</h2>
<p>${resume.workNote}</p>
${resume.work.map((work, index) => html`<article${index === FIRST_PAGE && raw(' class="page-top"')}>
${titleRow(work.name, periodOf(lang, work))}
<p class="stack">${work.stack}</p>
<p class="status">${work.status}${work.study && html` ${link(caseUrl(work.study), labels.study)}`}${work.source && html` ${labels.source}: ${link(work.source)}`}</p>
<ul>
${work.points.map((point) => html`<li>${point}</li>\n`)}</ul>
</article>
`)}</section>
<section>
<h2>${headings.education}</h2>
${resume.education.map(({ name, school, year }) => html`<article>
${titleRow(name, String(year))}
<p>${school}</p>
</article>
`)}</section>
<section>
<h2>${headings.languages}</h2>
<p>${resume.languages}</p>
</section>
</body>
</html>
`;
}
