/**
 * Two ways to decide who gets the school bus: a circle drawn around the school, and the distance on foot along the
 * streets. The visitor moves a home, the limit and the bridge; every verdict is computed from the graph of the town.
 */
import type { MountExhibit } from '../contracts.ts';
import { drawTownMap, legendHouse } from './drawings/town-map.ts';
import { button, createScope, draggable, ease, el, frameLoop, liveRegion, numbers, openExhibit, range, set, strings, toggle, trackScale, uid, write, type Scope } from './kit.ts';
import { agreement, buildTown, entitled, inside, journey, judge, measure, reach, settle, shortestWalks, walkingArea, type Agreement, type Point } from './logic/walking-area.ts';

const WORDS = {
  en: {
    label: 'Walking area around a school, simulation',
    map: 'Map of a made-up town: a school, streets, a river with one bridge and a highway with one footbridge.',
    school: 'School',
    bridge: 'Bridge',
    footbridge: 'Footbridge',
    limit: 'The bus is for homes at least',
    bridgeOpen: 'Bridge open',
    home: 'Home',
    homeHelp: 'Drag the home, or select it and use the arrow keys. Clicking the map also moves it.',
    straight: 'Straight line',
    walking: 'On foot, along the streets',
    noWay: 'no way on foot',
    away: (distance: string) => `${distance} away`,
    limitMark: 'limit',
    bus: 'This home gets the bus',
    walks: 'This home can walk',
    agreement: {
      all: 'Circle and streets agree on this home.',
      circleWrong: 'The circle would refuse the bus here, because it measures through walls and water.',
      outlineWrong: 'The stored outline gets this home wrong and would give it the bus. It keeps one point in each direction, and this home is just outside the line between two of them.',
      bothWrong: 'The circle would refuse the bus here, and so would the stored outline: this block is behind a detour.',
    } satisfies Record<Agreement, string>,
    countTitle: 'The whole town',
    count: (homes: number) => `Homes judged wrongly, out of ${homes}`,
    circleErrors: 'by the circle',
    areaErrors: 'by the walking area',
    method: (points: number) => `The area is ${points} points: the farthest place reached on foot in each 5-degree sector. It is computed once and stored, so checking a home needs no new route.`,
    legend: { circle: 'Circle', reached: 'Streets reached on foot', area: 'Walking area', lit: 'Gets the bus', unlit: 'Can walk', wrong: 'Refused by the circle' },
    again: 'Replay the walk',
    say: (verdict: string, straight: string, walking: string) => `${verdict}. Straight line ${straight}, on foot ${walking}.`,
    sayTown: (circle: number, area: number, homes: number) => `Out of ${homes} homes, the circle gets ${circle} wrong and the walking area ${area}.`,
  },
  pt: {
    label: 'Área a pé em volta de uma escola, simulação',
    map: 'Mapa de uma cidade inventada: uma escola, ruas, um rio com uma ponte e uma rodovia com uma passarela.',
    school: 'Escola',
    bridge: 'Ponte',
    footbridge: 'Passarela',
    limit: 'O ônibus é para casas a partir de',
    bridgeOpen: 'Ponte aberta',
    home: 'Casa',
    homeHelp: 'Arraste a casa, ou selecione e use as setas do teclado. Clicar no mapa também muda a casa de lugar.',
    straight: 'Em linha reta',
    walking: 'A pé, pelas ruas',
    noWay: 'não dá para ir a pé',
    away: (distance: string) => distance,
    limitMark: 'limite',
    bus: 'Esta casa tem direito ao ônibus',
    walks: 'Desta casa dá para ir a pé',
    agreement: {
      all: 'Nesta casa, o círculo e as ruas concordam.',
      circleWrong: 'O círculo negaria o ônibus aqui, porque mede atravessando muros e água.',
      outlineWrong: 'O contorno guardado erra nesta casa e daria o ônibus a ela. Ele guarda um ponto em cada direção, e esta casa fica logo fora da linha entre dois deles.',
      bothWrong: 'O círculo negaria o ônibus aqui, e o contorno guardado também: esta quadra fica atrás de uma volta.',
    },
    countTitle: 'A cidade inteira',
    count: (homes: number) => `Casas julgadas errado, de ${homes}`,
    circleErrors: 'pelo círculo',
    areaErrors: 'pela área a pé',
    method: (points: number) => `A área tem ${points} pontos: o lugar mais distante alcançado a pé em cada setor de 5 graus. É calculada uma vez e guardada, então conferir uma casa não pede nenhuma rota nova.`,
    legend: { circle: 'Círculo', reached: 'Ruas alcançadas a pé', area: 'Área a pé', lit: 'Tem direito ao ônibus', unlit: 'Vai a pé', wrong: 'Negada pelo círculo' },
    again: 'Repetir a caminhada',
    say: (verdict: string, straight: string, walking: string) => `${verdict}. Em linha reta ${straight}, a pé ${walking}.`,
    sayTown: (circle: number, area: number, homes: number) => `De ${homes} casas, o círculo erra ${circle} e a área a pé erra ${area}.`,
  },
};

