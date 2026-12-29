/**
 * Two people change the same family budget while neither phone has signal. The visitor gives the signal back in any
 * order, or loses an answer on the way, and reads which rule the server used for each conflict.
 */
import type { MountExhibit } from '../contracts.ts';
import { button, createScope, ease, el, frameLoop, liveRegion, numbers, openExhibit, segmented, set, strings, toggle, write, type Scope } from './kit.ts';
import { PHONES, SITUATIONS, createBudget, type Bill, type BillId, type Budget, type Operation, type PhoneId, type Rule, type Side, type Situation } from './logic/two-phones.ts';

const WORDS = {
  en: {
    label: 'One family budget on two phones without signal, simulation',
    situation: 'While offline, on the same bill:',
    situations: { 'paid-edited': 'one paid, one edited', 'paid-twice': 'both paid', 'edited-deleted': 'one edited, one deleted', 'edited-twice': 'both edited' } satisfies Record<Situation, string>,
    lose: 'Lose the next answer from the server',
    reset: 'Start over',
    owner: { ana: 'Ana', leo: 'Leo' } satisfies Record<PhoneId, string>,
    phone: { ana: 'Ana’s phone', leo: 'Leo’s phone' } satisfies Record<PhoneId, string>,
    signal: 'Signal',
    signalOf: { ana: 'Signal on Ana’s phone', leo: 'Signal on Leo’s phone' } satisfies Record<PhoneId, string>,
    bills: { power: 'Electricity', internet: 'Internet' } satisfies Record<BillId, string>,
    less: 'R$ 5 less', more: 'R$ 5 more', pay: 'Pay', remove: 'Delete',
    toPay: 'To pay', paidBy: (name: string) => `Paid by ${name}`, deleted: 'Deleted',
    version: (n: number) => `version ${n}`,
    outbox: 'Waiting to be sent', nothing: 'Nothing',
    does: { pay: (value: string) => `pay ${value}`, edit: (value: string) => `change to ${value}`, delete: () => 'delete' },
    base: (n: number) => `on version ${n}`, sent: 'sent, no answer yet',
    server: 'Server', settled: (ids: string) => `Operations already settled: ${ids}.`, none: 'No operations yet.',
    answer: 'answer',
    agree: 'Both phones show the same budget.', disagree: 'The phones do not agree yet.', hint: 'Give both phones signal, in any order.', settledHint: 'Every change was settled once. Start over and try the other order.',
    journal: 'What the server wrote down', noJournal: 'No conflicts yet.',
    rules: {
      'paid-wins': 'A payment beats any other change',
      'first-payment-wins': 'The first payment to arrive stays',
      'edit-beats-delete': 'An edit beats a deletion',
      'last-write-wins': 'Both edited: the later change stays',
    } satisfies Record<Rule, string>,
    did: { pay: (name: string, value: string) => `${name} paid ${value}`, edit: (name: string, value: string) => `${name} changed it to ${value}`, delete: (name: string) => `${name} deleted it` },
    kept: (bill: string, winner: string, loser: string) => `${bill}. Kept: ${winner}. Set aside: ${loser}.`,
    clocks: (winner: string, loser: string) => ` Here “later” comes from each phone’s own clock (${winner} and ${loser}), so a wrong clock can win. The real server compares the phone’s time with the time it saved the previous change.`,
    repeat: (id: string) => `${id} arrived again`, repeatText: 'Same id as before, so the server repeated its answer and changed nothing.',
    lost: (name: string) => `The server did the work, but the answer never reached ${name}. Turn the signal on again.`,
  },
  pt: {
    label: 'Um orçamento de família em dois celulares sem sinal, simulação',
    situation: 'Enquanto estavam sem sinal, na mesma conta:',
    situations: { 'paid-edited': 'um pagou, outro editou', 'paid-twice': 'os dois pagaram', 'edited-deleted': 'um editou, outro apagou', 'edited-twice': 'os dois editaram' },
    lose: 'Perder a próxima resposta do servidor',
    reset: 'Recomeçar',
    owner: { ana: 'Ana', leo: 'Leo' },
    phone: { ana: 'Celular da Ana', leo: 'Celular do Leo' },
    signal: 'Sinal',
    signalOf: { ana: 'Sinal no celular da Ana', leo: 'Sinal no celular do Leo' },
    bills: { power: 'Energia', internet: 'Internet' },
    less: 'R$ 5 a menos', more: 'R$ 5 a mais', pay: 'Pagar', remove: 'Apagar',
    toPay: 'A pagar', paidBy: (name: string) => `Paga por ${name}`, deleted: 'Apagada',
    version: (n: number) => `versão ${n}`,
    outbox: 'Esperando para enviar', nothing: 'Nada',
    does: { pay: (value: string) => `pagar ${value}`, edit: (value: string) => `mudar para ${value}`, delete: () => 'apagar' },
    base: (n: number) => `sobre a versão ${n}`, sent: 'enviada, ainda sem resposta',
    server: 'Servidor', settled: (ids: string) => `Operações já resolvidas: ${ids}.`, none: 'Nenhuma operação ainda.',
    answer: 'resposta',
    agree: 'Os dois celulares mostram o mesmo orçamento.', disagree: 'Os celulares ainda não concordam.', hint: 'Dê sinal aos dois, em qualquer ordem.', settledHint: 'Cada mudança foi resolvida uma vez só. Recomece e tente a outra ordem.',
    journal: 'O que o servidor registrou', noJournal: 'Nenhum conflito ainda.',
    rules: {
      'paid-wins': 'Pagamento vence qualquer outra mudança',
      'first-payment-wins': 'Fica o primeiro pagamento que chegar',
      'edit-beats-delete': 'Edição vence exclusão',
      'last-write-wins': 'Os dois editaram: fica a mudança mais recente',
    },
    did: { pay: (name: string, value: string) => `${name} pagou ${value}`, edit: (name: string, value: string) => `${name} mudou para ${value}`, delete: (name: string) => `${name} apagou` },
    kept: (bill: string, winner: string, loser: string) => `${bill}. Ficou: ${winner}. Foi deixado de lado: ${loser}.`,
    clocks: (winner: string, loser: string) => ` Aqui, “mais recente” vem do relógio de cada celular (${winner} e ${loser}), então um relógio errado pode vencer. O servidor real compara a hora do celular com a hora em que gravou a mudança anterior.`,
    repeat: (id: string) => `${id} chegou de novo`, repeatText: 'O id é o mesmo, então o servidor repetiu a resposta e não mudou nada.',
    lost: (name: string) => `O servidor fez o trabalho, mas a resposta não chegou para ${name}. Ligue o sinal de novo.`,
  },
};

