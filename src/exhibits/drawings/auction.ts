/**
 * The timeline of the auction: three bids cross the network, then the server and the database each decide in a lane of
 * their own. Time runs left to right for both. The orange line is the best value, which should only ever go down.
 */
import { hatch, set, svg, uid, write } from '../kit.ts';
import { RULES, valueAt, type Bid, type LaneResult, type RefereeAttempt, type ServerAttempt, type SupplierId } from '../logic/auction-referee.ts';

/** The stretch of simulated time on the drawing, in milliseconds. The published end is at 0. */
export const FROM = -460, TO = 880;

export interface Model {
  readonly bids: readonly Bid[];
  readonly server: LaneResult<ServerAttempt>;
  readonly referee: LaneResult<RefereeAttempt>;
}

export interface TimelineWords {
  supplier(id: string): string;
  readonly server: string;
  readonly referee: string;
  readonly how: { readonly server: string; readonly referee: string };
  readonly end: string;
  readonly closed: string;
  readonly best: string;
  bestSoFar(value: string): string;
  saw(value: string): string;
  slowClock(ms: string): string;
  endMoved(ms: string): string;
  readonly endKept: string;
  /** For narrow screens. */
  readonly short: { slow(ms: string): string; moved(ms: string): string };
  readonly mark: { saved(n: number, value: string): string; best(value: string): string; readonly late: string };
}

export interface Formats {
  plain(value: number): string;
  ms(value: number): string;
  money(value: number): string;
  seconds(value: number): string;
}

export interface Drawing {
  /** Shows the drawing as it stands at a simulated instant. */
  seek(time: number): void;
  /** Simulated time under a client x coordinate. */
  timeAt(clientX: number): number;
}

/* ---------- sizes, in pixels ---------- */

const ORDER: readonly SupplierId[] = ['A', 'B', 'C'];
const ROW = 30, HEAD = 34, TITLE = 40, STRIP = 28, STAIRS = 92, RIGHT = 14;
const ROOM = STRIP + ROW * 3 + STAIRS;
const NETWORK_TOP = HEAD + 4;
const SERVER_TOP = NETWORK_TOP + ROW * 3 + TITLE + 6;
const REFEREE_TOP = SERVER_TOP + ROOM + TITLE;
const HEIGHT = REFEREE_TOP + ROOM + 14;

const rowOf = (top: number, id: SupplierId): number => top + ROW * (ORDER.indexOf(id) + 0.5);

/** What every part of the drawing needs: where things go, how they are written and which layer they sit on. */
interface Sheet {
  readonly t: TimelineWords;
  readonly format: Formats;
  readonly compact: boolean;
  readonly left: number;
  readonly right: number;
  readonly ids: { readonly hatch: string; readonly wait: string; readonly clip: string };
  /** From behind to in front. What is in `marks` appears as the replay passes over it. */
  readonly back: SVGElement;
  readonly marks: SVGElement;
  readonly front: SVGElement;
  x(at: number): number;
  /** Runs on every frame, with the simulated time. */
  onTime(update: (time: number) => void): void;
}

interface Lane {
  readonly top: number;
  readonly name: string;
  readonly result: LaneResult<ServerAttempt | RefereeAttempt>;
  readonly isReferee: boolean;
}

const text = (content: string, [x, y]: readonly [number, number], className = '', anchor = 'start'): SVGTextElement =>
  svg('text', { x, y, class: className, 'text-anchor': anchor }, content);

/** Hides a node until the replay reaches its instant. */
function appearAt<N extends SVGElement>({ onTime }: Sheet, at: number, node: N): N {
  onTime((now) => node.classList.toggle('is-later', now < at));
  return node;
}

