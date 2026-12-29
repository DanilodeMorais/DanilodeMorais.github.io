# danilodemorais.github.io

Portfolio of **Danilo de Morais**, software engineer: <https://danilodemorais.github.io/> ([em português](https://danilodemorais.github.io/pt/))

> The bus arrives at 7:15. I build everything underneath.

## The idea

A miniature town, cut open like a section drawing. Above ground a school bus drives its route. Below it, four rooms hold the machinery that a position report goes through: gate, queue, worker and ledger. One orange line runs through all of it: the route on the street, and the rail the messages travel on underground.

Every message on the line is an event of a deterministic simulation: the simulation decides what happens and the drawing shows it. Visitors can stop the worker, stop the ledger, send duplicates and late messages, and check that accepted always equals stored plus waiting.

All simulations run in the visitor's browser with made-up data. They are simplified models of ideas from real systems, whose code is private, and contain no code or data from them.

## What is inside

| Page | What it does |
| --- | --- |
| Home | The section, five case studies in brief, other systems, recurring habits, the route lab, about and contact |
| Five case studies | Problem, contribution, one interactive exhibit, architecture, decisions with their costs, real screens with notes, the test run of 28 December 2026, failures and security, and what each system still needs |
| Creative engineering | A name built as a bike track, a 45-second one-button game, and how APEX DESCENT evolved |

Every page ends in a title block, like a drawing on paper: who, what, the state of each system, and the resume to download in English and in Portuguese. Two quiet lines below offer it as a Word file and the versions for a specific role. The header links to it.

| Exhibit | The idea it demonstrates |
| --- | --- |
| Walking area | Measuring along the streets instead of drawing a circle around the school |
| Tracker frames | Reassembling messages from a TCP stream, with checksum and resynchronisation |
| Auction referee | Letting the database decide the order of bids that arrive in the same instant |
| Bid gate | Checks in a fixed order, where the first doubt stops the bid and says why |
| Two phones | Two offline copies that agree again, because each conflict has a written rule |

## How it is built

TypeScript in strict mode, WebGL2, Canvas 2D, SVG and CSS. **No runtime dependencies.** The development dependencies are the compiler, a bundler, a font subsetter and Node's types.

```
src/
  contracts.ts   the types every part agrees on
  content/       all words, in English and Portuguese, typed so a missing translation does not compile
  sim/           what happens: exact routing and the message pipeline, pure and deterministic
  world/         how it looks: the miniature town and its rooms, in WebGL2
  client/        what connects them: scroll, controls, counters
  exhibits/      five small simulations; the rules live in exhibits/logic, apart from the drawing
  creative/      the bike track, the game and the before and after
  resume/        the facts of the resumes as data, and the page they are printed from
  templates/     HTML, escaped by default
  styles/        CSS, with the critical part inlined
tools/           build, development server, release, picture generators
tests/unit/      rules, properties, content parity, build
tests/e2e/       real Chrome, driven over its own protocol
```

[docs/architecture.md](docs/architecture.md) explains the decisions and what they cost.

## Running it

Needs Node 22.18 or newer, which runs TypeScript directly.

```bash
npm install
npm run dev        # http://localhost:4190, rebuilds on change
npm run check      # types, unit tests and build
npm run test:e2e   # needs Google Chrome
npm run resume     # makes the resumes again after a change in src/resume; add -- --draft to only look at them; needs Google Chrome
```

The build stops on a missing translation, a broken internal link, a missing file or a page over its size budget. The tests stop when a resume changed and nobody printed it. A resume with a fact that nobody confirmed is not released, and neither is the site.

## Languages

English lives at `/` and Brazilian Portuguese at `/pt/`. Each language has its own files in `src/content`, written rather than translated word for word. Both satisfy the same types.

## Adding a case study

The steps are in [docs/architecture.md](docs/architecture.md#adding-a-case-study). Every claim must be provable, every decision states its cost, and what is not in production says so.

## Publishing

GitHub Pages serves the root of `main`. `npm run release` checks types, runs the unit tests, makes sure the resumes are what their data says, builds to `dist/` and copies the result to the root, removing files that left the site. Commit and push to publish. `tools/release.json` lists the generated files; do not edit those by hand.

## Known limits

- Tested in Chrome on macOS with emulated screens. Safari, Firefox and physical phones have not been tested systematically.
- Without WebGL2 the drawings become still images. Text, controls and counters keep working.

## Licence and credits

No licence has been chosen yet. The code is public to read, and all rights are reserved for now.

[Barlow](https://github.com/jpt/barlow) by Jeremy Tribby, SIL Open Font License 1.1.
