/**
 * Reads a job description and arranges what is already true so that it is easy to find. It can choose and order facts of the data.
 * It has no way to write one: what comes out is a Version, a list of ids. What the job asks for and the data does not have is a gap.
 */
import type { Resume } from '../../../src/resume/resume.ts';
import { itemsOf, type Item, type Project, type ResumeData, type Skill, type Version } from '../../../src/resume/schema.ts';

export interface Found { readonly name: string; readonly line: string }
export interface Reading {
  /** Skills of the data that the job names, in the order it names them. */
  readonly matched: readonly (Found & { readonly skill: Skill })[];
  /** Things the job names and the data does not have. */
  readonly gaps: readonly Found[];
  /** Years, studies, languages, place and papers: only the person can answer these. */
  readonly personal: readonly string[];
  /** Points of the job in which no term was recognised. */
  readonly unread: readonly string[];
}

/** Terms that jobs ask for and that are not skills of the data: name and other names. */
export type OtherTerms = Readonly<Record<string, readonly string[]>>;

const PERSONAL = /\b(years?|anos?)\b.*\b(experience|experiência)\b|\b(experience|experiência)\b.*\b(years?|anos?)\b|\b(degree|bachelor|master'?s|graduação|ensino superior|diploma)\b|\b(english|inglês|spanish|espanhol|portuguese|português|fluent|fluente|fluência|native speaker)\b|\b(visa|work permit|citizen\w*|relocat\w+|on-?site|hybrid|presencial|híbrido|remote|remoto|time ?zone|fuso|clearance)\b/iu;
const POINT = /^\s*(?:[-*•·–]|\d+[.)])\s+/;

/**
 * "Go", "REST" and "SQL" are also ordinary words or parts of them, so a term of up to four letters has to be written exactly
 * like that. A longer one may come in any case.
 */
export function mentions(line: string, term: string): readonly [start: number, end: number] | null {
  const pattern = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[\\s-]+');
  const found = new RegExp(`(?<![\\p{L}\\p{N}_.])${pattern}(?![\\p{L}\\p{N}_+#]|\\.\\p{L})`, term.length > 4 ? 'iu' : 'u').exec(line);
  return found ? [found.index, found.index + found[0].length] : null;
}

export function readJob(text: string, data: ResumeData, others: OtherTerms): Reading {
  const terms = [
    ...data.skills.skills.flatMap((skill) => [skill.text.en, skill.text.pt, ...skill.synonyms].map((term) => ({ term, name: skill.text.en, skill }))),
    ...Object.entries(others).flatMap(([name, synonyms]) => [name, ...synonyms].map((term) => ({ term, name, skill: null }))),
    // The longest first, so that "React Native" is not read as "React".
  ].sort((a, b) => b.term.length - a.term.length);
  const matched = new Map<string, Found & { readonly skill: Skill }>();
  const gaps = new Map<string, Found>();
  const [personal, unread]: [string[], string[]] = [[], []];

  for (const original of text.split(/\r?\n/)) {
    const line = original.replace(POINT, '').trim();
    if (!line) continue;
    let left = line;
    const here: { at: number; name: string; skill: Skill | null }[] = [];
    for (const { term, name, skill } of terms) {
      for (let place = mentions(left, term); place; place = mentions(left, term)) {
        here.push({ at: place[0], name, skill });
        left = left.slice(0, place[0]) + '\u0000'.repeat(place[1] - place[0]) + left.slice(place[1]);
      }
    }
    for (const { name, skill } of here.sort((a, b) => a.at - b.at)) {
      if (skill && !matched.has(skill.id)) matched.set(skill.id, { name, line, skill });
      if (!skill && !gaps.has(name)) gaps.set(name, { name, line });
    }
    if (PERSONAL.test(line)) personal.push(line);
    else if (POINT.test(original) && here.length === 0) unread.push(line);
  }
  return { matched: [...matched.values()], gaps: [...gaps.values()], personal, unread };
}

/** The data without the facts that wait for an answer, for whoever is not making a draft. */
export function confirmedOnly(data: ResumeData): ResumeData {
  const sure = <T extends Item>(items: readonly T[]): readonly T[] => items.filter(({ status }) => status === 'confirmed');
  const points = <T extends Item & { readonly points: readonly Item[] }>(items: readonly T[]): readonly T[] => sure(items).map((item) => ({ ...item, points: sure(item.points) }));
  const { profile, skills } = data;
  return {
    ...data, experience: points(data.experience), projects: points(data.projects), education: sure(data.education), languages: sure(data.languages),
    skills: { areas: sure(skills.areas), skills: sure(skills.skills) },
    profile: { ...profile, contacts: sure(profile.contacts), titles: sure(profile.titles), summaries: sure(profile.summaries), notes: sure(profile.notes) },
  };
}

/** The version whose subject the job talks about most. The general one wins a tie. */
export function closestVersion(data: ResumeData, { matched }: Reading): string {
  const score = (name: string): number => matched.filter(({ skill }) => skill.tags.includes(name)).length;
  const special = Object.keys(data.config.versions).filter((name) => name !== 'main' && name !== 'master').sort((a, b) => score(b) - score(a));
  const [first = 'main', second = 'main'] = special;
  return score(first) > score(second) ? first : 'main';
}

