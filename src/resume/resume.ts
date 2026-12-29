/**
 * Turns the data and one version into a document: the words, in reading order, and what each of them is.
 * The page that becomes a PDF and the Word file are two drawings of this same document, so they cannot say different things.
 */
import type { CaseStudy, Lang, Localized } from '../contracts.ts';
import { inLang, type Choice, type Contact, type Item, type Job, type Moment, type Project, type ResumeData, type Version } from './schema.ts';

export interface Run {
  readonly text: string;
  readonly url?: string;
  readonly strong?: boolean;
  /** Not confirmed yet: a draft shows it on a yellow ground. */
  readonly pending?: boolean;
}

export type Look = 'text' | 'quiet' | 'point';
export interface Line { readonly look: Look; readonly runs: readonly Run[] }
export interface Entry { readonly name: Run; readonly period: Run; readonly lines: readonly Line[] }
export type SectionId = 'summary' | 'skills' | 'experience' | 'projects' | 'education' | 'languages';
export interface Section { readonly id: SectionId; readonly heading: string; readonly lines: readonly Line[]; readonly entries: readonly Entry[] }

export interface Resume {
  readonly lang: Lang;
  readonly locale: string;
  /** The file name, without its extension. */
  readonly file: string;
  /** Null when it may be as long as it needs. */
  readonly pages: number | null;
  /** What the files say about themselves. */
  readonly about: { readonly title: string; readonly author: string; readonly subject: string };
  readonly name: Run;
  readonly contacts: readonly (readonly Run[])[];
  readonly title: Run;
  readonly sections: readonly Section[];
  /** The facts that nobody confirmed. A resume with any of them is a draft. */
  readonly pending: readonly Item[];
  /** The skills it shows, by id. */
  readonly skills: readonly string[];
}

/** The order of the sections and their names: the ordinary ones, which resume readers know. */
export const HEADINGS: Readonly<Record<SectionId, Localized>> = {
  summary: { en: 'Professional Summary', pt: 'Resumo Profissional' },
  skills: { en: 'Technical Skills', pt: 'Competências Técnicas' },
  experience: { en: 'Professional Experience', pt: 'Experiência Profissional' },
  projects: { en: 'Selected Engineering Projects', pt: 'Projetos de Engenharia Selecionados' },
  education: { en: 'Education', pt: 'Formação Acadêmica' },
  languages: { en: 'Languages', pt: 'Idiomas' },
};

