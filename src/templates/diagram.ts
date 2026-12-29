import type { Diagram, DiagramNode, Lang, Localized } from '../contracts.ts';
import { html, svg, type Markup } from './html.ts';
import { bend, line, round, type Point } from './line.ts';
import { widthOf, wrap } from './measure.ts';
import { route, type Box } from './route-edges.ts';

/**
 * An architecture diagram, drawn twice from the same data: across for a wide page, down one rail for a phone.
 * CSS shows one of them. The text list beside them says the same to a screen reader.
 */
type Edge = Diagram['edges'][number];

const LABEL = 19;
const NOTE = 15;
const LINE = 1.18;

interface Sized extends Box {
  readonly node: DiagramNode;
  readonly label: readonly string[];
  readonly note: readonly string[];
}

const measure = (node: DiagramNode, width: number): Omit<Sized, 'x' | 'y'> => {
  const label = wrap(node.label, 'condensed', LABEL, width - 28);
  const note = node.note ? wrap(node.note, 'text', NOTE, width - 28) : [];
  return { node, width, label, note, height: Math.ceil(24 + label.length * LABEL * LINE + (note.length ? 5 + note.length * NOTE * LINE : 0)) };
};

const lines = (content: readonly string[], x: number, y: number, size: number, className: string): Markup[] =>
  content.map((text, index) => svg`<text class="${className}" x="${round(x)}" y="${round(y + index * size * LINE)}">${text}</text>`);

/** The shape says what the box is: clients stand on the surface, queues are open at both ends, stores have a floor. */
function shape({ x, y, width, height, node }: Sized): Markup {
  const [right, bottom] = [x + width, y + height];
  switch (node.kind) {
    case 'queue':
      return svg`<path class="node-fill" d="M${x} ${y}H${right}V${bottom}H${x}Z"/><path class="node-edge" d="M${x} ${y}H${right}M${x} ${bottom}H${right}"/><path class="node-mark" d="M${x + 6} ${y + 8}V${bottom - 8}M${right - 6} ${y + 8}V${bottom - 8}"/>`;
    case 'store':
      return svg`<path class="node-fill node-edge" d="M${x} ${y}H${right}V${bottom}H${x}Z"/><path class="node-floor" d="M${x} ${bottom - 2}H${right}"/>`;
    case 'client':
      return svg`<path class="node-client" d="M${x} ${y}H${right}V${bottom}H${x}Z"/>`;
    case 'external':
      return svg`<path class="node-fill node-edge node-outside" d="M${x} ${y}H${right}V${bottom}H${x}Z"/>`;
    case 'service':
      return svg`<path class="node-fill node-edge" d="M${x} ${y}H${right}V${bottom}H${x}Z"/>`;
  }
}

function box(sized: Sized): Markup {
  const top = sized.y + 12 + LABEL * 0.84;
  const inside = sized.node.kind === 'client' ? 'on-client' : '';
  return svg`<g>${shape(sized)}${lines(sized.label, sized.x + 14, top, LABEL, `node-label ${inside}`)}${lines(sized.note, sized.x + 14, top + sized.label.length * LABEL * LINE + 3, NOTE, `node-note ${inside}`)}</g>`;
}

/** Points along the direction of travel, at the end of the line. */
function arrow(from: Point, to: Point): Markup {
  const angle = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
  return svg`<path class="arrow" transform="translate(${round(to.x)} ${round(to.y)}) rotate(${round(angle)})" d="M0 0L-15 -9V9Z"/>`;
}

const find = (diagram: Diagram, id: string): DiagramNode => {
  const node = diagram.nodes.find((candidate) => candidate.id === id);
  if (!node) throw new Error(`Diagram "${diagram.caption}": an edge names "${id}", which is not a node`);
  return node;
};

/* ---------- across ---------- */

