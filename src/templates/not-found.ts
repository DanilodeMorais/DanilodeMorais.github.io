import type { Lang } from '../contracts.ts';
import { html, type Markup } from './html.ts';
import { document, stylesheet } from './layout.ts';
import { line } from './line.ts';
import { LANGS, LOCALE, type Context } from './site.ts';

/** GitHub Pages serves one 404 page for every address, so it speaks both languages. */
export function notFoundPage(context: Context): Markup {
  const words = (lang: Lang) => context.site[lang].notFound;
  return document(context, {
    page: null,
    title: words(context.lang).title,
    description: words(context.lang).text,
    ground: 'air',
    main: html`${stylesheet(context.assets.styles.lost)}<div class="lost" data-ground="air">
      ${LANGS.map((lang) => html`<div lang="${LOCALE[lang]}">
        ${lang === context.lang ? html`<h1>${words(lang).title}</h1>` : html`<h2>${words(lang).title}</h2>`}
        <p>${words(lang).text}</p>
        <p><a class="button" href="${context.path('home', lang)}">${words(lang).home}</a></p>
      </div>`)}
      <svg class="lost-road" viewBox="0 0 640 220" aria-hidden="true" focusable="false"><path class="surface-ground" d="M-2000 170H2600V400H-2000Z"/>${line('M-2000 160H410')}<path class="barrier" d="M424 104V170M520 104V170M412 112H532V136H412Z"/><path class="barrier-stripes" d="M418 136l18 -24M448 136l18 -24M478 136l18 -24M508 136l18 -24"/></svg>
    </div>`,
  });
}
