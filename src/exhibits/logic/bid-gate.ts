/**
 * An assistant that may place a bid on someone's behalf. A wrong bid is binding, so every check has to say yes.
 * Checks run in a fixed order and the first one that does not pass ends the run. Anything unknown counts as a no.
 *
 * The auction is a reverse one: the lowest price wins, and the limit is the lowest price a person has agreed to.
 */

/** null means the assistant could not tell. */
type Known<T> = T | null;

export interface Situation {
  /** The room is asking whoever is there to prove they are human. */
  readonly humanCheck: Known<boolean>;
  readonly roomOpen: Known<boolean>;
  /** A person confirmed the limit and armed this item. */
  readonly armed: Known<boolean>;
  readonly leading: Known<boolean>;
  /** Official estimate for the item, in cents. */
  readonly reference: Known<number>;
  /** Current best bid, in cents. */
  readonly best: Known<number>;
  /** How far down it may go, as a percentage of the reference price. */
  readonly limitShare: Known<number>;
  readonly secondsLeft: Known<number>;
  /** What the page shows after typing: the same price, another one, or nothing readable (null). */
  readonly readBack: Known<'same' | 'different'>;
}

export type GateId = 'human-check' | 'room' | 'armed' | 'leading' | 'reference' | 'credible' | 'limit' | 'window' | 'read-back';

export const ORDER: readonly GateId[] = ['human-check', 'room', 'armed', 'leading', 'reference', 'credible', 'limit', 'window', 'read-back'];

export const POLICY = {
  /** Each new bid goes this far below the best one, in cents. */
  step: 50,
  /** A best bid under this share of the reference is treated as a mistake or bait. */
  credibleShare: 50,
  /** Bids are sent only between these seconds before the end. */
  earliest: 30,
  latest: 3,
} as const;

export type Reason =
  | 'human-check' | 'human-check-unknown'
  | 'room-closed' | 'room-unknown'
  | 'not-armed' | 'armed-unknown'
  | 'already-leading' | 'position-unknown'
  | 'no-reference'
  | 'best-unknown' | 'best-not-credible'
  | 'limit-unknown' | 'below-limit'
  | 'too-early' | 'too-late' | 'clock-unknown'
  | 'price-differs' | 'price-unreadable';

export type Outcome =
  | 'sent'
  | 'person' // stopped, and a person is called
  | 'waiting'; // nothing is wrong and nothing has to be done yet

export interface Decision {
  readonly outcome: Outcome;
  readonly passed: readonly GateId[];
  /** The gate that stopped it, with the reason. Both null only when it was sent. */
  readonly stoppedAt: GateId | null;
  readonly reason: Reason | null;
}

const known = (value: Known<number>): value is number => value !== null && Number.isFinite(value);

/** The price to offer, in cents, or null when there is no usable best bid. */
export const nextBid = (situation: Situation): number | null => (known(situation.best) && situation.best > POLICY.step ? situation.best - POLICY.step : null);

/** The lowest price allowed, in cents, or null when it cannot be worked out. Rounds up: never a cent below. */
export const limitOf = (situation: Situation): number | null =>
  known(situation.reference) && situation.reference > 0 && known(situation.limitShare) && situation.limitShare > 0 ? Math.ceil((situation.reference * situation.limitShare) / 100) : null;

/** The best bid as a whole percentage of the reference, cut and not rounded. Multiplies first: 57 / 100 * 100 is 56.99… */
export const shareOfReference = ({ best, reference }: Situation): number => (known(best) && known(reference) && reference > 0 ? Math.floor((best * 100) / reference) : 0);

/** Each check returns why it does not pass, or null when it does. Only an explicit good answer passes. */
const CHECKS: Record<GateId, (s: Situation) => Reason | null> = {
  'human-check': (s) => (s.humanCheck === false ? null : s.humanCheck === true ? 'human-check' : 'human-check-unknown'),
  room: (s) => (s.roomOpen === true ? null : s.roomOpen === false ? 'room-closed' : 'room-unknown'),
  armed: (s) => (s.armed === true ? null : s.armed === false ? 'not-armed' : 'armed-unknown'),
  leading: (s) => (s.leading === false ? null : s.leading === true ? 'already-leading' : 'position-unknown'),
  reference: (s) => (known(s.reference) && s.reference > 0 ? null : 'no-reference'),
  credible: (s) => {
    if (nextBid(s) === null || !known(s.best) || !known(s.reference)) return 'best-unknown';
    return s.best * 100 >= s.reference * POLICY.credibleShare ? null : 'best-not-credible';
  },
  limit: (s) => {
    const limit = limitOf(s), bid = nextBid(s);
    if (limit === null || bid === null) return 'limit-unknown';
    return bid >= limit ? null : 'below-limit';
  },
  window: (s) => {
    if (!known(s.secondsLeft)) return 'clock-unknown';
    return s.secondsLeft > POLICY.earliest ? 'too-early' : s.secondsLeft < POLICY.latest ? 'too-late' : null;
  },
  'read-back': (s) => (s.readBack === 'same' ? null : s.readBack === 'different' ? 'price-differs' : 'price-unreadable'),
};

const PATIENT: ReadonlySet<Reason> = new Set<Reason>(['already-leading', 'too-early']);

export function decide(situation: Situation): Decision {
  const passed: GateId[] = [];
  for (const gate of ORDER) {
    const reason = CHECKS[gate](situation);
    if (reason) return { outcome: PATIENT.has(reason) ? 'waiting' : 'person', passed, stoppedAt: gate, reason };
    passed.push(gate);
  }
  return { outcome: 'sent', passed, stoppedAt: null, reason: null };
}

/** Everything in order: the starting point of the exhibit. */
export const CLEAR: Situation = {
  humanCheck: false, roomOpen: true, armed: true, leading: false, reference: 10000, best: 8400, limitShare: 75, secondsLeft: 20, readBack: 'same',
};
