import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { NOISE, buildStream, crcItu, createParser, encodeFrame, fieldAt, read, receive, type Fate } from '../../src/exhibits/logic/tracker-frames.ts';
import { PHONES, SITUATIONS, createBudget, type Action, type Budget, type PhoneId, type Rule, type Situation } from '../../src/exhibits/logic/two-phones.ts';
import { SECTOR_DEGREES, agreement, buildTown, distance, inside, journey, judge, measure, reach, settle, shortestWalks, walkingArea } from '../../src/exhibits/logic/walking-area.ts';

/** Deterministic randomness for the model checks. */
function dice(seed: number): (sides: number) => number {
  let state = seed >>> 0;
  return (sides) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * sides);
  };
}

describe('walking area', () => {
  const town = buildTown();
  const open = shortestWalks(town, true);
  const closed = shortestWalks(town, false);
  const school = town.junctions[town.school]!;

  test('the town is the same on every visit, with one bridge and one footbridge', () => {
    assert.deepEqual(buildTown(), town);
    assert.equal(town.homes.length, 120);
    assert.equal(town.streets.filter(({ kind }) => kind === 'bridge').length, 1);
    assert.equal(town.streets.filter(({ kind }) => kind === 'overpass').length, 1);
  });

  test('walking is never shorter than the straight line, and closing the bridge never shortens it', () => {
    for (const home of town.homes) {
      const now = journey(town, open, home);
      assert.ok(now.walking !== null && now.walking >= now.straight - 1e-6);
      const drawn = now.path.slice(1).reduce((sum, p, i) => sum + distance(now.path[i]!, p), 0);
      assert.ok(Math.abs(drawn - now.walking) < 1e-6, 'the drawn path is as long as the number shown');
      const later = journey(town, closed, home).walking;
      assert.ok(later === null || later >= now.walking);
    }
  });

  test('every path is cut at exactly the limit', () => {
    for (const limit of [800, 1450, 2000, 2400]) {
      const ends = reach(town, open, limit).map(({ to }) => to);
      const cut = ends.filter((p) => !town.junctions.includes(p));
      assert.ok(cut.length > 10);
      for (const p of cut) {
        // Distance to the cut point along its own street, from whichever end was walked.
        const walked = Math.min(...town.streets.map(({ a, b, length }) => {
          const [from, to] = [town.junctions[a]!, town.junctions[b]!];
          const onStreet = distance(from, p) + distance(p, to) - length < 1e-6;
          return onStreet ? Math.min(open.metres[a]! + distance(from, p), open.metres[b]! + distance(p, to)) : Infinity;
        }));
        assert.ok(Math.abs(walked - limit) < 1e-6, `${walked} is not ${limit}`);
      }
    }
  });

  test('the area has at most one point per sector, inside the circle, and grows with the limit', () => {
    const size = (ring: readonly { x: number; y: number }[]): number => Math.abs(ring.reduce((sum, p, i) => sum + p.x * ring[(i + 1) % ring.length]!.y - p.y * ring[(i + 1) % ring.length]!.x, 0)) / 2;
    let previous = 0;
    for (let limit = 800; limit <= 2400; limit += 200) {
      const area = walkingArea(school, reach(town, open, limit));
      assert.ok(area.length <= 360 / SECTOR_DEGREES);
      assert.ok(area.every((p) => distance(school, p) <= limit + 1e-6));
      assert.ok(size(area) > previous);
      previous = size(area);
    }
    assert.ok(inside(school, walkingArea(school, reach(town, open, 800))));
  });

  test('the circle only ever refuses, and the area is much closer to the truth', () => {
    for (const [walks, bridge] of [[open, true], [closed, false]] as const) {
      const homes = measure(town, walks);
      for (const limit of [1200, 1600, 2000, 2400]) {
        const verdicts = judge(homes, walkingArea(school, reach(town, walks, limit, bridge)), limit);
        const wrongCircle = verdicts.filter((v) => v.circle !== v.entitled);
        assert.ok(wrongCircle.every((v) => v.entitled), 'a straight line is never longer than the walk');
        assert.ok(verdicts.filter((v) => v.area !== v.entitled).length * 2 < wrongCircle.length);
      }
    }
  });

  test('what the exhibit says about a wrong outline is true wherever the home is dragged', () => {
    const seen = new Set<string>();
    for (const [walks, bridge] of [[open, true], [closed, false]] as const) {
      const outline = walkingArea(school, reach(town, walks, 2000, bridge));
      for (let x = 80; x < town.width; x += 60) {
        for (let y = 80; y < town.height; y += 60) {
          const home = settle(town, { x, y });
          const { straight, walking } = journey(town, walks, home);
          const [verdict] = judge([{ home, straight, walking }], outline, 2000);
          const kind = agreement(verdict!);
          seen.add(kind);
          if (kind === 'outlineWrong') assert.ok(!verdict!.entitled && !inside(home, outline), 'it gives the bus to a home just outside the line');
          if (kind === 'bothWrong') assert.ok(verdict!.entitled && inside(home, outline), 'both refuse a home behind a detour');
        }
      }
    }
    assert.deepEqual([...seen].sort(), ['all', 'bothWrong', 'circleWrong', 'outlineWrong']);
  });

  test('without the bridge the far bank cannot be walked to, and its homes get the bus', () => {
    const cutOff = measure(town, closed).filter(({ walking }) => walking === null);
    assert.ok(cutOff.length > 20);
    assert.ok(judge(cutOff, [], 2400).every((v) => v.entitled));
  });

  test('a dragged home stays on dry land, and a keyboard step can cross the river', () => {
    let home = settle(town, { x: 2300, y: 2000 });
    const banks = new Set<boolean>();
    for (let i = 0; i < 40; i += 1) {
      home = settle(town, { x: home.x + 50, y: home.y }, home);
      const nearest = Math.min(...town.river.map((p) => distance(p, home)));
      assert.ok(nearest > 90, 'not in the water');
      banks.add(home.x > 2900);
    }
    assert.equal(banks.size, 2);
  });
});