function across(diagram: Diagram): Markup {
  const NODE = 184;
  const MARGIN = 26;
  const columns = 1 + Math.max(...diagram.nodes.map((node) => node.column));
  const rows = 1 + Math.max(...diagram.nodes.map((node) => node.row));
  const longest = Math.max(0, ...diagram.edges.map((edge) => Math.max(0, ...wrap(edge.label ?? '', 'text', NOTE, 104).map((part) => widthOf(part, 'text', NOTE)))));
  const gap = Math.max(84, longest + 44);
  const measured = diagram.nodes.map((node) => measure(node, NODE));
  const heights = Array.from({ length: rows }, (_, row) => Math.max(60, ...measured.filter(({ node }) => node.row === row).map(({ height }) => height)));
  const tops = heights.map((_, row) => MARGIN + heights.slice(0, row).reduce((sum, height) => sum + height + 74, 0));
  const nodes = measured.map((sized): Sized => {
    const { column, row } = sized.node;
    return { ...sized, x: MARGIN + column * (NODE + gap), y: (tops[row] ?? 0) + ((heights[row] ?? 0) - sized.height) / 2 };
  });
  const width = 2 * MARGIN + columns * NODE + (columns - 1) * gap;
  const height = MARGIN + (tops.at(-1) ?? 0) + (heights.at(-1) ?? 0);
  const boxOf = (id: string): Sized => nodes.find(({ node }) => node.id === find(diagram, id).id) as Sized;

  const paths = route(diagram.edges.map((edge) => ({ from: boxOf(edge.from), to: boxOf(edge.to) })), nodes, { width, height });
  const taken: Box[] = [...nodes];
  const drawn = diagram.edges.map((edge, index) => {
    const points = paths[index] ?? [];
    return { points, label: edge.label ? placeLabel(edge.label, points, paths, taken) : null };
  });
  return svg`<svg class="diagram-across" viewBox="0 0 ${width} ${round(height)}" aria-hidden="true" focusable="false">
    ${drawn.map(({ points }) => line(bend(points, 12)))}
    ${drawn.map(({ points }) => points.length > 1 && arrow(points.at(-2) as Point, points.at(-1) as Point))}
    ${nodes.map(box)}
    ${drawn.map(({ label }) => label)}
  </svg>`;
}

