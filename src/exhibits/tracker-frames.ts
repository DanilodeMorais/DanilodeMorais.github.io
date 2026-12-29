import type { MountExhibit } from '../contracts.ts';
import { button, createScope, el, frameLoop, liveRegion, numbers, openExhibit, range, segmented, set, strings, toggle, uid, write } from './kit.ts';
import { NOISE, buildStream, fieldAt, read, receive, roleOf, type Fate, type Field, type Frame, type FrameKind, type Role, type Session, type Stream } from './logic/tracker-frames.ts';

type Mark = Role | 'waiting' | 'held' | 'skipped' | 'swallowed';

const WORDS = {
  en: {
    label: 'Vehicle tracker messages over TCP, simulation',
    from: 'Tracker',
    to: 'Server',
    chunk: (size: number) => `${size} ${size === 1 ? 'byte' : 'bytes'}`,
    chunkSize: 'Each TCP delivery brings',
    parser: 'Parser on the server',
    right: 'Exact length',
    wrong: 'Earlier one, 2 bytes too long',
    noise: 'Noise on the line',
    play: 'Play',
    pause: 'Pause',
    replay: 'Play again',
    next: 'Next delivery',
    damage: 'Damage this byte',
    repair: 'Repair this byte',
    grid: 'Bytes on the wire. Use the arrow keys to move between bytes.',
    byte: (index: number, total: number, hex: string) => `Byte ${index} of ${total}, ${hex}`,
    noiseByte: 'noise: nobody sent this',
    damagedByte: 'damaged',
    fields: {
      start: 'start of a frame', length: 'length', protocol: 'message type', imei: 'device identity', time: 'date and time', satellites: 'satellites', latitude: 'latitude', longitude: 'longitude',
      speed: 'speed', course: 'direction', cell: 'mobile network cell', state: 'device state', battery: 'battery', signal: 'signal', reserved: 'alarm and language', unknown: 'content', serial: 'serial number', crc: 'checksum', stop: 'end of the frame',
    } satisfies Record<Field, string>,
    marks: { start: 'Start', length: 'Length', protocol: 'Type', payload: 'Content', crc: 'Checksum', stop: 'End', held: 'Held, frame incomplete', skipped: 'Skipped', swallowed: 'Taken by mistake', waiting: 'Not here yet' } satisfies Record<Mark, string>,
    understood: 'What the server understood',
    kinds: { login: 'Login', position: 'Position', heartbeat: 'Heartbeat', unknown: 'Unknown message' } satisfies Record<FrameKind, string>,
    device: (imei: string) => `device ${imei}`,
    battery: (battery: number, signal: number) => `battery ${battery}, signal ${signal}`,
    waiting: 'Not here yet',
    held: 'Some bytes are here. Kept until the rest arrives.',
    stuck: 'All its bytes are here, but the parser is waiting for two more.',
    lost: { start: 'Lost. The previous frame took its start bytes.', damaged: 'Lost. Without a trustworthy start, length or end there is no frame.' },
    crc: (stated: string, computed: string) => `Damaged. The checksum says ${stated}, the bytes give ${computed}.`,
    summary: (understood: number, sent: number, lost: number, damaged: number) => `${understood} of ${sent} messages understood${damaged > 0 ? `, ${damaged} damaged` : ''}${lost > 0 ? `, ${lost} lost` : ''}.`,
  },
  pt: {
    label: 'Mensagens de um rastreador por TCP, simulação',
    from: 'Rastreador',
    to: 'Servidor',
    chunk: (size: number) => `${size} ${size === 1 ? 'byte' : 'bytes'}`,
    chunkSize: 'Cada entrega do TCP traz',
    parser: 'Leitor no servidor',
    right: 'Tamanho exato',
    wrong: 'O antigo, 2 bytes a mais',
    noise: 'Ruído na linha',
    play: 'Rodar',
    pause: 'Pausar',
    replay: 'Rodar de novo',
    next: 'Próxima entrega',
    damage: 'Estragar este byte',
    repair: 'Consertar este byte',
    grid: 'Bytes na linha. Use as setas do teclado para andar entre os bytes.',
    byte: (index: number, total: number, hex: string) => `Byte ${index} de ${total}, ${hex}`,
    noiseByte: 'ruído: ninguém enviou isto',
    damagedByte: 'estragado',
    fields: {
      start: 'início de um quadro', length: 'tamanho', protocol: 'tipo da mensagem', imei: 'identidade do aparelho', time: 'data e hora', satellites: 'satélites', latitude: 'latitude', longitude: 'longitude',
      speed: 'velocidade', course: 'direção', cell: 'célula da rede móvel', state: 'estado do aparelho', battery: 'bateria', signal: 'sinal', reserved: 'alarme e idioma', unknown: 'conteúdo', serial: 'número de série', crc: 'verificação', stop: 'fim do quadro',
    },
    marks: { start: 'Início', length: 'Tamanho', protocol: 'Tipo', payload: 'Conteúdo', crc: 'Verificação', stop: 'Fim', held: 'Guardado, quadro incompleto', skipped: 'Pulado', swallowed: 'Levado por engano', waiting: 'Ainda não chegou' },
    understood: 'O que o servidor entendeu',
    kinds: { login: 'Identificação', position: 'Posição', heartbeat: 'Sinal de vida', unknown: 'Mensagem desconhecida' },
    device: (imei: string) => `aparelho ${imei}`,
    battery: (battery: number, signal: number) => `bateria ${battery}, sinal ${signal}`,
    waiting: 'Ainda não chegou',
    held: 'Parte dos bytes chegou. Ficam guardados até vir o resto.',
    stuck: 'Todos os bytes dela chegaram, mas o leitor espera mais dois.',
    lost: { start: 'Perdida. O quadro anterior levou os bytes de início dela.', damaged: 'Perdida. Sem início, tamanho ou fim confiável, não há quadro.' },
    crc: (stated: string, computed: string) => `Estragada. A verificação diz ${stated}, os bytes dão ${computed}.`,
    summary: (understood: number, sent: number, lost: number, damaged: number) => `${understood} de ${sent} mensagens entendidas${damaged > 0 ? `, ${damaged} estragada` : ''}${lost > 0 ? `, ${lost} ${lost === 1 ? 'perdida' : 'perdidas'}` : ''}.`,
  },
};