type Words = (typeof WORDS)['en'];
type Entry = ReturnType<Budget['journal']>[number];

const BILLS: readonly BillId[] = ['power', 'internet'];
/** One press on the minus or plus, in cents. */
const STEP = 500;
/** Seconds that a message takes between a phone and the server. */
const JOURNEY = 0.75;

const clockText = (at: number): string => `${(19 + Math.floor(at / 60)) % 24}:${String(at % 60).padStart(2, '0')}`;

/* ---------- in words ---------- */

interface Speaker {
  money(cents: number): string;
  /** One line of the outbox. */
  operation(operation: Operation): string;
  /** A conflict, or an operation that came twice: the rule, what it did, and the longer story of the clocks. */
  entry(entry: Entry): { readonly title: string; readonly text: string; readonly aside: string };
}

function speaker(t: Words, money: (cents: number) => string): Speaker {
  const did = ({ action, phone, amount }: Side): string => t.did[action](t.owner[phone], money(amount));
  return {
    money,
    operation: ({ action, amount, bill, sent, baseVersion }) => `${t.bills[bill]}: ${t.does[action](money(amount))}, ${sent ? t.sent : t.base(baseVersion)}`,
    entry(entry) {
      if (entry.type === 'repeat') return { title: t.repeat(entry.id), text: t.repeatText, aside: '' };
      const { rule, bill, winner, loser } = entry;
      const aside = rule === 'last-write-wins' ? t.clocks(clockText(winner.at), clockText(loser.at)) : '';
      return { title: t.rules[rule], text: t.kept(t.bills[bill], did(winner), did(loser)), aside };
    },
  };
}

