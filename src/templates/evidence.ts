import type { CaseStudy, EvidenceScreen, Mark, SiteCopy, TestRun } from '../contracts.ts';
import { html, svg, type Markup } from './html.ts';
import { whole } from './parts.ts';
import type { Assets } from './site.ts';

type Labels = SiteCopy['caseLabels'];

/** Until the notes fit beside a whole screen, its closer crop is shown. The style sheet changes the letters at the same point. */
const NARROW = '(max-width: 1023px)';

const letter = (index: number): string => 'abcd'[index] ?? '';

/** What a note quotes is a label of the screen, and the screens are in Portuguese. */
const note = (text: string): readonly Markup[] => text.split(/(“[^”]+”)/u).flatMap((part, index) => (index % 2 ? [html`<span lang="pt-BR">${part}</span>`] : whole(part)));

/** Real screens as plates of a drawing set: letters on the picture, and what each one means beside it. */
export const screens = (study: CaseStudy, labels: Labels, assets: Assets): Markup => html`<section class="screens" data-ground="air" aria-labelledby="evidence">
  <div class="split"><h2 id="evidence">${labels.evidence}</h2><p>${labels.evidenceIntro}</p></div>
  <div class="plates">${study.evidence.map((screen) => plate(screen, labels, assets))}</div>
</section>`;

function plate({ image, width, height, alt, caption, notes, narrow }: EvidenceScreen, labels: Labels, assets: Assets): Markup {
  const full = assets.image(image);
  return html`<figure class="plate ${width / height > 1.3 ? 'plate-wide' : 'plate-tall'}">
    <div class="plate-sheet">
      <picture>${narrow && html`<source media="${NARROW}" srcset="${assets.image(narrow.image)}" width="${narrow.width}" height="${narrow.height}">`}<img src="${full}" width="${width}" height="${height}" alt="${alt}" loading="lazy" decoding="async"></picture>
      ${narrow ? [marks(notes, 'marks-wide'), marks(narrow.marks, 'marks-narrow')] : marks(notes)}
      <a class="quiet" href="${full}">${labels.evidenceOpen}</a>
    </div>
    <figcaption>
      <p>${whole(caption)}</p>
      <ol>${notes.map(({ text }, index) => html`<li><span class="mark-letter" aria-hidden="true">${letter(index)}</span> <span>${note(text)}</span></li>`)}</ol>
    </figcaption>
  </figure>`;
}

/** The letters stay the same size whatever the size of the picture: only their places are in percent. */
const marks = (places: readonly Mark[], only = ''): Markup => svg`<svg class="marks ${only}" aria-hidden="true" focusable="false">${places.map(({ x, y }, index) => svg`<svg x="${x}%" y="${y}%"><circle r=".85rem"/><text dy=".33em">${letter(index)}</text></svg>`)}</svg>`;

/** One recorded run: the result, what it does not prove, and three stops along the line. */
export const testRun = ({ date, kind, totals, failed, stops }: TestRun, labels: Labels): Markup => html`<section class="run" data-ground="air" aria-labelledby="tests">
  <div class="prose-row">
    <h2 id="tests">${labels.testRun}</h2>
    <div>
      <p class="run-totals">${totals}</p>
      <p>${whole(failed)}</p>
      <p class="aside"><span class="whole">${date}.</span> ${kind} ${labels.testRunNote}</p>
    </div>
  </div>
  <dl class="run-stops">${stops.map(({ value, label }) => html`<div><dt>${whole(label)}</dt><dd>${value}</dd></div>`)}</dl>
</section>`;
