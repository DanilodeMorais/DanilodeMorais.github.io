/** The map of the made-up town: what is always there, and the layers that change with the limit, the bridge and the home. Units are metres. */
import { set, svg, uid } from '../kit.ts';
import { HIGHWAY_HALF_WIDTH, RIVER_HALF_WIDTH, type Point, type Stretch, type Street, type StreetKind, type Town, type Verdict } from '../logic/walking-area.ts';

export interface TownMap {
  readonly element: SVGSVGElement;
  /** Side of a house, in metres. It follows the size of the screen, and counts from the next time the houses are drawn. */
  houseSize: number;
  /** The streets reached within a distance, the outline around them, and the circle of the same radius. */
  showReach(stretches: readonly Stretch[], outline: readonly Point[], metres: number): void;
  showHomes(verdicts: readonly Verdict[]): void;
  /** The visitor's home, the way to it on foot and the ruler of the straight line. */
  showHome(home: Point, path: readonly Point[], getsBus: boolean): void;
  showBridge(open: boolean): void;
  /** The place in the town under a client position. */
  toTown(clientX: number, clientY: number): Point;
}

export interface MapWords { readonly map: string; readonly school: string; readonly bridge: string; readonly footbridge: string }

const line = (points: readonly Point[]): string => points.map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(0)} ${y.toFixed(0)}`).join('');

/** A gabled house standing on its centre. */
function housePath({ x, y }: Point, size: number): string {
  const [half, wall, roof] = [size / 2, size * 0.55, size * 0.5].map((part) => part.toFixed(0));
  return `M${(x - size / 2).toFixed(0)} ${(y + size / 2).toFixed(0)}v${(-size * 0.55).toFixed(0)}l${half} ${(-size * 0.5).toFixed(0)}l${half} ${roof}v${wall}z`;
}

function ringPath({ x, y }: Point, r: number): string {
  return `M${(x - r).toFixed(0)} ${y.toFixed(0)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
}

/** A house as it looks in the legend. `ringed` is one that the circle would refuse. */
export function legendHouse(className: string, ringed: boolean): SVGElement {
  return svg(
    'svg', { class: 'w-key-house', viewBox: '-10 -10 20 20', 'aria-hidden': 'true' },
    svg('path', { class: className, d: housePath({ x: 0, y: 0 }, 13) }),
    ringed && svg('circle', { class: 'w-home-wrong', r: 9 }),
  );
}

export function drawTownMap(town: Town, words: MapWords): TownMap {
  const { width, height, streets, junctions } = town;
  const school = junctions[town.school]!;
  const ends = ({ a, b }: Street): readonly [Point, Point] => [junctions[a]!, junctions[b]!];
  const waysOf = (...kinds: readonly StreetKind[]): string => streets.filter(({ kind }) => kinds.includes(kind)).map((street) => line(ends(street))).join('');
  const label = (at: Point, text: string, dx: number, dy: number, anchor = 'start'): SVGTextElement =>
    svg('text', { class: 'w-label', x: at.x + dx, y: at.y + dy, 'text-anchor': anchor }, text);
  /** A name beside the only street of its kind. */
  const nameOf = (kind: StreetKind, text: string, dx: number, dy: number, anchor?: string): SVGTextElement | null => {
    const street = streets.find((other) => other.kind === kind);
    if (!street) return null;
    const [from, to] = ends(street);
    return label({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, text, dx, dy, anchor);
  };
  const layer = (name: string): SVGPathElement => svg('path', { class: name });

  /* What changes. */
  const area = layer('w-area'), reached = layer('w-reached'), corners = layer('w-corners');
  const circle = svg('circle', { class: 'w-circle', cx: school.x, cy: school.y });
  const bridge = svg('path', { class: 'w-bridge', d: waysOf('bridge') });
  const unlit = layer('w-home-unlit'), lit = layer('w-home-lit'), wrong = layer('w-home-wrong');
  const ruler = layer('w-ruler'), pathCase = layer('w-path-case'), path = layer('w-path'), mine = layer('w-mine');

  const clip = uid('ex-map');
  const element = svg(
    'svg',
    { class: 'w-map', viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': words.map },
    svg('defs', {}, svg('clipPath', { id: clip }, svg('rect', { width, height }))),
    svg(
      'g',
      { 'clip-path': `url(#${clip})` },
      svg('path', { class: 'w-river', d: line(town.river), 'stroke-width': RIVER_HALF_WIDTH * 2 }),
      svg('path', { class: 'w-highway', d: line(town.highway), 'stroke-width': HIGHWAY_HALF_WIDTH * 2 }),
      svg('path', { class: 'w-highway-middle', d: line(town.highway) }),
      svg('path', { class: 'w-streets', d: waysOf('street') }),
      svg('path', { class: 'w-streets w-avenues', d: waysOf('avenue', 'overpass') }),
      area, circle, bridge, reached, corners,
      unlit, lit, wrong,
      ruler, pathCase, path, mine,
      svg('path', { class: 'w-school', d: `M${school.x - 105} ${school.y + 75}v-150h210v150zM${school.x} ${school.y - 75}v-120h95v58h-95` }),
      label(school, words.school, -130, -100, 'end'),
      nameOf('bridge', words.bridge, 60, -150),
      nameOf('overpass', words.footbridge, -130, 130, 'end'),
    ),
  );

  return {
    element,
    houseSize: 110,
    showReach(stretches, outline, metres) {
      set(reached, { d: stretches.map(({ from, to }) => line([from, to])).join('') });
      set(area, { d: outline.length > 2 ? `${line(outline)}z` : '' });
      set(corners, { d: outline.map(({ x, y }) => `M${x.toFixed(0)} ${y.toFixed(0)}h0`).join('') });
      set(circle, { r: metres });
    },
    showHomes(verdicts) {
      const houses = (which: readonly Verdict[]): string => which.map(({ home }) => housePath(home, this.houseSize)).join('');
      set(lit, { d: houses(verdicts.filter(({ entitled }) => entitled)) });
      set(unlit, { d: houses(verdicts.filter(({ entitled }) => !entitled)) });
      set(wrong, { d: verdicts.filter((home) => home.entitled !== home.circle).map(({ home }) => ringPath(home, this.houseSize * 0.82)).join('') });
    },
    showHome(home, steps, getsBus) {
      const d = line(steps);
      set(path, { d });
      set(pathCase, { d });
      set(ruler, { d: line([school, home]) });
      set(mine, { d: housePath(home, this.houseSize * 1.65), class: getsBus ? 'w-mine w-mine-lit' : 'w-mine' });
    },
    showBridge(open) {
      set(bridge, { class: open ? 'w-bridge' : 'w-bridge w-bridge-closed' });
    },
    toTown(clientX, clientY) {
      const box = element.getBoundingClientRect();
      return { x: ((clientX - box.left) / box.width) * width, y: ((clientY - box.top) / box.height) * height };
    },
  };
}
