/**
 * A proposed bid goes down a shaft with nine gates. Every gate is shut until its check passes, and every gate has a
 * side tunnel to a person. Each control sits beside the gate it affects; the logic only ever says yes, no or "cannot tell".
 */
import type { MountExhibit } from '../contracts.ts';
import { drawShaft, type GateList, type Shaft } from './drawings/gate-shaft.ts';
import { button, createScope, el, frameLoop, liveRegion, numbers, openExhibit, range, segmented, strings, svg, toggle, write, type Control, type Scope } from './kit.ts';
import { CLEAR, ORDER, POLICY, decide, limitOf, nextBid, shareOfReference, type Decision, type GateId, type Reason, type Situation } from './logic/bid-gate.ts';

/** Pixels per second on the line. */
const SPEED = 560;

interface Facts {
  readonly bid: string;
  readonly best: string;
  readonly reference: string;
  readonly limit: string;
  /** Best bid as a share of the reference. */
  readonly share: string;
  readonly seconds: string;
  readonly mistyped: string;
}

const en = {
  label: 'Simulation of the checks a bid goes through before it may be sent',
  proposal: 'Proposed bid',
  rule: (step: string) => `${step} under the best bid`,
  gates: {
    'human-check': 'Nobody is asking for a human', room: 'The room is taking bids', armed: 'A person armed this item', leading: 'The best bid is not ours', reference: 'There is a reference price',
    credible: 'The best bid is believable', limit: 'The price respects the limit', window: 'It is the right moment', 'read-back': 'The page shows the price typed',
  } satisfies Record<GateId, string>,
  passes: {
    'human-check': () => 'No challenge on the page.',
    room: () => 'Open for bids.',
    armed: () => 'Limit confirmed, item armed.',
    leading: () => 'Someone else leads.',
    reference: (f: Facts) => `Published: ${f.reference}.`,
    credible: (f: Facts) => `${f.best} is ${f.share} of the reference.`,
    limit: (f: Facts) => `${f.bid} is not below ${f.limit}.`,
    window: (f: Facts) => `${f.seconds} left. It sends from ${POLICY.earliest} s to ${POLICY.latest} s.`,
    'read-back': (f: Facts) => `Typed ${f.bid}, read back ${f.bid}.`,
  } satisfies Record<GateId, (f: Facts) => string>,
  reasons: {
    'human-check': () => 'The room wants proof of a human. It never tries to pass for one.',
    'human-check-unknown': () => 'It cannot tell whether a human is being asked for.',
    'room-closed': () => 'The room is suspended.',
    'room-unknown': () => 'It does not recognise the screen.',
    'not-armed': () => 'Nobody armed this item.',
    'armed-unknown': () => 'It cannot confirm that a person armed this item.',
    'already-leading': () => 'The best bid is already ours. Bidding again would only lower our own price.',
    'position-unknown': () => 'It cannot tell who is leading.',
    'no-reference': () => 'Without a reference price there is no limit to respect.',
    'best-unknown': () => 'It cannot read the best bid.',
    'best-not-credible': (f: Facts) => `${f.best} is only ${f.share} of the reference: a mistake, or bait.`,
    'limit-unknown': () => 'No limit was set.',
    'below-limit': (f: Facts) => `${f.bid} is below the limit of ${f.limit}.`,
    'too-early': (f: Facts) => `${f.seconds} left. It waits until ${POLICY.earliest} s.`,
    'too-late': (f: Facts) => `${f.seconds} left. Too little time to check the answer.`,
    'clock-unknown': () => 'It cannot read the countdown.',
    'price-differs': (f: Facts) => `Typed ${f.bid}, but the page shows ${f.mistyped}.`,
    'price-unreadable': () => 'It cannot read what the page shows.',
  } satisfies Record<Reason, (f: Facts) => string>,
  notChecked: 'Not checked.',
  room: 'Auction room', roomIdle: 'Nothing arrived.', roomSent: (f: Facts) => `${f.bid} is sent, and the answer is stored.`,
  person: 'A person', personIdle: 'Not needed this time.', personCalled: 'Gets the reason and the page as it was, and decides.', personWatching: 'Can take over at any moment.',
  sent: (f: Facts) => `Sent: ${f.bid}`, handed: 'A person decides', waiting: 'No bid for now', everyGate: 'All nine checks passed.',
  controls: {
    best: 'Best bid in the room', humanCheck: 'The room asks for a human check', room: 'What the page shows', armed: 'Armed by a person', leading: 'The best bid is ours', reference: 'Reference price', noReference: 'None was published',
    limit: 'Never go below', limitOf: (share: string) => `${share} of it`, seconds: 'Time left', readBack: 'Read back from the page',
  },
  rooms: { open: 'Open', closed: 'Suspended', unknown: 'Unknown' },
  readings: { same: 'Same', different: 'Another', unknown: 'Unreadable' },
  moving: (f: Facts) => `On its way: ${f.bid}`, unsent: 'Nothing is sent until every gate opens.',
  again: 'Again', reset: 'Put everything in order',
  note: 'This is a stricter, simplified model of the idea. The real engine runs 13 steps, and they are not the same nine. The lowest price wins, so the limit is the lowest price a person agreed to.',
};

