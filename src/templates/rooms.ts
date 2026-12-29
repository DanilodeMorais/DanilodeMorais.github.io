import type { Room } from '../contracts.ts';
import { svg, type Markup } from './html.ts';
import { bend, line, type Point } from './line.ts';

/**
 * The four rooms as a plain drawing, for browsers that cannot run the 3D section. The street above them is the still image.
 * The line goes down on one side of the building and comes back up on the other. Each drawing carries its stretch of both,
 * at the same place, so that stacked they make one line that runs through the page.
 */
const DOWN = 330;
const UP = 456;
/** Both run on past the drawing; the level they belong to cuts them at its edges. */
const REACH = 1200;

interface Plan {
  /** Where the line goes between coming in from above and leaving. */
  readonly path: readonly Point[];
  readonly inside: Markup;
  readonly last?: boolean;
}

function room({ path, inside, last = false }: Plan): Markup {
  const end = 360 + REACH;
  const lines = last
    ? line(bend([{ x: DOWN, y: -REACH }, ...path, { x: UP, y: -REACH }], 16))
    : svg`${line(bend([{ x: DOWN, y: -REACH }, ...path, { x: DOWN, y: end }], 16))}${line(`M${UP} ${end}V${-REACH}`)}`;
  return svg`<svg class="figure room" viewBox="0 0 470 360" aria-hidden="true" focusable="false">
  <path class="room-air" d="M20 56H420V304H20Z"/>${lines}<path class="thin strong" d="M20 304H${last ? 420 : `${DOWN - 16}M${DOWN + 16} 304H420`}M20 56H${DOWN - 16}M${DOWN + 16} 56H420"/>${inside}</svg>`;
}

const capsule = (x: number, y: number, name = 'solid'): Markup => svg`<rect class="${name}" x="${x - 17}" y="${y - 11}" width="34" height="22" rx="4"/>`;

export const roomDrawings: Readonly<Record<Exclude<Room, 'street'>, Markup>> = {
  gate: room({
    path: [{ x: DOWN, y: 180 }, { x: 80, y: 180 }, { x: 80, y: 258 }, { x: DOWN, y: 258 }],
    inside: svg`<path class="post" d="M190 100V158M190 202V236"/>${capsule(262, 180, 'lamp')}${capsule(136, 180)}<path class="thin dashed" d="M262 166V112H360"/>${capsule(384, 112, 'hollow')}`,
  }),
  queue: room({
    path: [{ x: DOWN, y: 120 }, { x: 70, y: 120 }, { x: 70, y: 240 }, { x: DOWN, y: 240 }],
    inside: svg`${[290, 248, 206, 164, 122].map((x) => capsule(x, 120))}${[110, 152, 194].map((x) => capsule(x, 240))}${capsule(290, 240, 'lamp')}`,
  }),
  worker: room({
    path: [{ x: DOWN, y: 214 }, { x: 60, y: 214 }, { x: 60, y: 266 }, { x: DOWN, y: 266 }],
    inside: svg`<path class="post" d="M120 214V120H250"/><path class="solid" d="M232 120H268V150L250 172L232 150Z"/>${capsule(250, 214, 'lamp')}<circle class="hollow" cx="96" cy="104" r="26"/><path class="thin strong" d="M96 104V88M96 104H108"/>`,
  }),
  ledger: room({
    path: [{ x: DOWN, y: 214 }, { x: 60, y: 214 }, { x: 60, y: 262 }, { x: UP, y: 262 }],
    inside: svg`<path class="thin" d="M60 92H290M60 122H290M60 152H290M60 182H290"/>${[84, 126, 168, 210, 252].map((x) => capsule(x, 107))}${[84, 126, 168].map((x) => capsule(x, 137))}${capsule(210, 137, 'lamp')}`,
    last: true,
  }),
};
