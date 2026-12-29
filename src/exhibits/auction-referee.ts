/**
 * The last second of a reverse auction, decided twice from the same three bids: by a server that trusts arrival and
 * its own clock, and by a database that locks, reads the clock, validates and numbers. Time runs left to right for
 * both; the orange line is the best value, which should only ever go down.
 */
import type { MountExhibit } from '../contracts.ts';
import { FROM, TO, drawTimeline, type Drawing, type Formats, type Model } from './drawings/auction.ts';
import { button, createScope, draggable, el, frameLoop, liveRegion, numbers, openExhibit, range, segmented, set, strings, svg, write, type Scope } from './kit.ts';
import { DELAY, RULES, SCENARIOS, VALUE, runReferee, runServer, valueAt, verdictOn, type Bid, type Fault, type RefereeAttempt, type ScenarioId, type ServerAttempt, type SupplierId } from './logic/auction-referee.ts';

/** Simulated milliseconds per real second, at normal and at slow speed. */
const PACE = { normal: 340, slow: 130 };

const en = {
  label: 'Simulation of the last second of a reverse auction',
  scenario: 'Start from',
  scenarios: { 'lost-update': 'A better bid lost', tie: 'The same value twice', late: 'Bids after the end' } satisfies Record<ScenarioId, string>,
  play: 'Bid at the same instant',
  slow: 'Replay in slow motion',
  drawing: 'Timeline of the three bids. The two tables below say the same in words.',
  supplier: (id: string) => `Supplier ${id}`,
  bid: 'Bid',
  less: (id: string) => `Lower the bid of supplier ${id}`,
  more: (id: string) => `Raise the bid of supplier ${id}`,
  delay: 'Network delay',
  network: 'On the network',
  server: 'The server decides',
  referee: 'The database decides',
  end: 'published end',
  slowClock: (ms: string) => `clock ${ms} ms slow`,
  endMoved: (ms: string) => `end moves ${ms} ms`,
  endKept: 'end stays',
  number: 'No.',
  how: { server: `by order of arrival and a clock ${RULES.serverLag} ms slow`, referee: 'one bid at a time, by the official clock' },
  best: 'Best value',
  bestSoFar: (v: string) => `best ${v}`,
  saw: (v: string) => `saw ${v}`,
  closed: 'closed',
  short: { slow: (ms: string) => `${ms} ms slow`, moved: (ms: string) => `+${ms} ms` },
  what: 'What happened',
  none: 'none',
  mark: { saved: (n: number, v: string) => `no. ${n}, ${v}`, best: (v: string) => `refused, best is ${v}`, late: 'refused, too late' },
  compared: (v: string) => `Compared with ${v} and saved.`,
  faults: {
    late: (ms: string) => `Arrived ${ms} ms after the end; the slow clock let it in.`,
    'lost-update': (v: string) => `Wrote over ${v}, a better bid it never saw.`,
    tie: 'The same value was already there.',
    'same-number': 'So was the number.',
    'same-number-alone': 'The number was already taken.',
  },
  waited: (ms: string) => `Waited ${ms} ms for the lock.`,
  atOnce: 'Got the lock at once.',
  extended: (s: string) => `End moved to ${s}.`,
  refusedBest: (v: string) => `Refused: the best was already ${v}.`,
  refusedLate: (ms: string) => `Refused: the clock was ${ms} ms past the end.`,
  refusedWaiting: 'Refused: it arrived in time, but the end passed while it waited.',
  announced: (id: string, v: string) => `${id} is announced with ${v}`,
  wins: (id: string, v: string) => `${id} wins with ${v}`,
  stands: (v: string) => `The earlier bid of ${v} stands`,
  verdict: {
    robbed: (id: string, v: string) => `${id} had offered ${v} and was told it was saved. A worse bid took its place.`,
    tie: (count: number, v: string) => `${count === 2 ? 'Two suppliers hold' : 'All three suppliers hold'} ${v}, each told they lead. Nothing in the records says who was first.`,
    reopened: 'The auction was over. A slow clock opened it again.',
    luck: 'The right winner, by luck: some bids carry the same number, so their order cannot be proved.',
    numbers: 'Nobody was robbed this time, but bids share the same number, so their order cannot be proved.',
    fine: 'Nothing went wrong this time, and nothing here makes sure of that.',
  },
  proof: {
    many: (from: number, to: number) => `Numbers ${from} to ${to}, no gap. Each bid was compared with the one saved before it.`,
    one: (n: number) => `Only number ${n} was saved. The others were compared with it and refused.`,
    oneThenLate: (n: number) => `Only number ${n} was saved. The others offered nothing better or reached the lock after the end.`,
    late: 'Every bid reached the lock after the end, so none was saved.',
    none: 'No bid was better than the one already saved.',
  },
  result: (server: string, referee: string) => `Server: ${server}. Database: ${referee}.`,
  note: 'The waits are stretched to be visible: a real transaction takes a few milliseconds, and a real extension takes minutes. Bids that arrive in the same millisecond are served here in the order A, B, C; a real database also settles on one order. You can also drag a bid along the network.',
};

