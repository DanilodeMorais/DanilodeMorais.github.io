import type { CaseStudy, Decision, SiteCopy } from '../contracts.ts';
import { diagramFigure } from './diagram.ts';
import { caseFigures } from './figures.ts';
import { html, svg, type Markup } from './html.ts';
import { arrow, document, halves, stylesheet } from './layout.ts';
import { dimensions } from './parts.ts';
import { languageData } from './people.ts';
import { ORIGIN, PERSON, type Context } from './site.ts';

export function casePage(context: Context, index: number): Markup {
  const { copy, lang, assets } = context;
  const studies = context.cases[lang];
  const study = studies[index];
  const next = studies[(index + 1) % studies.length];
  if (!study || !next) throw new Error(`There is no case study number ${index}`);
  const labels = copy.caseLabels;
  return document(context, {
    page: `case:${study.key}`,
    title: `${study.title} — Danilo de Morais`,
    description: study.summary,
    ground: 'air',
    structuredData: [{ '@type': 'TechArticle', headline: study.title, description: study.summary, url: `${ORIGIN}${context.path(`case:${study.key}`)}`, keywords: study.stack.join(', '), ...languageData(context) }],
    main: html`<article class="case case-${study.key}">
      <header class="case-opening" data-ground="air">
        <p><a class="quiet" href="${context.path('home')}#work">${labels.back}</a></p>
        <h1>${study.title}</h1>
        <p class="lead">${study.summary}</p>
      </header>
      ${stylesheet(assets.styles.case)}
      <div class="case-figure" data-ground="air">${caseFigures[study.key](lang)}</div>
      <dl class="case-card" data-ground="air">
        ${[[labels.role, study.role], [labels.period, study.period], [labels.status, study.status], [labels.stack, study.stack.join(', ')]].map(([term, detail]) => html`<div><dt>${term}</dt><dd>${detail}</dd></div>`)}
      </dl>
      <section class="prose" data-ground="air" aria-labelledby="problem"><h2 id="problem">${labels.problem}</h2><div>${paragraphs(study.problem)}</div></section>
      ${exhibit(study)}
      <section class="prose" data-ground="air" aria-labelledby="contribution"><h2 id="contribution">${labels.contribution}</h2>${list(study.contribution)}</section>
      <section class="counted" data-ground="air" aria-labelledby="facts"><h2 id="facts">${labels.facts}</h2>${dimensions(study.facts)}</section>
      <section class="architecture" data-ground="deep" aria-labelledby="architecture"><div><h2 id="architecture">${labels.architecture}</h2><p>${study.architecture.intro}</p></div>${diagramFigure(study.architecture.diagram, lang)}</section>
      <section class="decisions" data-ground="air" aria-labelledby="decisions"><h2 id="decisions">${labels.decisions}</h2>${study.decisions.map((decision) => weigh(decision, labels))}</section>
      <section class="prose" data-ground="air" aria-labelledby="reliability"><h2 id="reliability">${labels.reliability}</h2>${list(study.reliability)}</section>
      <section class="prose limits" data-ground="air" aria-labelledby="limits"><h2 id="limits">${labels.limits}</h2>${list(study.limits)}</section>
      <section class="prose shows" data-ground="air" aria-labelledby="shows"><h2 id="shows">${labels.shows}</h2><div><p class="lead">${study.shows}</p>${invitation(labels.write, study.title)}</div></section>
      ${surfaceDown}
      <nav class="next" data-ground="deep" aria-label="${labels.next}">
        <p>${labels.next}</p>
        <p class="next-title"><a href="${context.path(`case:${next.key}`)}">${next.title} ${arrow}</a></p>
        <p>${next.summary}</p>
      </nav>
    </article>`,
  });
}

const paragraphs = (texts: readonly string[]): readonly Markup[] => texts.map((text) => html`<p>${text}</p>`);
const list = (texts: readonly string[]): Markup => html`<ul>${texts.map((text) => html`<li>${text}</li>`)}</ul>`;

/** Asks in the first sentence and opens an email about this system with the second. */
function invitation(words: string, subject: string): Markup {
  const [question, answer] = halves(words);
  return html`<p class="case-write">${question} <a href="mailto:${PERSON.email}?subject=${encodeURIComponent(subject)}">${answer}</a></p>`;
}

/** The static text stays until the exhibit is ready, and comes back if it cannot run. */
const exhibit = ({ exhibit: words }: CaseStudy): Markup => html`<section class="exhibit" data-ground="ink" aria-labelledby="exhibit">
  <div class="exhibit-opening"><h2 id="exhibit">${words.title}</h2><p>${words.intro}</p></div>
  <div class="exhibit-host" data-exhibit="${words.id}"><p>${words.alternative}</p></div>
</section>`;

/**
 * A decision reads as one stretch of line: it is broken at the problem, whole at the decision,
 * and goes on thinner, with the load it now has to carry, at the cost.
 */
const weigh = (decision: Decision, labels: SiteCopy['caseLabels']): Markup => html`<article class="decision">
  <h3>${decision.title}</h3>
  <dl>
    <div class="decision-problem"><dt>${labels.decisionProblem}</dt><dd>${decision.problem}</dd></div>
    <div class="decision-made"><dt>${labels.decisionMade}</dt><dd>${decision.decision}</dd></div>
    <div class="decision-cost"><dt>${labels.decisionCost}</dt><dd>${decision.tradeoff}</dd></div>
  </dl>
</article>`;

/** The next case is one level further down. */
const surfaceDown = html`<div class="surface surface-down" aria-hidden="true">${svg`<svg viewBox="0 0 1600 40" preserveAspectRatio="xMidYMax slice" focusable="false"><path class="surface-ground" d="M0 14H1600V42H0Z"/><path class="surface-hatch" d="${Array.from({ length: 54 }, (_, index) => `M${index * 30} 40l22 -26`).join('')}"/><path class="surface-edge" d="M0 14H1600"/></svg>`}</div>`;
