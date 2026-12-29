import type { Content } from '../../src/templates/site.ts';

/** Fields that are the same in every language: names of technologies, not words. */
const NEUTRAL = new Set(['stack', 'key', 'id', 'kind']);

/** Compares the two languages value by value. Returns what is missing, empty or was left untranslated. */
export function checkContent({ site, cases, others }: Content): readonly string[] {
  return [
    ...compare(site.en, site.pt, 'site'),
    ...compare(cases.en, cases.pt, 'cases'),
    ...compare(others.en, others.pt, 'others'),
    ...cases.en.flatMap((study, index) => (cases.pt[index]?.key === study.key ? [] : [`cases: "${study.key}" is not at the same position in Portuguese`])),
  ];
}

function compare(en: unknown, pt: unknown, path: string): readonly string[] {
  if (typeof en !== typeof pt || Array.isArray(en) !== Array.isArray(pt)) return [`${path}: exists in only one language`];
  if (typeof en === 'string' && typeof pt === 'string') {
    if (!en.trim() || !pt.trim()) return [`${path}: empty`];
    // Short strings can be equal by chance ("Status", "PostgreSQL"). A whole sentence cannot.
    return en === pt && en.split(/\s+/).length > 5 ? [`${path}: not translated ("${en.slice(0, 40)}…")`] : [];
  }
  if (Array.isArray(en) && Array.isArray(pt)) {
    const same = en.length === pt.length ? [] : [`${path}: ${en.length} items in English, ${pt.length} in Portuguese`];
    return [...same, ...en.flatMap((item, index) => (index < pt.length ? compare(item, pt[index], `${path}[${index}]`) : []))];
  }
  if (typeof en === 'object' && en !== null && pt !== null) {
    const [a, b] = [en as Record<string, unknown>, pt as Record<string, unknown>];
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((key) => !NEUTRAL.has(key)).flatMap((key) => compare(a[key], b[key], `${path}.${key}`));
  }
  return [];
}
