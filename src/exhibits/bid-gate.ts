/**
 * A proposed bid goes down a shaft with nine gates. Every gate is shut until its check passes, and every gate has a
 * side tunnel to a person. Each control sits beside the gate it affects; the logic only ever says yes, no or "cannot tell".
 */
import type { MountExhibit } from '../contracts.ts';
import { button, createScope, el, frameLoop, hatch, liveRegion, numbers, openExhibit, range, segmented, set, strings, svg, toggle, uid, write, type Control } from './kit.ts';
import { CLEAR, ORDER, POLICY, decide, limitOf, nextBid, type Decision, type GateId, type Reason, type Situation } from './logic/bid-gate.ts';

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

interface Shaft {
  /** Length of the way the current bid makes. */
  readonly length: number;
  /** Distance at which the bid is just above a gate. */
  before(gate: GateId): number;
  move(distance: number): void;
}

export const mount: MountExhibit = (host, context) => {
  const scope = createScope();
  const t = strings(context, { en, pt });
  const number = numbers(context.lang);
  const money = (cents: number | null): string => (cents === null ? '–' : number.money(cents).replace(' ', '\u00a0'));
  const percent = (value: number): string => `${number.decimal(value)}%`;

  let situation: Situation = CLEAR;
  let decision: Decision = decide(situation);
  let published = CLEAR.reference;
  let shaft: Shaft | null = null;
  let travelled = Infinity;
  let announced = '';

  const facts = (): Facts => ({
    bid: money(nextBid(situation)), best: money(situation.best), reference: money(situation.reference), limit: money(limitOf(situation)),
    share: percent(Math.floor(((situation.best ?? 0) / (situation.reference ?? Infinity)) * 100)), seconds: `${number.decimal(situation.secondsLeft ?? 0)}\u00a0s`,
    mistyped: money((nextBid(situation) ?? 0) * 100), // the classic slip: a lost decimal separator
  });

  const root = openExhibit(scope, host, 'gate', t.label);
  const live = liveRegion(scope);

  /* ---------- controls, each beside its gate ---------- */

  const cents = (value: number): string => money(value * 100);
  const bestControl = range(scope, { label: t.controls.best, min: 30, max: 140, step: 1, value: 84, format: cents, onInput: (value) => change({ best: value * 100 }) });
  const humanControl = toggle(scope, { label: t.controls.humanCheck, value: false, onChange: (value) => change({ humanCheck: value }, 'human-check') });
  const roomControl = segmented<RoomState>(scope, {
    label: t.controls.room, value: 'open', choices: (['open', 'closed', 'unknown'] as const).map((value) => ({ value, label: t.rooms[value] })),
    onChange: (value) => change({ roomOpen: value === 'unknown' ? null : value === 'open' }, 'room'),
  });
  const armedControl = toggle(scope, { label: t.controls.armed, value: true, onChange: (value) => change({ armed: value }, 'armed') });
  const leadingControl = toggle(scope, { label: t.controls.leading, value: false, onChange: (value) => change({ leading: value }, 'leading') });
  const referenceControl = range(scope, { label: t.controls.reference, min: 60, max: 140, step: 1, value: 100, format: cents, onInput: (value) => setReference(value * 100, missingControl.value) });
  const missingControl = toggle(scope, { label: t.controls.noReference, value: false, onChange: (value) => setReference(published, value) });
  const limitControl = range(scope, { label: t.controls.limit, min: 50, max: 100, step: 1, value: 75, format: (value) => t.controls.limitOf(percent(value)), onInput: (value) => change({ limitShare: value }, 'limit') });
  const secondsControl = range(scope, { label: t.controls.seconds, min: 0, max: 60, step: 1, value: 20, format: (value) => `${value}\u00a0s`, onInput: (value) => change({ secondsLeft: value }, 'window') });
  const readControl = segmented<Reading>(scope, {
    label: t.controls.readBack, value: 'same', choices: (['same', 'different', 'unknown'] as const).map((value) => ({ value, label: t.readings[value] })),
    onChange: (value) => change({ readBack: value === 'unknown' ? null : value }, 'read-back'),
  });
  const beside: Record<GateId, readonly Control<unknown>[]> = {
    'human-check': [humanControl], room: [roomControl], armed: [armedControl], leading: [leadingControl], reference: [referenceControl, missingControl], credible: [], limit: [limitControl], window: [secondsControl], 'read-back': [readControl],
  };

  function setReference(value: number | null, missing: boolean): void {
    published = value;
    referenceControl.element.classList.toggle('is-off', missing);
    change({ reference: missing ? null : value }, 'reference');
  }

  /* ---------- the shaft and its levels ---------- */

  const drawing = svg('svg', { class: 'ex-gate-drawing', 'aria-hidden': 'true' });
  const price = el('p', { class: 'ex-figure' });
  const top = el('div', { class: 'ex-gate-level is-top' }, el('div', {}, el('p', { class: 'ex-label' }, t.proposal), price, el('p', { class: 'ex-gate-state' }, t.rule(money(POLICY.step)))), el('div', {}, bestControl.element));
  const levels = ORDER.map((gate) => {
    const state = el('p', { class: 'ex-gate-state' });
    const element = el('li', { class: 'ex-gate-level' }, el('div', {}, el('h3', {}, t.gates[gate]), state), beside[gate].length ? el('div', {}, ...beside[gate].map((control) => control.element)) : null);
    return { gate, element, state };
  });
  const end = (title: string) => {
    const state = el('p', { class: 'ex-gate-state' });
    return { state, element: el('div', { class: 'ex-gate-level is-end' }, el('div', {}, el('h3', {}, title), state)) };
  };
  const roomEnd = end(t.room), personEnd = end(t.person);
  const stage = el('div', { class: 'ex-stage ex-gate-stage' }, drawing, top, el('ol', {}, ...levels.map((level) => level.element)), roomEnd.element, personEnd.element);
  const headline = el('p', { class: 'ex-gate-headline' }), why = el('p', {});
  const bar = el('div', { class: 'ex-gate-bar' }, el('div', {}, headline, why), button(scope, { label: t.again, kind: 'primary', onPress: () => run(0) }));

  /** Draws the shaft for the current size and decision. */
  function draw(): Shaft | null {
    const width = parseFloat(getComputedStyle(stage).getPropertyValue('--shaft')), height = stage.clientHeight;
    if (!width || !height) return null;
    const wide = width > 150;
    const shaftWidth = wide ? 86 : 32, gap = (width - shaftWidth * 2) / 3, half = shaftWidth / 2;
    const side = gap + half, main = gap * 2 + shaftWidth + half;
    const middle = (node: HTMLElement): number => node.offsetTop + node.offsetHeight / 2;
    const doorY = new Map(levels.map(({ gate, element }) => [gate, middle(element) + 16] as const));
    const surface = top.offsetTop + top.offsetHeight;
    const roomBox = { top: roomEnd.element.offsetTop + 10, bottom: roomEnd.element.offsetTop + roomEnd.element.offsetHeight - 10 };
    const personBox = { top: personEnd.element.offsetTop + 10, bottom: personEnd.element.offsetTop + personEnd.element.offsetHeight - 12 };
    const capsule = { width: wide ? 74 : 24, height: wide ? 26 : 18 };
    const halt = (gate: GateId): number => (doorY.get(gate) ?? 0) - capsule.height / 2 - 5;

    /* The way of this bid. */
    const start = wide ? middle(top) : surface - 16;
    const points: [number, number][] = [[main, start]];
    if (decision.outcome === 'sent') points.push([main, roomBox.bottom - capsule.height / 2 - 4]);
    else {
      const y = halt(decision.stoppedAt ?? 'human-check');
      points.push([main, y]);
      if (decision.outcome === 'person') points.push([side, y], [side, personBox.top + 14]);
    }
    const path = points.map(([px, py], i) => `${i ? 'L' : 'M'}${px} ${py}`).join('');
    const lengths = points.slice(1).map(([px, py], i) => Math.abs(px - (points[i]?.[0] ?? 0)) + Math.abs(py - (points[i]?.[1] ?? 0)));
    const length = lengths.reduce((sum, part) => sum + part, 0);

    /* Ground, with the shafts, the side tunnels and the two rooms cut out of it. */
    const pattern = uid('gate-hatch');
    const cut = (x: number, y: number, w: number, h: number): string => `M${x} ${y}h${w}v${h}h${-w}z`;
    const tunnel = capsule.height + 10;
    const holes = [
      cut(main - half, surface, shaftWidth, roomBox.top - surface + 1),
      cut(side - half, halt('human-check') - tunnel / 2, shaftWidth, personBox.top - halt('human-check') + tunnel / 2 + 1),
      ...ORDER.map((gate) => cut(side, halt(gate) - tunnel / 2, main - side, tunnel)),
      cut(main - half, roomBox.top, shaftWidth, roomBox.bottom - roomBox.top),
      cut(gap, personBox.top, width - gap * 2, personBox.bottom - personBox.top),
    ].join('');
    const ground = svg('g', {}, svg('rect', { y: surface, width, height: height - surface, class: 'earth' }), svg('rect', { y: surface, width, height: height - surface, fill: `url(#${pattern})` }), svg('path', { d: holes, class: 'cut' }));

    const lamp = svg('g', { class: 'person' });
    const floor = personBox.bottom, chair = width / 2 + (wide ? 34 : 14), scale = wide ? 1.25 : 0.95;
    lamp.append(
      svg('path', { d: `M${chair - 9} ${personBox.top + 14}L${gap + 4} ${floor}H${width - gap - 4}L${chair + 9} ${personBox.top + 14}z`, class: 'light' }),
      svg('path', { d: `M${chair} ${personBox.top}v7m-10 7h20l-5-7h-10z`, class: 'shade' }),
      svg('g', { transform: `translate(${chair} ${floor}) scale(${scale})`, class: 'figure' },
        svg('circle', { cx: 12, cy: -37, r: 6 }), svg('path', { d: 'M5 0v-12h3v-13q0-4 4-4h3q5 0 5 5v24h-4v-12h-6v12zM8-25l-15 5 1 3 16-3z' }), svg('path', { d: 'M-26-16H2v3h-3V0h-3v-13h-15V0h-3v-13h-4z', class: 'desk' }), svg('path', { d: 'M-22-31h13v12h-13z', class: 'screen' })),
    );

    const boardroom = svg('rect', { x: main - half, y: roomBox.top, width: shaftWidth, height: roomBox.bottom - roomBox.top, class: 'arrival' });

    const rail = svg('path', { d: `M${main} ${start}V${roomBox.bottom - capsule.height}`, class: 'rail' });
    const line = svg('path', { d: path, class: 'line', 'stroke-dasharray': `${length} ${length}` });

    /* Two leaves per gate, which drop against the walls to let the bid through. */
    const thick = wide ? 6 : 4;
    drawing.style.setProperty('--thick', `${thick}px`);
    const doors = levels.map(({ gate }) => {
      const y = doorY.get(gate) ?? 0;
      const leaf = (at: number, className: string): SVGElement => svg('g', { transform: `translate(${at} ${y})` }, svg('rect', { x: className === 'is-left' ? 0 : 1 - half, y: 0, width: half - 1, height: thick, class: `leaf ${className}` }));
      const node = svg('g', { class: 'door' }, leaf(main - half, 'is-left'), leaf(main + half, 'is-right'), svg('path', { d: `M${main - half - 6} ${y - 5}h6v16h-6zM${main + half} ${y - 5}h6v16h-6z`, class: 'post' }));
      return { gate, node };
    });
    const bid = svg('g', { class: 'bid' }, svg('rect', { x: -capsule.width / 2, y: -capsule.height / 2, width: capsule.width, height: capsule.height, rx: 3 }), wide ? svg('text', { y: 6, 'text-anchor': 'middle' }, money(nextBid(situation))) : null);

    set(drawing, { viewBox: `0 0 ${width} ${height}`, width, height });
    drawing.replaceChildren(svg('defs', {}, hatch(pattern, { gap: 8, colour: '#2f5b6f' })), ground, boardroom, lamp, rail, line, ...doors.map((door) => door.node), svg('line', { x2: width, y1: surface, y2: surface, class: 'surface' }), bid);

    const before = (gate: GateId): number => halt(gate) - start;
    return {
      length,
      before,
      move(distance) {
        let rest = Math.min(distance, length), i = 0;
        while (i < lengths.length - 1 && rest > (lengths[i] ?? 0)) rest -= lengths[i++] ?? 0;
        const from = points[i] ?? [main, start], to = points[i + 1] ?? from, ratio = lengths[i] ? rest / (lengths[i] ?? 1) : 0;
        set(bid, { transform: `translate(${from[0] + (to[0] - from[0]) * ratio} ${from[1] + (to[1] - from[1]) * ratio})` });
        set(line, { 'stroke-dashoffset': length - Math.min(distance, length) });
        const arrived = distance >= length;
        const words = facts();
        for (const [index, { gate, node }] of doors.entries()) {
          const passed = decision.passed.includes(gate) && distance > before(gate) - 14, stopped = gate === decision.stoppedAt && distance >= before(gate) - 1;
          node.classList.toggle('is-open', passed);
          node.classList.toggle('is-stopping', stopped);
          const level = levels[index];
          if (!level) continue;
          level.element.classList.toggle('is-stopping', stopped);
          level.element.classList.toggle('is-ahead', !passed && !stopped);
          write(level.state, passed ? t.passes[gate](words) : stopped && decision.reason ? t.reasons[decision.reason](words) : t.notChecked);
        }
        const sent = arrived && decision.outcome === 'sent', called = arrived && decision.outcome === 'person';
        boardroom.classList.toggle('is-lit', sent);
        lamp.classList.toggle('is-lit', called);
        roomEnd.element.classList.toggle('is-ahead', !sent);
        personEnd.element.classList.toggle('is-ahead', !called);
        write(roomEnd.state, sent ? t.roomSent(words) : t.roomIdle);
        write(personEnd.state, called ? t.personCalled : sent ? t.personIdle : t.personWatching);
      },
    };
  }

  function tell(): void {
    const words = facts(), arrived = shaft === null || travelled >= shaft.length;
    write(price, words.bid);
    const title = !arrived ? t.moving(words) : decision.outcome === 'sent' ? t.sent(words) : decision.outcome === 'person' ? t.handed : t.waiting;
    const reason = !arrived ? t.unsent : decision.reason ? t.reasons[decision.reason](words) : t.everyGate;
    write(headline, title);
    write(why, reason);
    if (!arrived || `${title}. ${reason}` === announced) return;
    announced = `${title}. ${reason}`;
    live.say(announced);
  }

  const loop = frameLoop(scope, stage, (dt) => {
    travelled += dt * SPEED;
    if (!shaft || travelled >= shaft.length) travelled = Infinity; // arrived, also if the page is resized later
    shaft?.move(travelled);
    tell();
    return travelled !== Infinity;
  });

  /** Sends the bid down from a given distance; under reduced motion it is simply where it ends. */
  function run(from: number): void {
    travelled = context.reducedMotion ? Infinity : from;
    shaft?.move(travelled);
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
    if (previous.outcome === decision.outcome && previous.stoppedAt === decision.stoppedAt) shaft.move(travelled);
    else run(gate && ORDER.indexOf(gate) <= decision.passed.length ? shaft.before(gate) : gate ? shaft.length : 0);
  }

  const reset = button(scope, {
    label: t.reset,
    onPress: () => {
      bestControl.set(84);
      humanControl.set(false);
      roomControl.set('open');
      armedControl.set(true);
      leadingControl.set(false);
      referenceControl.set(100);
      missingControl.set(false);
      referenceControl.element.classList.remove('is-off');
      limitControl.set(75);
      secondsControl.set(20);
      readControl.set('same');
      published = CLEAR.reference;
      change(CLEAR);
      run(0);
    },
  });

  root.append(stage, bar, el('div', { class: 'ex-gate-foot' }, el('p', { class: 'ex-note' }, t.note), reset), live.element);
  tell();
  const observer = new ResizeObserver(() => {
    shaft = draw();
    shaft?.move(travelled);
  });
  observer.observe(stage);
  scope.add(() => observer.disconnect());
  return () => scope.dispose();
};