const pt: typeof en = {
  label: 'Simulação do último segundo de um pregão',
  scenario: 'Começar por',
  scenarios: { 'lost-update': 'Um lance melhor perdido', tie: 'O mesmo valor duas vezes', late: 'Lances depois do fim' },
  play: 'Dar os lances no mesmo instante',
  slow: 'Repetir em câmera lenta',
  drawing: 'Linha do tempo dos três lances. As duas tabelas abaixo dizem o mesmo em palavras.',
  supplier: (id) => `Fornecedor ${id}`,
  bid: 'Lance',
  less: (id) => `Baixar o lance do fornecedor ${id}`,
  more: (id) => `Subir o lance do fornecedor ${id}`,
  delay: 'Atraso da rede',
  network: 'Na rede',
  server: 'O servidor decide',
  referee: 'O banco de dados decide',
  end: 'fim anunciado',
  slowClock: (ms) => `relógio ${ms} ms atrasado`,
  endMoved: (ms) => `fim avança ${ms} ms`,
  endKept: 'fim mantido',
  number: 'Nº',
  how: { server: `por ordem de chegada, com o relógio ${RULES.serverLag} ms atrasado`, referee: 'um lance de cada vez, pelo relógio oficial' },
  best: 'Melhor valor',
  bestSoFar: (v) => `melhor ${v}`,
  saw: (v) => `viu ${v}`,
  closed: 'encerrado',
  short: { slow: (ms) => `atraso ${ms} ms`, moved: (ms) => `+${ms} ms` },
  what: 'O que aconteceu',
  none: 'nenhum',
  mark: { saved: (n, v) => `nº ${n}, ${v}`, best: (v) => `recusado, há ${v}`, late: 'recusado, tarde' },
  compared: (v) => `Comparado com ${v} e gravado.`,
  faults: {
    late: (ms) => `Chegou ${ms} ms depois do fim; o relógio atrasado deixou passar.`,
    'lost-update': (v) => `Gravou por cima de ${v}, um lance melhor que nunca viu.`,
    tie: 'O mesmo valor já estava gravado.',
    'same-number': 'O número também.',
    'same-number-alone': 'O número já estava ocupado.',
  },
  waited: (ms) => `Esperou ${ms} ms pela trava.`,
  atOnce: 'Pegou a trava na hora.',
  extended: (s) => `O fim passou para ${s}.`,
  refusedBest: (v) => `Recusado: o melhor já era ${v}.`,
  refusedLate: (ms) => `Recusado: o relógio marcava ${ms} ms depois do fim.`,
  refusedWaiting: 'Recusado: chegou a tempo, mas o fim passou enquanto esperava.',
  announced: (id, v) => `${id} é anunciado com ${v}`,
  wins: (id, v) => `${id} vence com ${v}`,
  stands: (v) => `Vale o lance anterior, de ${v}`,
  verdict: {
    robbed: (id, v) => `${id} tinha oferecido ${v} e recebeu a confirmação. Um lance pior ficou no lugar.`,
    tie: (count, v) => `${count === 2 ? 'Dois' : 'Os três'} fornecedores têm ${v}, e cada um ouviu que lidera. Nenhum registro diz quem foi o primeiro.`,
    reopened: 'A disputa tinha acabado. Um relógio atrasado abriu de novo.',
    luck: 'O vencedor certo, por sorte: há lances com o mesmo número e não dá para provar a ordem.',
    numbers: 'Desta vez ninguém foi prejudicado, mas há lances com o mesmo número e não dá para provar a ordem.',
    fine: 'Desta vez nada deu errado, e nada aqui garante isso.',
  },
  proof: {
    many: (from, to) => `Números ${from} a ${to}, sem falha. Cada lance foi comparado com o que foi gravado antes.`,
    one: (n) => `Só o número ${n} foi gravado. Os outros foram comparados com ele e recusados.`,
    oneThenLate: (n) => `Só o número ${n} foi gravado. Os outros não melhoravam o valor ou chegaram à trava depois do fim.`,
    late: 'Todos os lances chegaram à trava depois do fim, e nenhum foi gravado.',
    none: 'Nenhum lance era melhor do que o já gravado.',
  },
  result: (server, referee) => `Servidor: ${server}. Banco de dados: ${referee}.`,
  note: 'As esperas foram esticadas para aparecer: uma transação real leva poucos milissegundos, e uma prorrogação real leva minutos. Lances que chegam no mesmo milissegundo são atendidos aqui na ordem A, B, C; um banco real também define uma ordem só. Também dá para arrastar um lance pela rede.',
};

