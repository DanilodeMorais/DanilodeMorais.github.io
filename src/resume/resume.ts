/** What a resume holds. The template decides how it looks; the two languages say the same things in the same order. */
import type { CaseStudy, Lang, Localized } from '../contracts.ts';
import { resumeEn } from './resume.en.ts';
import { resumePt } from './resume.pt.ts';

/** Year and month, as in 2026-09. Each language prints it its own way. */
export type Month = `${number}-${number}`;

export interface Skill {
  readonly area: string;
  readonly list: string;
}

export interface Work {
  readonly name: string;
  readonly from: Month;
  /** Left out when the work started and ended in the same month. */
  readonly to?: Month;
  readonly stack: string;
  /** How far it got, in the same words the site uses. */
  readonly status: string;
  /** The case study of this system, when the site has one. */
  readonly study?: CaseStudy['key'];
  /** The code, for work that can be read in public. */
  readonly source?: string;
  readonly points: readonly string[];
}

export interface Education {
  readonly name: string;
  readonly school: string;
  readonly year: number;
}

export interface Resume {
  readonly lang: Lang;
  /** What the PDF says about itself: its window title and its description. */
  readonly title: string;
  readonly subject: string;
  readonly role: string;
  readonly place: string;
  readonly headings: {
    readonly contact: string;
    readonly summary: string;
    readonly skills: string;
    readonly work: string;
    readonly education: string;
    readonly languages: string;
  };
  readonly labels: {
    readonly email: string;
    readonly phone: string;
    readonly portfolio: string;
    readonly study: string;
    readonly source: string;
    readonly page: string;
  };
  readonly summary: readonly string[];
  readonly skills: readonly Skill[];
  readonly workNote: string;
  readonly work: readonly Work[];
  readonly education: readonly Education[];
  readonly languages: string;
}

export const resumes: Localized<Resume> = { en: resumeEn, pt: resumePt };

/** Where the site serves each one. The names say whose resume it is after somebody downloads it. */
export const RESUME_PATHS: Localized = {
  en: '/resume/danilo-de-morais-resume-en.pdf',
  pt: '/resume/danilo-de-morais-curriculo-pt.pdf',
};