const MIN = 800;
const MAX = 2400;
const DEFAULT = 2000;
/** Scale of the two distance bars, in metres. */
const BAR = 4000;

type Words = (typeof WORDS)['en'];

/* ---------- parts of the page ---------- */

/** What the marks on the map mean. */
function legend({ legend: words }: Words): HTMLElement {
  const key = (className: string, text: string): HTMLElement => el('li', {}, el('span', { class: `w-key ${className}`, 'aria-hidden': 'true' }), text);
  const house = (className: string, text: string, ringed = false): HTMLElement => el('li', {}, legendHouse(className, ringed), text);
  return el(
    'ul', { class: 'w-legend' },
    key('w-key-circle', words.circle),
    key('w-key-area', words.area),
    key('w-key-reached', words.reached),
    house('w-home-lit', words.lit),
    house('w-home-unlit', words.unlit),
    house('w-home-lit w-both', words.wrong, true),
  );
}

interface Bar {
  readonly element: HTMLElement;
  /** Null when there is no way: the bar runs out of its track. */
  show(metres: number | null): void;
}

function distanceBar(title: string, className: string, inWords: (metres: number | null) => string): Bar {
  const value = el('dd', { class: 'w-bar-value' });
  const mark = el('span', { class: `w-bar-line ${className}` });
  return {
    element: el('div', { class: 'w-bar' }, el('dt', { class: 'ex-label' }, title), value, el('div', { class: 'w-bar-track', 'aria-hidden': 'true' }, mark)),
    show(metres) {
      write(value, inWords(metres));
      mark.style.width = `${Math.min(1, (metres ?? BAR) / BAR) * 100}%`;
      mark.classList.toggle('w-bar-open', metres === null);
    },
  };
}

const KEY_STEPS: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Moves the home by dragging its handle, with the arrow keys, or by pressing the map. `from` is given when it walks there step by step. */
function moveBy(scope: Scope, handle: HTMLElement, map: SVGSVGElement, toTown: (x: number, y: number) => Point, current: () => Point, move: (wish: Point, from?: Point) => void): void {
  let grab: Point = { x: 0, y: 0 };
  draggable(scope, handle, {
    start(x, y) {
      const at = toTown(x, y), home = current();
      grab = { x: home.x - at.x, y: home.y - at.y };
    },
    move(x, y) {
      const at = toTown(x, y);
      move({ x: at.x + grab.x, y: at.y + grab.y });
    },
  });
  scope.listen(map, 'click', (event) => move(toTown(event.clientX, event.clientY)));
  scope.listen(handle, 'keydown', (event) => {
    const step = KEY_STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    const size = event.shiftKey ? 250 : 50, home = current();
    move({ x: home.x + step[0] * size, y: home.y + step[1] * size }, home);
  });
}

/* ---------- the exhibit ---------- */

