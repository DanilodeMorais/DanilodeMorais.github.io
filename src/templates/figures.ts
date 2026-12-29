import type { CaseStudy, Lang, Localized } from '../contracts.ts';
import { svg, type Markup } from './html.ts';
import { bend, line, round, type Point } from './line.ts';
import { widthOf } from './measure.ts';
import { LIMIT, walkingArea } from './walking-area.ts';

/**
 * One drawing per case study, taken from its subject. In each of them the orange line is the thing the system protects:
 * the real walking limit, the message that must stay whole, the best bid, the bid that must not be sent, the queue of changes.
 * They repeat what the text says, so they are hidden from screen readers.
 */
type Figure = (lang: Lang) => Markup;

const words = {
  straight: { en: '2 km in a straight line', pt: '2 km em linha reta' },
  onFoot: { en: '2 km on foot', pt: '2 km a pé' },
  school: { en: 'School', pt: 'Escola' },
  firstRead: { en: 'first read', pt: 'primeira leitura' },
  secondRead: { en: 'second read', pt: 'segunda leitura' },
  oneMessage: { en: 'one message', pt: 'uma mensagem' },
  start: { en: 'start', pt: 'início' },
  length: { en: 'length', pt: 'tamanho' },
  type: { en: 'type', pt: 'tipo' },
  device: { en: 'device', pt: 'aparelho' },
  serial: { en: 'serial', pt: 'série' },
  check: { en: 'check', pt: 'conferência' },
  end: { en: 'end', pt: 'fim' },
  deadline: { en: 'deadline', pt: 'prazo' },
  moved: { en: 'moves with a late bid', pt: 'avança com lance no fim' },
  notSent: { en: 'not sent', pt: 'não enviado' },
  portal: { en: 'portal', pt: 'portal' },
  waiting: { en: 'no signal', pt: 'sem sinal' },
  paid: { en: 'paid', pt: 'pago' },
  due: { en: 'due', pt: 'a pagar' },
} satisfies Record<string, Localized>;

const text = (x: number, y: number, content: string, anchor: 'start' | 'middle' | 'end' = 'start', className = ''): Markup =>
  svg`<text class="${className}" x="${round(x)}" y="${round(y)}" text-anchor="${anchor}">${content}</text>`;

const drawing = (name: string, width: number, height: number, body: Markup): Markup =>
  svg`<svg class="figure figure-${name}" viewBox="0 0 ${width} ${height}" aria-hidden="true" focusable="false">${body}</svg>`;

/* School transport: the circle on the map against the walk that a child can really do. */
const schoolTransport: Figure = (lang) => {
  const area = walkingArea();
  const { school } = area;
  const top = school.y - LIMIT;
  return drawing('walk', 632, 524, svg`
    <path class="water" d="${area.river}"/>
    <path class="thin faint" d="${area.far}"/>
    <path class="street" d="${area.near}"/>
    <circle class="thin dashed" cx="${round(school.x)}" cy="${round(school.y)}" r="${LIMIT}"/>
    ${area.homes.map((home) => svg`<rect class="${home.inside ? 'lamp' : 'hollow'}" x="${home.x - 5}" y="${home.y - 5}" width="10" height="10"/>`)}
    ${line(area.outline)}
    <g transform="translate(${round(school.x)} ${round(school.y)})"><path class="solid" d="M-22 16V-8H-9V-20L0 -29L9 -20V-8H22V16Z"/><path class="ground-fill" d="M-4 16V4H4V16ZM-17 -1H-11V6H-17ZM11 -1H17V6H11ZM-3 -17H3V-11H-3Z"/></g>
    <path class="thin" d="M${round(school.x + 74)} ${round(top + 11)}L${round(school.x + 118)} ${round(top - 10)}"/>
    ${text(school.x + 124, top - 4, words.straight[lang])}
    <path class="thin" d="M${round(school.x - 96)} ${round(school.y + 128)}l-34 40"/>
    ${text(school.x - 128, school.y + 188, words.onFoot[lang], 'middle')}`);
};

/** CRC-16/X-25, the check that this family of trackers puts at the end of each message. */
export function crc(bytes: readonly number[]): number {
  let value = 0xffff;
  for (const byte of bytes) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0x8408 : value >>> 1;
  }
  return value ^ 0xffff;
}