/** Draws the model into `canvas` for a given width. Everything is drawn again when either changes. */
export function drawTimeline(canvas: SVGSVGElement, width: number, { bids, server, referee }: Model, t: TimelineWords, format: Formats): Drawing {
  const updates: ((time: number) => void)[] = [];
  const compact = width < 640;
  const left = compact ? 28 : 112, right = width - RIGHT;
  const sheet: Sheet = {
    t, format, compact, left, right,
    ids: { hatch: uid('auction-hatch'), wait: uid('auction-wait'), clip: uid('auction-clip') },
    back: svg('g'), marks: svg('g'), front: svg('g'),
    x: (at) => left + ((Math.min(Math.max(at, FROM), TO) - FROM) / (TO - FROM)) * (right - left),
    onTime: (update) => updates.push(update),
  };
  const { ids, back, marks, front, x, onTime } = sheet;

  const reveal = svg('rect', { x: 0, y: 0, height: HEIGHT, width });
  onTime((now) => set(reveal, { width: now >= TO ? width : x(now) }));
  set(marks, { 'clip-path': `url(#${ids.clip})` });

  drawScale(sheet);
  for (const bid of bids) drawFlight(sheet, bid);
  const lowest = Math.min(...bids.map((bid) => bid.value), RULES.openingBest - 6);
  for (const lane of [
    { top: SERVER_TOP, name: t.server, result: server, isReferee: false },
    { top: REFEREE_TOP, name: t.referee, result: referee, isReferee: true },
  ]) {
    drawRoom(sheet, lane);
    for (const attempt of lane.result.attempts) drawAttempt(sheet, lane, attempt);
    drawBestValue(sheet, lane, lowest);
  }
  // The published end crosses everything.
  back.append(svg('line', { x1: x(0), x2: x(0), y1: HEAD - 8, y2: HEIGHT - 14, class: 'end' }), text(t.end, [x(0), HEAD - 14], 'end-label', 'middle'));

  const now = svg('line', { y1: HEAD, y2: HEIGHT - 14, class: 'now' });
  onTime((at) => {
    set(now, { x1: x(at), x2: x(at) });
    now.classList.toggle('is-later', at >= TO);
  });
  set(canvas, { viewBox: `0 0 ${width} ${HEIGHT}`, width, height: HEIGHT });
  canvas.replaceChildren(
    svg('defs', {}, hatch(ids.hatch, { gap: 7, colour: '#3d6a7e' }), hatch(ids.wait, { gap: 5, width: 1.5, colour: '#ffd166' }), svg('clipPath', { id: ids.clip }, reveal)),
    back, marks, front, now,
  );
  return {
    seek: (time) => updates.forEach((update) => update(time)),
    timeAt(clientX) {
      const box = canvas.getBoundingClientRect();
      return FROM + (((clientX - box.left) * width / box.width - left) / (right - left)) * (TO - FROM);
    },
  };
}

function drawScale({ x, back, compact, format }: Sheet): void {
  for (let at = -400; at < TO; at += compact ? 400 : 200) {
    if (at === 0) continue;
    const label = format.seconds(at).replace(/([.,]\d)0(?=\D)/, '$1');
    back.append(svg('line', { x1: x(at), x2: x(at), y1: HEAD - 8, y2: HEAD - 2, class: 'tick' }), text(label, [x(at), HEAD - 14], 'small', 'middle'));
  }
}

/** How long a bid travels on the network. The round token is what the visitor drags. */
function drawFlight({ x, left, right, back, front, compact, t, onTime }: Sheet, { supplier, pressedAt, delay }: Bid): void {
  const y = rowOf(NETWORK_TOP, supplier);
  const flight = svg('line', { x1: x(pressedAt), y1: y, y2: y, class: 'flight' });
  const token = svg(
    'g', { class: 'token', 'data-supplier': supplier },
    svg('rect', { x: -24, y: -15, width: 48, height: 30, fill: 'transparent' }), svg('circle', { r: 11 }), text(supplier, [0, 5], '', 'middle'),
  );
  onTime((now) => {
    const at = x(Math.min(Math.max(now, pressedAt), pressedAt + delay));
    set(flight, { x2: at });
    set(token, { transform: `translate(${at} ${y})` });
  });
  if (!compact) back.append(text(t.supplier(supplier), [14, y + 5], 'name'));
  back.append(
    svg('line', { x1: left, x2: right, y1: y, y2: y, class: 'track' }),
    svg('line', { x1: x(pressedAt), x2: x(pressedAt), y1: y - 7, y2: y + 7, class: 'press' }),
    flight,
  );
  front.append(token);
}

/** The room of a lane: its name, its rows, the wall where it closes and how far that wall has moved. */
function drawRoom(sheet: Sheet, { top, name, result, isReferee }: Lane): void {
  const { x, left, right, back, front, compact, t, format, ids, onTime } = sheet;
  const bottom = top + ROOM;
  const wall = svg('rect', { y: top, height: ROOM, fill: `url(#${ids.hatch})` });
  const edge = svg('line', { y1: top, y2: bottom, class: 'wall' });
  const heading = text(name, [left, top - 11], 'title halo-deep');
  if (!compact) heading.append(svg('tspan', { dx: 12, class: 'small' }, isReferee ? t.how.referee : t.how.server));
  const closed = text(t.closed, [right - 10, top + 19], 'small halo', 'end');
  const measure = svg('path', { class: 'measure' });
  const label = text('', [x(0) - 8, top + 19], 'small halo', 'end');
  back.append(svg('rect', { x: left, y: top, width: right - left, height: ROOM, class: 'room' }), wall, edge, measure);
  front.append(heading, closed, label);

  const first = result.deadline[0]?.value ?? 0;
  if (first > 0) back.append(svg('line', { x1: x(first), x2: x(first), y1: top, y2: bottom, class: 'false-end' }));
  for (const id of ORDER) back.append(text(id, [left - 10, rowOf(top + STRIP, id) + 5], 'small', 'end'));

  const inWords = (end: number): string => {
    if (end === 0) return compact ? '' : t.endKept;
    if (end === first) return (compact ? t.short.slow : t.slowClock)(format.ms(end));
    return (compact ? t.short.moved : t.endMoved)(format.ms(end));
  };
  onTime((now) => {
    const end = valueAt(result.deadline, now), at = x(end);
    set(wall, { x: at, width: right - at });
    set(edge, { x1: at, x2: at });
    closed.classList.toggle('is-later', right - at < 80);
    set(measure, { d: end > 0 ? `M${x(0)} ${top + 14}H${at}m-6-4l6 4l-6 4` : '' });
    write(label, inWords(end));
  });
}

