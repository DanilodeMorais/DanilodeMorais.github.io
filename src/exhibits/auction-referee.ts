/**
 * The last second of a reverse auction, decided twice from the same three bids: by a server that trusts arrival and
 * its own clock, and by a database that locks, reads the clock, validates and numbers. Time runs left to right for
 * both; the orange line is the best value, which should only ever go down.
 */
import type { MountExhibit } from '../contracts.ts';
import { button, createScope, draggable, el, frameLoop, hatch, liveRegion, numbers, openExhibit, range, segmented, set, strings, svg, uid, write, type Scope } from './kit.ts';
import { DELAY, RULES, SCENARIOS, VALUE, runReferee, runServer, valueAt, type Bid, type LaneResult, type RefereeAttempt, type ScenarioId, type ServerAttempt, type SupplierId } from './logic/auction-referee.ts';

const FROM = -460, TO = 880;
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
    tie: (v: string) => `Two suppliers hold ${v}, both told they lead. Nothing in the records says who was first.`,
    reopened: 'The auction was over. A slow clock opened it again.',
    numbers: 'The right winner, by luck: two bids carry the same number, so their order cannot be proved.',
    fine: 'Right this time. No request overlapped another, and nothing made sure of that.',
  },
  proof: {
    many: (from: number, to: number) => `Numbers ${from} to ${to}, no gap. Each bid was compared with the one saved before it.`,
    one: (n: number) => `Only number ${n} was saved. The others were compared with it and refused.`,
    oneThenLate: (n: number) => `Only number ${n} was saved. The others offered nothing better or reached the lock after the end.`,
    late: 'Every bid reached the lock after the end, so none was saved.',
    none: 'No bid was better than the one already saved.',
  },
  result: (server: string, referee: string) => `Server: ${server}. Database: ${referee}.`,
  note: 'The waits are stretched to be visible: a real transaction takes a few milliseconds, and a real extension takes minutes. You can also drag a bid along the network.',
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
    tie: (v) => `Dois fornecedores têm ${v}, e os dois ouviram que lideram. Nenhum registro diz quem foi o primeiro.`,
    reopened: 'A disputa tinha acabado. Um relógio atrasado abriu de novo.',
    numbers: 'O vencedor certo, por sorte: dois lances têm o mesmo número e não há como provar a ordem.',
    fine: 'Certo desta vez. Nenhum pedido cruzou com outro, e nada garantia isso.',
  },
  proof: {
    many: (from, to) => `Números ${from} a ${to}, sem falha. Cada lance foi comparado com o que foi gravado antes.`,
    one: (n) => `Só o número ${n} foi gravado. Os outros foram comparados com ele e recusados.`,
    oneThenLate: (n) => `Só o número ${n} foi gravado. Os outros não melhoravam o valor ou chegaram à trava depois do fim.`,
    late: 'Todos os lances chegaram à trava depois do fim, e nenhum foi gravado.',
    none: 'Nenhum lance era melhor do que o já gravado.',
  },
  result: (server, referee) => `Servidor: ${server}. Banco de dados: ${referee}.`,
  note: 'As esperas foram esticadas para aparecer: uma transação real leva poucos milissegundos, e uma prorrogação real leva minutos. Também dá para arrastar um lance pela rede.',
};

interface Drawing {
  /** Shows the drawing as it stands at a simulated instant. */
  seek(time: number): void;
  /** Simulated time under a client x coordinate. */
  timeAt(clientX: number): number;
}

interface Model {
  readonly bids: readonly Bid[];
  readonly server: LaneResult<ServerAttempt>;
  readonly referee: LaneResult<RefereeAttempt>;
}

const judge = (bids: readonly Bid[]): Model => ({ bids, server: runServer(bids), referee: runReferee(bids) });

