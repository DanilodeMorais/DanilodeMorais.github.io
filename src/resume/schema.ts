/** What the files in data/ hold, and the check that they hold it. A mistake stops the resumes with the place and the reason. */
import type { CaseStudy, Lang, Localized } from '../contracts.ts';
import education from './data/education.json' with { type: 'json' };
import experience from './data/experience.json' with { type: 'json' };
import languages from './data/languages.json' with { type: 'json' };
import profile from './data/profile.json' with { type: 'json' };
import projects from './data/projects.json' with { type: 'json' };
import config from './data/resume-config.json' with { type: 'json' };
import skills from './data/skills.json' with { type: 'json' };

/**
 * One fact. What proves it is private and lives outside this repository, in a map from id to evidence.
 * A fact is pending until its person confirms it: it can be printed in a draft and never in a release.
 */
export interface Item {
  readonly id: string;
  readonly status: 'confirmed' | 'pending';
  /** What has to be answered before a pending fact can be confirmed. */
  readonly question?: string;
  readonly text: Localized;
  /** Ids of the skills that this fact demonstrates, or of the versions it suits. */
  readonly tags: readonly string[];
  readonly url?: string | Localized;
}

export interface Contact extends Item { readonly label?: Localized }

/** A year, or a year and a month as in 2026-09. */
export type Moment = string;

export interface Job extends Item {
  readonly organisation: Localized;
  readonly from: Moment;
  readonly to: Moment | 'present';
  readonly points: readonly Item[];
}

export interface Project extends Item {
  readonly from: Moment;
  /** Left out when the work started and ended in the same month. A system in use has no end yet: "present". */
  readonly to?: Moment | 'present';
  /** Ids of skills, in the order they are written. */
  readonly stack: readonly string[];
  /** How far it got. */
  readonly stage: Localized;
  /** The case study of this system, when the site has one. */
  readonly study?: CaseStudy['key'];
  readonly points: readonly Item[];
}

export interface Skill extends Item {
  readonly area: string;
  /** Written after the name in the list of skills. */
  readonly note?: Localized;
  /** Other names that a job description may use for exactly this. */
  readonly synonyms: readonly string[];
}

export interface Course extends Item { readonly school: Localized; readonly year: number }
export interface Language extends Item { readonly level: Localized }

/** Everything, or the ids that go in and their order. */
export type Choice = 'all' | readonly string[];

/** One resume: which facts it shows and in which order. It holds no fact of its own. */
export interface Version {
  /** File names without extension, for the languages it exists in. */
  readonly files: Partial<Localized>;
  /** Never published: it is made for its person and does not enter the repository or the site. */
  readonly private?: true;
  /** How many pages it may take, or null for no limit. */
  readonly pages: number | null;
  readonly title: string;
  readonly summary: readonly string[];
  readonly skills: 'all' | readonly { readonly area: string; readonly items: readonly string[] }[];
  readonly experience: Choice;
  /** The points of a job that go in and their order, by the id of the job. A job that is not here shows all of its points. */
  readonly jobPoints?: Readonly<Record<string, readonly string[]>>;
  readonly projectsNote: string;
  readonly projects: 'all' | readonly { readonly id: string; readonly points: readonly string[] }[];
  readonly education: Choice;
  readonly languages: Choice;
}

export interface ResumeData {
  readonly profile: {
    readonly name: Item;
    readonly contacts: readonly Contact[];
    readonly titles: readonly Item[];
    readonly summaries: readonly Item[];
    readonly notes: readonly Item[];
  };
  readonly experience: readonly Job[];
  readonly projects: readonly Project[];
  readonly skills: { readonly areas: readonly Item[]; readonly skills: readonly Skill[] };
  readonly education: readonly Course[];
  readonly languages: readonly Language[];
  readonly config: {
    /** The language each document declares: Word and screen readers choose their dictionary and their voice by it. */
    readonly locale: Localized;
    /** Addresses that were public once, and the file each of them opens now. */
    readonly formerFiles: Readonly<Record<string, string>>;
    readonly versions: Readonly<Record<string, Version>>;
  };
}

/** Every fact of the data, wherever it is. */
export const itemsOf = ({ profile: { name, contacts, titles, summaries, notes }, experience: jobs, projects: systems, skills: known, education: courses, languages: spoken }: ResumeData): readonly Item[] => [
  name, ...contacts, ...titles, ...summaries, ...notes, ...known.areas, ...known.skills, ...[...jobs, ...systems].flatMap((entry) => [entry, ...entry.points]), ...courses, ...spoken,
];

