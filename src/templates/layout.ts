import { createHash } from 'node:crypto';
import { html, json, raw, type Markup } from './html.ts';
import { titleBlock } from './title-block.ts';
import { LANGS, LOCALE, ORIGIN, PERSON, type Context, type PageId } from './site.ts';

/** The colour of the ground a stretch of page stands on. shell.ts gives the header the colour of what is under it. */
export type Ground = 'air' | 'ink' | 'deep';

export interface PageShape {
  /** null for the 404 page, which has no address of its own. */
  readonly page: PageId | null;
  readonly title: string;
  readonly description: string;
  readonly ground: Ground;
  readonly stylesheet?: string;
  readonly preload?: Markup;
  readonly shareImage?: string;
  readonly structuredData?: readonly object[];
  readonly main: Markup;
}

export function document(context: Context, shape: PageShape): Markup {
  const { lang, assets } = context;
  const { page, title, description, ground } = shape;
  return html`<!DOCTYPE html>
<html lang="${LOCALE[lang]}" data-ground="${ground}"${page === 'home' && raw(' data-place="hero"')}>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="${contentPolicy(assets.criticalCss)}">
  <title>${title}</title>
  <meta name="description" content="${description}">
  ${page ? addresses(context, page) : html`<meta name="robots" content="noindex">`}
  <meta property="og:type" content="${page?.startsWith('case:') ? 'article' : 'website'}">
  <meta property="og:site_name" content="${PERSON.name}">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:image" content="${ORIGIN}${shape.shareImage ?? assets.image(`share-${lang}.jpg`)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${`${PERSON.name}, ${context.copy.hero.role}. ${context.copy.hero.townAlternative}`}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="theme-color" content="#0d3145">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  ${assets.fonts.map((url) => html`<link rel="preload" as="font" type="font/woff2" href="${url}" crossorigin>`)}
  ${shape.preload}
  <style>${raw(assets.criticalCss)}</style>
  <script type="module" src="${assets.shell}"></script>
  ${shape.structuredData?.map((data) => html`<script type="application/ld+json">${json({ '@context': 'https://schema.org', ...data })}</script>`)}
</head>
<body>
  <a class="skip" href="#content">${context.copy.nav.skip}</a>
  ${header(context, page)}
  <main id="content" tabindex="-1">${shape.main}</main>
  ${titleBlock(context, page)}
</body>
</html>
`;
}

/** A stylesheet that is not needed for the first screen: it sits right before the first thing that needs it. */
export const stylesheet = (url: string): Markup => html`<link rel="stylesheet" href="${url}">`;

/**
 * GitHub Pages cannot send headers, so the policy is a meta element. The inline style is allowed by its hash.
 * No inline script exists: the JSON blocks are data, which browsers do not execute.
 */
function contentPolicy(inlineCss: string): string {
  return [
    "default-src 'none'",
    "script-src 'self'",
    `style-src 'self' '${hashOf(inlineCss)}'`,
    "img-src 'self'",
    "media-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "require-trusted-types-for 'script'",
    "trusted-types 'none'",
  ].join('; ');
}

function hashOf(text: string): string {
  return `sha256-${createHash('sha256').update(text).digest('base64')}`;
}

function addresses(context: Context, page: PageId): Markup {
  const url = (lang: Context['lang']): string => `${ORIGIN}${context.path(page, lang)}`;
  return html`<link rel="canonical" href="${url(context.lang)}">
  ${LANGS.map((lang) => html`<link rel="alternate" hreflang="${LOCALE[lang]}" href="${url(lang)}">`)}
  <link rel="alternate" hreflang="x-default" href="${url('en')}">
  <meta property="og:url" content="${url(context.lang)}">
  <meta property="og:locale" content="${context.lang === 'en' ? 'en_US' : 'pt_BR'}">
  <meta property="og:locale:alternate" content="${context.lang === 'en' ? 'pt_BR' : 'en_US'}">`;
}

function header(context: Context, page: PageId | null): Markup {
  const { nav } = context.copy;
  const home = context.path('home');
  const other = context.lang === 'en' ? 'pt' : 'en';
  const here = page?.startsWith('case:') ? 'work' : page === 'creative' ? 'lab' : null;
  const items = (['work', 'engineering', 'lab', 'about', 'contact'] as const).map(
    (id) => html`<li><a href="${home}#${id}" data-nav="${id}"${id === here && raw(' aria-current="true"')}>${nav[id]}</a></li>`,
  );
  return html`<header class="top">
    <a class="top-name" href="${home}">${mark}<span>${PERSON.name}</span></a>
    <nav class="top-nav" aria-label="${nav.label}"><ul>${items}</ul></nav>
    <a class="top-resume" href="#resume">${context.copy.titleBlock.open}</a>
    <a class="top-language" href="${context.path(page ?? 'home', other)}" hreflang="${LOCALE[other]}" lang="${LOCALE[other]}" data-language>${nav.otherLanguage}</a>
  </header>`;
}

/** The mark of the site: a horizon, and the line going under it. The same drawing is favicon.svg. */
const mark = html`<svg class="mark" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false"><path class="mark-ground" d="M0 13H32V32H0Z"/><path class="mark-line" d="M0 10H7Q11 10 11 14V20Q11 24 15 24H17Q21 24 21 20V14Q21 10 25 10H32"/></svg>`;

/** Splits "First sentence. Second sentence." for the lines that are drawn above and below the ground. */
export function halves(text: string): readonly [string, string] {
  const cut = text.search(/[.?] /) + 1;
  return cut > 0 ? [text.slice(0, cut), text.slice(cut + 1)] : [text, ''];
}

export const arrow = html`<svg class="arrow-icon" viewBox="0 0 24 16" width="24" height="16" aria-hidden="true" focusable="false"><path d="M0 8H21M14 1L21 8L14 15"/></svg>`;
