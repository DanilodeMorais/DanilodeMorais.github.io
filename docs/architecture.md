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

## Exact routes, and where they stop scaling

The route lab finds the shortest path between every pair of places and then compares every order of stops. With six stops that is 720 orders, which is instant and provably best. With ten it would be 3.6 million, so the lab stops at the six houses of the town.

Better algorithms go further, but real routes also have several buses, seats and shifts. The school transport platform leaves the order of stops to the maps service and uses heuristics to share students between routes, with a preview first.

## The drawing

Raw WebGL2, because the scene has one style and one camera and a 3D library would weigh several times more than the site. Static geometry is merged into a few draw calls, capsules are instanced, and the shadow map is redrawn only when something that casts a shadow moves.

It pauses when out of view or in a hidden tab, limits pixel density, and lowers resolution before it drops frames. With reduced motion it draws a composed still that changes only when the state does.

The first thing the visitor sees is an image rendered by the same code, so the text and the picture are there before any script runs.

## Pages without a framework

Every page is HTML produced at build time by typed functions that escape by default. Scripts add behaviour to a page that already reads well without them. The content rarely changes, so a framework would add weight to every visit and solve nothing here. The cost is writing the few things a framework gives for free, such as the development server.

## Checks

- **Types**: strict, including both translations.
- **Unit and property tests**: routing against brute force, pipeline invariants, exhibit rules, content parity, forbidden claims, built pages.
- **Browser tests**: a small client for Chrome's own protocol visits pages in both languages and several sizes, uses the controls, simulates outages, looks at what stands behind the first words, and repeats with reduced motion and without WebGL.
- **Budgets**: the build fails when a page or a script outgrows its limit.
