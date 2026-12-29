import type { CaseStudy, PipelineCounters, Room } from '../contracts.ts';
import { caseFigures } from './figures.ts';
import { html, json, svg, type Markup } from './html.ts';
import { arrow, document, halves, stylesheet } from './layout.ts';
import { savedSentence } from '../client/words.ts';
import { DEPARTURE, HOUSES, TODAY, clock, findRoute, nearestFirstRoute } from '../sim/routing.ts';
import { bend, line } from './line.ts';
import { arrival, contactLinks, dimensions, surface, whole } from './parts.ts';
import { profileData } from './people.ts';
import { roomDrawings } from './rooms.ts';
import { LOCALE, PERSON, SOURCE, creativeMedia, type Context } from './site.ts';

const LEVELS: readonly Room[] = ['street', 'gate', 'queue', 'worker', 'ledger'];

/** The live town replaces this picture about a second later, so half of a phone's pixels are enough, and it arrives sooner. */
const PHONE_STILL = '50vw';

/** Which of the two stills a window gets: the same proportions at which the drawing and the style sheets change their arrangement. */
const WIDE = '(aspect-ratio >= 102/100)';
const TALL = '(aspect-ratio < 102/100)';

export function homePage(context: Context): Markup {
  const { copy, assets } = context;
  const [wide, tall] = [assets.image('stills/hero-wide.webp'), assets.image('stills/hero-tall.webp')];
  const phones = `${assets.image('stills/hero-tall-small.webp')} 640w, ${tall} 900w`;
  return document(context, {
    page: 'home',
    title: copy.meta.title,
    description: copy.meta.description,
    ground: 'air',
    preload: html`<link rel="preload" as="image" href="${wide}" media="${WIDE}" fetchpriority="high">
  <link rel="preload" as="image" href="${tall}" imagesrcset="${phones}" imagesizes="${PHONE_STILL}" media="${TALL}" fetchpriority="high">`,
    structuredData: [profileData(context)],
    main: html`
      <div class="descent" data-descent>
        <div class="descent-rail">
          <div class="stage">
            <picture><source media="${TALL}" srcset="${phones}" sizes="${PHONE_STILL}"><img src="${wide}" alt="${copy.hero.townAlternative}" fetchpriority="high"></picture>
            <canvas data-world="section" aria-hidden="true"></canvas>
          </div>
        </div>
        <div class="descent-copy">
          ${hero(context)}
          ${stylesheet(assets.styles.home)}
          ${engineering(context)}
        </div>
      </div>
      ${work(context)}
      ${habits(context)}
      ${surface}
      ${lab(context, assets.image('stills/town.webp'))}
      ${about(context)}
      ${contact(context)}
      <script type="application/json" data-copy>${json({ controls: copy.section.controls, route: copy.lab.route, motion: copy.motion })}</script>`,
  });
}

/** Stops and starts the moving drawings. The script names it and shows it once something moves. */
const motionButton = html`<button type="button" class="motion" data-motion hidden><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path class="motion-stop" d="M6 5H10V19H6ZM14 5H18V19H14Z"/><path class="motion-start" d="M7 4L20 12L7 20Z"/></svg></button>`;

/** The first half of the sentence stands in the sky and the second in the ground. */
function hero({ copy: { hero } }: Context): Markup {
  const [above, below] = halves(hero.line);
  return html`<section id="hero" class="hero" data-ground="air">
    <div class="hero-sky">
      <h1><span class="hero-name">${PERSON.name}</span> <span class="hero-role">${hero.role}</span></h1>
      <p class="hero-line">${above}</p>
      ${motionButton}
    </div>
    <div class="hero-ground" data-ground="ink">
      <p class="hero-line">${below}</p>
      <div class="hero-more">
        <div class="hero-about"><p>${whole(hero.descriptor)}</p><p>${hero.stack}</p></div>
        <p class="actions"><a class="button button-main" href="#work">${hero.toWork}</a><a class="button" href="#contact">${hero.toContact}</a></p>
      </div>
    </div>
  </section>`;
}

