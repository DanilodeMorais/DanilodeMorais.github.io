# Architecture

## Three parts that do not know each other

`sim/` decides what happens. `world/` draws whatever it is told. `client/` reads the first, feeds the second and handles the page. They share only the types in `src/contracts.ts`.

This is what makes the site honest and testable. The pipeline runs in Node without a screen, so its promises are checked over hundreds of random sequences of outages. It also means that a browser without WebGL loses the drawing and keeps the simulation: counters, log and controls work over a still image.

The cost is one more layer. A capsule's position is described in abstract terms (which stretch, how far along) and the world has to translate that into a point on a rail.

## A pipeline that keeps its promises

The model is a small discrete-event simulation of ideas used in several real systems:

- devices send at least once, so the gate recognises copies by a key created on the device;
- accepting and processing are separate, so a stopped worker makes reports wait instead of vanish;
- a claim expires, so a worker that dies does not take its report with it;
- a failed attempt returns to the queue and waits longer each time;
- a report and its effects are stored together or not at all.

At every instant, *accepted = stored + waiting*. The unit tests assert it after every step. Times are shortened so that a recovery can be watched.

Waiting never reaches zero by itself, because the buses keep reporting. So an outage has an end of its own: the model remembers which reports were waiting when both machines came back, and says when the last of them is stored. That takes less than 20 seconds in every tested sequence.

Traffic, town and scenery come from one small seeded generator, `sim/random.ts`. The same seed gives the same picture to everybody, and to every test.

## Exact routes, and where they stop scaling

The route lab finds the shortest path between every pair of places and then compares every order of stops. With six stops that is 720 orders, which is instant and provably best. With ten it would be 3.6 million, so the lab stops at the six houses of the town.

Better algorithms go further, but real routes also have several buses, seats and shifts. The school transport platform leaves the order of stops to the maps service and uses heuristics to share students between routes, with a preview first.

## The drawing

Raw WebGL2, because the scene has one style and one camera and a 3D library would weigh several times more than the site. Static geometry is merged into a few draw calls, capsules are instanced, and the shadow map is redrawn only when something that casts a shadow moves.

It pauses when out of view or in a hidden tab, limits pixel density, and lowers resolution before it drops frames. With reduced motion it draws a composed still that changes only when the state does.

The first thing the visitor sees is an image rendered by the same code, so the text and the picture are there before any script runs.

## The exhibits

Each case study has one, made of three kinds of file:

- `exhibits/logic/` holds the rules and nothing else: who wins an auction, what a parser makes of a stream, which change survives a conflict. It runs in Node, where the tests play thousands of histories against it. The verdicts that the page writes in words are decided there too, so the text cannot disagree with the model.
- `exhibits/drawings/` turns a state of that model into SVG. Only the exhibits with a large drawing have one.
- `exhibits/<name>.ts` holds the words in both languages, the controls and the order of things.

`exhibits/kit.ts` is what they share: buttons, sliders and switches that work with a keyboard, one live region for screen readers, a clock that stops when nobody is looking, and a scope that removes everything on the way out.

They simplify on purpose. Where that could mislead, the exhibit says so under its controls.

An exhibit is a line of text until it comes near the screen, and grows when it starts. Whoever followed a link to a place below it would stop too early, so `client/shell.ts` goes on to that place, unless the reader has scrolled in the meantime.

## Two languages, one structure

`contracts.ts` types the words of the whole site. `content/*.en.ts` and `content/*.pt.ts` both satisfy those types, so a missing translation does not compile, and the tests compare what types cannot: the same notes on each screen, the same numbers, the same order. The texts are written in each language, not translated word for word.

Templates receive one language and know no words of their own. Ids are the same in both, which is why the language link can keep the place: `/work/public-auction/#tests` leads to the same section in Portuguese.

## Evidence

The code of the systems is private, so a case shows two things that can be checked against its text.

- **Screens** (`templates/evidence.ts`) are plates with letters. The letters are placed in percent of the picture and the notes are a normal list, so they can be read without seeing it. Where the notes would not fit beside a whole screen, a closer crop takes its place, with letters of its own. A plain link opens the full picture. Size and crop are in the HTML, so nothing moves when a picture arrives.
- **A test run** is one recorded run with its date, its kind, what failed and what it does not prove. The page says that it is a record of the author and not a public log.

Both use invented data. Failures stay on the page: a run with two failures says so right under its total.

## The title block and the resumes

`templates/title-block.ts` is the foot of every page and the target of "Resume" in the header. It has no facts of its own: name, role, systems and their status come from the same content as the rest. On the home page the Contact section above it already writes the email and the phone in full, so there the links carry only their names.

The resumes are typed content in `src/resume/`, laid out by one template and printed by Chrome with `npm run resume`. The PDFs are kept in the repository, so the build needs no browser. `prints.json` remembers the hash of the page each PDF came from, and a test fails when the words or the styles changed and nobody printed again. The size beside each link is measured during the build.

## Adding a case study

1. Add its key to `CaseStudy['key']` in `src/contracts.ts`. From here on, the compiler lists what is missing.
2. Write `src/content/cases/<key>.en.ts` and `<key>.pt.ts`, and list both in `src/content/index.ts`.
3. Put its screens in `src/assets/img/evidence` as WebP under 90 kB, with invented data and no metadata. Place the letters once for the whole screen and once for its crop.
4. Draw its figure in `src/templates/figures.ts` and build its exhibit in `src/exhibits`, with the rules in `logic/` and their tests.

The addresses, the sitemap, the title block, the "next case" links and the structured data follow from the content.

## Pages without a framework

Every page is HTML produced at build time by typed functions that escape by default. Scripts add behaviour to a page that already reads well without them. The content rarely changes, so a framework would add weight to every visit and solve nothing here. The cost is writing the few things a framework gives for free, such as the development server.

## Checks

- **Types**: strict, including both translations.
- **Unit and property tests**: routing against brute force, pipeline invariants, recovery after an outage, exhibit rules at their exact limits, content parity, forbidden claims, built pages.
- **Browser tests**: a small client for Chrome's own protocol visits pages in both languages and several sizes, uses the controls, simulates outages, opens the resumes, checks every picture and its letters, looks at what stands behind the first words, and repeats with reduced motion and without WebGL. It also tries what is easy to forget: the keyboard alone, small windows, text at 200%, and a slow connection on which nothing may move.
- **Budgets**: the build fails when a page or a script outgrows its limit.
