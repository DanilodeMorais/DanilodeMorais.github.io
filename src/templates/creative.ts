import { html, type Markup } from './html.ts';
import { document, stylesheet } from './layout.ts';
import { languageData, trail } from './people.ts';
import { ORIGIN, creativeMedia as media, type Context } from './site.ts';

/**
 * The shell of the creative page. Each region holds a still and the words that go with it: that is the page without JavaScript.
 * src/creative replaces what is inside the regions with the 3D opening, the game and the comparison, and hides
 * whatever is marked data-creative-static. On a phone the opening needs the first screen, so the introduction closes
 * the page instead. Opening and game touch each other on purpose: one dissolves into the other.
 */
export function creativePage(context: Context): Markup {
  const { copy: { creative }, assets } = context;
  const url = `${ORIGIN}${context.path('creative')}`;
  return document(context, {
    page: 'creative',
    title: creative.meta.title,
    description: creative.meta.description,
    ground: 'air',
    structuredData: [
      { '@type': 'CreativeWork', name: creative.title, description: creative.meta.description, url, ...languageData(context) },
      trail(context, { name: context.copy.nav.lab, id: 'lab' }, { name: creative.title, url }),
    ],
    main: html`${stylesheet(assets.styles.creative)}<div class="creative" data-creative-root>
      <div class="creative-title" data-ground="air"><h1>${creative.title}</h1><p class="lead">${creative.intro}</p></div>
      <div data-creative="opening" data-ground="air">
        <picture class="creative-still"><source media="(max-aspect-ratio: 1/1)" srcset="${media('opening-tall')}"><img src="${media('opening-wide')}" alt="" fetchpriority="high"></picture>
      </div>
      <div data-creative="game" data-ground="ink">
        <div class="creative-text"><h2>${creative.gameTitle}</h2><p>${creative.gameText}</p></div>
        <img class="creative-still" src="${media('canyon')}" alt="" loading="lazy" decoding="async">
      </div>
      <div data-creative="evolution" data-ground="deep">
        <div class="creative-text"><h2>${creative.evolutionTitle}</h2><p>${creative.evolutionText}</p></div>
        <div class="creative-pair">${([['first', creative.first], ['final', creative.final]] as const).map(([version, label]) => html`<figure><img src="${media(`start-${version}`)}" alt="" loading="lazy" decoding="async"><figcaption>${label}</figcaption></figure>`)}</div>
      </div>
      <div class="creative-notes" data-ground="air" data-creative-static>${creative.engineering.map((note) => html`<div><h2>${note.title}</h2><p>${note.text}</p></div>`)}</div>
      <p class="creative-closing lead" data-ground="air">${creative.intro}</p>
    </div>`,
  });
}
