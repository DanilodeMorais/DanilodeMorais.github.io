/**
 * One family budget on two phones that work without signal.
 * Each phone keeps the last copy it got from the server plus an outbox of operations. The server applies an
 * operation once per id, and when the base version is old it decides by what the change means.
 */

export type PhoneId = 'ana' | 'leo';
export const PHONES: readonly PhoneId[] = ['ana', 'leo'];
export type BillId = 'power' | 'internet';
export type Action = 'pay' | 'edit' | 'delete';
export type Rule = 'paid-wins' | 'first-payment-wins' | 'edit-beats-delete' | 'last-write-wins';

export interface Bill {
  readonly id: BillId;
  /** Integer cents. */
  readonly amount: number;
  readonly paidBy: PhoneId | null;
  readonly deleted: boolean;
  readonly version: number;
  /** Clock of the phone that made the last change. */
  readonly changedAt: number;
}

export interface Operation {
  readonly id: string;
  readonly phone: PhoneId;
  readonly bill: BillId;
  readonly action: Action;
  readonly amount: number;
  /** Version of the bill the person was looking at. */
  readonly baseVersion: number;
  /** Earlier operation of the same phone on the same bill, still in the outbox when this one was made. */
  readonly after: string | null;
  readonly at: number;
  /** It has reached the server at least once, though the phone may not know. */
  readonly sent: boolean;
}

export interface Verdict {
  /** 'dropped': another change won. The operation is settled all the same. */
  readonly outcome: 'applied' | 'dropped';
  readonly rule: Rule | null;
  readonly version: number;
}

export type Entry =
  | { readonly type: 'conflict'; readonly rule: Rule; readonly bill: BillId; readonly winner: Side; readonly loser: Side }
  | { readonly type: 'repeat'; readonly id: string; readonly phone: PhoneId };

export interface Side {
  readonly phone: PhoneId;
  readonly action: Action;
  readonly amount: number;
  readonly at: number;
}

interface Phone {
  online: boolean;
  known: ReadonlyMap<BillId, Bill>;
  outbox: Operation[];
  made: number;
}

const START: readonly Bill[] = [
  { id: 'power', amount: 18420, paidBy: null, deleted: false, version: 1, changedAt: 0 },
  { id: 'internet', amount: 9990, paidBy: null, deleted: false, version: 1, changedAt: 0 },
];

const change = (bill: Bill, operation: Pick<Operation, 'action' | 'amount' | 'phone' | 'at'>): Bill => ({
  ...bill,
  amount: operation.action === 'delete' ? bill.amount : operation.amount,
  paidBy: operation.action === 'pay' ? operation.phone : bill.paidBy,
  deleted: operation.action === 'delete',
  version: bill.version + 1,
  changedAt: operation.at,
});

/** Which change survives when both phones touched the bill. `last` is what the server's copy came from. */
export function decide(bill: Bill, incoming: Pick<Operation, 'action' | 'at'>): { readonly rule: Rule; readonly incomingWins: boolean } {
  if (bill.paidBy !== null) return incoming.action === 'pay' ? { rule: 'first-payment-wins', incomingWins: false } : { rule: 'paid-wins', incomingWins: false };
  if (incoming.action === 'pay') return { rule: 'paid-wins', incomingWins: true };
  if (bill.deleted !== (incoming.action === 'delete')) return { rule: 'edit-beats-delete', incomingWins: bill.deleted };
  return { rule: 'last-write-wins', incomingWins: incoming.at > bill.changedAt };
}

export interface Budget {
  /** What the phone shows: its last copy with its own waiting operations on top. */
  bills(phone: PhoneId): readonly Bill[];
  outbox(phone: PhoneId): readonly Operation[];
  online(phone: PhoneId): boolean;
  serverBills(): readonly Bill[];
  /** Ids the server has already settled, in order of arrival. */
  settled(): readonly string[];
  /** Conflicts and repeated deliveries, oldest first. */
  journal(): readonly Entry[];
  /** Both phones show exactly the server's copy and nothing is waiting. */
  converged(): boolean;
  /** The phone has something to send, or the server something it does not know. */
  outdated(phone: PhoneId): boolean;
  setOnline(phone: PhoneId, online: boolean): void;
  can(phone: PhoneId, bill: BillId): boolean;
  /** `amount` is the new value in cents, for 'edit'. */
  act(phone: PhoneId, action: Action, bill: BillId, amount?: number): void;
  /** The outbox reaches the server. The phone does not know the result until `answer`. */
  push(phone: PhoneId): void;
  /** The server's answer reaches the phone: settled operations leave the outbox, the copy is replaced. */
  answer(phone: PhoneId): void;
}