const pt: typeof en = {
  label: 'Simulação das verificações por que um lance passa antes de poder ser enviado',
  proposal: 'Lance proposto',
  rule: (step) => `${step} abaixo do melhor lance`,
  gates: {
    'human-check': 'Ninguém pede prova de que há uma pessoa', room: 'A sala está recebendo lances', armed: 'Uma pessoa liberou este item', leading: 'O melhor lance não é nosso', reference: 'Existe preço de referência',
    credible: 'O melhor lance é plausível', limit: 'O preço respeita o limite', window: 'É a hora certa', 'read-back': 'A página mostra o preço digitado',
  },
  passes: {
    'human-check': () => 'Nenhum desafio na página.',
    room: () => 'Aberta para lances.',
    armed: () => 'Limite confirmado, item liberado.',
    leading: () => 'Outra empresa lidera.',
    reference: (f) => `Publicado: ${f.reference}.`,
    credible: (f) => `${f.best} é ${f.share} da referência.`,
    limit: (f) => `${f.bid} não fica abaixo de ${f.limit}.`,
    window: (f) => `Faltam ${f.seconds}. Envia de ${POLICY.earliest} s a ${POLICY.latest} s.`,
    'read-back': (f) => `Digitou ${f.bid}, leu ${f.bid}.`,
  },
  reasons: {
    'human-check': () => 'A sala pede prova de que há uma pessoa ali. Ele nunca finge ser uma.',
    'human-check-unknown': () => 'Não dá para saber se a sala está pedindo essa prova.',
    'room-closed': () => 'A sala está suspensa.',
    'room-unknown': () => 'Ele não reconhece a tela.',
    'not-armed': () => 'Ninguém liberou este item.',
    'armed-unknown': () => 'Não dá para confirmar que uma pessoa liberou este item.',
    'already-leading': () => 'O melhor lance já é nosso. Outro só baixaria o nosso próprio preço.',
    'position-unknown': () => 'Não dá para saber quem lidera.',
    'no-reference': () => 'Sem preço de referência não há limite a respeitar.',
    'best-unknown': () => 'Não dá para ler o melhor lance.',
    'best-not-credible': (f) => `${f.best} é só ${f.share} da referência: erro ou isca.`,
    'limit-unknown': () => 'Nenhum limite foi definido.',
    'below-limit': (f) => `${f.bid} fica abaixo do limite de ${f.limit}.`,
    'too-early': (f) => `Faltam ${f.seconds}. Ele espera até ${POLICY.earliest} s.`,
    'too-late': (f) => `Faltam ${f.seconds}. É pouco tempo para conferir a resposta.`,
    'clock-unknown': () => 'Não dá para ler a contagem.',
    'price-differs': (f) => `Digitou ${f.bid}, mas a página mostra ${f.mistyped}.`,
    'price-unreadable': () => 'Não dá para ler o que a página mostra.',
  },
  notChecked: 'Não verificado.',
  room: 'Sala de disputa', roomIdle: 'Nada chegou.', roomSent: (f) => `${f.bid} é enviado, e a resposta fica guardada.`,
  person: 'Uma pessoa', personIdle: 'Desta vez não precisou.', personCalled: 'Recebe o motivo e a página como estava, e decide.', personWatching: 'Pode assumir a qualquer momento.',
  sent: (f) => `Enviado: ${f.bid}`, handed: 'Uma pessoa decide', waiting: 'Sem lance por enquanto', everyGate: 'As nove verificações passaram.',
  controls: {
    best: 'Melhor lance na sala', humanCheck: 'A sala pede prova de que há uma pessoa', room: 'O que a página mostra', armed: 'Liberado por uma pessoa', leading: 'O melhor lance é nosso', reference: 'Preço de referência', noReference: 'Nenhum foi publicado',
    limit: 'Nunca abaixo de', limitOf: (share) => `${share} dele`, seconds: 'Tempo restante', readBack: 'Lido de volta na página',
  },
  rooms: { open: 'Aberta', closed: 'Suspensa', unknown: 'Desconhecida' },
  readings: { same: 'Igual', different: 'Outro', unknown: 'Ilegível' },
  moving: (f) => `Descendo: ${f.bid}`, unsent: 'Nada é enviado antes de todas as portas abrirem.',
  again: 'Repetir', reset: 'Pôr tudo em ordem',
  note: 'Este é um modelo simplificado e mais rígido da ideia. O motor real passa por 13 etapas, que não são exatamente estas nove. Vence o menor preço, então o limite é o preço mais baixo que uma pessoa aceitou.',
};