/* ---------- one bill, on a phone or on the server ---------- */

interface BillView {
  readonly element: HTMLElement;
  show(bill: Bill): void;
}

/** With `actions` it belongs to a phone and can be changed; without, to the server, which shows its version. */
function billView(id: BillId, t: Words, { money }: Speaker, actions: HTMLElement | null): BillView {
  const amount = el('p', { class: 'p-amount' });
  const state = el('p', { class: 'p-state', tabindex: -1 });
  const element = el('li', {}, el('h4', {}, t.bills[id]), amount, actions, state);
  return {
    element,
    show({ amount: cents, paidBy, deleted, version }) {
      const open = paidBy === null && !deleted;
      element.className = `p-bill${deleted ? ' p-deleted' : ''}${paidBy ? ' p-paid' : ''}`;
      write(amount, money(cents));
      const words = deleted ? t.deleted : paidBy ? t.paidBy(t.owner[paidBy]) : t.toPay;
      write(state, actions ? words : `${words}, ${t.version(version)}`);
      if (!actions) return;
      // The buttons go away with the bill: whoever pressed one stays beside it.
      const hadFocus = actions.contains(document.activeElement);
      state.hidden = open;
      actions.hidden = !open;
      if (hadFocus && !open) state.focus();
    },
  };
}

/* ---------- a phone and its line to the server ---------- */

interface Trip {
  readonly direction: 'up' | 'down';
  /** The answer will vanish half way. */
  readonly doomed: boolean;
  at: number;
}

interface Phone {
  readonly element: HTMLElement;
  readonly link: HTMLElement;
  show(budget: Budget): void;
  showTrip(trip: Trip | null, budget: Budget): void;
}

interface PhoneEvents {
  signal(online: boolean): void;
  /** `by` is only for an edit: the change in the amount, in cents. */
  act(action: Operation['action'], bill: BillId, by?: number): void;
}

function createPhone(scope: Scope, id: PhoneId, t: Words, say: Speaker, events: PhoneEvents): Phone {
  const signal = toggle(scope, { label: t.signal, value: false, onChange: events.signal });
  set(signal.element.querySelector('input')!, { 'aria-label': t.signalOf[id] });

  const actionsFor = (bill: BillId): HTMLElement => {
    const action = (label: string, words: string, onPress: () => void, className?: string): HTMLElement => {
      const element = button(scope, { label, describe: `${words}. ${t.bills[bill]}, ${t.phone[id]}`, onPress });
      if (className) element.classList.add(className);
      return element;
    };
    return el(
      'div', { class: 'p-actions' },
      action('−', t.less, () => events.act('edit', bill, -STEP), 'p-step'),
      action('+', t.more, () => events.act('edit', bill, STEP), 'p-step'),
      action(t.pay, t.pay, () => events.act('pay', bill)),
      action(t.remove, t.remove, () => events.act('delete', bill)),
    );
  };
  const bills = BILLS.map((bill) => billView(bill, t, say, actionsFor(bill)));
  const outbox = el('ul', { class: 'p-operations' });
  const capsule = el('span', { class: 'p-capsule', hidden: true });
  const link = el('div', { class: `p-link p-${id}-line`, 'aria-hidden': 'true' }, capsule);

  return {
    link,
    element: el(
      'section', { class: `p-phone p-${id}`, 'aria-label': t.phone[id] },
      el('div', { class: 'p-head' }, el('h3', {}, t.phone[id]), signal.element),
      el('ul', {}, ...bills.map(({ element }) => element)),
      el('div', { class: 'p-outbox' }, el('p', { class: 'ex-label' }, t.outbox), outbox),
    ),
    show(budget) {
      budget.bills(id).forEach((bill, index) => bills[index]!.show(bill));
      const waiting = budget.outbox(id).map((operation) =>
        el('li', { class: operation.sent ? 'p-sent' : null }, el('span', { class: 'p-id' }, operation.id), el('span', {}, say.operation(operation))));
      outbox.replaceChildren(...(waiting.length > 0 ? waiting : [el('li', { class: 'ex-label' }, t.nothing)]));
      signal.set(budget.online(id));
      link.classList.toggle('p-on', budget.online(id));
    },
    showTrip(trip, budget) {
      capsule.hidden = trip === null;
      if (!trip) return;
      const up = trip.direction === 'up', along = ease(Math.min(1, trip.at));
      // Along the page the server comes after Ana and before Leo, so their lines run in opposite directions.
      capsule.style.setProperty('--at', String(up === (id === 'ana') ? along : 1 - along));
      capsule.classList.toggle('p-capsule-answer', !up);
      write(capsule, up ? budget.outbox(id).map((operation) => operation.id).join(' ') : t.answer);
    },
  };
}