/** How much goes in, from the most to the least: projects, and points of each. The first that fits the pages is used. */
export const SIZES = [[5, 4], [5, 3], [4, 4], [4, 3], [3, 4], [3, 3], [3, 2]] as const;

/** The base version with the same facts to choose from, ordered by what the job asks for. */
export function arrange(data: ResumeData, base: Version, { matched }: Reading, [projects, points]: readonly [number, number]): Version {
  const wanted = new Set(matched.map(({ skill }) => skill.id));
  const hits = (ids: readonly string[]): number => new Set(ids.filter((id) => wanted.has(id))).size;
  const first = <T>(items: readonly T[], score: (item: T) => number): readonly T[] => items.toSorted((a, b) => score(b) - score(a));
  const exists = (items: readonly Item[], ids: readonly string[]): readonly string[] => ids.filter((id) => items.some((item) => item.id === id));
  const areas = base.skills === 'all' ? data.skills.areas.map(({ id }) => ({ area: id, items: data.skills.skills.filter(({ area }) => area === id).map((skill) => skill.id) })) : base.skills;
  // A skill the job asks for goes in even when the base version leaves it out. It is in the data, so it is true.
  const skills = areas.map(({ area, items }) => ({ area, items: first([...new Set([...exists(data.skills.skills, items), ...matched.filter(({ skill }) => skill.area === area).map(({ skill }) => skill.id)])], (id) => hits([id])) }));
  const demonstrates = (project: Project): number => hits([...project.stack, ...project.points.flatMap(({ tags }) => tags)]);
  // Where the job does not decide, the order of the base version does.
  const favourites = base.projects === 'all' ? [] : base.projects.map(({ id }) => id);
  const place = ({ id }: Item): number => (favourites.includes(id) ? favourites.indexOf(id) : favourites.length);
  const chosen = first(data.projects.filter((project) => project.points.length > 1).toSorted((a, b) => place(a) - place(b)), demonstrates).slice(0, projects);
  return {
    ...base,
    skills: first(skills.filter(({ items }) => items.length), ({ items }) => hits(items)),
    projects: chosen.map((project) => ({ id: project.id, points: first(project.points, ({ tags }) => hits(tags)).slice(0, points).map(({ id }) => id) })),
    experience: data.experience.map(({ id }) => id),
    education: base.education === 'all' ? 'all' : exists(data.education, base.education),
    languages: base.languages === 'all' ? 'all' : exists(data.languages, base.languages),
  };
}

/** What a person has to read before sending anything. */
export function report(reading: Reading, version: Version, resume: Resume, data: ResumeData, base: string): string {
  const { matched, gaps, personal, unread } = reading;
  // Only what is on the page counts as shown: a point that did not fit demonstrates nothing.
  const shown = new Set([...(version.projects === 'all' ? [] : version.projects.flatMap(({ id, points }) => [id, ...points])), ...data.experience.flatMap(({ id, points }) => [id, ...(version.jobPoints?.[id] ?? points.map((point) => point.id))])]);
  const where = (skill: Skill): string => {
    const places = [...data.projects, ...data.experience].filter((entry) => shown.has(entry.id) && (('stack' in entry && entry.stack.includes(skill.id)) || entry.points.some(({ id, tags }) => shown.has(id) && tags.includes(skill.id))));
    return places.length ? `list of skills; ${places.map(({ text }) => text[resume.lang]).join('; ')}` : 'only in the list of skills: be ready to say where you used it';
  };
  const list = (title: string, lines: readonly string[], none: string): string => `${title}\n${(lines.length ? lines : [none]).map((line) => `  ${line}`).join('\n')}`;
  const waiting = itemsOf(data).filter(({ status }) => status === 'pending');
  return [
    `Resume for this job, from the version "${base}"\n${resume.title.text}`,
    list(`Asked for and shown (${matched.length})`, matched.map(({ name, skill, line }) => `${name}: ${where(skill)}\n      the job says: "${line}"`), 'nothing'),
    list(`Asked for and not in your data (${gaps.length}). They were not added. If one is true, it needs evidence and a place in src/resume/data first`, gaps.map(({ name, line }) => `${name}\n      the job says: "${line}"`), 'nothing that this tool knows by name'),
    list('Only you can answer', personal, 'nothing found'),
    list('Lines where this tool recognised nothing. It can also miss a name on a line where it recognised another one, so compare with the whole job', unread, 'none'),
    ...(resume.pending.length ? [list('DRAFT: it shows facts that you have not confirmed', resume.pending.map(({ id, question = '' }) => `${id}: ${question}`), '')] : waiting.length ? [list('Left out, because you have not confirmed them', waiting.map(({ id }) => id), '')] : []),
    'How this was made: the words of the job were compared with a fixed list of names and synonyms. It is a simulation by this tool.\nIt is not a score from any recruitment system, and it does not say how a company will rate the resume.',
  ].join('\n\n') + '\n';
}

/** Sections that have to have something in them before a resume can be sent. */
export const emptySections = ({ sections }: Resume): readonly string[] => sections.filter(({ lines, entries }) => lines.length + entries.length === 0).map(({ heading }) => heading);

