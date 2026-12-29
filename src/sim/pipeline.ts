/**
 * What happens to a position report between the bus and the ledger, as a small discrete-event model.
 *
 * The ideas are the ones used in the real systems, at a pace that can be watched:
 *  - a device sends again when it hears no answer, so the gate recognises a report by the key made on the device;
 *  - a report that arrives late is still accepted, and the ledger files it by the time on the device's clock;
 *  - the queue is a table: the worker claims one free row at a time and skips the locked ones (SKIP LOCKED);
 *  - a claim is a lease, so the work of a worker that died becomes free again by itself;
 *  - a failed attempt goes back to the queue and waits longer each time; nothing is ever dropped;
 *  - storing the report and removing it from the queue are one step.
 *
 * Time only moves in step(). Everything due happens at its exact instant and in a fixed order, so the result does not
 * depend on the frame rate. There are at most a couple of hundred things alive, so "what is due next" is a plain scan.
 */
import type { CapsuleView, Pipeline, PipelineCounters, PipelineLogEntry, Recovery, Room, Segment } from '../contracts.ts';
import { randomFrom } from './random.ts';

/* ---------- pace, in seconds ---------- */

const TRAVEL: Readonly<Record<Segment, number>> = {
  'street>gate': 1.3,
  'gate>out': 1.1,
  'gate>queue': 1.1,
  'queue>worker': 1,
  'worker>queue': 1.2,
  'worker>ledger': 1.1,
  'ledger>street': 1.6,
};

/** How long a capsule rests before going on. In the queue it is the least: there it waits for the worker. */
const REST: Readonly<Record<Room, number>> = { gate: 0.35, queue: 0.4, worker: 0.5, ledger: 0.45, street: 0.6 };

/** Reports made at the same moment leave one after the other, so each one can be followed. */
const DEPARTURE_GAP = 0.3;

/**
 * The worker holds up to two claims: while one row is being written it already fetches the next. Claims are spaced out,
 * so it finishes one report every 1.4 s, faster than the buses report (2.2 s) and slow enough to see the queue move.
 */
const CLAIMS_IN_HAND = 2;
const CLAIM_GAP = 1.4;
const WORKER_START_UP = 0.4;

/** Longer than the slowest attempt of a live worker (3.7 s), so only the claims of a dead one ever run out. */
const LEASE = 6;

/** 2, 4, 8 s and then every 8 s. A real queue goes on to minutes; here somebody is waiting to see it recover. */
const BACKOFF_FIRST = 2;
const BACKOFF_LONGEST = 8;

/* ---------- size ---------- */

const BUS_COUNT = 3;

/**
 * Buses report on their own about every 2.2 s. The gate's answer also tells the devices how busy the queue is: past
 * AUTO_RELAXED open reports they leave up to three times more room between reports, and at AUTO_LIMIT they skip the turn,
 * because the next position will say more than an old one. So the buses alone never pile up more than AUTO_LIMIT,
 * however long the machines stay down. What the visitor sends is not slowed down.
 */
const AUTO_INTERVAL = 2.2;
const AUTO_JITTER = 0.15;
const AUTO_FIRST = 0.4;
const AUTO_RELAXED = 4;
export const AUTO_LIMIT = 12;

/** The visitor's own ceiling. With this many messages still open, a click makes no new message. */
export const OPEN_LIMIT = 120;

const LOG_LENGTH = 40;

/* ---------- what exists ---------- */

interface Report {
  /** Number of the report, the one in the log. */
  readonly event: number;
  readonly bus: number;
  /** Milliseconds on the device's clock when the position was taken. Zero is when the model starts. */
  readonly deviceTime: number;
  /** Idempotency key. Made on the device, so sending again carries the same key. */
  readonly key: string;
}

interface Message { readonly report: Report; readonly kind: 'position' | 'duplicate' | 'late' }

/** The drawn side of a message. It is the CapsuleView itself, updated in place so that a frame creates no garbage. */
interface Capsule {
  id: number;
  room: Room | null;
  segment: Segment | null;
  progress: number;
  slot: number;
  kind: CapsuleView['kind'];
  attempt: number;
  readonly report: Report;
  /** When its rest or its travel ends. Infinity: something else decides (the queue, a lease). */
  until: number;
  /** The ledger stopped while this one was on its way: it is travelling back to the worker. */
  turnedBack: boolean;
}