export const WORDS: Localized<{ readonly resume: string; readonly present: string; readonly study: string; readonly source: string; readonly page: string; readonly draft: string }> = {
  en: { resume: 'Resume', present: 'Present', study: 'Case study', source: 'Source code', page: 'page', draft: 'DRAFT, not to be sent' },
  pt: { resume: 'Currículo', present: 'Atual', study: 'Estudo de caso', source: 'Código-fonte', page: 'página', draft: 'RASCUNHO, não enviar' },
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The forms that people and resume readers expect: "Sep 2026" in English, "09/2026" in Portuguese. A year alone stays alone. */
export function momentIn(lang: Lang, moment: Moment | 'present'): string {
  if (moment === 'present') return WORDS[lang].present;
  const [year = '', month] = moment.split('-');
  if (!month) return year;
  return lang === 'en' ? `${MONTHS[Number(month) - 1]} ${year}` : `${month}/${year}`;
}

/** Contacts on each line. */
const PER_LINE = 2;

export type CaseUrl = (study: CaseStudy['key'], lang: Lang) => string;

/** Null when the version does not exist in that language. */
export function buildResume(data: ResumeData, version: Version, lang: Lang, caseUrl: CaseUrl): Resume | null {
  const file = version.files[lang];
  if (!file) return null;
  const words = WORDS[lang];
  const { profile } = data;
  const pending = new Map<string, Item>();
  const shown: string[] = [];

  /** Every fact goes through here on its way to the page, which is how the pending ones are known. */
  const say = (item: Item, more: Omit<Run, 'text'> = {}, text = item.text[lang]): Run => {
    if (item.status === 'pending') pending.set(item.id, item);
    return { text, ...more, ...(item.status === 'pending' && { pending: true }) };
  };
  const line = (look: Look, ...runs: readonly Run[]): Line => ({ look, runs });
  const link = (item: Item): Omit<Run, 'text'> => (item.url ? { url: inLang(item.url, lang) } : {});
  const period = (entry: Job | Project): Run => say(entry, {}, [entry.from, ...(entry.to ? [entry.to] : [])].map((moment) => momentIn(lang, moment)).join(' – '));

  const contact = (item: Contact): readonly Run[] => [...(item.label ? [{ text: `${item.label[lang]}: ` }] : []), say(item, link(item))];
  const contacts = profile.contacts.reduce<Run[][]>((lines, item, index) => {
    if (index % PER_LINE === 0) lines.push([...contact(item)]);
    else lines.at(-1)?.push({ text: ' | ' }, ...contact(item));
    return lines;
  }, []);

  const groups = version.skills === 'all' ? data.skills.areas.map((area) => ({ area: area.id, items: data.skills.skills.filter((skill) => skill.area === area.id).map((skill) => skill.id) })) : version.skills;
  const skills = groups.map(({ area, items }) => line('point', { ...say(find(data.skills.areas, area)), text: `${find(data.skills.areas, area).text[lang]}:`, strong: true }, ...items.flatMap((id, index) => {
    const skill = find(data.skills.skills, id);
    shown.push(id);
    return [{ text: index === 0 ? ' ' : ', ' }, say(skill, {}, skill.note ? `${skill.text[lang]} (${skill.note[lang]})` : skill.text[lang])];
  })));

  const jobs = pick(data.experience, version.experience).map((job): Entry => ({
    name: say(job), period: period(job), lines: [line('text', say(job, { strong: true }, job.organisation[lang])), ...pick(job.points, version.jobPoints?.[job.id] ?? 'all').map((point) => line('point', say(point)))],
  }));

  const chosen = version.projects === 'all' ? data.projects.map(({ id, points }) => ({ id, points: points.map((point) => point.id) })) : version.projects;
  const projects = chosen.map(({ id, points }): Entry => {
    const project = find(data.projects, id);
    const about = [say(project, {}, project.stack.map((skill) => find(data.skills.skills, skill).text[lang]).join(', ')), { text: ' | ' }, say(project, {}, project.stage[lang])];
    if (project.study) about.push({ text: ' | ' }, { text: words.study, url: caseUrl(project.study, lang) });
    if (project.url) about.push({ text: ` | ${words.source}: ` }, { text: bare(inLang(project.url, lang)), ...link(project) });
    return {
      name: say(project), period: period(project),
      lines: [line('quiet', ...about), ...points.map((point) => line('point', say(find(project.points, point))))],
    };
  });

  const courses = pick(data.education, version.education).map((course): Entry => ({ name: say(course), period: say(course, {}, String(course.year)), lines: [line('text', say(course, {}, course.school[lang]))] }));
  const spoken = pick(data.languages, version.languages).flatMap((language, index) => [...(index ? [{ text: '; ' }] : []), say(language, {}, `${language.text[lang]}: ${language.level[lang]}`)]);

  const content: Readonly<Record<SectionId, Omit<Section, 'id' | 'heading'>>> = {
    summary: { lines: version.summary.map((id) => line('text', say(find(profile.summaries, id)))), entries: [] },
    skills: { lines: skills, entries: [] },
    experience: { lines: [], entries: jobs },
    projects: { lines: [line('text', say(find(profile.notes, version.projectsNote)))], entries: projects },
    education: { lines: [], entries: courses },
    languages: { lines: spoken.length ? [line('text', ...spoken)] : [], entries: [] },
  };
  const name = say(profile.name);
  const title = say(find(profile.titles, version.title));
  // "Software Engineer" is enough for the window of a reader; the rest of the title is on the page.
  const [role = title.text] = title.text.split(' | ');
  return {
    lang, locale: data.config.locale[lang], file, pages: version.pages, name, contacts, title,
    about: { title: `${name.text} — ${role} — ${words.resume}`, author: name.text, subject: `${words.resume}: ${name.text}, ${role}` },
    sections: (Object.keys(HEADINGS) as SectionId[]).map((id) => ({ id, heading: HEADINGS[id][lang], ...content[id] })),
    pending: [...pending.values()], skills: shown,
  };
}

/** The document as text, one line for each paragraph, in reading order: what a program that extracts the text has to find. */
export function textOf({ name, contacts, title, sections }: Resume): readonly string[] {
  const join = (runs: readonly Run[]): string => runs.map(({ text }) => text).join('');
  return [
    name.text, ...contacts.map(join), title.text,
    ...sections.flatMap(({ heading, lines, entries }) => [heading, ...lines.map(({ runs }) => join(runs)), ...entries.flatMap((entry) => [`${entry.name.text} ${entry.period.text}`, ...entry.lines.map(({ runs }) => join(runs))])]),
  ];
}

/** Every address the document opens, in reading order and without repetition. */
export function linksOf({ contacts, sections }: Resume): readonly string[] {
  const runs = [...contacts.flat(), ...sections.flatMap(({ lines, entries }) => [...lines, ...entries.flatMap((entry) => entry.lines)]).flatMap((line) => line.runs)];
  return [...new Set(runs.flatMap(({ url }) => (url ? [url] : [])))];
}

export function find<T extends Item>(items: readonly T[], id: string): T {
  const found = items.find((item) => item.id === id);
  if (!found) throw new Error(`"${id}" is not in the data of the resumes`);
  return found;
}

const pick = <T extends Item>(items: readonly T[], choice: Choice): readonly T[] => (choice === 'all' ? items : choice.map((id) => find(items, id)));

/** An address without the parts nobody reads aloud. */
const bare = (url: string): string => url.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '');
