import type { CaseStudy, Lang, Localized, OtherSystem, SiteCopy } from '../contracts.ts';

/** Everything the content folder provides. */
export interface Content {
  readonly site: Localized<SiteCopy>;
  readonly cases: Localized<readonly CaseStudy[]>;
  readonly others: Localized<readonly OtherSystem[]>;
}

export const ORIGIN = 'https://danilodemorais.github.io';
export const LANGS: readonly Lang[] = ['en', 'pt'];
/** Values for <html lang>, hreflang and Open Graph. */
export const LOCALE: Localized = { en: 'en', pt: 'pt-BR' };

export const PERSON = {
  name: 'Danilo de Morais',
  email: 'danilo.m.gustavo@gmail.com',
  phone: '+55 94 99220-4653',
  whatsapp: 'https://wa.me/5594992204653',
  github: 'https://github.com/DanilodeMorais',
  linkedin: 'https://www.linkedin.com/in/danilo-de-morais-gustavo/',
} as const;

/** Where the code of this site can be read. */
export const SOURCE = `${PERSON.github}/danilodemorais.github.io`;

/** A picture of the creative page. Those files keep their names: its code asks for them while it runs. */
export const creativeMedia = (name: string): string => `/assets/creative/${name}.webp`;

export type PageId = 'home' | 'creative' | `case:${CaseStudy['key']}`;

/** The page map. A page has the same id in every language, which is what links the translations. */
export function pathOf(page: PageId, lang: Lang, content: Content): string {
  const root = lang === 'en' ? '/' : '/pt/';
  if (page === 'home') return root;
  if (page === 'creative') return `${root}${lang === 'en' ? 'lab' : 'laboratorio'}/${content.site[lang].creative.slug}/`;
  const key = page.slice('case:'.length);
  const study = content.cases[lang].find((candidate) => candidate.key === key);
  if (!study) throw new Error(`No case study "${key}" in "${lang}"`);
  return `${root}${lang === 'en' ? 'work' : 'projetos'}/${study.slug}/`;
}

export const allPages = (content: Content): readonly PageId[] => ['home', ...content.cases.en.map((study): PageId => `case:${study.key}`), 'creative'];

/** A file to take away. The link says how heavy it is before anybody presses it. */
export interface Download {
  readonly url: string;
  readonly kilobytes: number;
}

/** What the build knows and the templates need: final URLs of everything with a hashed name. */
export interface Assets {
  /** URL of a file in src/assets/img. Throws when it does not exist. */
  image(name: string): string;
  readonly fonts: readonly string[];
  readonly resumes: Localized<Download>;
  readonly shell: string;
  readonly criticalCss: string;
  readonly styles: { readonly home: string; readonly case: string; readonly creative: string; readonly lost: string };
}

/** Handed to every template. */
export interface Context extends Content {
  readonly lang: Lang;
  readonly copy: SiteCopy;
  readonly assets: Assets;
  path(page: PageId, lang?: Lang): string;
}

export function createContext(content: Content, lang: Lang, assets: Assets): Context {
  return { ...content, lang, copy: content.site[lang], assets, path: (page, other = lang) => pathOf(page, other, content) };
}