/** A row of the queue. Accepted, not stored yet. */
interface Job {
  readonly capsule: Capsule;
  attempt: number;
  /** Not to be claimed before this. */
  runAt: number;
  /** Which run of the worker holds it; a worker that restarts does not know the claims of the previous run. */
  claimedBy: number;
  leaseUntil: number;
}

export interface StoredReport {
  readonly event: number;
  readonly bus: number;
  readonly deviceTime: number;
  readonly storedAt: number;
  readonly attempts: number;
}

/** What was waiting when the machines came back, and how much of it still is. */
interface Backlog { readonly waited: number; readonly since: number; readonly left: Set<Job>; doneAt: number | null }

/** The pipeline plus a look inside the ledger. */
export interface InspectablePipeline extends Pipeline {
  recovery(): Recovery | null;
  /** One history per bus, by the time on the device's clock. Read it, do not keep it: it changes in place. */
  ledger(): readonly (readonly StoredReport[])[];
}

interface State {
  now: number;
  random: () => number;
  /* devices */
  nextAuto: number;
  nextBus: number;
  nextEvent: number;
  lastReport: Report | null;
  readonly newestTaken: number[];
  readonly outbox: Message[];
  nextDeparture: number;
  sent: number;
  /* gate */
  readonly knownKeys: Set<string>;
  readonly newestAccepted: number[];
  duplicates: number;
  late: number;
  /* queue: free rows in the order they will be claimed, and locked rows */
  readonly waiting: Job[];
  readonly claimed: Job[];
  /* worker */
  workerRunning: boolean;
  workerRun: number;
  nextClaim: number;
  retries: number;
  /* ledger */
  ledgerRunning: boolean;
  readonly histories: StoredReport[][];
  backlog: Backlog | null;
  /* outside view */
  nextCapsule: number;
  readonly capsules: Capsule[];
  log: readonly PipelineLogEntry[];
  counters: PipelineCounters | null;
}

function initialState(seed: number): State {
  return {
    now: 0, random: randomFrom(seed),
    nextAuto: AUTO_FIRST, nextBus: 0, nextEvent: 1, lastReport: null, newestTaken: perBus(() => -Infinity), outbox: [], nextDeparture: 0, sent: 0,
    knownKeys: new Set(), newestAccepted: perBus(() => -Infinity), duplicates: 0, late: 0,
    waiting: [], claimed: [],
    workerRunning: true, workerRun: 1, nextClaim: 0, retries: 0,
    ledgerRunning: true, histories: perBus(() => []), backlog: null,
    nextCapsule: 1, capsules: [], log: [], counters: null,
  };
}

const perBus = <T>(make: () => T): T[] => Array.from({ length: BUS_COUNT }, make);

/** Index of the first element that comes after `value`; equal elements keep their order of arrival. */
function placeFor<T>(sorted: readonly T[], value: number, valueOf: (item: T) => number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (valueOf(sorted[middle] as T) <= value) low = middle + 1; else high = middle;
  }
  return low;
}

const removeFrom = <T>(list: T[], item: T): void => { const index = list.indexOf(item); if (index >= 0) list.splice(index, 1); };

/* ---------- the model ---------- */