export const mount: MountExhibit = (host, context) => {
  const scope = createScope();
  const t = strings(context, WORDS);
  const n = numbers(context.lang);
  const root = openExhibit(scope, host, 'walking', t.label);
  const live = liveRegion(scope);

  const town = buildTown();
  const school = town.junctions[town.school]!;
  const survey = (open: boolean) => {
    const walks = shortestWalks(town, open);
    return { walks, homes: measure(town, walks) };
  };
  const surveys = { open: survey(true), closed: survey(false) };
  const today = () => (bridgeOpen ? surveys.open : surveys.closed);

  let limit = DEFAULT;
  let bridgeOpen = true;
  let home: Point = settle(town, { x: 3490, y: 2510 });
  /** The polygon that would be stored for the current limit. */
  let outline: readonly Point[] = [];
  /** The verdict on the home as one sentence, for screen readers. */
  let spoken = '';

  /* ---------- the map and the readings ---------- */

  const map = drawTownMap(town, t);
  const help = uid('ex-help');
  const handle = el('button', { type: 'button', class: 'w-handle', 'aria-describedby': help });
  const stage = el('div', { class: 'ex-stage w-stage' }, map.element, handle);

  const onFoot = (metres: number | null): string => (metres === null ? t.noWay : n.distance(metres));
  const straightBar = distanceBar(t.straight, 'w-bar-straight', onFoot);
  const walkingBar = distanceBar(t.walking, 'w-bar-walking', onFoot);
  const bars = el(
    'div', { class: 'w-bars' },
    el('dl', {}, straightBar.element, walkingBar.element),
    el('p', { class: 'ex-label w-bar-limit', 'aria-hidden': 'true' }, el('span', {}, t.limitMark)),
  );
  const verdict = el('h3', { class: 'w-verdict' });
  const comment = el('p', { class: 'ex-note' });
  const circleCount = el('span', { class: 'ex-figure' });
  const areaCount = el('span', { class: 'ex-figure' });
  const method = el('p', { class: 'ex-note' });

  function drawArea(metres: number): void {
    const stretches = reach(town, today().walks, metres, bridgeOpen);
    map.showReach(stretches, walkingArea(school, stretches), metres);
  }

  function drawTown(): void {
    outline = walkingArea(school, reach(town, today().walks, limit, bridgeOpen));
    const verdicts = judge(today().homes, outline, limit);
    map.showBridge(bridgeOpen);
    map.showHomes(verdicts);
    write(circleCount, String(verdicts.filter((entry) => entry.entitled !== entry.circle).length));
    write(areaCount, String(verdicts.filter((entry) => entry.entitled !== entry.area).length));
    write(method, t.method(outline.length));
    bars.style.setProperty('--limit', `${(limit / BAR) * 100}%`);
  }

  function drawHome(): void {
    const { straight, walking, path } = journey(town, today().walks, home);
    const bus = entitled(walking, limit);
    const title = bus ? t.bus : t.walks;
    map.showHome(home, path, bus);
    handle.style.left = `${(home.x / town.width) * 100}%`;
    handle.style.top = `${(home.y / town.height) * 100}%`;
    straightBar.show(straight);
    walkingBar.show(walking);
    write(verdict, title);
    write(comment, t.agreement[agreement({ entitled: bus, circle: straight >= limit, area: !inside(home, outline) })]);
    spoken = t.say(title, n.distance(straight), onFoot(walking));
    set(handle, { 'aria-label': `${t.home}. ${spoken}` });
  }
  /* ---------- growth: the paths leave the school and stop at the limit ---------- */

  let start = 0;
  let elapsed = 0;
  const growth = frameLoop(scope, stage, (dt) => {
    elapsed += dt;
    const progress = Math.min(1, elapsed / (0.5 + (limit - start) / 1400));
    drawArea(start + (limit - start) * ease(progress));
    return progress < 1;
  });
  function grow(from: number): void {
    start = from;
    elapsed = 0;
    if (context.reducedMotion || from >= limit) {
      growth.stop();
      drawArea(limit);
    } else {
      drawArea(from);
      growth.start();
    }
  }

  /* ---------- controls ---------- */

  const limitControl = range(scope, {
    label: t.limit, min: MIN, max: MAX, step: 50, value: limit, format: (metres) => t.away(n.distance(metres)),
    onInput: (value) => {
      limit = value;
      growth.stop();
      drawArea(limit);
      drawTown();
      drawHome();
      live.say(t.sayTown(Number(circleCount.textContent), Number(areaCount.textContent), town.homes.length));
    },
  });
  const bridge = town.streets.find(({ kind }) => kind === 'bridge');
  const bridgeControl = toggle(scope, {
    label: t.bridgeOpen, value: bridgeOpen,
    onChange: (value) => {
      bridgeOpen = value;
      drawTown();
      drawHome();
      live.say(spoken);
      // When it opens, only what is beyond it is walked again.
      const near = Math.min(...[bridge?.a, bridge?.b].map((junction) => surveys.open.walks.metres[junction ?? 0]!));
      grow(value ? Math.min(near, limit) : limit);
    },
  });
  const again = button(scope, { label: t.again, onPress: () => grow(0) });
  moveBy(scope, handle, map.element, map.toTown, () => home, (wish, from) => {
    home = settle(town, wish, from);
    drawHome();
    live.say(spoken);
  });

  root.append(
    el(
      'div', { class: 'w-layout' },
      el('div', { class: 'w-drawing' }, stage, legend(t)),
      el(
        'div', { class: 'w-panel' },
        el('div', { class: 'w-controls' }, limitControl.element, el('div', { class: 'ex-controls w-switches' }, bridgeControl.element, again)),
        el('section', { class: 'w-reading' }, verdict, bars, comment, el('p', { class: 'ex-note w-help', id: help }, t.homeHelp)),
        el(
          'section', { class: 'w-town' },
          el('h3', {}, t.countTitle),
          el('p', { class: 'ex-label' }, t.count(town.homes.length)),
          el('p', { class: 'w-counts' }, el('span', {}, circleCount, ' ', t.circleErrors), el('span', {}, areaCount, ' ', t.areaErrors)),
          method,
        ),
      ),
    ),
    live.element,
  );

  trackScale(scope, map.element, (units) => {
    map.houseSize = Math.max(92, Math.min(150, units * 9.5));
    drawTown();
    drawHome();
  });
  drawTown();
  drawHome();
  grow(0);
  return () => scope.dispose();
};
