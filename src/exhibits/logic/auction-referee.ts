/**
 * The last second of a reverse auction (the lowest price wins), decided in two ways.
 *
 * `runServer`: each request reads the best value, checks it against the server's own clock, and writes a moment later.
 * Nothing holds the row in between, so two requests can both believe they saw the current state.
 *
 * `runReferee`: each bid is one transaction that locks the item, and only then reads the clock, validates, numbers the
 * bid, stores it and extends the deadline. Whoever arrives while the lock is taken waits.
 *
 * Both are pure functions of the same bids. Times are in milliseconds, 0 is the published deadline.
 */

export type SupplierId = 'A' | 'B' | 'C';

export interface Bid {
  readonly supplier: SupplierId;
  /** Whole currency units, so comparisons are exact. */
  readonly value: number;
  readonly pressedAt: number;
  /** Time the request spends on the network. */
  readonly delay: number;
}

export interface Rules {
  /** Best value and sequence number already stored when the drawing starts. */
  readonly openingBest: number;
  readonly openingNumber: number;
  /** An accepted bid keeps the auction open for at least this long after it. */
  readonly extension: number;
  /** How far the application server's clock runs behind the official one. */
  readonly serverLag: number;
  /** Time between the server's read and its write. */
  readonly serverGap: number;
  /** How long an accepted bid holds the lock, and how long a refused one does. */
  readonly holdAccepted: number;
  readonly holdRefused: number;
}

export const RULES: Rules = {
  openingBest: 100, openingNumber: 7, extension: 400, serverLag: 140, serverGap: 130, holdAccepted: 130, holdRefused: 60,
};

export const DELAY = { min: 40, max: 600, step: 20 } as const;
export const VALUE = { min: 90, max: 99 } as const;

export type Refusal = 'late' | 'not-better';

export type Fault =
  | 'late' // the published deadline had passed when it was accepted
  | 'lost-update' // it replaced a better value it never saw
  | 'tie' // it repeats a value that was already stored
  | 'same-number'; // its sequence number was already taken

interface Judged {
  readonly bid: Bid;
  readonly arrivesAt: number;
  /** The best value this bid was compared with. */
  readonly sawBest: number;
  /** What the lane's clock said when it judged the bid. */
  readonly clock: number;
  readonly refusal: Refusal | null;
  /** The number it was stored under, or null when refused. */
  readonly number: number | null;
  /** When the row was written, or when the answer was ready. */
  readonly doneAt: number;
}

export interface ServerAttempt extends Judged {
  readonly faults: readonly Fault[];
}

export interface RefereeAttempt extends Judged {
  readonly lockedAt: number;
  /** Time spent waiting for the lock. */
  readonly waited: number;
  /** It arrived before the end. It may still be late: what counts is the clock when it gets the lock. */
  readonly cameInTime: boolean;
}

/** A value that changes at given instants. Always starts with the opening value at -Infinity. */
export type Steps = readonly { readonly at: number; readonly value: number }[];

export interface LaneResult<A extends Judged> {
  /** In the order they were judged. */
  readonly attempts: readonly A[];
  /** The stored best value over time. */
  readonly best: Steps;
  /** The deadline in force over time, on the official clock. */
  readonly deadline: Steps;
  /** Who the lane announces, or null when the earlier bid still stands. */
  readonly winner: Bid | null;
}

const arrival = (bid: Bid): number => bid.pressedAt + bid.delay;
/** Simultaneous arrivals are taken in supplier order, so that a replay is always the same. */
const byArrival = (a: Bid, b: Bid): number => arrival(a) - arrival(b) || a.supplier.localeCompare(b.supplier);

export function valueAt(steps: Steps, time: number): number {
  let current = steps[0]?.value ?? 0;
  for (const step of steps) if (step.at <= time) current = step.value;
  return current;
}

export function runServer(bids: readonly Bid[], rules: Rules = RULES): LaneResult<ServerAttempt> {
  const queue = [...bids].sort(byArrival);
  const best = [{ at: -Infinity, value: rules.openingBest }];
  const deadline = [{ at: -Infinity, value: rules.serverLag }];
  const stored: { value: number; number: number; at: number }[] = [{ value: rules.openingBest, number: rules.openingNumber, at: -Infinity }];
  const attempts: ServerAttempt[] = [];
  let winner: Bid | null = null;

  // The gap is the same for everyone, so writes land in arrival order and each read sees only the writes before it.
  for (const bid of queue) {
    const arrivesAt = arrival(bid);
    const clock = arrivesAt - rules.serverLag;
    const sawBest = valueAt(best.filter((step) => step.at < arrivesAt), arrivesAt);
    const seen = stored.filter((row) => row.at < arrivesAt);
    const closesAt = valueAt(deadline.filter((step) => step.at < arrivesAt), arrivesAt);
    const refusal: Refusal | null = arrivesAt >= closesAt ? 'late' : bid.value >= sawBest ? 'not-better' : null;
    if (refusal) {
      attempts.push({ bid, arrivesAt, sawBest, clock, refusal, number: null, doneAt: arrivesAt, faults: [] });
      continue;
    }
    const doneAt = arrivesAt + rules.serverGap;
    const number = Math.max(...seen.map((row) => row.number)) + 1;
    const replaced = best.at(-1)?.value ?? rules.openingBest;
    const faults: Fault[] = [];
    if (arrivesAt >= closesAt - rules.serverLag) faults.push('late');
    if (bid.value > replaced) faults.push('lost-update');
    if (stored.some((row) => row.value === bid.value)) faults.push('tie');
    if (stored.some((row) => row.number === number)) faults.push('same-number');
    stored.push({ value: bid.value, number, at: doneAt });
    best.push({ at: doneAt, value: bid.value });
    deadline.push({ at: doneAt, value: Math.max(deadline.at(-1)?.value ?? 0, arrivesAt + rules.extension) });
    attempts.push({ bid, arrivesAt, sawBest, clock, refusal, number, doneAt, faults });
    winner = bid;
  }
  return { attempts, best, deadline, winner };
}