type Words = typeof en;

const judge = (bids: readonly Bid[]): Model => ({ bids, server: runServer(bids), referee: runReferee(bids) });

/* ---------- the result in words ---------- */

function describeServer(attempt: ServerAttempt, { server: { best, deadline } }: Model, t: Words, { ms, money }: Formats): string {
  const { arrivesAt, doneAt, sawBest, faults } = attempt;
  if (attempt.refusal === 'late') return t.refusedLate(ms(arrivesAt - valueAt(deadline, arrivesAt)));
  if (attempt.refusal) return t.refusedBest(money(sawBest));
  const fault: Record<Fault, () => string> = {
    late: () => t.faults.late(ms(arrivesAt - (valueAt(deadline, arrivesAt) - RULES.serverLag))),
    'lost-update': () => t.faults['lost-update'](money(valueAt(best, doneAt - 0.5))),
    tie: () => t.faults.tie,
    'same-number': () => t.faults[faults.includes('tie') ? 'same-number' : 'same-number-alone'],
  };
  return [t.compared(money(sawBest)), ...faults.map((name) => fault[name]())].join(' ');
}

function describeReferee(attempt: RefereeAttempt, { referee: { deadline } }: Model, t: Words, { ms, money, seconds }: Formats): string {
  const wait = attempt.waited > 0 ? t.waited(ms(attempt.waited)) : t.atOnce;
  if (attempt.refusal === 'late' && attempt.cameInTime) return `${wait} ${t.refusedWaiting}`;
  if (attempt.refusal === 'late') return `${wait} ${t.refusedLate(ms(attempt.clock - valueAt(deadline, attempt.lockedAt)))}`;
  if (attempt.refusal) return `${wait} ${t.refusedBest(money(attempt.sawBest))}`;
  return `${wait} ${t.compared(money(attempt.sawBest))} ${t.extended(seconds(valueAt(deadline, attempt.doneAt)))}`;
}

interface Conclusion { readonly headline: string; readonly why: string }

function concludeServer({ server, referee }: Model, t: Words, { money }: Formats): Conclusion & { readonly fair: boolean } {
  const { winner } = server;
  const headline = winner ? t.announced(winner.supplier, money(winner.value)) : t.stands(money(RULES.openingBest));
  const verdict = verdictOn(server, referee);
  const why = verdict.kind === 'robbed' ? t.verdict.robbed(verdict.bid.supplier, money(verdict.bid.value))
    : verdict.kind === 'tie' ? t.verdict.tie(verdict.holders, money(verdict.value))
    : t.verdict[verdict.kind];
  return { headline, why, fair: verdict.kind === 'fine' };
}

function concludeReferee({ referee: { attempts, winner } }: Model, t: Words, { money }: Formats): Conclusion {
  const isLate = ({ refusal }: RefereeAttempt): boolean => refusal === 'late';
  if (!winner) return { headline: t.stands(money(RULES.openingBest)), why: attempts.every(isLate) ? t.proof.late : t.proof.none };
  const saved = attempts.flatMap(({ number }) => (number === null ? [] : [number]));
  const [first = 0] = saved;
  const why = saved.length > 1 ? t.proof.many(first, saved.at(-1) ?? first) : attempts.some(isLate) ? t.proof.oneThenLate(first) : t.proof.one(first);
  return { headline: t.wins(winner.supplier, money(winner.value)), why };
}

interface Line { readonly attempt: ServerAttempt | RefereeAttempt; readonly words: string; readonly isWrong: boolean }