type RoomState = keyof typeof en.rooms;
type Reading = keyof typeof en.readings;

type Words = typeof en;

interface Formats {
  /** Cents, or a dash when the amount is unknown. */
  money(cents: number | null): string;
  percent(value: number): string;
  seconds(value: number): string;
}

const factsOf = (situation: Situation, { money, percent, seconds }: Formats): Facts => ({
  bid: money(nextBid(situation)),
  best: money(situation.best),
  reference: money(situation.reference),
  limit: money(limitOf(situation)),
  share: percent(shareOfReference(situation)),
  seconds: seconds(situation.secondsLeft ?? 0),
  mistyped: money((nextBid(situation) ?? 0) * 100), // the classic slip: a lost decimal separator
});

/* ---------- controls, each beside its gate ---------- */

interface GateControls {
  readonly best: HTMLElement;
  readonly beside: Readonly<Record<GateId, readonly HTMLElement[]>>;
  /** Puts every control where it was at first, without calling back. */
  reset(): void;
}

/** `change` hears what changed and which gate it belongs to. */
function gateControls(scope: Scope, t: Words, { money, percent, seconds }: Formats, change: (values: Partial<Situation>, gate?: GateId) => void): GateControls {
  const words = t.controls;
  const whole = (value: number): string => money(value * 100);
  const best = range(scope, { label: words.best, min: 30, max: 140, step: 1, value: 84, format: whole, onInput: (value) => change({ best: value * 100 }) });
  const human = toggle(scope, { label: words.humanCheck, value: false, onChange: (value) => change({ humanCheck: value }, 'human-check') });
  const room = segmented<RoomState>(scope, {
    label: words.room, value: 'open', choices: (['open', 'closed', 'unknown'] as const).map((value) => ({ value, label: t.rooms[value] })),
    onChange: (value) => change({ roomOpen: value === 'unknown' ? null : value === 'open' }, 'room'),
  });
  const armed = toggle(scope, { label: words.armed, value: true, onChange: (value) => change({ armed: value }, 'armed') });
  const leading = toggle(scope, { label: words.leading, value: false, onChange: (value) => change({ leading: value }, 'leading') });

  const setReference = (): void => {
    reference.element.classList.toggle('is-off', missing.value);
    change({ reference: missing.value ? null : reference.value * 100 }, 'reference');
  };
  const reference = range(scope, { label: words.reference, min: 60, max: 140, step: 1, value: 100, format: whole, onInput: setReference });
  const missing = toggle(scope, { label: words.noReference, value: false, onChange: setReference });

  const limit = range(scope, { label: words.limit, min: 50, max: 100, step: 1, value: 75, format: (value) => words.limitOf(percent(value)), onInput: (value) => change({ limitShare: value }, 'limit') });
  const time = range(scope, { label: words.seconds, min: 0, max: 60, step: 1, value: 20, format: seconds, onInput: (value) => change({ secondsLeft: value }, 'window') });
  const readBack = segmented<Reading>(scope, {
    label: words.readBack, value: 'same', choices: (['same', 'different', 'unknown'] as const).map((value) => ({ value, label: t.readings[value] })),
    onChange: (value) => change({ readBack: value === 'unknown' ? null : value }, 'read-back'),
  });

  const restores = [
    remember(best), remember(human), remember(room), remember(armed), remember(leading),
    remember(reference), remember(missing), remember(limit), remember(time), remember(readBack),
  ];
  return {
    best: best.element,
    beside: {
      'human-check': [human.element], room: [room.element], armed: [armed.element], leading: [leading.element],
      reference: [reference.element, missing.element], credible: [], limit: [limit.element], window: [time.element], 'read-back': [readBack.element],
    },
    reset() {
      for (const restore of restores) restore();
      reference.element.classList.remove('is-off');
    },
  };
}