/* ---------- the section drawing ---------- */

function engineering({ copy: { section }, assets }: Context): Markup {
  return html`<section id="engineering" class="section" data-ground="ink" aria-labelledby="engineering-title">
    <nav class="levels" aria-label="${section.title}"><ul>
      ${LEVELS.map((room) => html`<li><a href="#level-${room}" data-level-link="${room}">${section.levels[room].name}</a></li>`)}
      <li><a href="#controls" data-level-link="all">${section.controls.title}</a></li>
    </ul></nav>
    <div class="section-opening" data-ground="air"><div>
      <h2 id="engineering-title">${section.title}</h2>
      <p>${section.intro}</p>
      <p class="section-skips"><a class="quiet" href="#work">${section.skip}</a> <a class="quiet to-controls" href="#controls">${section.toControls}</a></p>
    </div></div>
    <p class="hidden">${section.alternative}</p>
    ${LEVELS.map((room) => level(room, section))}
    ${controls(section, assets)}
  </section>`;
}

const level = (room: Room, section: Context['copy']['section']): Markup => html`<section class="level" id="level-${room}" data-level="${room}" data-ground="${room === 'street' ? 'air' : 'ink'}" aria-labelledby="level-${room}-title">
  <div class="level-text">
    <h3 id="level-${room}-title"><span class="level-name">${section.levels[room].name}</span> ${section.levels[room].title}</h3>
    <p>${section.levels[room].text}</p>
  </div>
  ${room === 'street' ? cameraTurn : roomDrawings[room]}
</section>`;

/** By the end of the street's text the camera is already under the ground. This stretch tells the header, which stands on what the camera sees. */
const cameraTurn = html`<span class="camera-turn" data-ground="ink"></span>`;

function controls({ controls: words, honesty, noScript }: Context['copy']['section'], assets: Context['assets']): Markup {
  const counter = (key: keyof PipelineCounters): Markup => html`<div><dt>${words.counters[key]}</dt><dd data-count="${key}">0</dd></div>`;
  const button = (act: string, label: string, main = false): Markup => html`<button type="button" class="button${main && ' button-main'}" data-act="${act}">${label}</button>`;
  return html`<section class="controls" id="controls" data-panel data-ground="ink" aria-labelledby="controls-title">
    <div class="controls-intro">
      <h3 id="controls-title">${words.title}</h3>
      ${motionButton}
      <p>${words.intro}</p>
      <noscript><p>${noScript}</p></noscript>
    </div>
    <picture class="controls-still"><source media="${TALL}" srcset="${assets.image('stills/section-tall.webp')}"><img src="${assets.image('stills/section-wide.webp')}" alt="" loading="lazy" decoding="async"></picture>
    <div class="controls-bench">
      <div class="controls-buttons">
        ${button('worker', words.stopWorker, true)}${button('ledger', words.stopLedger, true)}
        ${button('send', words.send)}${button('burst', words.burst)}${button('duplicate', words.duplicate)}${button('late', words.late)}
      </div>
      <dl class="balance">${counter('accepted')}${counter('stored')}${counter('pending')}</dl>
      <p class="balance-note" data-invariant>${words.nothingLost}</p>
      <dl class="tally">${counter('sent')}${counter('duplicates')}${counter('late')}${counter('retries')}</dl>
      <div class="log-top"><h4 id="log-title">${words.logTitle}</h4>${button('reset', words.reset)}</div>
      <ol class="log" data-log tabindex="0" aria-labelledby="log-title"></ol>
      <p class="aside">${honesty}</p>
      <p class="hidden" data-live role="status"></p>
    </div>
  </section>`;
}

/* ---------- work ---------- */

/** What an entry can show. Each case picks its own pieces and its own arrangement (home.css), because the subjects are different. */
interface Entry {
  readonly study: CaseStudy;
  readonly title: Markup;
  readonly summary: Markup;
  readonly state: Markup;
  readonly figure: Markup;
  facts(count: number): Markup;
}