/** Tries positions beside each stretch of the edge and takes the first that covers nothing. */
function placeLabel(text: string, points: readonly Point[], paths: readonly (readonly Point[])[], taken: Box[]): Markup {
  const parts = wrap(text, 'text', NOTE, 104);
  const width = Math.max(...parts.map((part) => widthOf(part, 'text', NOTE))) + 6;
  const height = parts.length * NOTE * LINE + 2;
  const stretches = points.slice(1).map((to, index) => ({ from: points[index] as Point, to })).sort((a, b) => length(b) - length(a));
  const candidates = stretches.flatMap(({ from, to }) =>
    [0.5, 0.35, 0.65, 0.2, 0.8].flatMap((share) => {
      const at = { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
      return Math.abs(to.y - from.y) < 1
        ? [{ x: at.x - width / 2, y: at.y - height - 9 }, { x: at.x - width / 2, y: at.y + 9 }]
        : [{ x: at.x + 11, y: at.y - height / 2 }, { x: at.x - width - 11, y: at.y - height / 2 }];
    }),
  );
  const lineBoxes = paths.flatMap((path) => path.slice(1).map((to, index) => around(path[index] as Point, to)));
  const cost = (spot: Point): number => {
    const label = { ...spot, width, height };
    return taken.filter((other) => overlap(label, other)).length * 10 + lineBoxes.filter((other) => overlap(label, other)).length;
  };
  const best = candidates.reduce((winner, spot) => (cost(spot) < cost(winner) ? spot : winner), candidates[0] ?? { x: 0, y: 0 });
  taken.push({ ...best, width, height });
  return svg`<g>${lines(parts, best.x + 3, best.y + NOTE * 0.9, NOTE, 'edge-label')}</g>`;
}

const length = ({ from, to }: { from: Point; to: Point }): number => Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
const around = (from: Point, to: Point): Box => ({ x: Math.min(from.x, to.x) - 5, y: Math.min(from.y, to.y) - 5, width: Math.abs(to.x - from.x) + 10, height: Math.abs(to.y - from.y) + 10 });
const overlap = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/* ---------- down ---------- */

const FROM: Localized = { en: 'from', pt: 'de' };

/**
 * On a phone every box is a stop on one rail. Neighbours are joined by the rail itself; longer connections leave it
 * and come back on the left, one lane per destination, and the gap above each stop says what arrives there and from where.
 */
function down(diagram: Diagram, lang: Lang): Markup {
  const LANE = 15;
  const order = sequence(diagram);
  const position = (id: string): number => order.findIndex((node) => node.id === find(diagram, id).id);
  const isStep = (edge: Edge): boolean => position(edge.to) === position(edge.from) + 1;
  const loose = diagram.edges.filter((edge) => !isStep(edge));
  const spans = [...new Set(loose.map((edge) => edge.to))].map((to): Span => {
    const from = loose.filter((edge) => edge.to === to).map((edge) => edge.from);
    const stops = [to, ...from].map(position);
    return { to, from, top: Math.min(...stops), bottom: Math.max(...stops) };
  });
  const lanes = assignLanes(spans);
  const left = 10 + (lanes.size ? 1 + Math.max(...lanes.values()) : 0) * LANE;
  const width = 352;
  const rail = left + 24;

  let y = 6;
  const arrivals: Markup[] = [];
  const nodes = order.map((node, index): Sized => {
    const said = diagram.edges.filter((edge) => edge.to === node.id).flatMap((edge) => {
      const source = isStep(edge) ? '' : `${FROM[lang]} ${find(diagram, edge.from).label}`;
      const words = source && edge.label ? `${source}: ${edge.label}` : source || edge.label;
      return words ? wrap(words, 'text', NOTE, width - rail - 20) : [];
    });
    if (index > 0) y += 20;
    arrivals.push(...lines(said, rail + 16, y + NOTE * 0.5, NOTE, 'edge-label'));
    y += said.length * NOTE * LINE + (index > 0 ? 16 : said.length ? 8 : 0);
    const sized = { ...measure(node, width - left - 2), x: left, y: Math.round(y) };
    y = sized.y + sized.height;
    return sized;
  });
  const at = (id: string): Sized => nodes[position(id)] as Sized;

  const steps = diagram.edges.filter(isStep).map((edge) => {
    const [from, to] = [at(edge.from), at(edge.to)];
    return svg`${line(`M${rail} ${from.y + from.height}V${to.y - 6}`)}${arrow({ x: rail, y: 0 }, { x: rail, y: to.y })}`;
  });
  const loops = [...lanes].map(([span, lane]) => {
    const to = at(span.to);
    const x = left - 14 - lane * LANE;
    const arrive = to.y + to.height * 0.34;
    const branches = span.from.map((id) => {
      const from = at(id);
      const leave = from.y + from.height * 0.68;
      return line(bend([{ x: from.x, y: leave }, { x, y: leave }, { x, y: arrive }, { x: to.x - 5, y: arrive }], 8), 'line-thin');
    });
    return svg`${branches}${arrow({ x, y: arrive }, { x: to.x, y: arrive })}`;
  });
  return svg`<svg class="diagram-down" viewBox="0 0 ${width} ${Math.round(y + 6)}" aria-hidden="true" focusable="false">${loops}${steps}${nodes.map(box)}${arrivals}</svg>`;
}

/** Orders the stops so that the main flow reads downwards: starts from the columns and moves boxes, alone or together with their neighbours, while the drawing gets simpler. */
function sequence(diagram: Diagram): readonly DiagramNode[] {
  const cost = (order: readonly DiagramNode[]): number => {
    const place = new Map(order.map((node, index) => [node.id, index]));
    return diagram.edges.reduce((sum, edge) => {
      const distance = (place.get(edge.to) ?? 0) - (place.get(edge.from) ?? 0);
      return sum + (distance === 1 ? 0 : distance > 0 ? 4 + distance : 7 - distance);
    }, 0);
  };
  let best = [...diagram.nodes].sort((a, b) => a.column - b.column || a.row - b.row);
  for (let improved = true; improved; ) {
    improved = false;
    for (let size = 1; size < best.length; size++) {
      for (let from = 0; from + size <= best.length; from++) {
        for (let to = 0; to + size <= best.length; to++) {
          const moved = best.toSpliced(from, size).toSpliced(to, 0, ...best.slice(from, from + size));
          if (cost(moved) < cost(best)) {
            best = moved;
            improved = true;
          }
        }
      }
    }
  }
  return best;
}

interface Span {
  readonly to: string;
  readonly from: readonly string[];
  readonly top: number;
  readonly bottom: number;
}

/** Interval colouring: two connections that pass the same height never share a lane. The short ones stay close to the boxes. */
function assignLanes(spans: readonly Span[]): ReadonlyMap<Span, number> {
  const lanes = new Map<Span, number>();
  for (const span of [...spans].sort((a, b) => a.bottom - a.top - (b.bottom - b.top))) {
    let lane = 0;
    while ([...lanes].some(([other, used]) => used === lane && other.top <= span.bottom && span.top <= other.bottom)) lane++;
    lanes.set(span, lane);
  }
  return lanes;
}

/* ---------- both ---------- */

const TO: Localized = { en: 'to', pt: 'para' };

export function diagramFigure(diagram: Diagram, lang: Lang): Markup {
  return html`<figure class="diagram">
    ${across(diagram)}
    ${down(diagram, lang)}
    <ul class="hidden">${diagram.edges.map((edge) => html`<li>${find(diagram, edge.from).label} ${TO[lang]} ${find(diagram, edge.to).label}${edge.label && `: ${edge.label}`}</li>`)}</ul>
    <figcaption>${diagram.caption}</figcaption>
  </figure>`;
}
