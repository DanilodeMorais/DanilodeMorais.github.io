import type { Lang } from '../contracts.ts';
import { html, type Markup } from './html.ts';
import { whatsappLink, whole } from './parts.ts';
import { LANGS, LOCALE, PERSON, SOURCE, type Context, type PageId } from './site.ts';

/**
 * Every section drawing ends in a title block: who drew it, what is on it and where to ask. Here it is the foot of
 * every page, and the link "Resume" in the header leads to it. It has no facts of its own: all of them come from the content.
 */
export function titleBlock(context: Context, page: PageId | null): Markup {
  const { copy, lang, cases } = context;
  const { titleBlock: words, hero, footer } = copy;
  // The resume in the language of the page comes first.
  const files = LANGS.toSorted((a, b) => Number(b === lang) - Number(a === lang));
  return html`<footer class="foot" id="resume" data-ground="ink" aria-labelledby="resume-name">
    <div class="block">
      <div class="block-who">
        <h2 id="resume-name">${PERSON.name}</h2>
        <p class="block-role">${hero.role}</p>
        <p>${whole(hero.descriptor)}</p>
        <ul class="block-files">${files.map((file) => resumeLink(context, file))}</ul>
      </div>
      <div class="block-systems">
        <h3 class="block-label">${words.systems}</h3>
        <ul>${cases[lang].map((study) => html`<li><a href="${context.path(`case:${study.key}`)}">${study.title}</a> <span>${study.status}</span></li>`)}</ul>
      </div>
      <dl class="block-facts">
        ${words.facts.map(({ term, details }) => html`<div><dt class="block-label">${term}</dt>${details.map((detail) => html`<dd>${detail}</dd>`)}</div>`)}
        <div class="block-contact"><dt class="block-label">${words.contact}</dt>${addresses(context, page).map((links) => html`<dd>${links}</dd>`)}</div>
      </dl>
    </div>
    <div class="foot-notes"><p>${footer.note}</p><p><a href="${SOURCE}">${footer.source}</a></p></div>
  </footer>`;
}

function resumeLink({ assets, copy }: Context, file: Lang): Markup {
  const { url, kilobytes } = assets.resumes[file];
  return html`<li><a class="button" href="${url}" type="application/pdf" hreflang="${LOCALE[file]}"><span>${copy.titleBlock.resume[file]}</span> <small>PDF, ${kilobytes} kB</small></a></li>`;
}

/** The home page writes the address and the number in full just above the block, so there the names are enough. */
function addresses(context: Context, page: PageId | null): readonly Markup[] {
  const { email, whatsapp } = context.copy.contact;
  const talk = page === 'home'
    ? [html`<a href="mailto:${PERSON.email}">${email}</a> <a href="${whatsappLink(context)}">${whatsapp}</a>`]
    : [html`<a href="mailto:${PERSON.email}">${PERSON.email}</a>`, html`<a href="${whatsappLink(context)}">WhatsApp ${PERSON.phone}</a>`];
  return [...talk, html`<a href="${PERSON.linkedin}" rel="me">LinkedIn</a> <a href="${PERSON.github}" rel="me">GitHub</a>`];
}
