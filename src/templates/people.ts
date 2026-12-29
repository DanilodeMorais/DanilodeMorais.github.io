import type { CaseStudy } from '../contracts.ts';
import { LANGS, LOCALE, ORIGIN, PERSON, type Context } from './site.ts';

/** Structured data for search engines. Only what the page itself says. */
export const personData = (context: Context): object => ({
  '@type': 'Person',
  '@id': `${ORIGIN}/#person`,
  name: PERSON.name,
  jobTitle: context.copy.hero.role,
  description: context.copy.hero.descriptor,
  url: `${ORIGIN}/`,
  image: `${ORIGIN}${context.assets.image('danilo.webp')}`,
  email: `mailto:${PERSON.email}`,
  address: { '@type': 'PostalAddress', addressRegion: 'Pará', addressCountry: 'BR' },
  alumniOf: { '@type': 'CollegeOrUniversity', name: 'UniFatecie' },
  knowsAbout: ['TypeScript', 'Node.js', 'PostgreSQL', 'PostGIS', 'React', 'Flutter', 'WebGL', 'Back-end development', 'Offline-first applications'],
  knowsLanguage: ['pt-BR', 'en', 'es'],
  sameAs: [PERSON.github, PERSON.linkedin],
  subjectOf: LANGS.map((lang) => ({
    '@type': 'DigitalDocument', name: context.copy.titleBlock.resume[lang], url: `${ORIGIN}${context.assets.resumes[lang].url}`, encodingFormat: 'application/pdf', inLanguage: LOCALE[lang],
  })),
});

/** The page about the person: this is what tells a search engine whose page it is. */
export const profileData = (context: Context): object => ({
  '@type': 'ProfilePage', '@id': `${ORIGIN}${context.path('home')}`, url: `${ORIGIN}${context.path('home')}`, name: PERSON.name, inLanguage: LOCALE[context.lang], mainEntity: personData(context),
});

/** The way from the home page to this one. The second step is a section of the home page. */
export const trail = (context: Context, section: { name: string; id: string }, page: { name: string; url: string }): object => ({
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: PERSON.name, item: `${ORIGIN}${context.path('home')}` },
    { '@type': 'ListItem', position: 2, name: section.name, item: `${ORIGIN}${context.path('home')}#${section.id}` },
    { '@type': 'ListItem', position: 3, name: page.name, item: page.url },
  ],
});

const authorData = { '@type': 'Person', '@id': `${ORIGIN}/#person`, name: PERSON.name, url: `${ORIGIN}/` };

/** A case study: the picture is the first real screen, which is what the article is about. */
export const articleData = (context: Context, study: CaseStudy, url: string): object => ({
  '@type': 'TechArticle',
  headline: study.title,
  description: study.summary,
  url,
  keywords: [...study.stack, ...study.concepts].join(', '),
  image: study.evidence.map(({ image }) => `${ORIGIN}${context.assets.image(image)}`),
  ...languageData(context),
});

export const languageData = (context: Context): object => ({ inLanguage: LOCALE[context.lang], author: authorData });