export const mount: MountExhibit = (host, context) => {
  const scope = createScope();
  const t = strings(context, { en, pt });
  const number = numbers(context.lang);
  const ms = (value: number): string => number.decimal(Math.round(value));
  const money = (value: number): string => `R$\u00a0${number.decimal(value)}`;
  const seconds = (value: number): string => `${value < 0 ? '−' : '+'}${number.decimal(Math.abs(value) / 1000, 2)}\u00a0s`;

  let model = judge(SCENARIOS['lost-update']);
  let time = TO;
  let pace = PACE.normal;

  const root = openExhibit(scope, host, 'auction', t.label);
  const live = liveRegion(scope);

  /* ---------- drawing ---------- */

  const ids = { hatch: uid('auction-hatch'), wait: uid('auction-wait'), clip: uid('auction-clip') };
  const canvas = svg('svg', { class: 'ex-auction-drawing', role: 'img', 'aria-label': t.drawing });
  const stage = el('div', { class: 'ex-stage' }, canvas);
  let drawing: Drawing | null = null;

  function draw(): void {
    const width = Math.round(stage.clientWidth);
    if (width === 0) return;
    const compact = width < 640;
    const left = compact ? 28 : 112, right = 14;
    const x = (at: number): number => left + ((Math.min(Math.max(at, FROM), TO) - FROM) / (TO - FROM)) * (width - left - right);
    const row = 30, head = 34, networkTop = head + 4, title = 40, strip = 28, stairs = 92;
    const roomHeight = strip + row * 3 + stairs, serverTop = networkTop + row * 3 + title + 6, refereeTop = serverTop + roomHeight + title, height = refereeTop + roomHeight + 14;
    const order: readonly SupplierId[] = ['A', 'B', 'C'];
    const rowOf = (top: number, id: SupplierId): number => top + row * (order.indexOf(id) + 0.5);
    /** Things that move or appear while the replay runs. */
    const updates: ((time: number) => void)[] = [];
    const appear = <N extends SVGElement>(node: N, at: number): N => {
      updates.push((now) => node.classList.toggle('is-later', now < at));
      return node;
    };
    const text = (content: string, at: readonly [number, number], className = '', anchor = 'start'): SVGTextElement =>
      svg('text', { x: at[0], y: at[1], class: className, 'text-anchor': anchor }, content);

    set(canvas, { viewBox: `0 0 ${width} ${height}`, width, height });
    const reveal = svg('rect', { x: 0, y: 0, height, width });
    updates.push((now) => set(reveal, { width: now >= TO ? width : x(now) }));
    const defs = svg('defs', {}, hatch(ids.hatch, { gap: 7, colour: '#3d6a7e' }), hatch(ids.wait, { gap: 5, width: 1.5, colour: '#ffd166' }), svg('clipPath', { id: ids.clip }, reveal));
    const back = svg('g'), marks = svg('g', { 'clip-path': `url(#${ids.clip})` }), front = svg('g');

    // Time, with the published end crossing everything.
    for (let at = -400; at < TO; at += compact ? 400 : 200) {
      if (at !== 0) back.append(svg('line', { x1: x(at), x2: x(at), y1: head - 8, y2: head - 2, class: 'tick' }), text(seconds(at).replace(/([.,]\d)0(?=\D)/, '$1'), [x(at), head - 14], 'small', 'middle'));
    }

    // The network: how long each bid travels.
    for (const bid of model.bids) {
      const y = rowOf(networkTop, bid.supplier), arrives = bid.pressedAt + bid.delay;
      if (!compact) back.append(text(t.supplier(bid.supplier), [14, y + 5], 'name'));
      const flight = svg('line', { x1: x(bid.pressedAt), y1: y, y2: y, class: 'flight' });
      const token = svg('g', { class: 'token', 'data-supplier': bid.supplier }, svg('rect', { x: -24, y: -15, width: 48, height: 30, fill: 'transparent' }), svg('circle', { r: 11 }), text(bid.supplier, [0, 5], '', 'middle'));
      updates.push((now) => {
        const at = x(Math.min(Math.max(now, bid.pressedAt), arrives));
        set(flight, { x2: at });
        set(token, { transform: `translate(${at} ${y})` });
      });
      back.append(svg('line', { x1: left, x2: width - right, y1: y, y2: y, class: 'track' }), svg('line', { x1: x(bid.pressedAt), x2: x(bid.pressedAt), y1: y - 7, y2: y + 7, class: 'press' }), flight);
      front.append(token);
    }

    const lowest = Math.min(...model.bids.map((bid) => bid.value), RULES.openingBest - 6);

    const lane = (top: number, name: string, result: LaneResult<ServerAttempt | RefereeAttempt>, isReferee: boolean): void => {
      const rowsTop = top + strip, stairsTop = rowsTop + row * 3, bottom = top + roomHeight;
      const wall = svg('rect', { y: top, height: roomHeight, fill: `url(#${ids.hatch})` });
      const edge = svg('line', { y1: top, y2: bottom, class: 'wall' });
      const closed = text(t.closed, [width - right - 10, top + 19], 'small halo', 'end');
      const heading = text(name, [left, top - 11], 'title halo-deep');
      if (!compact) heading.append(svg('tspan', { dx: 12, class: 'small' }, isReferee ? t.how.referee : t.how.server));
      back.append(svg('rect', { x: left, y: top, width: width - left - right, height: roomHeight, class: 'room' }), wall, edge);
      front.append(heading, closed);

      // How far the end has moved, as a dimension line from the published end.
      const measure = svg('path', { class: 'measure' });
      const label = text('', [x(0) - 8, top + 19], 'small halo', 'end');
      back.append(measure);
      front.append(label);
      const first = result.deadline[0]?.value ?? 0;
      if (first > 0) back.append(svg('line', { x1: x(first), x2: x(first), y1: top, y2: bottom, class: 'false-end' }));
      updates.push((now) => {
        const end = valueAt(result.deadline, now), at = x(end);
        set(wall, { x: at, width: width - right - at });
        set(edge, { x1: at, x2: at });
        closed.classList.toggle('is-later', width - right - at < 80);
        set(measure, { d: end > 0 ? `M${x(0)} ${top + 14}H${at}m-6-4l6 4l-6 4` : '' });
        write(label, end === 0 ? (compact ? '' : t.endKept) : end === first ? (compact ? t.short.slow : t.slowClock)(ms(end)) : (compact ? t.short.moved : t.endMoved)(ms(end)));
      });

      for (const attempt of result.attempts) {
        const { bid, arrivesAt, doneAt, refusal } = attempt, y = rowOf(rowsTop, bid.supplier);
        back.append(svg('line', { x1: left, x2: width - right, y1: y, y2: y, class: 'track' }));
        marks.append(svg('line', { x1: x(arrivesAt), x2: x(arrivesAt), y1: isReferee ? y : rowOf(networkTop, bid.supplier), y2: isReferee ? y : rowOf(refereeTop + strip, bid.supplier), class: 'drop' }));
        const from = 'lockedAt' in attempt ? attempt.lockedAt : arrivesAt;
        if (from > arrivesAt) marks.append(svg('rect', { x: x(arrivesAt), y: y - 6, width: x(from) - x(arrivesAt), height: 12, class: 'wait', fill: `url(#${ids.wait})` }));
        const end = Math.max(x(doneAt), x(from) + 4);
        marks.append(svg('rect', { x: x(from), y: y - 11, width: end - x(from), height: 22, class: `${isReferee ? 'lock' : 'request'}${refusal ? ' is-refused' : ''}` }));
        if (!refusal) front.append(appear(text(compact ? number.decimal(attempt.sawBest) : t.saw(number.decimal(attempt.sawBest)), [(x(from) + end) / 2, y + 5], isReferee ? 'seen on-lamp' : 'seen', 'middle'), from + (doneAt - from) * 0.8));
        const outcome = refusal === 'late' ? t.mark.late : refusal ? t.mark.best(money(attempt.sawBest)) : t.mark.saved(attempt.number ?? 0, money(bid.value));
        front.append(appear(text(outcome, [end + 8, y + 5], `outcome halo${refusal ? ' is-refused' : ''}`), doneAt));
      }
      for (const id of order) back.append(text(id, [left - 10, rowOf(rowsTop, id) + 5], 'small', 'end'));

      // The best value: a staircase that may only go down.
      const stairY = (value: number): number => stairsTop + 22 + ((RULES.openingBest - value) / (RULES.openingBest - lowest)) * (stairs - 38);
      const closes = result.deadline.at(-1)?.value ?? 0;
      let path = `M${left} ${stairY(RULES.openingBest)}`, lastLabel = left + 6;
      marks.append(svg('line', { x1: left, x2: width - right, y1: stairsTop, y2: stairsTop, class: 'floor' }));
      front.append(text(compact ? t.bestSoFar(money(RULES.openingBest)) : money(RULES.openingBest), [left + 8, stairY(RULES.openingBest) - 8], 'value halo'));
      if (!compact) back.append(text(t.best, [14, stairY(RULES.openingBest) + 5], 'name'));
      let previous = RULES.openingBest;
      for (const step of result.best.slice(1)) {
        path += `H${x(step.at)}${step.value > previous ? 'M' : 'V'}${step.value > previous ? `${x(step.at)} ` : ''}${stairY(step.value)}`;
        const isLast = step === result.best.at(-1);
        if (step.value > previous) marks.append(svg('path', { d: `M${x(step.at)} ${stairY(previous)}V${stairY(step.value)}`, class: 'rise' }));
        if (!isLast && x(step.at) - lastLabel > 32 && Math.abs(stairY(step.value) - stairY(previous)) > 13) {
          front.append(appear(text(number.decimal(step.value), [x(step.at) - 7, stairY(step.value) + 5], 'value halo', 'end'), step.at));
          lastLabel = x(step.at);
        }
        previous = step.value;
      }
      path += `H${x(closes)}`;
      marks.append(svg('path', { d: path, class: 'line' }));
      const winner = result.winner;
      const endAt = x(closes);
      const cap = svg('g', { class: 'token is-winner', transform: `translate(${endAt} ${stairY(previous)})` }, svg('circle', { r: winner ? 13 : 5 }), winner ? text(winner.supplier, [0, 5.5], '', 'middle') : null);
      front.append(appear(cap, closes));
      if (winner) front.append(appear(text(money(previous), [endAt - 20, stairY(previous) - 9], 'value halo', 'end'), Math.max(closes - 60, result.best.at(-1)?.at ?? 0)));
    };
    lane(serverTop, t.server, model.server, false);
    lane(refereeTop, t.referee, model.referee, true);

    back.append(svg('line', { x1: x(0), x2: x(0), y1: head - 8, y2: height - 14, class: 'end' }), text(t.end, [x(0), head - 14], 'end-label', 'middle'));
    const now = svg('line', { y1: head, y2: height - 14, class: 'now' });
    updates.push((at) => {
      set(now, { x1: x(at), x2: x(at) });
      now.classList.toggle('is-later', at >= TO);
    });
    canvas.replaceChildren(defs, back, marks, front, now);

    drawing = {
      seek: (at) => updates.forEach((update) => update(at)),
      timeAt: (clientX) => FROM + ((clientX - canvas.getBoundingClientRect().left - left) / (width - left - right)) * (TO - FROM),
    };
    drawing.seek(time);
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

  /* ---------- words ---------- */

  const panel = (title: string, how: string, className: string) => {
    const headline = el('p', { class: 'ex-auction-result' }), why = el('p', { class: 'ex-auction-why' }), body = el('tbody');
    const element = el(
      'section', { class: `ex-auction-panel ${className}`, 'aria-label': title },
      el('h3', {}, `${title}, ${how}`), headline, why,
      el('table', {}, el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, t.number), el('th', { scope: 'col' }, t.bid), el('th', { scope: 'col' }, t.what))), body),
    );
    return { element, headline, why, body };
  };
  const serverPanel = panel(t.server, t.how.server, 'is-server'), refereePanel = panel(t.referee, t.how.referee, 'is-referee');
  let rows: { node: HTMLElement; at: number }[] = [];

  function describeServer(attempt: ServerAttempt): string {
    if (attempt.refusal === 'late') return t.refusedLate(ms(attempt.arrivesAt - valueAt(model.server.deadline, attempt.arrivesAt)));
    if (attempt.refusal) return t.refusedBest(money(attempt.sawBest));
    const replaced = valueAt(model.server.best, attempt.doneAt - 0.5);
    const closed = valueAt(model.server.deadline, attempt.arrivesAt) - RULES.serverLag;
    return [
      t.compared(money(attempt.sawBest)),
      ...attempt.faults.map((fault) =>
        fault === 'late' ? t.faults.late(ms(attempt.arrivesAt - closed)) : fault === 'lost-update' ? t.faults['lost-update'](money(replaced)) : fault === 'tie' ? t.faults.tie : attempt.faults.includes('tie') ? t.faults['same-number'] : t.faults['same-number-alone'],
      ),
    ].join(' ');
  }

  function describeReferee(attempt: RefereeAttempt): string {
    const wait = attempt.waited > 0 ? t.waited(ms(attempt.waited)) : t.atOnce;
    if (attempt.refusal === 'late' && attempt.cameInTime) return `${wait} ${t.refusedWaiting}`;
    if (attempt.refusal === 'late') return `${wait} ${t.refusedLate(ms(attempt.clock - valueAt(model.referee.deadline, attempt.lockedAt)))}`;
    if (attempt.refusal) return `${wait} ${t.refusedBest(money(attempt.sawBest))}`;
    return `${wait} ${t.compared(money(attempt.sawBest))} ${t.extended(seconds(valueAt(model.referee.deadline, attempt.doneAt)))}`;
  }

  function judgeServer(): { headline: string; why: string; fair: boolean } {
    const { attempts, winner } = model.server;
    const saved = attempts.filter((attempt) => attempt.refusal === null);
    const has = (fault: string): boolean => attempts.some((attempt) => attempt.faults.some((name) => name === fault));
    const headline = winner ? t.announced(winner.supplier, money(winner.value)) : t.stands(money(RULES.openingBest));
    const cheapest = saved.reduce<Bid | null>((low, { bid }) => (low === null || bid.value < low.value ? bid : low), null);
    const fault = has('late') ? t.verdict.reopened
      : winner && cheapest && cheapest.value < winner.value ? t.verdict.robbed(cheapest.supplier, money(cheapest.value))
      : has('tie') ? t.verdict.tie(money(saved.find((attempt) => attempt.faults.includes('tie'))?.bid.value ?? 0))
      : has('same-number') ? t.verdict.numbers : null;
    return { headline, why: fault ?? t.verdict.fine, fair: fault === null };
  }

  function judgeReferee(): { headline: string; why: string } {
    const { attempts, winner } = model.referee;
    const saved = attempts.flatMap((attempt) => (attempt.number === null ? [] : [attempt.number]));
    const isLate = (attempt: RefereeAttempt): boolean => attempt.refusal === 'late';
    if (!winner) return { headline: t.stands(money(RULES.openingBest)), why: attempts.every(isLate) ? t.proof.late : t.proof.none };
    const [first = 0] = saved;
    const why = saved.length > 1 ? t.proof.many(first, saved.at(-1) ?? first) : attempts.some(isLate) ? t.proof.oneThenLate(first) : t.proof.one(first);
    return { headline: t.wins(winner.supplier, money(winner.value)), why };
  }

  function tell(): void {
    rows = [];
    const row = (attempt: ServerAttempt | RefereeAttempt, words: string, isWrong: boolean): HTMLElement => {
      const node = el('tr', { class: [attempt.refusal && 'is-refused', isWrong && 'is-wrong'].filter(Boolean).join(' ') || null },
        el('td', {}, attempt.number === null ? el('span', { 'aria-label': t.none }, '–') : String(attempt.number)), el('td', {}, `${attempt.bid.supplier}, ${money(attempt.bid.value)}`), el('td', {}, words));
      rows.push({ node, at: attempt.doneAt });
      return node;
    };
    const server = judgeServer(), referee = judgeReferee();
    serverPanel.body.replaceChildren(...model.server.attempts.map((attempt) => row(attempt, describeServer(attempt), attempt.faults.length > 0)));
    refereePanel.body.replaceChildren(...model.referee.attempts.map((attempt) => row(attempt, describeReferee(attempt), false)));
    write(serverPanel.headline, server.headline);
    write(serverPanel.why, server.why);
    write(refereePanel.headline, referee.headline);
    write(refereePanel.why, referee.why);
    serverPanel.element.classList.toggle('is-wrong', !server.fair);
    live.say(t.result(server.headline, referee.headline));
  }

  function seek(at: number): void {
    time = at;
    drawing?.seek(at);
    for (const { node, at: since } of rows) node.classList.toggle('is-later', at < since);
    root.classList.toggle('is-playing', at < TO);
  }

  /* ---------- controls ---------- */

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

  function change(supplier: SupplierId, values: Partial<Pick<Bid, 'value' | 'delay'>>): void {
    model = judge(model.bids.map((bid) => (bid.supplier === supplier ? { ...bid, ...values } : bid)));
    show();
  }

  function setDelay(supplier: SupplierId, delay: number): void {
    const snapped = Math.min(DELAY.max, Math.max(DELAY.min, Math.round(delay / DELAY.step) * DELAY.step));
    if (model.bids.some((bid) => bid.supplier === supplier && bid.delay === snapped)) return;
    change(supplier, { delay: snapped });
    controls.get(supplier)?.sync();
  }

  const controls = new Map<SupplierId, { element: HTMLElement; sync(): void }>(model.bids.map(({ supplier }) => [supplier, supplierControls(scope, supplier)]));

  function supplierControls(within: Scope, supplier: SupplierId): { element: HTMLElement; sync(): void } {
    const current = (): Bid => model.bids.find((bid) => bid.supplier === supplier) ?? { supplier, value: VALUE.max, delay: DELAY.min, pressedAt: 0 };
    const delay = range(within, { label: t.delay, min: DELAY.min, max: DELAY.max, step: DELAY.step, value: current().delay, format: (value) => `${ms(value)} ms`, onInput: (value) => change(supplier, { delay: value }) });
    const value = el('output', { class: 'ex-range-value' });
    const move = (by: number): void => {
      change(supplier, { value: Math.min(VALUE.max, Math.max(VALUE.min, current().value + by)) });
      sync();
    };
    const less = button(within, { label: '−', describe: t.less(supplier), onPress: () => move(-1) }), more = button(within, { label: '+', describe: t.more(supplier), onPress: () => move(1) });
    const sync = (): void => {
      write(value, money(current().value));
      delay.set(current().delay);
      // aria-disabled, not disabled: the button keeps the focus when it reaches the end of its range.
      set(less, { 'aria-disabled': current().value <= VALUE.min ? 'true' : null });
      set(more, { 'aria-disabled': current().value >= VALUE.max ? 'true' : null });
    };
    sync();
    const element = el('fieldset', { class: 'ex-auction-supplier' }, el('legend', {}, t.supplier(supplier)), el('div', { class: 'ex-auction-bid' }, el('span', { class: 'ex-label' }, t.bid), less, value, more), delay.element);
    return { element, sync };
  }

  const scenario = segmented<ScenarioId>(scope, {
    label: t.scenario,
    choices: (Object.keys(SCENARIOS) as ScenarioId[]).map((value) => ({ value, label: t.scenarios[value] })),
    value: 'lost-update',
    onChange: (value) => {
      model = judge(SCENARIOS[value]);
      for (const control of controls.values()) control.sync();
      show();
      play(PACE.normal);
    },
  });

  root.append(
    el('div', { class: 'ex-controls ex-auction-top' }, scenario.element, el('div', { class: 'ex-actions' }, button(scope, { label: t.play, kind: 'primary', onPress: () => play(PACE.normal) }), button(scope, { label: t.slow, onPress: () => play(PACE.slow) }))),
    stage,
    el('div', { class: 'ex-auction-suppliers' }, ...[...controls.values()].map((control) => control.element)),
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