export function runReferee(bids: readonly Bid[], rules: Rules = RULES): LaneResult<RefereeAttempt> {
  const best = [{ at: -Infinity, value: rules.openingBest }];
  const deadline = [{ at: -Infinity, value: 0 }];
  const attempts: RefereeAttempt[] = [];
  let winner: Bid | null = null;
  let number = rules.openingNumber;
  let sawBest = rules.openingBest;
  let closesAt = 0;
  let freeAt = -Infinity;

  for (const bid of [...bids].sort(byArrival)) {
    const arrivesAt = arrival(bid);
    const lockedAt = Math.max(arrivesAt, freeAt);
    const clock = lockedAt; // read after the lock: waiting never makes a bid look earlier than it was judged
    const refusal: Refusal | null = clock >= closesAt ? 'late' : bid.value >= sawBest ? 'not-better' : null;
    const doneAt = lockedAt + (refusal ? rules.holdRefused : rules.holdAccepted);
    freeAt = doneAt;
    attempts.push({ bid, arrivesAt, lockedAt, waited: lockedAt - arrivesAt, cameInTime: arrivesAt < closesAt, sawBest, clock, refusal, number: refusal ? null : ++number, doneAt });
    if (refusal) continue;
    sawBest = bid.value;
    closesAt = Math.max(closesAt, clock + rules.extension);
    best.push({ at: doneAt, value: sawBest });
    deadline.push({ at: doneAt, value: closesAt });
    winner = bid;
  }
  return { attempts, best, deadline, winner };
}

/* ---------- the verdict on the server ---------- */

/** What the server's records prove, the worst first. */
export type Verdict =
  | { readonly kind: 'reopened' } // a bid that came after the end was accepted
  | { readonly kind: 'robbed'; readonly bid: Bid } // this better bid was saved, and does not win
  | { readonly kind: 'tie'; readonly value: number; readonly holders: number }
  | { readonly kind: 'luck' } // the same winner as the database, but the numbers cannot show why
  | { readonly kind: 'numbers' } // nobody was robbed, but the order cannot be shown
  | { readonly kind: 'fine' };

export function verdictOn(server: LaneResult<ServerAttempt>, referee: LaneResult<RefereeAttempt>): Verdict {
  const saved = server.attempts.filter((attempt) => attempt.refusal === null);
  const having = (fault: Fault): ServerAttempt | undefined => saved.find((attempt) => attempt.faults.includes(fault));
  const { winner } = server;

  if (having('late')) return { kind: 'reopened' };
  const [cheapest] = saved.map(({ bid }) => bid).sort((a, b) => a.value - b.value);
  if (winner && cheapest && cheapest.value < winner.value) return { kind: 'robbed', bid: cheapest };
  const tied = having('tie');
  if (tied) return { kind: 'tie', value: tied.bid.value, holders: saved.filter(({ bid }) => bid.value === tied.bid.value).length };
  if (!having('same-number')) return { kind: 'fine' };
  return { kind: winner && winner.supplier === referee.winner?.supplier ? 'luck' : 'numbers' };
}

/* ---------- starting points ---------- */

export type ScenarioId = 'lost-update' | 'tie' | 'late';

/** All three press at the same instant; only the network tells them apart. */
const PRESSED_AT = -420;

const start = (a: [number, number], b: [number, number], c: [number, number]): readonly Bid[] =>
  ([['A', a], ['B', b], ['C', c]] as const).map(([supplier, [value, delay]]) => ({ supplier, value, delay, pressedAt: PRESSED_AT }));

/** Value and network delay of A, B and C. */
export const SCENARIOS: Record<ScenarioId, readonly Bid[]> = {
  'lost-update': start([96, 200], [94, 260], [97, 320]),
  tie: start([95, 200], [95, 280], [96, 380]),
  late: start([96, 460], [95, 520], [94, 600]),
};