/** Answers with a problem, or with nothing. */
type Rule = (value: unknown, path: string) => readonly string[];

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> => typeof value === 'object' && value !== null && !Array.isArray(value);
const words: Rule = (value, path) => (typeof value === 'string' && value !== '' && value === value.trim() && !/\s{2}|\n/.test(value) ? [] : [`${path}: should be a text without spare spaces`]);
const matching = (pattern: RegExp, what: string): Rule => (value, path) => (typeof value === 'string' && pattern.test(value) ? [] : [`${path}: should be ${what}`]);
const whole: Rule = (value, path) => (Number.isInteger(value) ? [] : [`${path}: should be a whole number`]);
const either = (...rules: readonly Rule[]): Rule => (value, path) => (rules.some((rule) => rule(value, path).length === 0) ? [] : rules.at(-1)?.(value, path) ?? []);
const list = (rule: Rule): Rule => (value, path) => (Array.isArray(value) ? value.flatMap((item, index) => rule(item, `${path}[${isRecord(item) && typeof item['id'] === 'string' ? item['id'] : index}]`)) : [`${path}: should be a list`]);
const mapOf = (rule: Rule): Rule => (value, path) => (isRecord(value) ? Object.entries(value).flatMap(([key, item]) => rule(item, `${path}.${key}`)) : [`${path}: should be an object`]);
/** A key that ends in "?" may be missing. A key nobody expects is a mistake too: most of the time it is a typing error. */
const record = (rules: Readonly<Record<string, Rule>>): Rule => (value, path) => {
  if (!isRecord(value)) return [`${path}: should be an object`];
  const known = new Map(Object.entries(rules).map(([key, rule]) => [key.replace('?', ''), { rule, optional: key.endsWith('?') }]));
  return [
    ...[...known].flatMap(([key, { rule, optional }]) => (value[key] === undefined ? (optional ? [] : [`${path}.${key}: is missing`]) : rule(value[key], `${path}.${key}`))),
    ...Object.keys(value).filter((key) => !known.has(key)).map((key) => `${path}.${key}: is not expected here`),
  ];
};

const id = matching(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'an id in lower case');
const moment = matching(/^\d{4}(-(0[1-9]|1[0-2]))?$/, 'a year, or a year and a month as in 2026-09');
const end = either(matching(/^present$/, '"present"'), moment);
const both = record({ en: words, pt: words });
const all = matching(/^all$/, '"all" or a list of ids');
const address = matching(/^(https:\/\/|mailto:|tel:\+)\S+$/, 'an address that starts with https, mailto or tel');
const ITEM = { id, status: matching(/^(confirmed|pending)$/, '"confirmed" or "pending"'), 'question?': words, text: both, tags: list(id), 'url?': either(record({ en: address, pt: address }), address) };
const item = record(ITEM);
const VERSION = record({
  files: record({ 'en?': matching(/^[A-Za-z_]+$/, 'a file name without accents, spaces or extension'), 'pt?': matching(/^[A-Za-z_]+$/, 'a file name without accents, spaces or extension') }),
  'private?': (value, path) => (value === true ? [] : [`${path}: should be true, or left out`]),
  pages: (value, path) => (value === null ? [] : whole(value, path)), title: id, summary: list(id), skills: either(all, list(record({ area: id, items: list(id) }))), experience: either(all, list(id)), 'jobPoints?': mapOf(list(id)),
  projectsNote: id, projects: either(all, list(record({ id, points: list(id) }))), education: either(all, list(id)), languages: either(all, list(id)),
});
const SHAPE = record({
  profile: record({ name: item, contacts: list(record({ ...ITEM, 'label?': both })), titles: list(item), summaries: list(item), notes: list(item) }),
  experience: list(record({ ...ITEM, organisation: both, from: moment, to: end, points: list(item) })),
  projects: list(record({ ...ITEM, from: moment, 'to?': end, stack: list(id), stage: both, 'study?': id, points: list(item) })),
  skills: record({ areas: list(item), skills: list(record({ ...ITEM, area: id, 'note?': both, synonyms: list(words) })) }),
  education: list(record({ ...ITEM, school: both, year: whole })),
  languages: list(record({ ...ITEM, level: both })),
  config: record({ locale: both, formerFiles: mapOf(words), versions: mapOf(VERSION) }),
});

/** 1,092 and 1.092 are the same figure. */
const figures = (text: string): string => (text.replace(/(?<=\d)[.,](?=\d{3})/g, '').match(/\d+/g) ?? []).sort().join(' ');