describe('tracker frames', () => {
  const fates = (options: { noise?: boolean; damaged?: number | null; size?: number; extra?: number }): readonly Fate[] => {
    const stream = buildStream({ noise: options.noise ?? false, damaged: options.damaged ?? null });
    return receive(stream, options.size ?? 10, 1000, options.extra ?? 0).fates.map(({ fate }) => fate);
  };

  test('CRC-ITU matches the standard check value and frames from the protocol documentation', () => {
    assert.equal(crcItu(new TextEncoder().encode('123456789')), 0x906e);
    assert.deepEqual(encodeFrame(0x01, [0x01, 0x23, 0x45, 0x67, 0x89, 0x01, 0x23, 0x45], 1).slice(-4), [0x8c, 0xdd, 0x0d, 0x0a]);
    assert.deepEqual(encodeFrame(0x01, [], 1), [0x78, 0x78, 0x05, 0x01, 0x00, 0x01, 0xd9, 0xdc, 0x0d, 0x0a]);
  });

  test('every message is read whatever the size of the deliveries', () => {
    for (let size = 1; size <= 130; size += 1) for (const noise of [false, true]) assert.deepEqual(new Set(fates({ size, noise })), new Set(['read']), `size ${size}`);
  });

  test('noise is skipped exactly, even when it ends like the start of a frame', () => {
    const stream = buildStream({ noise: true, damaged: null });
    const session = receive(stream, 1, 1000, 0);
    assert.deepEqual(session.outcomes.filter(({ type }) => type === 'skipped'), [{ type: 'skipped', ...stream.noise! }]);
    assert.equal(NOISE.at(-1), 0x78);
  });

  test('one damaged byte costs one message at most, and never goes unnoticed', () => {
    const { bytes, messages } = buildStream({ noise: false, damaged: null });
    for (let damaged = 0; damaged < bytes.length; damaged += 1) {
      const hit = messages.findIndex(({ from, to }) => damaged >= from && damaged < to);
      for (const size of [1, 7, 10, 40, 200]) {
        fates({ damaged, size }).forEach((fate, index) => {
          if (index === hit) assert.ok(fate === 'damaged' || fate === 'lost' || fate === 'held', `byte ${damaged}: ${fate}`);
          else assert.equal(fate, 'read', `byte ${damaged} also cost message ${index}`);
        });
      }
    }
  });

  test('a wrong but believable length only delays: the messages behind it are read once enough bytes arrive', () => {
    const { bytes, messages } = buildStream({ noise: false, damaged: null });
    const wrong = [...bytes];
    wrong[messages[2]!.from + 2] = 0x3a;
    const parser = createParser();
    parser.push(wrong.slice(0, messages[3]!.to));
    assert.equal(parser.outcomes.filter(({ type }) => type === 'frame').length, 2, 'still waiting');
    parser.push(wrong.slice(messages[3]!.to));
    const starts = parser.outcomes.flatMap((outcome) => (outcome.type === 'frame' ? [outcome.from] : []));
    assert.deepEqual(starts, [0, 1, 3, 4].map((index) => messages[index]!.from));
  });

  test('reading two bytes too many loses the next message every time', () => {
    for (let size = 1; size <= 130; size += 1) assert.deepEqual(fates({ extra: 2, size }), ['read', 'lost', 'read', 'lost', 'held']);
  });

  test('a partial frame is kept and nothing is consumed twice or forgotten', () => {
    const parser = createParser();
    const { bytes } = buildStream({ noise: true, damaged: null });
    let expected = 0;
    for (const byte of bytes) {
      parser.push([byte]);
      expected += 1;
      assert.equal(parser.received, expected);
    }
    assert.equal(parser.consumed, bytes.length);
    let at = 0;
    for (const { from, to } of parser.outcomes) {
      assert.equal(from, at);
      at = to;
    }
    assert.equal(at, bytes.length);
  });

  test('long frames have a two-byte length', () => {
    const body = [0x00, 0x06, 0x94, 0x0a, 0x00, 0x09];
    const crc = crcItu(body);
    const parser = createParser();
    parser.push([0x79, 0x79, ...body, crc >> 8, crc & 0xff, 0x0d, 0x0a]);
    const [outcome] = parser.outcomes;
    assert.ok(outcome?.type === 'frame' && outcome.frame.crc.ok && outcome.frame.serial === 9);
    assert.equal(fieldAt(outcome.frame, 3), 'length');
    assert.equal(fieldAt(outcome.frame, 4), 'protocol');
  });

  test('positions decode to signed coordinates', () => {
    const stream = buildStream({ noise: false, damaged: null });
    const frame = receive(stream, 200, 1, 0).fates[1]!.frame!;
    assert.deepEqual(read(frame), { kind: 'position', time: '07:02:10', latitude: -10.2, longitude: -48.33, speed: 42 });
    assert.deepEqual(frame.bytes.map((_, i) => fieldAt(frame, i)).filter((field, i, all) => field !== all[i - 1]), ['start', 'length', 'protocol', 'time', 'satellites', 'latitude', 'longitude', 'speed', 'course', 'cell', 'serial', 'crc', 'stop']);
  });
});

