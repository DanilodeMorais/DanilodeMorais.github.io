/**
 * The ground beside the list of gates: a shaft with one door per gate, a side tunnel to a person, the room of the
 * auction at the end, and the bid that goes down. It is measured from the list, so each door sits beside its words.
 */
import { hatch, set, svg, uid } from '../kit.ts';
import { ORDER, type Decision, type GateId } from '../logic/bid-gate.ts';

/** The elements the drawing lines up with. */
export interface GateList {
  readonly stage: HTMLElement;
  readonly top: HTMLElement;
  readonly levels: readonly { readonly gate: GateId; readonly element: HTMLElement }[];
  readonly room: HTMLElement;
  readonly person: HTMLElement;
}

export type GateState = 'passed' | 'stopping' | 'ahead';

export interface Shaft {
  /** Length of the way the current bid makes. */
  readonly length: number;
  /** Distance at which the bid is just above a gate. */
  before(gate: GateId): number;
  /** What the bid has done to a gate after a distance. */
  stateOf(gate: GateId, distance: number): GateState;
  move(distance: number): void;
}

interface Box { readonly top: number; readonly bottom: number }

/** Where everything goes, in pixels from the top left corner of the stage. */
interface Plan {
  readonly width: number;
  readonly height: number;
  readonly wide: boolean;
  readonly gap: number;
  readonly shaft: number;
  /** The middle of the side tunnel's shaft and of the main one. */
  readonly side: number;
  readonly main: number;
  readonly surface: number;
  readonly start: number;
  readonly room: Box;
  readonly person: Box;
  readonly capsule: { readonly width: number; readonly height: number };
  doorOf(gate: GateId): number;
  /** Where the bid waits above a closed door. */
  haltAt(gate: GateId): number;
}

function measure({ stage, top, levels, room, person }: GateList): Plan | null {
  const width = parseFloat(getComputedStyle(stage).getPropertyValue('--shaft')), height = stage.clientHeight;
  if (!width || !height) return null;
  const wide = width > 150;
  const shaft = wide ? 86 : 32, gap = (width - shaft * 2) / 3;
  const capsule = { width: wide ? 74 : 24, height: wide ? 26 : 18 };
  const middle = (node: HTMLElement): number => node.offsetTop + node.offsetHeight / 2;
  const inside = (node: HTMLElement, floor: number): Box => ({ top: node.offsetTop + 10, bottom: node.offsetTop + node.offsetHeight - floor });
  const doors = new Map(levels.map(({ gate, element }) => [gate, middle(element) + 16] as const));
  const surface = top.offsetTop + top.offsetHeight;
  const doorOf = (gate: GateId): number => doors.get(gate) ?? 0;
  return {
    width, height, wide, gap, shaft, capsule, surface, doorOf,
    side: gap + shaft / 2, main: gap * 2 + shaft * 1.5,
    start: wide ? middle(top) : surface - 16,
    room: inside(room, 10), person: inside(person, 12),
    haltAt: (gate) => doorOf(gate) - capsule.height / 2 - 5,
  };
}

/** The way of this bid: down to the room, to the gate that stopped it, or through the side tunnel to a person. */
function wayOf({ outcome, stoppedAt }: Decision, plan: Plan) {
  const { main, side, start, room, person, capsule, haltAt } = plan;
  const points: [number, number][] = [[main, start]];
  if (outcome === 'sent') points.push([main, room.bottom - capsule.height / 2 - 4]);
  else {
    const y = haltAt(stoppedAt ?? 'human-check');
    points.push([main, y]);
    if (outcome === 'person') points.push([side, y], [side, person.top + 14]);
  }
  const lengths = points.slice(1).map(([x, y], i) => Math.abs(x - (points[i]?.[0] ?? 0)) + Math.abs(y - (points[i]?.[1] ?? 0)));
  return {
    path: points.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(''),
    length: lengths.reduce((sum, part) => sum + part, 0),
    /** The point at a distance from the start. */
    at(distance: number): readonly [number, number] {
      let rest = distance, i = 0;
      while (i < lengths.length - 1 && rest > (lengths[i] ?? 0)) rest -= lengths[i++] ?? 0;
      const from = points[i] ?? [main, start], to = points[i + 1] ?? from;
      const ratio = lengths[i] ? rest / (lengths[i] ?? 1) : 0;
      return [from[0] + (to[0] - from[0]) * ratio, from[1] + (to[1] - from[1]) * ratio];
    },
  };
}

/** Ground, with the shafts, the side tunnels and the two rooms cut out of it. */
function drawGround({ width, height, surface, gap, shaft, main, side, room, person, capsule, haltAt }: Plan, pattern: string): SVGElement {
  const cut = (x: number, y: number, w: number, h: number): string => `M${x} ${y}h${w}v${h}h${-w}z`;
  const tunnel = capsule.height + 10, first = haltAt('human-check') - tunnel / 2;
  const holes = [
    cut(main - shaft / 2, surface, shaft, room.top - surface + 1),
    cut(side - shaft / 2, first, shaft, person.top - first + 1),
    ...ORDER.map((gate) => cut(side, haltAt(gate) - tunnel / 2, main - side, tunnel)),
    cut(main - shaft / 2, room.top, shaft, room.bottom - room.top),
    cut(gap, person.top, width - gap * 2, person.bottom - person.top),
  ];
  const earth = { y: surface, width, height: height - surface };
  return svg('g', {}, svg('rect', { ...earth, class: 'earth' }), svg('rect', { ...earth, fill: `url(#${pattern})` }), svg('path', { d: holes.join(''), class: 'cut' }));
}

