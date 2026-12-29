import { allPages, LANGS, LOCALE, ORIGIN, pathOf, type Content } from '../../src/templates/site.ts';

/** Every page, with its translations: search engines show each reader the right language. */
export function sitemap(content: Content): string {
  const urls = allPages(content).flatMap((page) => {
    const alternates = [...LANGS.map((lang) => [LOCALE[lang], pathOf(page, lang, content)] as const), ['x-default', pathOf(page, 'en', content)] as const]
      .map(([locale, path]) => `    <xhtml:link rel="alternate" hreflang="${locale}" href="${ORIGIN}${path}"/>`).join('\n');
    return LANGS.map((lang) => `  <url>\n    <loc>${ORIGIN}${pathOf(page, lang, content)}</loc>\n${alternates}\n  </url>`);
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`;
}

export const robots = `User-agent: *\nAllow: /\nSitemap: ${ORIGIN}/sitemap.xml\n`;

/** The first version of the site had its English page at /en/. Links to it still work. */
export const redirectToHome = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Danilo de Morais</title>
<meta http-equiv="refresh" content="0; url=/">
<meta name="robots" content="noindex">
<link rel="canonical" href="${ORIGIN}/">
</head>
<body><p><a href="/">Danilo de Morais, Software Engineer</a></p></body>
</html>
`;