const hex = (value: number, size = 2): string => value.toString(16).toUpperCase().padStart(size, '0');
const hexWord = (value: number): string => `${hex(value >> 8)} ${hex(value & 0xff)}`;
/** Latitude of the second message: a byte whose damage only the checksum can see. */
const FAVOURITE = 30;

export const mount: MountExhibit = (host, context) => {
  const scope = createScope();
  const t = strings(context, WORDS);
  const n = numbers(context.lang);
  const root = openExhibit(scope, host, 'tracker', t.label);
  const live = liveRegion(scope);

  let noise = false;
  let damaged: number | null = null;
  let extra = 0;
  let size = 10;
  /** Index among the bytes of the messages; negative values count noise bytes from -1. */
  let selected = FAVOURITE;
  let chunks = 0;

  const original = buildStream({ noise: false, damaged: null });
  const kindOf = receive(original, original.bytes.length, 1, 0).fates.map(({ frame }) => frame!);
  let stream: Stream = original;
  let session: Session = receive(stream, size, 0, extra);
  const allChunks = (): number => Math.ceil(stream.bytes.length / size);

  /** Stable identity of a position: noise comes and goes, the messages stay. */
  const identity = (index: number): number => {
    const quiet = stream.noise;
    if (!quiet || index < quiet.from) return index;
    return index < quiet.to ? quiet.from - 1 - index : index - NOISE.length;
  };
  const indexOf = (id: number): number => {
    const quiet = stream.noise;
    if (!quiet) return Math.max(0, id);
    return id < 0 ? quiet.from - 1 - id : id < quiet.from ? id : id + NOISE.length;
  };

  /* ---------- the wire ---------- */

  const capsule = el('span', { class: 't-capsule' });
  const wire = el(
    'div',
    { class: 't-wire', 'aria-hidden': 'true' },
    el('span', { class: 't-end' }, t.from),
    el('span', { class: 't-rail' }, capsule),
    el('span', { class: 't-end' }, t.to),
  );

  const cells = Array.from({ length: original.bytes.length + NOISE.length }, (_, index) => {
    const cell = el('button', { type: 'button', class: 't-byte', tabindex: -1 });
    scope.listen(cell, 'click', () => select(index));
    scope.listen(cell, 'focus', () => select(index));
    return cell;
  });
  const grid = el('div', { class: 't-bytes', role: 'group', 'aria-label': t.grid }, ...cells);
  scope.listen(grid, 'keydown', (event) => {
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns, Home: -Infinity, End: Infinity }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const now = indexOf(selected);
    const target = now + step;
    if (Math.abs(step) === columns && (target < 0 || target >= stream.bytes.length)) return;
    cells[Math.max(0, Math.min(stream.bytes.length - 1, target))]?.focus();
  });

  const byteText = el('p', { class: 't-inspect-text' });
  const damage = button(scope, {
    label: t.damage,
    onPress: () => {
      if (selected < 0) return;
      change(() => (damaged = damaged === selected ? null : selected));
    },
  });

  const MARKS: readonly Mark[] = ['start', 'length', 'protocol', 'payload', 'crc', 'stop', 'held', 'skipped', 'swallowed'];
  const legend = el('ul', { class: 't-legend' }, ...MARKS.map((mark) => el('li', { 'data-legend': mark }, el('span', { class: 't-key', 'data-mark': mark, 'aria-hidden': 'true' }), t.marks[mark])));
  const swallowedKey = legend.querySelector<HTMLElement>('[data-legend=swallowed]');

  /* ---------- what was understood ---------- */

  const summary = el('p', { class: 't-summary' });
  const rows = original.messages.map(() => {
    const name = el('h4', {});
    const detail = el('p', { class: 't-detail' });
    const element = el('li', { class: 't-message' }, name, detail);
    return { element, name, detail };
  });

  /* ---------- controls ---------- */

  const playLabel = (): string => (clock.running ? t.pause : chunks >= allChunks() ? t.replay : t.play);
  const play = button(scope, {
    label: t.play, kind: 'primary',
    onPress: () => {
      if (clock.running) clock.stop();
      else {
        if (chunks >= allChunks()) chunks = 0;
        travel = 0;
        clock.start();
      }
      refresh(false);
    },
  });
  const next = button(scope, {
    label: t.next,
    onPress: () => {
      clock.stop();
      chunks = chunks >= allChunks() ? 1 : chunks + 1;
      refresh(true);
    },
  });
  /** A finished stream stays finished when something changes, so the effect of the change is visible at once. */
  const change = (apply: () => void): void => {
    const finished = chunks >= allChunks();
    const received = chunks * size;
    apply();
    stream = buildStream({ noise, damaged });
    chunks = finished ? allChunks() : Math.min(allChunks(), Math.floor(received / size));
    refresh(true);
  };
  const chunkControl = range(scope, { label: t.chunkSize, min: 1, max: 40, step: 1, value: size, format: t.chunk, onInput: (value) => change(() => (size = value)) });
  const parserControl = segmented(scope, {
    label: t.parser, value: 'right', choices: [{ value: 'right', label: t.right }, { value: 'wrong', label: t.wrong }],
    onChange: (value) => change(() => (extra = value === 'wrong' ? 2 : 0)),
  });
  const noiseControl = toggle(scope, { label: t.noise, value: noise, onChange: (value) => change(() => (noise = value)) });

  const inspector = uid('ex-byte');
  root.append(
    el(
      'div',
      { class: 't-layout' },
      el(
        'div',
        { class: 't-line' },
        el('div', { class: 'ex-stage t-stage' }, wire, grid, summary),
        el('div', { class: 't-inspect', id: inspector }, byteText, damage),
        legend,
      ),
      el('div', { class: 't-controls' }, parserControl.element, chunkControl.element, el('div', { class: 't-run' }, noiseControl.element, el('div', { class: 'ex-actions' }, play, next))),
      el('section', { class: 't-understood' }, el('h3', {}, t.understood), el('ol', {}, ...rows.map(({ element }) => element))),
    ),
    live.element,
  );

  /* ---------- drawing ---------- */

  function marks(): readonly Mark[] {
    const result: Mark[] = stream.bytes.map((_, index) => (index < session.received ? 'held' : 'waiting'));
    for (const outcome of session.outcomes) {
      for (let index = outcome.from; index < outcome.to; index += 1) {
        result[index] = outcome.type === 'frame' ? roleOf(fieldAt(outcome.frame, index - outcome.from)) : outcome.type;
      }
    }
    return result;
  }

  function describe(frame: Frame): string {
    const reading = read(frame);
    switch (reading.kind) {
      case 'login':
        return t.device(reading.imei);
      case 'position':
        return `${n.decimal(reading.latitude, 4)}, ${n.decimal(reading.longitude, 4)}, ${reading.speed} km/h`;
      case 'heartbeat':
        return t.battery(reading.battery, reading.signal);
      default:
        return hex(frame.bytes[3] ?? 0);
    }
  }

  function tell(index: number, fate: Fate, frame: Frame | null): string {
    const sent = stream.messages[index]!;
    switch (fate) {
      case 'read':
        return describe(frame!);
      case 'damaged':
        return t.crc(hexWord(frame!.crc.stated), hexWord(frame!.crc.computed));
      case 'held':
        return session.received >= sent.to && extra > 0 ? t.stuck : t.held;
      case 'lost':
        return stream.damaged >= sent.from && stream.damaged < sent.to ? t.lost.damaged : t.lost.start;
      default:
        return t.waiting;
    }
  }

  function fieldName(index: number): string {
    if (stream.noise && index >= stream.noise.from && index < stream.noise.to) return t.noiseByte;
    const message = stream.messages.findIndex(({ from, to }) => index >= from && index < to);
    const frame = kindOf[message]!;
    const name = `${t.kinds[frame.kind]}: ${t.fields[fieldAt(frame, index - stream.messages[message]!.from)]}`;
    return index === stream.damaged ? `${name} (${t.damagedByte})` : name;
  }

  function drawCells(): void {
    const now = marks();
    const chosen = indexOf(selected);
    const badChecksums = session.fates.flatMap(({ fate, frame }) => (fate === 'damaged' && frame ? [frame.to - 4, frame.to - 3] : []));
    cells.forEach((cell, index) => {
      const byte = stream.bytes[index];
      cell.hidden = byte === undefined;
      if (byte === undefined) return;
      write(cell, hex(byte));
      if (cell.dataset['mark'] !== now[index]) cell.dataset['mark'] = now[index];
      cell.classList.toggle('t-cut', index % size === 0 && index > 0 && index <= session.received);
      cell.classList.toggle('t-damaged', index === stream.damaged);
      cell.classList.toggle('t-mismatch', badChecksums.includes(index));
      cell.classList.toggle('t-chosen', index === chosen);
      cell.tabIndex = index === chosen ? 0 : -1;
      set(cell, { 'aria-label': `${t.byte(index + 1, stream.bytes.length, hex(byte))}. ${fieldName(index)}. ${t.marks[now[index]!]}` });
    });
  }

  function drawInspector(): void {
    const index = Math.min(indexOf(selected), stream.bytes.length - 1);
    byteText.replaceChildren(el('strong', {}, t.byte(index + 1, stream.bytes.length, hex(stream.bytes[index]!))), el('span', {}, fieldName(index)));
    write(damage, damaged !== null && damaged === selected ? t.repair : t.damage);
    damage.disabled = selected < 0;
  }

  function refresh(announce: boolean): void {
    session = receive(stream, size, chunks, extra);
    if (selected < 0 && !stream.noise) selected = FAVOURITE;
    drawCells();
    drawInspector();
    session.fates.forEach(({ fate, frame }, index) => {
      const row = rows[index]!;
      row.element.dataset['fate'] = fate;
      write(row.name, t.kinds[(fate === 'read' ? frame : kindOf[index])?.kind ?? 'unknown']);
      write(row.detail, tell(index, fate, frame));
    });
    const count = (fate: Fate): number => session.fates.filter((entry) => entry.fate === fate).length;
    write(summary, t.summary(count('read'), stream.messages.length, count('lost'), count('damaged')));
    if (swallowedKey) swallowedKey.hidden = extra === 0;
    write(play, playLabel());
    write(capsule, t.chunk(Math.min(size, Math.max(0, stream.bytes.length - chunks * size) || size)));
    capsule.hidden = !clock.running;
    if (announce && !clock.running) live.say(summary.textContent ?? '');
  }

  function select(index: number): void {
    const id = identity(index);
    if (id === selected) return;
    selected = id;
    drawCells();
    drawInspector();
  }

  /* ---------- one delivery after another ---------- */

  let travel = 0;
  const clock = frameLoop(scope, grid, (dt) => {
    travel += dt / Math.max(0.07, Math.min(0.62, 9 / allChunks()));
    let arrived = false;
    while (travel >= 1 && chunks < allChunks()) {
      travel -= 1;
      chunks += 1;
      arrived = true;
    }
    capsule.style.setProperty('--at', String(Math.min(1, travel)));
    const done = chunks >= allChunks();
    if (done) clock.stop();
    if (arrived) refresh(done);
    return !done;
  });

  if (context.reducedMotion) chunks = allChunks();
  else clock.start();
  refresh(false);
  return () => scope.dispose();
};