/** Puts a control back to the value it has now. */
function remember<T>(control: Control<T>): () => void {
  const { value } = control;
  return () => control.set(value);
}

/* ---------- the exhibit ---------- */

export const mount: MountExhibit = (host, context) => {
  const scope = createScope();
  const t = strings(context, { en, pt });
  const number = numbers(context.lang);
  const format: Formats = {
    money: (cents) => (cents === null ? '–' : number.money(cents)),
    percent: (value) => `${number.decimal(value)}%`,
    seconds: (value) => `${number.decimal(value)}\u00a0s`,
  };

  let situation: Situation = CLEAR;
  let decision: Decision = decide(situation);
  let shaft: Shaft | null = null;
  /** How far down the bid is, in pixels. */
  let travelled = Infinity;
  let announced = '';

  const root = openExhibit(scope, host, 'gate', t.label);
  const live = liveRegion(scope);
  const controls = gateControls(scope, t, format, change);

  /* ---------- the levels, from the proposal down to the room and the person ---------- */

  const drawing = svg('svg', { class: 'ex-gate-drawing', 'aria-hidden': 'true' });
  const price = el('p', { class: 'ex-figure' });
  const rule = el('p', { class: 'ex-gate-state' }, t.rule(format.money(POLICY.step)));
  const top = el('div', { class: 'ex-gate-level is-top' }, el('div', {}, el('p', { class: 'ex-label' }, t.proposal), price, rule), el('div', {}, controls.best));
  const levels = ORDER.map((gate) => {
    const state = el('p', { class: 'ex-gate-state' }), beside = controls.beside[gate];
    const element = el('li', { class: 'ex-gate-level' }, el('div', {}, el('h3', {}, t.gates[gate]), state), beside.length ? el('div', {}, ...beside) : null);
    return { gate, element, state };
  });
  const end = (title: string) => {
    const state = el('p', { class: 'ex-gate-state' });
    return { state, element: el('div', { class: 'ex-gate-level is-end' }, el('div', {}, el('h3', {}, title), state)) };
  };
  const room = end(t.room), person = end(t.person);
  const stage = el('div', { class: 'ex-stage ex-gate-stage' }, drawing, top, el('ol', {}, ...levels.map(({ element }) => element)), room.element, person.element);
  const list: GateList = { stage, top, levels, room: room.element, person: person.element };

  const headline = el('p', { class: 'ex-gate-headline' }), why = el('p', {});
  const bar = el('div', { class: 'ex-gate-bar' }, el('div', {}, headline, why), button(scope, { label: t.again, kind: 'primary', onPress: () => run(0) }));

  /* ---------- showing ---------- */

  const draw = (): Shaft | null => drawShaft(drawing, list, decision, format.money(nextBid(situation)));

  /** Moves the bid, and lets each level say only what the bid has already found out there. */
  function move(distance: number): void {
    if (!shaft) return;
    shaft.move(distance);
    const facts = factsOf(situation, format), arrived = distance >= shaft.length;
    for (const { gate, element, state } of levels) {
      const now = shaft.stateOf(gate, distance);
      element.classList.toggle('is-stopping', now === 'stopping');
      element.classList.toggle('is-ahead', now === 'ahead');
      write(state, now === 'passed' ? t.passes[gate](facts) : now === 'stopping' && decision.reason ? t.reasons[decision.reason](facts) : t.notChecked);
    }
    const sent = arrived && decision.outcome === 'sent', called = arrived && decision.outcome === 'person';
    room.element.classList.toggle('is-ahead', !sent);
    person.element.classList.toggle('is-ahead', !called);
    write(room.state, sent ? t.roomSent(facts) : t.roomIdle);
    write(person.state, called ? t.personCalled : sent ? t.personIdle : t.personWatching);
  }

  /** The price at the top and the result in the bar. The result is announced once. */
  function tell(): void {
    const facts = factsOf(situation, format), arrived = shaft === null || travelled >= shaft.length;
    write(price, facts.bid);
    const title = !arrived ? t.moving(facts) : decision.outcome === 'sent' ? t.sent(facts) : decision.outcome === 'person' ? t.handed : t.waiting;
    const reason = !arrived ? t.unsent : decision.reason ? t.reasons[decision.reason](facts) : t.everyGate;
    write(headline, title);
    write(why, reason);
    if (!arrived || `${title}. ${reason}` === announced) return;
    announced = `${title}. ${reason}`;
    live.say(announced);
  }

  /* ---------- moving ---------- */

  const loop = frameLoop(scope, stage, (dt) => {
    travelled += dt * SPEED;
    if (!shaft || travelled >= shaft.length) travelled = Infinity; // arrived, also if the page is resized later
    move(travelled);
    tell();
    return travelled !== Infinity;
  });

  /** Sends the bid down from a given distance; under reduced motion it is simply where it ends. */
  function run(from: number): void {
    travelled = context.reducedMotion ? Infinity : from;
    move(travelled);
    announced = '';
    tell();
    if (context.reducedMotion) loop.stop();
    else loop.start();
  }

  /** A new situation. The bid moves again only if it ends somewhere else, and then from the gate that was touched. */
  function change(values: Partial<Situation>, gate?: GateId): void {
    situation = { ...situation, ...values };
    const previous = decision;
    decision = decide(situation);
    shaft = draw();
    tell();
    if (!shaft) return;
    if (previous.outcome === decision.outcome && previous.stoppedAt === decision.stoppedAt) move(travelled);
    else run(gate && ORDER.indexOf(gate) <= decision.passed.length ? shaft.before(gate) : gate ? shaft.length : 0);
  }

  const reset = button(scope, {
    label: t.reset,
    onPress: () => {
      controls.reset();
      change(CLEAR);
      run(0);
    },
  });

  root.append(stage, bar, el('div', { class: 'ex-gate-foot' }, el('p', { class: 'ex-note' }, t.note), reset), live.element);
  tell();
  const observer = new ResizeObserver(() => {
    shaft = draw();
    move(travelled);
  });
  observer.observe(stage);
  scope.add(() => observer.disconnect());
  return () => scope.dispose();
};