/** One side of the result: who wins, why, and a row for each bid. */
function resultPanel(title: string, how: string, className: string, t: Words, { money }: Formats) {
  const headline = el('p', { class: 'ex-auction-result' }), why = el('p', { class: 'ex-auction-why' }), body = el('tbody');
  const heads = [t.number, t.bid, t.what].map((name) => el('th', { scope: 'col' }, name));
  const element = el(
    'section', { class: `ex-auction-panel ${className}`, 'aria-label': title },
    el('h3', {}, `${title}, ${how}`), headline, why,
    el('table', {}, el('thead', {}, el('tr', {}, ...heads)), body),
  );
  const nothing = (): HTMLElement => el('span', {}, el('span', { 'aria-hidden': 'true' }, '–'), el('span', { class: 'ex-hidden' }, t.none));
  let rows: readonly { readonly node: HTMLElement; readonly at: number }[] = [];
  return {
    element,
    show(conclusion: Conclusion, lines: readonly Line[]): void {
      write(headline, conclusion.headline);
      write(why, conclusion.why);
      rows = lines.map(({ attempt: { bid, number, refusal, doneAt }, words, isWrong }) => ({
        at: doneAt,
        node: el('tr', { class: [refusal && 'is-refused', isWrong && 'is-wrong'].filter(Boolean).join(' ') || null },
          el('td', {}, number === null ? nothing() : String(number)), el('td', {}, `${bid.supplier}, ${money(bid.value)}`), el('td', {}, words)),
      }));
      body.replaceChildren(...rows.map(({ node }) => node));
    },
    /** A row appears when the replay reaches its answer. */
    seek(time: number): void {
      for (const { node, at } of rows) node.classList.toggle('is-later', time < at);
    },
  };
}

/* ---------- one supplier: a bid and a network ---------- */

interface SupplierControls {
  readonly element: HTMLElement;
  /** Shows what the model says, after something else changed it. */
  sync(): void;
}

function supplierControls(scope: Scope, current: () => Bid, change: (values: Partial<Pick<Bid, 'value' | 'delay'>>) => void, t: Words, { ms, money }: Formats): SupplierControls {
  const { supplier } = current();
  const delay = range(scope, { label: t.delay, min: DELAY.min, max: DELAY.max, step: DELAY.step, value: current().delay, format: (value) => `${ms(value)} ms`, onInput: (value) => change({ delay: value }) });
  const value = el('output', { class: 'ex-range-value' });
  const move = (by: number): void => {
    change({ value: Math.min(VALUE.max, Math.max(VALUE.min, current().value + by)) });
    sync();
  };
  const less = button(scope, { label: '−', describe: t.less(supplier), onPress: () => move(-1) });
  const more = button(scope, { label: '+', describe: t.more(supplier), onPress: () => move(1) });
  const sync = (): void => {
    write(value, money(current().value));
    delay.set(current().delay);
    // aria-disabled, not disabled: the button keeps the focus when it reaches the end of its range.
    set(less, { 'aria-disabled': current().value <= VALUE.min ? 'true' : null });
    set(more, { 'aria-disabled': current().value >= VALUE.max ? 'true' : null });
  };
  sync();
  const bid = el('div', { class: 'ex-auction-bid' }, el('span', { class: 'ex-label' }, t.bid), less, value, more);
  return { sync, element: el('fieldset', { class: 'ex-auction-supplier' }, el('legend', {}, t.supplier(supplier)), bid, delay.element) };
}

/* ---------- the exhibit ---------- */

