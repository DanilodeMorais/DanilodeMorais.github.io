/** The route lab: the visitor closes streets and changes the list of stops, and the best trip is worked out again. */
import type { JunctionId, Route, StreetId, World } from '../contracts.ts';
import { DEPARTURE, HOUSES, SCHOOL, STREETS, TODAY, bestStreetToClose, clock, everyHouseReachable, findRoute, nearestFirstRoute } from '../sim/routing.ts';
import { createWorld } from '../world/index.ts';
import { all, one, write } from './dom.ts';
import type { HomeCopy } from './home.ts';
import type { Motion } from './motion.ts';
import { fill, savedSentence, streetName } from './words.ts';

export function mountRouteLab(lab: HTMLElement, words: HomeCopy['route'], motion: Motion): void {
  const { lang } = document.documentElement;
  const km = (route: Route): string => `${route.km.toLocaleString(lang)} km`;

  const stops = new Set<JunctionId>(TODAY);
  const closed = new Set<StreetId>();
  let trip = mustFind(stops, closed);

  const out = (name: string): HTMLElement => one(`[data-out="${name}"]`, lab);
  const [arrival, message, distance, minutes, compared] = [out('arrival'), out('message'), out('km'), out('minutes'), out('compared')];
  const [greedy, best, saved] = [out('greedy'), out('best'), out('saved')];
  const stopButtons = all<HTMLButtonElement>('[data-stop]', lab);
  const map = one('.route-map', lab);
  const canvas = one<HTMLCanvasElement>('canvas', map);
  const world = createWorld(canvas, { mode: 'town', reducedMotion: motion.reduced, onLost: () => { delete map.dataset['worldReady']; } });
  const streetButtons = listStreets();

  function show(): void {
    write(arrival, clock(DEPARTURE + trip.minutes));
    write(distance, km(trip));
    write(minutes, `${trip.minutes} min`);
    write(compared, String(trip.compared));
    const nearest = nearestFirstRoute(stops, closed) ?? trip;
    write(greedy, `${nearest.minutes} min, ${km(nearest)}`);
    write(best, `${trip.minutes} min, ${km(trip)}`);
    write(saved, savedSentence(words, trip, nearest));
    stopButtons.forEach((button, index) => button.setAttribute('aria-pressed', String(stops.has(HOUSES[index] ?? -1))));
    streetButtons.forEach((button, street) => button.setAttribute('aria-pressed', String(closed.has(street))));
    world?.setRoute(trip, new Set(closed));
  }

  /** A screen reader only speaks when the text changes, so the same sentence twice needs an empty moment in between. */
  function say(sentence: string): void {
    message.textContent = '';
    requestAnimationFrame(() => { message.textContent = sentence; });
  }

  /** Works out the trip again and says what changed and what that did to the trip. */
  function change(what: string): void {
    const before = trip.minutes;
    trip = mustFind(stops, closed);
    const difference = trip.minutes - before;
    const effect = difference > 0 ? words.longer : difference < 0 ? words.shorter : words.unchanged;
    show();
    say(`${what} ${fill(effect, { n: Math.abs(difference) })}`);
  }

  function toggleStreet(street: StreetId): void {
    const name = streetName(words, street);
    if (closed.delete(street)) return change(fill(words.streetOpened, { street: name }));
    // Not only today's stops: nobody may be left without a way out.
    if (!everyHouseReachable(new Set(closed).add(street))) return say(words.onlyWayOut);
    closed.add(street);
    change(fill(words.streetClosed, { street: name }));
  }

  function toggleStop(index: number): void {
    const house = HOUSES[index];
    if (house === undefined) return;
    // A trip needs somebody to pick up, so the last stop stays.
    if (stops.size === 1 && stops.has(house)) return say(fill(words.takesBus, { name: words.stopNames[index] }));
    const leaves = stops.delete(house);
    if (!leaves) stops.add(house);
    change(fill(leaves ? words.staysHome : words.takesBus, { name: words.stopNames[index] }));
  }

  stopButtons.forEach((button, index) => button.addEventListener('click', () => toggleStop(index)));
  one('[data-act="close-street"]', lab).addEventListener('click', () => {
    const street = bestStreetToClose(trip, stops, closed);
    if (street === null) say(words.onlyWayOut);
    else toggleStreet(street);
  });
  one('[data-act="reopen"]', lab).addEventListener('click', () => {
    closed.clear();
    change(words.allOpen);
  });

  /** Every street as a button, for whoever cannot or does not want to point at the drawing. */
  function listStreets(): readonly HTMLButtonElement[] {
    const list = one('[data-streets]', lab);
    return STREETS.map((_, street) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset['street'] = String(street);
      button.textContent = streetName(words, street);
      button.addEventListener('click', () => toggleStreet(street));
      for (const event of ['focus', 'pointerenter']) button.addEventListener(event, () => world?.highlight(street));
      for (const event of ['blur', 'pointerleave']) button.addEventListener(event, () => world?.highlight(null));
      const item = document.createElement('li');
      item.append(button);
      list.append(item);
      return button;
    });
  }

  if (world) drawMap(world);
  show();

  function drawMap(world: World): void {
    motion.govern(world);
    const signs = [...HOUSES, SCHOOL].map((junction, index) => {
      const sign = document.createElement('p');
      sign.textContent = words.stopNames[index] ?? words.school;
      if (index < HOUSES.length) {
        sign.dataset['stopSign'] = '';
        sign.addEventListener('click', () => toggleStop(index));
      }
      return { sign, junction };
    });
    const board = document.createElement('div');
    board.className = 'signs';
    board.ariaHidden = 'true';
    board.append(...signs.map(({ sign }) => sign));
    map.append(board);

    world.onFrame(() => {
      map.dataset['worldReady'] = '';
      for (const { sign, junction } of signs) {
        const at = world.locate({ junction });
        sign.hidden = at === null;
        if (at) sign.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
        // Near the edge the plate hangs to the other side of its post.
        sign.toggleAttribute('data-flip', at !== null && at.x > map.clientWidth - 64);
        sign.toggleAttribute('data-off', junction !== SCHOOL && !stops.has(junction));
      }
    });

    const under = (event: MouseEvent): StreetId | null => {
      const { left, top } = canvas.getBoundingClientRect();
      return world.streetAt(event.clientX - left, event.clientY - top);
    };
    canvas.addEventListener('click', (event) => {
      const street = under(event);
      if (street !== null) toggleStreet(street);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'mouse') return;
      const street = under(event);
      world.highlight(street);
      canvas.toggleAttribute('data-street', street !== null);
    });
    canvas.addEventListener('pointerleave', () => world.highlight(null));
  }
}

/** A closure is only accepted when every house can still be reached, so there is always a trip. */
function mustFind(stops: ReadonlySet<JunctionId>, closed: ReadonlySet<StreetId>): Route {
  const route = findRoute(stops, closed);
  if (!route) throw new Error('A closure left a stop without a way out');
  return route;
}