/** Everything wrong with the data: its shape first, and then what only makes sense once the shape is right. */
export function checkData(data: unknown): readonly string[] {
  const wrong = SHAPE(data, 'data');
  return wrong.length ? wrong : checkMeaning(data as ResumeData);
}

function checkMeaning(data: ResumeData): readonly string[] {
  const { config: { versions, formerFiles }, profile: { titles, summaries, notes }, projects: systems, skills: known } = data;
  const items = itemsOf(data);
  const ids = (list: readonly Item[]): ReadonlySet<string> => new Set(list.map((entry) => entry.id));
  const [skillIds, versionIds] = [ids(known.skills), Object.keys(versions)];
  const unknown = (used: readonly string[], among: ReadonlySet<string>, path: string): readonly string[] => [
    ...used.filter((name) => !among.has(name)).map((name) => `${path}: "${name}" does not exist`),
    ...used.filter((name, index) => used.indexOf(name) !== index).map((name) => `${path}: "${name}" is there twice`),
  ];
  const chosen = (choice: Choice, among: readonly Item[], path: string): readonly string[] => (choice === 'all' ? [] : unknown(choice, ids(among), path));
  const files = Object.values(versions).flatMap((version) => Object.values(version.files));
  return [
    ...unknown(items.map((entry) => entry.id), ids(items), 'data'),
    ...items.flatMap((entry) => [
      ...(entry.status === 'pending' && !entry.question ? [`${entry.id}: is pending and does not say what has to be answered`] : []),
      ...(entry.status === 'confirmed' && entry.question ? [`${entry.id}: is confirmed and still has a question`] : []),
      ...(figures(entry.text.en) === figures(entry.text.pt) ? [] : [`${entry.id}: the figures are not the same in both languages`]),
      ...unknown(entry.tags, new Set([...skillIds, ...versionIds]), `${entry.id}.tags`),
    ]),
    ...known.skills.flatMap((skill) => unknown([skill.area], ids(known.areas), `${skill.id}.area`)),
    ...systems.flatMap((project) => unknown(project.stack, skillIds, `${project.id}.stack`)),
    ...unknown(files, new Set(files), 'versions.files'),
    ...unknown(Object.values(formerFiles), new Set(files.map((file) => `${file}.pdf`)), 'formerFiles'),
    ...Object.entries(versions).flatMap(([name, version]) => [
      ...unknown([version.title], ids(titles), `${name}.title`),
      ...unknown(version.summary, ids(summaries), `${name}.summary`),
      ...unknown([version.projectsNote], ids(notes), `${name}.projectsNote`),
      ...(version.skills === 'all' ? [] : [
        ...unknown(version.skills.map(({ area }) => area), ids(known.areas), `${name}.skills`),
        ...version.skills.flatMap(({ area, items: list }) => unknown(list, ids(known.skills.filter((skill) => skill.area === area)), `${name}.skills.${area}`)),
      ]),
      ...(version.projects === 'all' ? [] : [
        ...unknown(version.projects.map((project) => project.id), ids(systems), `${name}.projects`),
        ...version.projects.flatMap(({ id: project, points }) => unknown(points, ids(systems.find((system) => system.id === project)?.points ?? []), `${name}.projects.${project}`)),
      ]),
      ...chosen(version.experience, data.experience, `${name}.experience`),
      ...unknown(Object.keys(version.jobPoints ?? {}), ids(data.experience), `${name}.jobPoints`),
      ...Object.entries(version.jobPoints ?? {}).flatMap(([job, points]) => unknown(points, ids(data.experience.find((entry) => entry.id === job)?.points ?? []), `${name}.jobPoints.${job}`)),
      ...chosen(version.education, data.education, `${name}.education`),
      ...chosen(version.languages, data.languages, `${name}.languages`),
    ]),
  ];
}

/** Thrown with every problem at once, one per line. */
export class ResumeError extends Error {
  readonly problems: readonly string[];
  constructor(what: string, problems: readonly string[]) {
    super(`${what}\n${problems.map((problem) => `  ${problem}`).join('\n')}`);
    this.problems = problems;
  }
}

/** The files in data/, checked. */
export function loadData(): ResumeData {
  const data: unknown = { profile, experience, projects, skills, education, languages, config };
  const problems = checkData(data);
  if (problems.length) throw new ResumeError('The data of the resumes has mistakes:', problems);
  return data as ResumeData;
}

/** One of the texts that a fact or a label has in each language. */
export const inLang = (value: string | Localized, lang: Lang): string => (typeof value === 'string' ? value : value[lang]);