export function createPipeline({ seed = 715 }: { readonly seed?: number } = {}): InspectablePipeline {
  let s = initialState(seed);

  const write = (entry: Omit<PipelineLogEntry, 'at'>): void => { s.log = [...s.log.slice(1 - LOG_LENGTH), { at: s.now, ...entry }]; };

  /* ---------- devices ---------- */

  /** Messages not finished yet: on the bus, on the way to the gate, or accepted and not stored. */
  const open = (): number => {
    let arriving = 0;
    for (const { segment, room } of s.capsules) if (segment === 'street>gate' || room === 'gate') arriving++;
    return s.outbox.length + arriving + s.waiting.length + s.claimed.length;
  };

  function takePosition(bus: number, deviceTime: number): Report {
    const report: Report = { event: s.nextEvent++, bus, deviceTime, key: `${bus}@${deviceTime}` };
    s.newestTaken[bus] = Math.max(s.newestTaken[bus] ?? -Infinity, deviceTime);
    s.lastReport = report;
    return report;
  }

  function reportPosition(): void {
    const bus = s.nextBus;
    s.nextBus = (bus + 1) % BUS_COUNT;
    const deviceTime = Math.max(Math.round(s.now * 1000), (s.newestTaken[bus] ?? -Infinity) + 1);
    s.outbox.push({ report: takePosition(bus, deviceTime), kind: 'position' });
  }

  /** Plain reports only: every duplicate, late packet or outage on screen was caused by the visitor. */
  function reportOnItsOwn(): void {
    const busy = open();
    if (busy < AUTO_LIMIT) reportPosition();
    const slowdown = Math.min(3, 1 + Math.max(0, busy - AUTO_RELAXED) / 4);
    s.nextAuto = s.now + AUTO_INTERVAL * slowdown * (1 + AUTO_JITTER * (2 * s.random() - 1));
  }

  function depart(): void {
    const message = s.outbox.shift();
    if (message === undefined) return;
    s.sent++;
    s.nextDeparture = s.now + DEPARTURE_GAP;
    const capsule: Capsule = {
      id: s.nextCapsule++, room: null, segment: null, progress: 0, slot: 0, kind: message.kind, attempt: 0,
      report: message.report, until: 0, turnedBack: false,
    };
    s.capsules.push(capsule);
    travel(capsule, 'street>gate');
  }

  /* ---------- moving ---------- */

  function travel(capsule: Capsule, segment: Segment): void {
    capsule.room = null;
    capsule.segment = segment;
    capsule.until = s.now + TRAVEL[segment];
    capsule.turnedBack = false;
  }

  function rest(capsule: Capsule, room: Room, seconds: number): void {
    capsule.room = room;
    capsule.segment = null;
    capsule.until = s.now + seconds;
    capsule.turnedBack = false;
  }

  /* ---------- gate ---------- */

  function check(capsule: Capsule): void {
    const { event, bus, deviceTime, key } = capsule.report;
    if (s.knownKeys.has(key)) {
      // Not an error: the device gets the answer it missed, with the number the report already has.
      s.duplicates++;
      write({ code: 'duplicate', event });
      travel(capsule, 'gate>out');
      return;
    }
    s.knownKeys.add(key);
    const newest = s.newestAccepted[bus] ?? -Infinity;
    if (deviceTime < newest) s.late++;
    write({ code: deviceTime < newest ? 'late' : 'accepted', event });
    s.newestAccepted[bus] = Math.max(newest, deviceTime);
    // The row is in the queue before the device hears "accepted". The trip on screen comes after the fact.
    travel(capsule, 'gate>queue');
    enqueue({ capsule, attempt: 0, runAt: capsule.until + REST.queue, claimedBy: 0, leaseUntil: 0 });
  }

  /* ---------- queue and worker ---------- */

  function enqueue(job: Job): void {
    s.waiting.splice(placeFor(s.waiting, job.runAt, (other) => other.runAt), 0, job);
  }

  const isHeld = (job: Job): boolean => s.workerRunning && job.claimedBy === s.workerRun;

  /** When the worker takes its next row; Infinity while it is stopped, has both hands full or finds nothing. */
  function claimDue(): number {
    const next = s.waiting[0];
    if (next === undefined || !s.workerRunning) return Infinity;
    let inHand = 0;
    for (const job of s.claimed) if (isHeld(job)) inHand++;
    return inHand < CLAIMS_IN_HAND ? Math.max(s.now, s.nextClaim, next.runAt) : Infinity;
  }

  function claim(): void {
    const job = s.waiting.shift();
    if (job === undefined) return;
    job.attempt++;
    if (job.attempt > 1) s.retries++;
    job.claimedBy = s.workerRun;
    job.leaseUntil = s.now + LEASE;
    job.capsule.attempt = job.attempt;
    s.claimed.push(job);
    s.nextClaim = s.now + CLAIM_GAP;
    write({ code: 'claimed', event: job.capsule.report.event, attempt: job.attempt });
    travel(job.capsule, 'queue>worker');
  }

  /** The worker tried and could not store it. */
  function fail(job: Job): void {
    const wait = Math.min(BACKOFF_LONGEST, BACKOFF_FIRST * 2 ** (job.attempt - 1));
    const { event } = job.capsule.report;
    write({ code: 'failed', event, attempt: job.attempt });
    write({ code: 'backoff', event, attempt: job.attempt, wait });
    release(job, wait);
  }

  /** Nobody finished the job in time. Whoever claimed it is gone, so there is no reason to wait any longer. */
  function expire(job: Job): void {
    write({ code: 'failed', event: job.capsule.report.event, attempt: job.attempt });
    release(job, TRAVEL['worker>queue'] + REST.queue);
  }

  function release(job: Job, wait: number): void {
    removeFrom(s.claimed, job);
    travel(job.capsule, 'worker>queue');
    job.runAt = s.now + wait;
    enqueue(job);
  }

  /* ---------- ledger ---------- */

  /** One transaction: the report enters the history of its bus and its row leaves the queue. Both or neither. */
  function store(job: Job): void {
    const { event, bus, deviceTime } = job.capsule.report;
    removeFrom(s.claimed, job);
    if (s.backlog?.left.delete(job) && s.backlog.left.size === 0) s.backlog.doneAt = s.now;
    const history = s.histories[bus] ?? [];
    history.splice(placeFor(history, deviceTime, (row) => row.deviceTime), 0, { event, bus, deviceTime, storedAt: s.now, attempts: job.attempt });
    write({ code: 'stored', event, attempt: job.attempt });
    job.capsule.kind = 'decision';
    rest(job.capsule, 'ledger', REST.ledger);
  }

  /* ---------- time ---------- */

  const jobOf = (capsule: Capsule): Job | undefined => s.claimed.find((job) => job.capsule === capsule);

  /** The rest or the travel of a capsule is over: what comes next. */
  function moveOn(capsule: Capsule): void {
    switch (capsule.segment ?? capsule.room) {
      case 'street>gate': rest(capsule, 'gate', REST.gate); break;
      case 'gate': check(capsule); break;
      case 'gate>queue':
      case 'worker>queue': rest(capsule, 'queue', Infinity); break;
      case 'queue>worker': rest(capsule, 'worker', REST.worker); break;
      case 'worker': {
        const job = jobOf(capsule);
        if (job === undefined || !isHeld(job)) capsule.until = Infinity; // left on the bench until the lease runs out
        else if (s.ledgerRunning) travel(capsule, 'worker>ledger');
        else fail(job);
        break;
      }
      case 'worker>ledger': {
        const job = jobOf(capsule);
        if (job === undefined) break;
        if (!capsule.turnedBack) store(job); // once sent, the ledger finishes it even if the worker has just died
        else if (isHeld(job)) fail(job);
        else rest(capsule, 'worker', Infinity);
        break;
      }
      case 'ledger': travel(capsule, 'ledger>street'); break;
      case 'ledger>street': rest(capsule, 'street', REST.street); break;
      case 'gate>out':
      case 'street': removeFrom(s.capsules, capsule); break;
      default: capsule.until = Infinity; // waiting in the queue
    }
  }

  /**
   * Runs everything due up to `horizon`, one thing at a time. On a tie the first one looked at goes first.
   * This scan runs every frame, so it only compares numbers and allocates nothing.
   */
  function runUntil(horizon: number): void {
    for (;;) {
      let due = s.nextAuto;
      let next: 'report' | 'depart' | 'claim' | Capsule | Job = 'report';
      const departure = s.outbox.length > 0 ? Math.max(s.now, s.nextDeparture) : Infinity;
      if (departure < due) { due = departure; next = 'depart'; }
      for (const capsule of s.capsules) if (capsule.until < due) { due = capsule.until; next = capsule; }
      for (const job of s.claimed) if (job.leaseUntil < due) { due = job.leaseUntil; next = job; }
      const claimAt = claimDue();
      if (claimAt < due) { due = claimAt; next = 'claim'; }
      if (due > horizon) break;
      s.now = due;
      s.counters = null;
      if (next === 'report') reportOnItsOwn();
      else if (next === 'depart') depart();
      else if (next === 'claim') claim();
      else if ('leaseUntil' in next) expire(next);
      else moveOn(next);
    }
    s.now = horizon;
  }

  /** A command takes effect at once, not on the next frame. */
  function command(action: () => void): void {
    action();
    s.counters = null;
    runUntil(s.now);
  }

  /** After each switch: with both machines running, whatever waits now is the backlog to work off. */
  function takeStock(): void {
    const left = new Set([...s.waiting, ...s.claimed]);
    s.backlog = s.workerRunning && s.ledgerRunning && left.size > 0 ? { waited: left.size, since: s.now, left, doneAt: null } : null;
  }

  function recovery(): Recovery | null {
    if (s.backlog === null) return null;
    const { waited, since, left, doneAt } = s.backlog;
    return { waited, stored: waited - left.size, seconds: (doneAt ?? s.now) - since, done: doneAt !== null };
  }

  /** Something to repeat or to overtake must exist first. */
  const ensureReport = (): Report => { if (s.lastReport === null) reportPosition(); return s.lastReport as Report; };

  function countNow(): PipelineCounters {
    // Each number is counted where the thing is. None is derived from the others, so the invariant means something.
    const stored = s.histories.reduce((sum, history) => sum + history.length, 0);
    return {
      sent: s.sent, accepted: s.knownKeys.size, duplicates: s.duplicates, late: s.late, retries: s.retries,
      stored, pending: s.waiting.length + s.claimed.length,
    };
  }

  return {
    step(dt) {
      if (dt > 0 && Number.isFinite(dt)) runUntil(s.now + dt);
    },

    /** Always the same array and the same objects, brought up to date: read them now, do not keep them. */
    capsules() {
      for (const capsule of s.capsules) {
        capsule.slot = 0;
        if (capsule.segment === null) { capsule.progress = 0; continue; }
        const left = Math.min(1, Math.max(0, (capsule.until - s.now) / TRAVEL[capsule.segment]));
        capsule.progress = capsule.turnedBack ? left : 1 - left;
      }
      // Also for the ones still on their way in, so that they can be drawn heading for their place.
      for (let slot = 0; slot < s.waiting.length; slot++) (s.waiting[slot] as Job).capsule.slot = slot;
      return s.capsules;
    },

    /** The same object until a number may have changed. */
    counters: () => (s.counters ??= countNow()),

    /** Oldest first. A new array for each new entry, so comparing references tells whether there is news. */
    log: () => s.log,

    recovery,

    ledger: () => s.histories,

    send: () => command(() => { if (open() < OPEN_LIMIT) reportPosition(); }),

    burst: (count) => command(() => {
      const wanted = Number.isFinite(count) ? Math.floor(count) : 0;
      for (let left = Math.min(wanted, OPEN_LIMIT - open()); left > 0; left--) reportPosition();
    }),

    resendLast: () => command(() => {
      if (open() < OPEN_LIMIT) s.outbox.push({ report: ensureReport(), kind: 'duplicate' });
    }),

    sendLate: () => command(() => {
      if (open() >= OPEN_LIMIT) return;
      const { bus } = ensureReport();
      // Taken a few seconds before the newest position of that bus, which is already ahead of it on the way to the gate.
      let deviceTime = (s.newestTaken[bus] ?? 0) - Math.round(1500 + 4500 * s.random());
      while (s.knownKeys.has(`${bus}@${deviceTime}`) || isOnTheWay(bus, deviceTime)) deviceTime--;
      s.outbox.push({ report: takePosition(bus, deviceTime), kind: 'late' });
    }),

    setWorker: (running) => command(() => {
      if (running === s.workerRunning) return;
      s.workerRunning = running;
      if (running) { s.workerRun++; s.nextClaim = s.now + WORKER_START_UP; }
      write({ code: running ? 'worker-up' : 'worker-down' });
      takeStock();
    }),

    setLedger: (running) => command(() => {
      if (running === s.ledgerRunning) return;
      s.ledgerRunning = running;
      write({ code: running ? 'ledger-up' : 'ledger-down' });
      takeStock();
      if (running) return;
      // Nothing was committed for the ones on their way: they go back over the stretch they had covered.
      for (const capsule of s.capsules) {
        if (capsule.segment !== 'worker>ledger' || capsule.turnedBack) continue;
        capsule.turnedBack = true;
        capsule.until = s.now + TRAVEL['worker>ledger'] - (capsule.until - s.now);
      }
    }),

    get workerRunning() { return s.workerRunning; },
    get ledgerRunning() { return s.ledgerRunning; },

    reset() { s = initialState(seed); },
  };

  function isOnTheWay(bus: number, deviceTime: number): boolean {
    const same = ({ report }: { readonly report: Report }): boolean => report.bus === bus && report.deviceTime === deviceTime;
    return s.outbox.some(same) || s.capsules.some(same);
  }
}
