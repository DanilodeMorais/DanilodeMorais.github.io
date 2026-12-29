import { LOCALE, ORIGIN, PERSON, type Context } from './site.ts';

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
  knowsLanguage: ['pt-BR', 'en', 'es'],
  sameAs: [PERSON.github, PERSON.linkedin],
});

const authorData = { '@type': 'Person', '@id': `${ORIGIN}/#person`, name: PERSON.name, url: `${ORIGIN}/` };

export const languageData = (context: Context): object => ({ inLanguage: LOCALE[context.lang], author: authorData });