/** Somebody at a desk, under a lamp that is lit when they are called. */
function drawPerson({ width, wide, gap, person: { top, bottom: floor } }: Plan): SVGElement {
  const chair = width / 2 + (wide ? 34 : 14);
  return svg(
    'g', { class: 'person' },
    svg('path', { d: `M${chair - 9} ${top + 14}L${gap + 4} ${floor}H${width - gap - 4}L${chair + 9} ${top + 14}z`, class: 'light' }),
    svg('path', { d: `M${chair} ${top}v7m-10 7h20l-5-7h-10z`, class: 'shade' }),
    svg(
      'g', { transform: `translate(${chair} ${floor}) scale(${wide ? 1.25 : 0.95})`, class: 'figure' },
      svg('circle', { cx: 12, cy: -37, r: 6 }),
      svg('path', { d: 'M5 0v-12h3v-13q0-4 4-4h3q5 0 5 5v24h-4v-12h-6v12zM8-25l-15 5 1 3 16-3z' }),
      svg('path', { d: 'M-26-16H2v3h-3V0h-3v-13h-15V0h-3v-13h-4z', class: 'desk' }),
      svg('path', { d: 'M-22-31h13v12h-13z', class: 'screen' }),
    ),
  );
}

/** Two leaves, which drop against the walls to let the bid through. */
function drawDoor({ main, shaft, wide, doorOf }: Plan, gate: GateId): SVGElement {
  const y = doorOf(gate), half = shaft / 2, left = main - half, right = main + half;
  const leaf = (at: number, x: number, side: string): SVGElement =>
    svg('g', { transform: `translate(${at} ${y})` }, svg('rect', { x, y: 0, width: half - 1, height: wide ? 6 : 4, class: `leaf ${side}` }));
  const posts = svg('path', { d: `M${left - 6} ${y - 5}h6v16h-6zM${right} ${y - 5}h6v16h-6z`, class: 'post' });
  return svg('g', { class: 'door' }, leaf(left, 0, 'is-left'), leaf(right, 1 - half, 'is-right'), posts);
}

/** Draws the shaft for the current size and decision. Null while the stage has no size. */
export function drawShaft(drawing: SVGSVGElement, list: GateList, decision: Decision, price: string): Shaft | null {
  const plan = measure(list);
  if (!plan) return null;
  const { width, height, wide, main, shaft, surface, start, room, capsule, haltAt } = plan;
  const way = wayOf(decision, plan);
  const pattern = uid('gate-hatch');
  const arrival = svg('rect', { x: main - shaft / 2, y: room.top, width: shaft, height: room.bottom - room.top, class: 'arrival' });
  const person = drawPerson(plan);
  const line = svg('path', { d: way.path, class: 'line', 'stroke-dasharray': `${way.length} ${way.length}` });
  const doors = ORDER.map((gate) => ({ gate, node: drawDoor(plan, gate) }));
  const bid = svg(
    'g', { class: 'bid' },
    svg('rect', { x: -capsule.width / 2, y: -capsule.height / 2, width: capsule.width, height: capsule.height, rx: 3 }),
    wide ? svg('text', { y: 6, 'text-anchor': 'middle' }, price) : null,
  );

  set(drawing, { viewBox: `0 0 ${width} ${height}`, width, height });
  drawing.style.setProperty('--thick', `${wide ? 6 : 4}px`);
  drawing.replaceChildren(
    svg('defs', {}, hatch(pattern, { gap: 8, colour: '#2f5b6f' })),
    drawGround(plan, pattern), arrival, person,
    svg('path', { d: `M${main} ${start}V${room.bottom - capsule.height}`, class: 'rail' }), line,
    ...doors.map(({ node }) => node),
    svg('line', { x2: width, y1: surface, y2: surface, class: 'surface' }), bid,
  );

  const before = (gate: GateId): number => haltAt(gate) - start;
  const stateOf = (gate: GateId, distance: number): GateState => {
    if (decision.passed.includes(gate) && distance > before(gate) - 14) return 'passed';
    return gate === decision.stoppedAt && distance >= before(gate) - 1 ? 'stopping' : 'ahead';
  };
  return {
    length: way.length,
    before,
    stateOf,
    move(distance) {
      const covered = Math.min(distance, way.length), arrived = distance >= way.length;
      set(bid, { transform: `translate(${way.at(covered).join(' ')})` });
      set(line, { 'stroke-dashoffset': way.length - covered });
      for (const { gate, node } of doors) {
        const state = stateOf(gate, distance);
        node.classList.toggle('is-open', state === 'passed');
        node.classList.toggle('is-stopping', state === 'stopping');
      }
      arrival.classList.toggle('is-lit', arrived && decision.outcome === 'sent');
      person.classList.toggle('is-lit', arrived && decision.outcome === 'person');
    },
  };
}