const ARRANGEMENTS: Readonly<Record<CaseStudy['key'], (entry: Entry) => Markup>> = {
  'school-transport': ({ title, summary, state, figure, facts }) => html`<div class="entry-text">${title}${summary}${facts(2)}${state}</div><div class="entry-figure">${figure}</div>`,
  'fleet-telemetry': ({ title, summary, state, figure, facts }) => html`<div class="entry-text">${title}</div><div class="entry-figure">${figure}</div><div>${summary}${state}</div>${facts(2)}`,
  'public-auction': ({ title, summary, state, figure, facts }) => html`<div class="entry-figure">${figure}</div><div class="entry-text">${title}${summary}${state}${facts(2)}</div>`,
  'tender-assistant': ({ title, summary, state, figure }) => html`<div class="entry-text">${title}${summary}${state}</div><div class="entry-figure">${figure}</div>`,
  'offline-finance': ({ title, summary, state, figure }) => html`<div class="entry-figure">${figure}</div><div class="entry-text">${title}${summary}${state}</div>`,
};

function work(context: Context): Markup {
  const { copy: { work: words, caseLabels }, cases, others, lang } = context;
  const entries = cases[lang].map((study) => {
    const arrange = ARRANGEMENTS[study.key];
    return html`<article class="entry entry-${study.key}">${arrange({
      study,
      title: html`<h3><a href="${context.path(`case:${study.key}`)}">${study.title}</a></h3>`,
      summary: html`<p class="entry-summary">${study.summary}</p>`,
      state: html`<p class="entry-stack">${study.mainStack.join(', ')}</p><p class="entry-state">${study.status}</p><p class="entry-open" aria-hidden="true">${words.open} ${arrow}</p>`,
      figure: caseFigures[study.key](lang),
      facts: (count) => dimensions(study.facts.slice(0, count)),
    })}</article>`;
  });
  return html`<section id="work" class="work" data-ground="deep" aria-labelledby="work-title">
    <div class="work-opening"><h2 id="work-title">${words.title}</h2><p>${words.intro} <a href="${SOURCE}">${words.sourceNote}</a></p></div>
    ${entries}
    <div class="others">
      <div class="others-opening"><h3>${words.othersTitle}</h3><p>${words.othersIntro}</p></div>
      <ul>${others[lang].map((system) => html`<li>
        <h4>${system.name}</h4>
        <p>${system.what}</p>
        <p>${system.idea}</p>
        <p class="others-state">${system.stack}. <span>${caseLabels.status}: ${system.status}</span></p>
      </li>`)}</ul>
    </div>
  </section>`;
}

function habits({ copy: { habits: words } }: Context): Markup {
  return html`<section id="habits" class="habits" data-ground="deep" aria-labelledby="habits-title">
    <h2 id="habits-title">${words.title}</h2>
    <p class="habits-intro">${words.intro}</p>
    ${habitsLine}
    <ul>${words.items.map((habit) => html`<li><h3>${habit.title}</h3><div><p>${habit.text}</p><p class="habits-where">${habit.where}</p></div></li>`)}</ul>
  </section>`;
}

/** The line comes in from the side, turns down and passes every habit on its way to the surface. The list draws the straight part. */
const habitsLine = svg`<svg class="habits-line" viewBox="0 0 1600 120" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">${line(bend([{ x: -10, y: 14 }, { x: 800, y: 14 }, { x: 800, y: 130 }], 34))}</svg>`;

/* ---------- back on the surface ---------- */