describe('two phones', () => {
  const sync = (budget: Budget, phone: PhoneId): void => {
    budget.setOnline(phone, true);
    budget.push(phone);
    budget.answer(phone);
  };
  const settle = (budget: Budget, order: readonly PhoneId[]): void => {
    for (const phone of order) sync(budget, phone);
    for (const phone of order) budget.answer(phone);
  };
  const power = (budget: Budget) => budget.serverBills()[0]!;
  const ORDERS: readonly (readonly PhoneId[])[] = [['ana', 'leo'], ['leo', 'ana']];

  test('each situation ends with its rule, both phones equal and the conflict written down, in either order', () => {
    const expected: Record<Situation, { rule: Rule; check: (budget: Budget, order: readonly PhoneId[]) => void }> = {
      'paid-edited': { rule: 'paid-wins', check: (b) => assert.deepEqual([power(b).paidBy, power(b).amount], ['ana', 18420]) },
      'paid-twice': { rule: 'first-payment-wins', check: (b, order) => assert.equal(power(b).paidBy, order[0]) },
      'edited-deleted': { rule: 'edit-beats-delete', check: (b) => assert.deepEqual([power(b).deleted, power(b).amount], [false, 17900]) },
      'edited-twice': { rule: 'last-write-wins', check: (b) => assert.equal(power(b).amount, 19750) },
    };
    for (const [name, { rule, check }] of Object.entries(expected)) {
      for (const order of ORDERS) {
        const budget = createBudget();
        SITUATIONS[name as Situation](budget);
        settle(budget, order);
        assert.ok(budget.converged());
        assert.deepEqual(budget.bills('ana'), budget.bills('leo'));
        assert.deepEqual(budget.journal().map((entry) => entry.type === 'conflict' && entry.rule), [rule], `${name}, ${order.join(' then ')}`);
        check(budget, order);
      }
    }
  });

  test('a lost answer means the same ids arrive again, and nothing is applied twice', () => {
    const budget = createBudget();
    budget.act('ana', 'edit', 'internet', 10500);
    budget.push('ana');
    const { version } = budget.serverBills()[1]!;
    assert.equal(budget.outbox('ana').length, 1);
    sync(budget, 'ana');
    assert.equal(budget.serverBills()[1]!.version, version);
    assert.deepEqual(budget.journal(), [{ type: 'repeat', id: 'A1', phone: 'ana' }]);
    assert.equal(budget.outbox('ana').length, 0);
  });

  test('several offline changes by one person are not a conflict', () => {
    const budget = createBudget();
    budget.act('ana', 'edit', 'power', 20000);
    budget.act('ana', 'edit', 'power', 20500);
    budget.act('ana', 'pay', 'power');
    assert.equal(budget.outbox('ana').length, 2);
    settle(budget, ['ana', 'leo']);
    assert.deepEqual([budget.journal().length, power(budget).amount, power(budget).paidBy], [0, 20500, 'ana']);
  });

  test('model check: 4000 random histories always converge, pay once and never lose a payment', () => {
    const actions: readonly Action[] = ['pay', 'edit', 'delete', 'edit'];
    for (let seed = 1; seed <= 4000; seed += 1) {
      const roll = dice(seed * 7919);
      const budget = createBudget();
      const paid = new Map<string, PhoneId>();
      for (let step = 0; step < 14; step += 1) {
        const phone = PHONES[roll(2)]!;
        const what = roll(6);
        if (what < 4) budget.act(phone, actions[what]!, roll(3) > 0 ? 'power' : 'internet', 5000 + roll(300) * 100);
        else if (what === 4) budget.push(phone); // the answer is lost
        else sync(budget, phone);
        for (const bill of budget.serverBills()) {
          if (paid.has(bill.id)) assert.equal(bill.paidBy, paid.get(bill.id), 'the first payment stays');
          if (bill.paidBy) paid.set(bill.id, bill.paidBy);
          assert.ok(!(bill.paidBy && bill.deleted), 'a paid bill does not disappear');
        }
      }
      settle(budget, ORDERS[roll(2)]!);
      assert.ok(budget.converged(), `seed ${seed}`);
      assert.deepEqual(budget.bills('ana'), budget.serverBills());
      assert.deepEqual(budget.bills('leo'), budget.serverBills());
      assert.equal(new Set(budget.settled()).size, budget.settled().length);
    }
  });
});