/** One bid inside a lane: it comes down from the network, perhaps waits, holds the row for a moment and gets an answer. */
function drawAttempt(sheet: Sheet, { top, isReferee }: Lane, attempt: ServerAttempt | RefereeAttempt): void {
  const { x, left, right, back, marks, front, compact, t, format, ids } = sheet;
  const { bid, arrivesAt, doneAt, refusal, sawBest } = attempt;
  const y = rowOf(top + STRIP, bid.supplier);
  back.append(svg('line', { x1: left, x2: right, y1: y, y2: y, class: 'track' }));
  // One line from the network through the server's row down to the database's row, so it is drawn once.
  if (!isReferee) {
    const arrives = x(arrivesAt);
    marks.append(svg('line', { x1: arrives, x2: arrives, y1: rowOf(NETWORK_TOP, bid.supplier), y2: rowOf(REFEREE_TOP + STRIP, bid.supplier), class: 'drop' }));
  }

  const startsAt = 'lockedAt' in attempt ? attempt.lockedAt : arrivesAt;
  if (startsAt > arrivesAt) marks.append(svg('rect', { x: x(arrivesAt), y: y - 6, width: x(startsAt) - x(arrivesAt), height: 12, class: 'wait', fill: `url(#${ids.wait})` }));
  const start = x(startsAt), end = Math.max(x(doneAt), start + 4);
  marks.append(svg('rect', { x: start, y: y - 11, width: end - start, height: 22, class: `${isReferee ? 'lock' : 'request'}${refusal ? ' is-refused' : ''}` }));
  if (!refusal) {
    const seen = text(compact ? format.plain(sawBest) : t.saw(format.plain(sawBest)), [(start + end) / 2, y + 5], isReferee ? 'seen on-lamp' : 'seen', 'middle');
    front.append(appearAt(sheet, startsAt + (doneAt - startsAt) * 0.8, seen));
  }
  const answer = refusal === 'late' ? t.mark.late : refusal ? t.mark.best(format.money(sawBest)) : t.mark.saved(attempt.number ?? 0, format.money(bid.value));
  front.append(appearAt(sheet, doneAt, text(answer, [end + 8, y + 5], `outcome halo${refusal ? ' is-refused' : ''}`)));
}

/** The best value stored in a lane: a staircase that may only go down. Where it goes up, a bid was lost. */
function drawBestValue(sheet: Sheet, { top, result: { best, deadline, winner } }: Lane, lowest: number): void {
  const { x, left, right, back, marks, front, compact, t, format } = sheet;
  const floor = top + STRIP + ROW * 3;
  const y = (value: number): number => floor + 22 + ((RULES.openingBest - value) / (RULES.openingBest - lowest)) * (STAIRS - 38);
  const opening = y(RULES.openingBest);
  marks.append(svg('line', { x1: left, x2: right, y1: floor, y2: floor, class: 'floor' }));
  front.append(text(compact ? t.bestSoFar(format.money(RULES.openingBest)) : format.money(RULES.openingBest), [left + 8, opening - 8], 'value halo'));
  if (!compact) back.append(text(t.best, [14, opening + 5], 'name'));

  let path = `M${left} ${opening}`, lastLabel = left + 6, previous = RULES.openingBest;
  for (const step of best.slice(1)) {
    const at = x(step.at), level = y(step.value);
    if (step.value > previous) {
      path += `H${at}M${at} ${level}`;
      marks.append(svg('path', { d: `M${at} ${y(previous)}V${level}`, class: 'rise' }));
    } else path += `H${at}V${level}`;
    const hasRoom = at - lastLabel > 32 && Math.abs(level - y(previous)) > 13;
    if (step !== best.at(-1) && hasRoom) {
      front.append(appearAt(sheet, step.at, text(format.plain(step.value), [at - 7, level + 5], 'value halo', 'end')));
      lastLabel = at;
    }
    previous = step.value;
  }

  const closes = deadline.at(-1)?.value ?? 0, end = x(closes), last = y(previous);
  marks.append(svg('path', { d: `${path}H${end}`, class: 'line' }));
  const cap = svg(
    'g', { class: 'token is-winner', transform: `translate(${end} ${last})` },
    svg('circle', { r: winner ? 13 : 5 }), winner ? text(winner.supplier, [0, 5.5], '', 'middle') : null,
  );
  front.append(appearAt(sheet, closes, cap));
  if (winner) front.append(appearAt(sheet, Math.max(closes - 60, best.at(-1)?.at ?? 0), text(format.money(previous), [end - 20, last - 9], 'value halo', 'end')));
}