/** The page arrives with the answer for today's list already written; the script takes over from there. */
function lab(context: Context, still: string): Markup {
  const { title, route, creative } = context.copy.lab;
  const [best, nearest] = [findRoute(TODAY), nearestFirstRoute(TODAY)];
  if (!best || !nearest) throw new Error('Today\'s trip does not exist');
  const km = (value: number): string => `${value.toLocaleString(LOCALE[context.lang])} km`;
  const trip = (kind: typeof best): string => `${kind.minutes} min, ${km(kind.km)}`;
  return html`<section id="lab" class="lab" data-ground="air" aria-labelledby="lab-title">
    <h2 id="lab-title">${title}</h2>
    <section class="route" aria-labelledby="route-title">
      <div class="route-text">
        <h3 id="route-title">${route.title}</h3>
        <p>${route.intro}</p>
        <noscript><p>${context.copy.section.noScript}</p></noscript>
      </div>
      <div class="route-map">
        <img src="${still}" alt="${route.alternative}" loading="lazy" decoding="async">
        <canvas data-world="town" aria-hidden="true"></canvas>
      </div>
      <div class="route-bench">
        <dl class="route-arrival"><div><dt>${route.arrival}</dt><dd data-out="arrival">${clock(DEPARTURE + best.minutes)}</dd></div></dl>
        <p class="route-message" data-out="message" role="status"></p>
        <p class="actions"><button type="button" class="button button-main" data-act="close-street">${route.closeStreet}</button><button type="button" class="button" data-act="reopen">${route.reopen}</button></p>
        <fieldset class="route-stops"><legend>${route.stopsTitle}</legend>
          <div>${route.stopNames.map((name, index) => html`<button type="button" class="stop" data-stop="${index}" aria-pressed="${String(TODAY.includes(HOUSES[index] ?? -1))}">${name}</button>`)}</div>
        </fieldset>
        <dl class="route-numbers">
          <div><dt>${route.distance}</dt><dd data-out="km">${km(best.km)}</dd></div>
          <div><dt>${route.duration}</dt><dd data-out="minutes">${best.minutes} min</dd></div>
          <div><dt>${route.compared}</dt><dd data-out="compared">${best.compared}</dd></div>
        </dl>
        <dl class="route-orders">
          <div><dt>${route.nearestFirst}</dt><dd data-out="greedy">${trip(nearest)}</dd></div>
          <div><dt>${route.best}</dt><dd data-out="best">${trip(best)}</dd></div>
        </dl>
        <p class="route-saved" data-out="saved">${savedSentence(route, best, nearest)}</p>
        <details class="route-streets"><summary>${route.streetsTitle}</summary><ul data-streets aria-label="${route.streetsHint}"></ul></details>
        <p class="aside">${route.method}</p>
      </div>
    </section>
    <section id="creative" class="door" aria-labelledby="creative-title">
      <picture><source media="(max-width: 699px)" srcset="${creativeMedia('opening-tall')}" width="780" height="1688"><img src="${creativeMedia('opening-wide')}" width="1920" height="1200" alt="" loading="lazy" decoding="async"></picture>
      <div class="door-text">
        <h3 id="creative-title"><a href="${context.path('creative')}">${creative.title}</a></h3>
        <div><p>${whole(creative.text)}</p><p class="entry-open" aria-hidden="true">${creative.open} ${arrow}</p></div>
      </div>
    </section>
  </section>`;
}

function about(context: Context): Markup {
  const { about: words } = context.copy;
  const [first, ...rest] = words.paragraphs;
  return html`<section id="about" class="about" data-ground="air" aria-labelledby="about-title">
    <img class="about-photo" src="${context.assets.image('danilo.webp')}" width="800" height="800" alt="${words.photoAlternative}" loading="lazy" decoding="async">
    <div class="about-text">
      <h2 id="about-title">${words.title}</h2>
      <p class="lead">${first}</p>
      ${rest.map((paragraph) => html`<p>${paragraph}</p>`)}
    </div>
    <dl class="about-facts">${words.facts.map(({ term, details }) => html`<div><dt>${term}</dt>${details.map((detail) => html`<dd>${detail}</dd>`)}</div>`)}</dl>
  </section>`;
}

function contact(context: Context): Markup {
  const { contact: words } = context.copy;
  return html`<section id="contact" class="contact" data-ground="air" aria-labelledby="contact-title">
    <h2 id="contact-title">${words.title}</h2>
    <p class="lead">${words.text}</p>
    ${contactLinks(context)}
    ${arrival}
  </section>`;
}