/* ---------- the server and what it wrote down ---------- */

function createServer(t: Words, say: Speaker) {
  const bills = BILLS.map((bill) => billView(bill, t, say, null));
  const settled = el('p', { class: 'p-settled' });
  return {
    element: el('section', { class: 'p-server', 'aria-label': t.server }, el('h3', {}, t.server), el('ul', {}, ...bills.map(({ element }) => element)), settled),
    show(budget: Budget): void {
      budget.serverBills().forEach((bill, index) => bills[index]!.show(bill));
      const ids = budget.settled();
      write(settled, ids.length > 0 ? t.settled(ids.join(', ')) : t.none);
    },
  };
}

function createJournal(t: Words, say: Speaker) {
  const list = el('ol', {});
  const empty = el('p', { class: 'ex-note' }, t.noJournal);
  return {
    element: el('section', { class: 'p-journal' }, el('h3', {}, t.journal), empty, list),
    show(entries: readonly Entry[]): void {
      empty.hidden = entries.length > 0;
      list.replaceChildren(...entries.map((entry) => {
        const { title, text, aside } = say.entry(entry);
        return el('li', {}, el('h4', {}, title), el('p', {}, text + aside));
      }));
    },
  };
}

/* ---------- the exhibit ---------- */

export const mount: MountExhibit = (host, context) => {
  const scope = createScope();
  const t = strings(context, WORDS);
  const say = speaker(t, numbers(context.lang).money);
  const root = openExhibit(scope, host, 'phones', t.label);
  const live = liveRegion(scope);

  let situation: Situation = 'paid-edited';
  let budget: Budget = createBudget();
  /** What went wrong on the way, until the visitor does something else. */
  let notice = '';
  const trips: Record<PhoneId, Trip | null> = { ana: null, leo: null };

  const phoneOf = (id: PhoneId): Phone =>
    createPhone(scope, id, t, say, { signal: (online) => connect(id, online), act: (action, bill, by = 0) => act(id, action, bill, by) });
  const phones: Record<PhoneId, Phone> = { ana: phoneOf('ana'), leo: phoneOf('leo') };
  const server = createServer(t, say);
  const journal = createJournal(t, say);
  const result = el('h3', { class: 'p-result' });
  const hint = el('p', { class: 'ex-note' });

  /* ---------- controls ---------- */

  const situations = segmented(scope, {
    label: t.situation, value: situation, choices: (Object.keys(SITUATIONS) as Situation[]).map((value) => ({ value, label: t.situations[value] })),
    onChange: (value) => {
      situation = value;
      restart();
    },
  });
  situations.element.classList.add('p-situations');
  const lose = toggle(scope, { label: t.lose, value: false, onChange: () => {} });

  const drawing = el('div', { class: 'p-drawing' }, phones.ana.element, phones.ana.link, server.element, phones.leo.link, phones.leo.element);
  root.append(
    el(
      'div', { class: 'p-layout' },
      el('div', { class: 'p-controls' }, situations.element, el('div', { class: 'p-status' }, result, hint)),
      drawing,
      el('div', { class: 'ex-controls p-extra' }, lose.element, button(scope, { label: t.reset, onPress: () => restart() })),
      journal.element,
    ),
    live.element,
  );

  /* ---------- showing ---------- */

  function draw(): void {
    for (const id of PHONES) phones[id].show(budget);
    server.show(budget);
    journal.show(budget.journal());
    write(result, budget.converged() ? t.agree : t.disagree);
    write(hint, notice || (budget.converged() ? t.settledHint : t.hint));
  }
  function drawTrips(): void {
    for (const id of PHONES) phones[id].showTrip(trips[id], budget);
  }
  function announce(): void {
    const last = budget.journal().at(-1);
    const { title, text } = last ? say.entry(last) : { title: '', text: '' };
    const news = !last ? '' : last.type === 'repeat' ? `${title}. ` : `${title}. ${text} `;
    live.say(news + (notice || (budget.converged() ? t.agree : t.disagree)));
  }

  /* ---------- operations go up, answers come down ---------- */

  const isTravelling = (): boolean => PHONES.some((id) => trips[id]);

  /** Starts whatever connected phones still need. */
  function pump(): void {
    for (const id of PHONES) {
      if (trips[id] || !budget.online(id) || !budget.outdated(id)) continue;
      trips[id] = { direction: budget.outbox(id).length > 0 ? 'up' : 'down', doomed: false, at: 0 };
    }
    if (!isTravelling()) return;
    if (context.reducedMotion) {
      for (const id of PHONES) if (trips[id]) arrive(id, trips[id]);
      pump();
    } else clock.start();
  }

  function arrive(id: PhoneId, trip: Trip): void {
    if (trip.direction === 'up') {
      budget.push(id);
      trips[id] = { direction: 'down', doomed: lose.value, at: 0 };
      lose.set(false);
    } else {
      trips[id] = null;
      if (trip.doomed) {
        budget.setOnline(id, false);
        notice = t.lost(t.owner[id]);
      } else budget.answer(id);
    }
    draw();
    if (!isTravelling()) announce();
  }

  const clock = frameLoop(scope, drawing, (dt) => {
    for (const id of PHONES) {
      const trip = trips[id];
      if (!trip) continue;
      trip.at += dt / JOURNEY;
      if (trip.at >= (trip.doomed ? 0.5 : 1)) arrive(id, trip);
    }
    pump();
    drawTrips();
    return isTravelling();
  });

  /* ---------- what the visitor does ---------- */

  function connect(id: PhoneId, online: boolean): void {
    budget.setOnline(id, online);
    // Signal lost on the way: what was travelling never arrives, and the outbox still has it.
    if (!online) trips[id] = null;
    notice = '';
    draw();
    pump();
    drawTrips();
  }

  function act(id: PhoneId, action: Operation['action'], bill: BillId, by: number): void {
    if (action === 'edit') budget.act(id, action, bill, budget.bills(id).find((entry) => entry.id === bill)!.amount + by);
    else budget.act(id, action, bill);
    notice = '';
    draw();
    if (!budget.online(id)) live.say(`${t.phone[id]}. ${t.outbox}: ${budget.outbox(id).length}`);
    pump();
    drawTrips();
  }

  function restart(): void {
    budget = createBudget();
    SITUATIONS[situation](budget);
    trips.ana = null;
    trips.leo = null;
    notice = '';
    lose.set(false);
    draw();
    drawTrips();
    live.say(`${t.disagree} ${t.hint}`);
  }

  SITUATIONS[situation](budget);
  draw();
  return () => scope.dispose();
};