export const mount: MountExhibit = (host, context) => {
  const scope = createScope();
  const t = strings(context, { en, pt });
  const { decimal } = numbers(context.lang);
  const format: Formats = {
    plain: decimal,
    ms: (value) => decimal(Math.round(value)),
    money: (value) => `R$\u00a0${decimal(value)}`,
    seconds: (value) => `${value < 0 ? '−' : '+'}${decimal(Math.abs(value) / 1000, 2)}\u00a0s`,
  };

  let model = judge(SCENARIOS['lost-update']);
  let time = TO;
  let pace = PACE.normal;
  let drawing: Drawing | null = null;

  const root = openExhibit(scope, host, 'auction', t.label);
  const live = liveRegion(scope);
  const canvas = svg('svg', { class: 'ex-auction-drawing', role: 'img', 'aria-label': t.drawing });
  const stage = el('div', { class: 'ex-stage' }, canvas);
  const serverPanel = resultPanel(t.server, t.how.server, 'is-server', t, format);
  const refereePanel = resultPanel(t.referee, t.how.referee, 'is-referee', t, format);

  /* ---------- showing ---------- */

  function draw(): void {
    // On a very large screen the page's type grows, and the labels grow with it.
    const scale = matchMedia('(min-width: 2200px) and (min-height: 1100px)').matches ? parseFloat(getComputedStyle(root).fontSize) / 18 : 1;
    const width = Math.round(stage.clientWidth / scale);
    if (width === 0) return;
    drawing = drawTimeline(canvas, width, model, t, format);
    drawing.seek(time);
  }

  function tell(): void {
    const server = concludeServer(model, t, format), referee = concludeReferee(model, t, format);
    serverPanel.show(server, model.server.attempts.map((attempt) => ({ attempt, words: describeServer(attempt, model, t, format), isWrong: attempt.faults.length > 0 })));
    refereePanel.show(referee, model.referee.attempts.map((attempt) => ({ attempt, words: describeReferee(attempt, model, t, format), isWrong: false })));
    serverPanel.element.classList.toggle('is-wrong', !server.fair);
    live.say(t.result(server.headline, referee.headline));
  }

  function seek(at: number): void {
    time = at;
    drawing?.seek(at);
    serverPanel.seek(at);
    refereePanel.seek(at);
    root.classList.toggle('is-playing', at < TO);
  }

  const loop = frameLoop(scope, canvas, (dt) => {
    seek(Math.min(TO, time + dt * pace));
    if (time < TO) return true;
    tell();
    return false;
  });

  function play(speed: number): void {
    pace = speed;
    if (context.reducedMotion) {
      show();
      return;
    }
    seek(FROM);
    loop.start();
  }

  /** The finished picture, at once. */
  function show(): void {
    loop.stop();
    time = TO;
    draw();
    tell();
    seek(TO);
  }

  /* ---------- controls ---------- */

  function change(supplier: SupplierId, values: Partial<Pick<Bid, 'value' | 'delay'>>): void {
    model = judge(model.bids.map((bid) => (bid.supplier === supplier ? { ...bid, ...values } : bid)));
    show();
  }

  const suppliers = new Map<SupplierId, SupplierControls>(model.bids.map((bid) => {
    const { supplier } = bid;
    const current = (): Bid => model.bids.find((other) => other.supplier === supplier) ?? bid;
    return [supplier, supplierControls(scope, current, (values) => change(supplier, values), t, format)];
  }));

  function setDelay(supplier: SupplierId, delay: number): void {
    const snapped = Math.min(DELAY.max, Math.max(DELAY.min, Math.round(delay / DELAY.step) * DELAY.step));
    if (model.bids.some((bid) => bid.supplier === supplier && bid.delay === snapped)) return;
    change(supplier, { delay: snapped });
    suppliers.get(supplier)?.sync();
  }

  // On the canvas, not on the tokens: every change redraws them, and a drag has to outlive that.
  let held: Bid | null = null;
  draggable(scope, canvas, {
    start: (clientX, clientY) => {
      const id = document.elementFromPoint(clientX, clientY)?.closest<SVGGElement>('[data-supplier]')?.dataset['supplier'];
      held = model.bids.find((bid) => bid.supplier === id) ?? null;
    },
    move: (clientX) => {
      if (held && drawing) setDelay(held.supplier, drawing.timeAt(clientX) - held.pressedAt);
    },
    end: () => {
      held = null;
    },
  });

  const scenario = segmented<ScenarioId>(scope, {
    label: t.scenario,
    choices: (Object.keys(SCENARIOS) as ScenarioId[]).map((value) => ({ value, label: t.scenarios[value] })),
    value: 'lost-update',
    onChange: (value) => {
      model = judge(SCENARIOS[value]);
      for (const control of suppliers.values()) control.sync();
      show();
      play(PACE.normal);
    },
  });
  const actions = el('div', { class: 'ex-actions' }, button(scope, { label: t.play, kind: 'primary', onPress: () => play(PACE.normal) }), button(scope, { label: t.slow, onPress: () => play(PACE.slow) }));

  root.append(
    el('div', { class: 'ex-controls ex-auction-top' }, scenario.element, actions),
    stage,
    el('div', { class: 'ex-auction-suppliers' }, ...[...suppliers.values()].map((control) => control.element)),
    el('div', { class: 'ex-auction-panels' }, serverPanel.element, refereePanel.element),
    el('p', { class: 'ex-note' }, t.note),
    live.element,
  );
  tell();
  let drawnWidth = 0;
  const observer = new ResizeObserver(() => {
    if (stage.clientWidth === drawnWidth) return;
    drawnWidth = stage.clientWidth;
    draw();
  });
  observer.observe(stage);
  scope.add(() => observer.disconnect());
  return () => scope.dispose();
};
