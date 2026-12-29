import type { MountExhibit } from '../contracts.ts';
import { button, createScope, draggable, ease, el, frameLoop, liveRegion, numbers, openExhibit, range, set, strings, svg, toggle, trackScale, uid, write } from './kit.ts';
import { HIGHWAY_HALF_WIDTH, RIVER_HALF_WIDTH, agreement, buildTown, entitled, inside, journey, judge, measure, reach, settle, shortestWalks, walkingArea, type Agreement, type Point } from './logic/walking-area.ts';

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

const line = (points: readonly Point[]): string => points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(0)} ${p.y.toFixed(0)}`).join('');
/** A gabled house standing on its centre. */
const house = ({ x, y }: Point, s: number): string => `M${(x - s / 2).toFixed(0)} ${(y + s / 2).toFixed(0)}v${(-s * 0.55).toFixed(0)}l${(s / 2).toFixed(0)} ${(-s * 0.5).toFixed(0)}l${(s / 2).toFixed(0)} ${(s * 0.5).toFixed(0)}v${(s * 0.55).toFixed(0)}z`;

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
  const bridge = town.streets.find((street) => street.kind === 'bridge');
  const footbridge = town.streets.find((street) => street.kind === 'overpass');
  const middle = (street: typeof bridge): Point => {
    const a = town.junctions[street?.a ?? 0]!;
    const b = town.junctions[street?.b ?? 0]!;
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };

  let limit = DEFAULT;
  let bridgeOpen = true;
  let home: Point = settle(town, { x: 3490, y: 2510 });
  let houseSize = 110;

  /* ---------- the map ---------- */

  const clip = uid('ex-map');
  const ways = (kinds: readonly string[]): string =>
    town.streets.filter((street) => kinds.includes(street.kind)).map((street) => line([town.junctions[street.a]!, town.junctions[street.b]!])).join('');
  const circle = svg('circle', { class: 'w-circle', cx: school.x, cy: school.y });
  const areaShape = svg('path', { class: 'w-area' });
  const corners = svg('path', { class: 'w-corners' });
  const reached = svg('path', { class: 'w-reached' });
  const bridgeDeck = svg('path', { class: 'w-bridge', d: bridge ? line([town.junctions[bridge.a]!, town.junctions[bridge.b]!]) : '' });
  const unlit = svg('path', { class: 'w-home-unlit' });
  const lit = svg('path', { class: 'w-home-lit' });
  const wrong = svg('path', { class: 'w-home-wrong' });
  const ruler = svg('path', { class: 'w-ruler' });
  const pathCase = svg('path', { class: 'w-path-case' });
  const path = svg('path', { class: 'w-path' });
  const mine = svg('path', { class: 'w-mine' });
  const label = (at: Point, text: string, dx: number, dy: number, anchor = 'start'): SVGTextElement =>
    svg('text', { class: 'w-label', x: at.x + dx, y: at.y + dy, 'text-anchor': anchor }, text);
  const map = svg(
    'svg',
    { class: 'w-map', viewBox: `0 0 ${town.width} ${town.height}`, role: 'img', 'aria-label': t.map },
    svg('defs', {}, svg('clipPath', { id: clip }, svg('rect', { width: town.width, height: town.height }))),
    svg(
      'g',
      { 'clip-path': `url(#${clip})` },
      svg('path', { class: 'w-river', d: line(town.river), 'stroke-width': RIVER_HALF_WIDTH * 2 }),
      svg('path', { class: 'w-highway', d: line(town.highway), 'stroke-width': HIGHWAY_HALF_WIDTH * 2 }),
      svg('path', { class: 'w-highway-middle', d: line(town.highway) }),
      svg('path', { class: 'w-streets', d: ways(['street']) }),
      svg('path', { class: 'w-streets w-avenues', d: ways(['avenue', 'overpass']) }),
      areaShape,
      circle,
      bridgeDeck,
      reached,
      corners,
      unlit,
      lit,
      wrong,
      ruler,
      pathCase,
      path,
      mine,
      svg('path', { class: 'w-school', d: `M${school.x - 105} ${school.y + 75}v-150h210v150zM${school.x} ${school.y - 75}v-120h95v58h-95` }),
      label(school, t.school, -130, -100, 'end'),
      label(middle(bridge), t.bridge, 60, -150),
      label(middle(footbridge), t.footbridge, -130, 130, 'end'),
    ),
  );
  const help = uid('ex-help');
  const handle = el('button', { type: 'button', class: 'w-handle', 'aria-describedby': help });
  const stage = el('div', { class: 'ex-stage w-stage' }, map, handle);

  /* ---------- the readings ---------- */

  const bar = (className: string, title: string): { readonly element: HTMLElement; show(metres: number | null): void } => {
    const value = el('dd', { class: 'w-bar-value' });
    const mark = el('span', { class: `w-bar-line ${className}` });
    const element = el('div', { class: 'w-bar' }, el('dt', { class: 'ex-label' }, title), value, el('div', { class: 'w-bar-track', 'aria-hidden': 'true' }, mark));
    return {
      element,
      show(metres) {
        write(value, metres === null ? t.noWay : n.distance(metres));
        mark.style.width = `${Math.min(1, (metres ?? BAR) / BAR) * 100}%`;
        mark.classList.toggle('w-bar-open', metres === null);
      },
    };
  };
  const straightBar = bar('w-bar-straight', t.straight);
  const walkingBar = bar('w-bar-walking', t.walking);
  const verdict = el('h3', { class: 'w-verdict' });
  const comment = el('p', { class: 'ex-note' });
  const circleCount = el('span', { class: 'ex-figure' });
  const areaCount = el('span', { class: 'ex-figure' });
  const method = el('p', { class: 'ex-note' });
  const bars = el('div', { class: 'w-bars' }, el('dl', {}, straightBar.element, walkingBar.element), el('p', { class: 'ex-label w-bar-limit', 'aria-hidden': 'true' }, el('span', {}, t.limitMark)));

  const limitControl = range(scope, {
    label: t.limit, min: MIN, max: MAX, step: 50, value: limit, format: (metres) => t.away(n.distance(metres)),
    onInput: (value) => {
      limit = value;
      growth.stop();
      drawArea(limit);
      drawTown();
      drawHome();
      announceTown();
    },
  });
  const bridgeControl = toggle(scope, {
    label: t.bridgeOpen, value: bridgeOpen,
    onChange: (value) => {
      bridgeOpen = value;
      drawTown();
      drawHome();
      announceHome();
      const near = Math.min(...[bridge?.a, bridge?.b].map((junction) => surveys.open.walks.metres[junction ?? 0]!));
      grow(value ? Math.min(near, limit) : limit);
    },
  });
  const again = button(scope, { label: t.again, onPress: () => grow(0) });

  const key = (className: string, text: string): HTMLElement => el('li', {}, el('span', { class: `w-key ${className}`, 'aria-hidden': 'true' }), text);
  const legendHouse = (className: string, text: string): HTMLElement =>
    el('li', {}, svg('svg', { class: 'w-key-house', viewBox: '-10 -10 20 20', 'aria-hidden': 'true' }, svg('path', { class: className, d: house({ x: 0, y: 0 }, 13) }), className === 'w-home-lit w-both' ? svg('circle', { class: 'w-home-wrong', r: 9 }) : null), text);

  root.append(
    el(
      'div',
      { class: 'w-layout' },
      el(
        'div',
        { class: 'w-drawing' },
        stage,
        el(
          'ul',
          { class: 'w-legend' },
          key('w-key-circle', t.legend.circle),
          key('w-key-area', t.legend.area),
          key('w-key-reached', t.legend.reached),
          legendHouse('w-home-lit', t.legend.lit),
          legendHouse('w-home-unlit', t.legend.unlit),
          legendHouse('w-home-lit w-both', t.legend.wrong),
        ),
      ),
      el(
        'div',
        { class: 'w-panel' },
        el('div', { class: 'w-controls' }, limitControl.element, el('div', { class: 'ex-controls w-switches' }, bridgeControl.element, again)),
        el('section', { class: 'w-reading' }, verdict, bars, comment, el('p', { class: 'ex-note w-help', id: help }, t.homeHelp)),
        el(
          'section',
          { class: 'w-town' },
          el('h3', {}, t.countTitle),
          el('p', { class: 'ex-label' }, t.count(town.homes.length)),
          el('p', { class: 'w-counts' }, el('span', {}, circleCount, ' ', t.circleErrors), el('span', {}, areaCount, ' ', t.areaErrors)),
          method,
        ),
      ),
    ),
    live.element,
  );

  /* ---------- drawing ---------- */

  const today = () => (bridgeOpen ? surveys.open : surveys.closed);
  /** The polygon that would be stored for the current limit. */
  let outline: readonly Point[] = [];

  function drawArea(metres: number): void {
    const stretches = reach(town, today().walks, metres, bridgeOpen);
    const area = walkingArea(school, stretches);
    set(reached, { d: stretches.map(({ from, to }) => line([from, to])).join('') });
    set(areaShape, { d: area.length > 2 ? `${line(area)}z` : '' });
    set(corners, { d: area.map(({ x, y }) => `M${x.toFixed(0)} ${y.toFixed(0)}h0`).join('') });
    set(circle, { r: metres });
  }

  function drawTown(): void {
    outline = walkingArea(school, reach(town, today().walks, limit, bridgeOpen));
    const verdicts = judge(today().homes, outline, limit);
    const shape = (which: readonly { readonly home: Point }[]): string => which.map((entry) => house(entry.home, houseSize)).join('');
    set(lit, { d: shape(verdicts.filter((entry) => entry.entitled)) });
    set(unlit, { d: shape(verdicts.filter((entry) => !entry.entitled)) });
    const r = houseSize * 0.82;
    const refused = verdicts.filter((entry) => entry.entitled !== entry.circle);
    set(wrong, { d: refused.map(({ home: { x, y } }) => `M${(x - r).toFixed(0)} ${y.toFixed(0)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`).join('') });
    write(circleCount, String(refused.length));
    write(areaCount, String(verdicts.filter((entry) => entry.entitled !== entry.area).length));
    write(method, t.method(outline.length));
    bars.style.setProperty('--limit', `${(limit / BAR) * 100}%`);
    set(bridgeDeck, { class: bridgeOpen ? 'w-bridge' : 'w-bridge w-bridge-closed' });
  }

  function reading(): { readonly straight: number; readonly walking: number | null; readonly bus: boolean; readonly path: readonly Point[] } {
    const { straight, walking, path: steps } = journey(town, today().walks, home);
    return { straight, walking, bus: entitled(walking, limit), path: steps };
  }

  function drawHome(): void {
    const now = reading();
    const d = line(now.path);
    set(path, { d });
    set(pathCase, { d });
    set(ruler, { d: line([school, home]) });
    set(mine, { d: house(home, houseSize * 1.65), class: now.bus ? 'w-mine w-mine-lit' : 'w-mine' });
    handle.style.left = `${(home.x / town.width) * 100}%`;
    handle.style.top = `${(home.y / town.height) * 100}%`;
    straightBar.show(now.straight);
    walkingBar.show(now.walking);
    write(verdict, now.bus ? t.bus : t.walks);
    write(comment, t.agreement[agreement({ entitled: now.bus, circle: now.straight >= limit, area: !inside(home, outline) })]);
    set(handle, { 'aria-label': `${t.home}. ${describe()}` });
  }

  function describe(): string {
    const now = reading();
    return t.say(now.bus ? t.bus : t.walks, n.distance(now.straight), now.walking === null ? t.noWay : n.distance(now.walking));
  }
  const announceHome = (): void => live.say(describe());
  const announceTown = (): void => live.say(t.sayTown(Number(circleCount.textContent), Number(areaCount.textContent), town.homes.length));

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

  /* ---------- moving the home ---------- */

  const move = (wish: Point, from?: Point): void => {
    home = settle(town, wish, from);
    drawHome();
    announceHome();
  };
  const toTown = (x: number, y: number): Point => {
    const box = map.getBoundingClientRect();
    return { x: ((x - box.left) / box.width) * town.width, y: ((y - box.top) / box.height) * town.height };
  };
  let grab = { x: 0, y: 0 };
  draggable(scope, handle, {
    start(x, y) {
      const at = toTown(x, y);
      grab = { x: home.x - at.x, y: home.y - at.y };
    },
    move(x, y) {
      const at = toTown(x, y);
      move({ x: at.x + grab.x, y: at.y + grab.y });
    },
  });
  scope.listen(map, 'click', (event) => move(toTown(event.clientX, event.clientY)));
  const STEPS: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  scope.listen(handle, 'keydown', (event) => {
    const step = STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    const size = event.shiftKey ? 250 : 50;
    move({ x: home.x + step[0] * size, y: home.y + step[1] * size }, home);
  });

  trackScale(scope, map, (units) => {
    houseSize = Math.max(92, Math.min(150, units * 9.5));
    drawTown();
    drawHome();
  });
  drawTown();
  drawHome();
  grow(0);
  return () => scope.dispose();
};
