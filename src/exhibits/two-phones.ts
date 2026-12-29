import type { MountExhibit } from '../contracts.ts';
import { button, createScope, ease, el, frameLoop, liveRegion, numbers, openExhibit, segmented, set, strings, toggle, write } from './kit.ts';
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

const BILLS: readonly BillId[] = ['power', 'internet'];
const STEP = 500;

interface Trip {
  readonly direction: 'up' | 'down';
  /** The answer will vanish half way. */
  readonly doomed: boolean;
  at: number;
}

export const mount: MountExhibit = (host, context) => {
  const scope = createScope();
  const t = strings(context, WORDS);
  const n = numbers(context.lang);
  const root = openExhibit(scope, host, 'phones', t.label);
  const live = liveRegion(scope);

  let budget: Budget = createBudget();
  let situation: Situation = 'paid-edited';
  let notice = '';
  const trips: Record<PhoneId, Trip | null> = { ana: null, leo: null };
  const clockText = (at: number): string => `19:${String(at).padStart(2, '0')}`;

  /* ---------- one bill, on a phone or on the server ---------- */

  function billView(id: BillId, actions: HTMLElement | null, versions: boolean): { readonly element: HTMLElement; show(bill: Bill): void } {
    const amount = el('p', { class: 'p-amount' });
    const state = el('p', { class: 'p-state', tabindex: -1 });
    const element = el('li', {}, el('h4', {}, t.bills[id]), amount, actions, state);
    return {
      element,
      show(bill) {
        const open = bill.paidBy === null && !bill.deleted;
        element.className = `p-bill${bill.deleted ? ' p-deleted' : ''}${bill.paidBy ? ' p-paid' : ''}`;
        write(amount, n.money(bill.amount));
        const words = bill.deleted ? t.deleted : bill.paidBy ? t.paidBy(t.owner[bill.paidBy]) : t.toPay;
        write(state, versions ? `${words}, ${t.version(bill.version)}` : words);
        if (!actions) return;
        const hadFocus = actions.contains(document.activeElement);
        state.hidden = open;
        actions.hidden = !open;
        if (hadFocus && !open) state.focus();
      },
    };
  }

  /* ---------- a phone and its line to the server ---------- */

  const phones = Object.fromEntries(PHONES.map((id) => [id, createPhone(id)])) as Record<PhoneId, ReturnType<typeof createPhone>>;

  function createPhone(id: PhoneId) {
    const signal = toggle(scope, { label: t.signal, value: false, onChange: (value) => connect(id, value) });
    set(signal.element.querySelector('input')!, { 'aria-label': t.signalOf[id] });
    const bills = BILLS.map((bill) => {
      const named = (label: string): string => `${label}. ${t.bills[bill]}, ${t.phone[id]}`;
      const edit = (by: number): void => act(id, () => budget.act(id, 'edit', bill, budget.bills(id).find((entry) => entry.id === bill)!.amount + by));
      const less = button(scope, { label: '−', describe: named(t.less), onPress: () => edit(-STEP) });
      const more = button(scope, { label: '+', describe: named(t.more), onPress: () => edit(STEP) });
      less.classList.add('p-step');
      more.classList.add('p-step');
      return billView(
        bill,
        el(
          'div',
          { class: 'p-actions' },
          less,
          more,
          button(scope, { label: t.pay, describe: named(t.pay), onPress: () => act(id, () => budget.act(id, 'pay', bill)) }),
          button(scope, { label: t.remove, describe: named(t.remove), onPress: () => act(id, () => budget.act(id, 'delete', bill)) }),
        ),
        false,
      );
    });
    const operations = el('ul', { class: 'p-operations' });
    const capsule = el('span', { class: 'p-capsule', hidden: true });
    return {
      signal,
      bills,
      operations,
      capsule,
      link: el('div', { class: `p-link p-${id}-line`, 'aria-hidden': 'true' }, capsule),
      element: el(
        'section',
        { class: `p-phone p-${id}`, 'aria-label': t.phone[id] },
        el('div', { class: 'p-head' }, el('h3', {}, t.phone[id]), signal.element),
        el('ul', {}, ...bills.map(({ element }) => element)),
        el('div', { class: 'p-outbox' }, el('p', { class: 'ex-label' }, t.outbox), operations),
      ),
    };
  }

  const serverBills = BILLS.map((bill) => billView(bill, null, true));
  const settled = el('p', { class: 'p-settled' });
  const server = el('section', { class: 'p-server', 'aria-label': t.server }, el('h3', {}, t.server), el('ul', {}, ...serverBills.map(({ element }) => element)), settled);
  const result = el('h3', { class: 'p-result' });
  const hint = el('p', { class: 'ex-note' });
  const journal = el('ol', {});
  const noJournal = el('p', { class: 'ex-note' }, t.noJournal);

  const situations = segmented(scope, {
    label: t.situation,
    value: situation,
    choices: (Object.keys(SITUATIONS) as Situation[]).map((value) => ({ value, label: t.situations[value] })),
    onChange: (value) => {
      situation = value;
      restart();
    },
  });
  situations.element.classList.add('p-situations');
  const lose = toggle(scope, { label: t.lose, value: false, onChange: () => {} });

  const drawing = el('div', { class: 'p-drawing' }, phones.ana.element, phones.ana.link, server, phones.leo.link, phones.leo.element);
  root.append(
    el(
      'div',
      { class: 'p-layout' },
      el('div', { class: 'p-controls' }, situations.element, el('div', { class: 'p-status' }, result, hint)),
      drawing,
      el('div', { class: 'ex-controls p-extra' }, lose.element, button(scope, { label: t.reset, onPress: () => restart() })),
      el('section', { class: 'p-journal' }, el('h3', {}, t.journal), noJournal, journal),
    ),
    live.element,
  );

  /* ---------- drawing ---------- */

  function operationView(operation: Operation): HTMLElement {
    const what = t.does[operation.action](n.money(operation.amount));
    return el(
      'li',
      { class: operation.sent ? 'p-sent' : null },
      el('span', { class: 'p-id' }, operation.id),
      el('span', {}, `${t.bills[operation.bill]}: ${what}, ${operation.sent ? t.sent : t.base(operation.baseVersion)}`),
    );
  }

  const did = (side: Side): string => t.did[side.action](t.owner[side.phone], n.money(side.amount));

  function draw(): void {
    for (const id of PHONES) {
      const view = phones[id];
      const online = budget.online(id);
      budget.bills(id).forEach((bill, index) => view.bills[index]!.show(bill));
      view.operations.replaceChildren(...(budget.outbox(id).length > 0 ? budget.outbox(id).map(operationView) : [el('li', { class: 'ex-label' }, t.nothing)]));
      view.signal.set(online);
      view.link.classList.toggle('p-on', online);
    }
    budget.serverBills().forEach((bill, index) => serverBills[index]!.show(bill));
    const ids = budget.settled();
    write(settled, ids.length > 0 ? t.settled(ids.join(', ')) : t.none);
    write(result, budget.converged() ? t.agree : t.disagree);
    write(hint, notice || (budget.converged() ? t.settledHint : t.hint));
    const entries = budget.journal();
    noJournal.hidden = entries.length > 0;
    journal.replaceChildren(
      ...entries.map((entry) => {
        if (entry.type === 'repeat') return el('li', {}, el('h4', {}, t.repeat(entry.id)), el('p', {}, t.repeatText));
        const { rule, bill, winner, loser } = entry;
        const clocks = rule === 'last-write-wins' ? t.clocks(clockText(winner.at), clockText(loser.at)) : '';
        return el('li', {}, el('h4', {}, t.rules[rule]), el('p', {}, t.kept(t.bills[bill], did(winner), did(loser)) + clocks));
      }),
    );
  }

  function drawTrips(): void {
    for (const id of PHONES) {
      const trip = trips[id];
      const { capsule } = phones[id];
      capsule.hidden = trip === null;
      if (!trip) continue;
      const along = ease(Math.min(1, trip.at));
      const fromPhone = trip.direction === 'up' ? along : 1 - along;
      // The server is after Ana's line and before Leo's.
      capsule.style.setProperty('--at', String(id === 'ana' ? fromPhone : 1 - fromPhone));
      capsule.classList.toggle('p-capsule-answer', trip.direction === 'down');
      write(capsule, trip.direction === 'up' ? budget.outbox(id).map((operation) => operation.id).join(' ') : t.answer);
    }
  }

  /* ---------- operations go up, answers come down ---------- */

  /** Starts whatever connected phones still need. */
  function pump(): void {
    for (const id of PHONES) {
      if (trips[id] || !budget.online(id) || !budget.outdated(id)) continue;
      const direction = budget.outbox(id).length > 0 ? 'up' : 'down';
      trips[id] = { direction, doomed: false, at: 0 };
    }
    if (!PHONES.some((id) => trips[id])) return;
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
    if (!PHONES.some((other) => trips[other])) announce();
  }

  const clock = frameLoop(scope, drawing, (dt) => {
    for (const id of PHONES) {
      const trip = trips[id];
      if (!trip) continue;
      trip.at += dt / 0.75;
      if (trip.at >= (trip.doomed ? 0.5 : 1)) arrive(id, trip);
    }
    pump();
    drawTrips();
    return PHONES.some((id) => trips[id]);
  });

  function announce(): void {
    const last = budget.journal().at(-1);
    const conflict = last?.type === 'conflict' ? `${t.rules[last.rule]}. ${t.kept(t.bills[last.bill], did(last.winner), did(last.loser))} ` : last ? `${t.repeat(last.id)}. ` : '';
    live.say(conflict + (notice || (budget.converged() ? t.agree : t.disagree)));
  }

  function connect(id: PhoneId, online: boolean): void {
    budget.setOnline(id, online);
    // Signal lost on the way: what was travelling never arrives, and the outbox still has it.
    if (!online) trips[id] = null;
    notice = '';
    draw();
    pump();
    drawTrips();
  }

  function act(id: PhoneId, apply: () => void): void {
    apply();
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