export function createBudget(): Budget {
  const copy = new Map(START.map((bill) => [bill.id, bill]));
  const origin = new Map<BillId, Side>();
  const results = new Map<string, Verdict>();
  const journal: Entry[] = [];
  let clock = 0;
  const phones: Record<PhoneId, Phone> = {
    ana: { online: false, known: new Map(copy), outbox: [], made: 0 },
    leo: { online: false, known: new Map(copy), outbox: [], made: 0 },
  };

  const shown = (phone: PhoneId): Map<BillId, Bill> => {
    const bills = new Map(phones[phone].known);
    for (const operation of phones[phone].outbox) bills.set(operation.bill, change(bills.get(operation.bill)!, operation));
    return bills;
  };

  /** Applies one operation, once. */
  const apply = (operation: Operation): void => {
    if (results.has(operation.id)) {
      journal.push({ type: 'repeat', id: operation.id, phone: operation.phone });
      return;
    }
    const bill = copy.get(operation.bill)!;
    const side: Side = { phone: operation.phone, action: operation.action, amount: operation.amount, at: operation.at };
    // A chain made offline builds on its own previous step, if that step was accepted.
    const previous = operation.after === null ? undefined : results.get(operation.after);
    const base = previous?.outcome === 'applied' ? previous.version : operation.baseVersion;
    let rule: Rule | null = null;
    let wins = true;
    if (base !== bill.version) {
      const other = origin.get(operation.bill)!;
      if (operation.action === 'delete' && bill.deleted) wins = false; // both wanted the same
      else {
        ({ rule, incomingWins: wins } = decide(bill, operation));
        journal.push({ type: 'conflict', rule, bill: operation.bill, winner: wins ? side : other, loser: wins ? other : side });
      }
    }
    if (wins) {
      copy.set(operation.bill, change(bill, operation));
      origin.set(operation.bill, side);
    }
    results.set(operation.id, { outcome: wins ? 'applied' : 'dropped', rule, version: copy.get(operation.bill)!.version });
  };

  const same = (a: ReadonlyMap<BillId, Bill>, b: ReadonlyMap<BillId, Bill>): boolean => [...a].every(([id, bill]) => bill === b.get(id));
  const outdated = (phone: PhoneId): boolean => phones[phone].outbox.length > 0 || !same(phones[phone].known, copy);

  return {
    bills: (phone) => [...shown(phone).values()],
    outbox: (phone) => phones[phone].outbox,
    online: (phone) => phones[phone].online,
    serverBills: () => [...copy.values()],
    settled: () => [...results.keys()],
    journal: () => journal,
    converged: () => PHONES.every((phone) => !outdated(phone)),
    outdated,
    setOnline(phone, online) {
      phones[phone].online = online;
    },
    can(phone, id) {
      const bill = shown(phone).get(id)!;
      return bill.paidBy === null && !bill.deleted;
    },
    act(phone, action, id, amount) {
      if (!this.can(phone, id)) return;
      const mine = phones[phone];
      const bill = shown(phone).get(id)!;
      clock += 1;
      const waiting = mine.outbox.findLast((operation) => operation.bill === id);
      const value = amount === undefined ? bill.amount : Math.max(0, amount);
      if (action === 'edit' && waiting?.action === 'edit' && !waiting.sent) {
        // Still on the phone: correct it instead of queueing every tap.
        mine.outbox = mine.outbox.map((operation) => (operation === waiting ? { ...waiting, amount: value, at: clock } : operation));
        return;
      }
      mine.made += 1;
      mine.outbox = [
        ...mine.outbox,
        { id: `${phone === 'ana' ? 'A' : 'L'}${mine.made}`, phone, bill: id, action, amount: value, baseVersion: mine.known.get(id)!.version, after: waiting?.id ?? null, at: clock, sent: false },
      ];
    },
    push(phone) {
      for (const operation of phones[phone].outbox) apply(operation);
      phones[phone].outbox = phones[phone].outbox.map((operation) => ({ ...operation, sent: true }));
    },
    answer(phone) {
      phones[phone].outbox = phones[phone].outbox.filter((operation) => !results.has(operation.id));
      phones[phone].known = new Map(copy);
    },
  };
}

/** Four starting points, one per rule. Both phones are offline and have already disagreed. */
export const SITUATIONS: Readonly<Record<'paid-edited' | 'paid-twice' | 'edited-deleted' | 'edited-twice', (budget: Budget) => void>> = {
  'paid-edited': (budget) => {
    budget.act('ana', 'pay', 'power');
    budget.act('leo', 'edit', 'power', 19750);
  },
  'paid-twice': (budget) => {
    budget.act('ana', 'pay', 'power');
    budget.act('leo', 'pay', 'power');
  },
  'edited-deleted': (budget) => {
    budget.act('ana', 'edit', 'power', 17900);
    budget.act('leo', 'delete', 'power');
  },
  'edited-twice': (budget) => {
    budget.act('ana', 'edit', 'power', 17900);
    budget.act('leo', 'edit', 'power', 19750);
  },
};
export type Situation = keyof typeof SITUATIONS;