/* Fleet telemetry: one message that the network delivered in two reads. */
export function trackerMessage(): readonly { readonly part: 'start' | 'length' | 'type' | 'device' | 'serial' | 'check' | 'end'; readonly bytes: readonly number[] }[] {
  const length = [0x0d];
  const type = [0x01];
  const device = [0x01, 0x23, 0x45, 0x67, 0x89, 0x01, 0x23, 0x45];
  const serial = [0x00, 0x01];
  const check = crc([...length, ...type, ...device, ...serial]);
  return [
    { part: 'start', bytes: [0x78, 0x78] },
    { part: 'length', bytes: length },
    { part: 'type', bytes: type },
    { part: 'device', bytes: device },
    { part: 'serial', bytes: serial },
    { part: 'check', bytes: [check >>> 8, check & 0xff] },
    { part: 'end', bytes: [0x0d, 0x0a] },
  ];
}

const FIRST_READ = 9;

interface Cell extends Point {
  readonly byte: string;
}

function trackerFrame(lang: Lang, cell: number, place: (index: number) => Point): Markup {
  let index = 0;
  const cells: Cell[] = [];
  const labels = trackerMessage().map(({ part, bytes }) => {
    const first = index;
    for (const byte of bytes) cells.push({ ...place(index++), byte: byte.toString(16).toUpperCase().padStart(2, '0') });
    // A part that the network cut in two gets its label on the longer half.
    const pieces = [first, index - 1].map(place);
    const [from, to] = pieces as [Point, Point];
    const whole = from.y === to.y && to.x - from.x < cell * bytes.length;
    const start = whole ? from : place(FIRST_READ - 1).y === from.y && FIRST_READ - first >= index - FIRST_READ ? from : place(FIRST_READ);
    const end = whole ? to : start === from ? place(FIRST_READ - 1) : to;
    const middle = (start.x + end.x + cell) / 2;
    const fits = widthOf(words[part][lang], 'condensed', 16) < end.x - start.x + cell;
    return svg`<path class="thin" d="M${round(start.x + 3)} ${start.y - 13}V${start.y - 18}H${round(end.x + cell - 5)}V${start.y - 13}"/>${fits && text(middle - 1, start.y - 27, words[part][lang], 'middle', 'small')}`;
  });
  return svg`${labels}${cells.map(({ x, y, byte }) => svg`<rect class="byte" x="${round(x)}" y="${y}" width="${cell - 4}" height="${round(cell * 1.18)}"/>${text(x + cell / 2 - 2, y + cell * 0.77, byte, 'middle', 'byte-text')}`)}`;
}

const fleetTelemetry: Figure = (lang) => {
  const GAP = 74;
  const wide = (index: number): Point => ({ x: 96 + index * 58 + (index < FIRST_READ ? 0 : GAP), y: 62 });
  const cut = wide(FIRST_READ - 1).x + 58 + GAP / 2 - 2;
  const tall = (index: number): Point => (index < FIRST_READ ? { x: 4 + index * 39, y: 62 } : { x: 4 + (index - FIRST_READ) * 39, y: 238 });
  return svg`${drawing('frame-wide', 1300, 214, svg`
      <path class="thin faint" d="M0 61H72V131H0M1300 61H1228V131H1300"/>
      ${trackerFrame(lang, 58, wide)}
      <path class="thin dashed" d="M${cut} 20V150"/>
      ${line(bend([{ x: -10, y: 164 }, { x: 1310, y: 164 }], 0))}
      <path class="solid" d="M96 152h8v24h-8zM${wide(17).x + 46} 152h8v24h-8z"/>
      ${text(116, 204, words.oneMessage[lang])}
      ${text(cut - 14, 14, words.firstRead[lang], 'end')}${text(cut + 14, 14, words.secondRead[lang])}`)}
    ${drawing('frame-tall', 358, 344, svg`
      ${trackerFrame(lang, 39, tall)}
      ${line(bend([{ x: 4, y: 128 }, { x: 350, y: 128 }, { x: 350, y: 148 }, { x: -8, y: 148 }], 8))}
      ${line(bend([{ x: -8, y: 304 }, { x: 366, y: 304 }], 0))}
      ${text(4, 10, words.firstRead[lang])}${text(4, 186, words.secondRead[lang])}
      ${text(4, 336, words.oneMessage[lang])}`)}`;
};

/* Public auction: the best price only goes down, and a bid at the end moves the deadline. */
const publicAuction: Figure = (lang) => {
  const bids = [[0, 34], [52, 78], [80, 104], [146, 152], [168, 204], [196, 226], [262, 288], [300, 330], [352, 392], [404, 424]] as const;
  const points: Point[] = [{ x: -8, y: 34 }];
  for (const [x, y] of bids.slice(1)) points.push({ x, y: points.at(-1)?.y ?? 0 }, { x, y });
  points.push({ x: 470, y: 424 });
  const deadlines = [292, 380, 470];
  return drawing('ladder', 500, 512, svg`
    ${bids.map(([x, y], index) => svg`<path class="thin faint" d="M${x} ${y}H500"/>${text(494, y - 7, String(index + 1), 'end', 'small faint-text')}`)}
    ${deadlines.map((x, index) => svg`<path class="thin ${index < 2 ? 'dashed' : 'strong'}" d="M${x} 0V462"/>`)}
    ${deadlines.slice(1).map((x, index) => svg`<path class="thin strong" d="M${(deadlines[index] ?? 0) + 8} 458H${x - 8}m-8 -6l8 6l-8 6"/>`)}
    ${line(bend(points, 7))}
    ${bids.slice(1).map(([x, y]) => svg`<circle class="solid" cx="${x}" cy="${y}" r="5.5"/>`)}
    <circle class="lamp" cx="470" cy="424" r="10"/>
    ${text(470, 492, words.deadline[lang], 'end')}${text(286, 492, words.moved[lang], 'end', 'small')}`);
};

/* Tender assistant: thirteen checks in a fixed order; one "no" and the bid stays here. */
const tenderAssistant: Figure = (lang) => {
  const CHECKS = 13;
  const STOP = 9;
  const x = (index: number): number => 40 + index * 40;
  return drawing('checks', 640, 176, svg`
    ${Array.from({ length: CHECKS }, (_, index) => {
      const at = x(index);
      const open = index < STOP;
      return svg`<path class="${open ? 'post' : index === STOP ? 'post shut' : 'post faint'}" d="${index === STOP ? `M${at} 30V116` : `M${at} 30V52M${at} 94V116`}"/>${text(at, 142, String(index + 1), 'middle', index > STOP ? 'small faint-text' : 'small')}`;
    })}
    <path class="thin dashed faint" d="M${x(STOP) + 14} 73H590"/>
    ${line(`M-10 73H${x(STOP) - 22}`)}
    <rect class="lamp" x="${x(STOP) - 34}" y="60" width="28" height="26" rx="3"/>
    <path class="thin faint" d="M596 46H634V100H596Z"/>
    ${text(x(STOP), 18, words.notSent[lang], 'middle')}${text(634, 126, words.portal[lang], 'end', 'small faint-text')}`);
};

/* Offline finance: two phones change the same bill without a signal, and agree later. */
const phone = (x: number, y: number, state: Markup): Markup => svg`<g transform="translate(${x} ${y})">
  <rect class="phone" x="1.5" y="1.5" width="165" height="311" rx="16"/><path class="thin" d="M66 16H102"/>
  <path class="thin faint" d="M18 62H110M18 78H76M18 226H128M18 242H92M18 270H118M18 286H70"/>${state}</g>`;

const offlineFinance: Figure = (lang) => {
  const bill = (label: string, paid: boolean): Markup => svg`<rect class="${paid ? 'lamp' : 'bill'}" x="14" y="106" width="140" height="88" rx="3"/>${text(28, 140, 'R$ 142', 'start', paid ? 'on-lamp big' : 'big')}${text(28, 172, label, 'start', paid ? 'on-lamp' : '')}`;
  return drawing('phones', 640, 330, svg`
    ${phone(8, 8, bill(words.paid[lang], true))}${phone(464, 8, bill(words.due[lang], false))}
    ${line('M176 158H276')}${line('M364 158H464')}
    <path class="thin" d="M302 138l12 40M326 138l12 40"/>
    <rect class="solid" x="196" y="148" width="26" height="20" rx="3"/><rect class="solid" x="234" y="148" width="26" height="20" rx="3"/><rect class="solid" x="398" y="148" width="26" height="20" rx="3"/>
    ${text(320, 116, words.waiting[lang], 'middle')}`);
};

export const caseFigures: Readonly<Record<CaseStudy['key'], Figure>> = {
  'school-transport': schoolTransport,
  'fleet-telemetry': fleetTelemetry,
  'public-auction': publicAuction,
  'tender-assistant': tenderAssistant,
  'offline-finance': offlineFinance,
};
