/**
 * TCP delivers a stream of bytes, not messages. This rebuilds GT06-like frames from it:
 *
 *   78 78 | length | protocol | payload … serial | CRC-ITU | 0D 0A
 *
 * `length` counts from the protocol to the CRC, so a frame occupies length + 5 bytes.
 * The long variant starts with 79 79 and has a two-byte length: length + 6.
 */

/* ---------- checksum ---------- */

/** CRC-ITU as trackers use it (CRC-16/X-25): polynomial 1021 reflected, start FFFF, inverted at the end. */
export function crcItu(bytes: Iterable<number>): number {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? (crc >>> 1) ^ 0x8408 : crc >>> 1;
  }
  return ~crc & 0xffff;
}

/* ---------- what the tracker sends ---------- */

export type FrameKind = 'login' | 'position' | 'heartbeat' | 'unknown';
export type Field =
  | 'start' | 'length' | 'protocol' | 'imei' | 'time' | 'satellites' | 'latitude' | 'longitude' | 'speed' | 'course' | 'cell'
  | 'state' | 'battery' | 'signal' | 'reserved' | 'unknown' | 'serial' | 'crc' | 'stop';

const KINDS: Readonly<Record<number, FrameKind>> = { 0x01: 'login', 0x12: 'position', 0x13: 'heartbeat' };
/** Payload fields and their sizes, without the serial number that closes every payload. */
const LAYOUT: Readonly<Record<FrameKind, readonly (readonly [Field, number])[]>> = {
  login: [['imei', 8]],
  position: [['time', 6], ['satellites', 1], ['latitude', 4], ['longitude', 4], ['speed', 1], ['course', 2], ['cell', 8]],
  heartbeat: [['state', 1], ['battery', 1], ['signal', 1], ['reserved', 2]],
  unknown: [],
};

export function encodeFrame(protocol: number, payload: readonly number[], serial: number): readonly number[] {
  const body = [payload.length + 5, protocol, ...payload, serial >> 8, serial & 0xff];
  const crc = crcItu(body);
  return [0x78, 0x78, ...body, crc >> 8, crc & 0xff, 0x0d, 0x0a];
}

const uint32 = (value: number): readonly number[] => [value >>> 24, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const DEGREE = 1_800_000;

function position(minute: number, second: number, latitude: number, longitude: number, speed: number, course: number): readonly number[] {
  // Course word: bit 12 fix valid, bit 11 west, bit 10 north, bits 9 to 0 the angle.
  const word = 0x1000 | (longitude < 0 ? 0x0800 : 0) | (latitude > 0 ? 0x0400 : 0) | course;
  return [
    26, 12, 22, 7, minute, second, 0xc9,
    ...uint32(Math.round(Math.abs(latitude) * DEGREE)), ...uint32(Math.round(Math.abs(longitude) * DEGREE)),
    speed, word >> 8, word & 0xff, 0x02, 0xd4, 0x05, 0x1a, 0x2b, 0x00, 0x3c, 0x4d,
  ];
}

const MESSAGES: readonly (readonly number[])[] = [
  encodeFrame(0x01, [0x01, 0x23, 0x45, 0x67, 0x89, 0x01, 0x23, 0x45], 1),
  encodeFrame(0x12, position(2, 10, -10.2, -48.33, 42, 87), 2),
  encodeFrame(0x13, [0x44, 0x05, 0x04, 0x00, 0x02], 3),
  encodeFrame(0x12, position(2, 40, -10.2008, -48.3267, 38, 104), 4),
  encodeFrame(0x13, [0x44, 0x05, 0x03, 0x00, 0x02], 5),
];

/** Line noise. It ends in 78, so that the next frame seems to begin one byte too early. */
export const NOISE: readonly number[] = [0x00, 0x3f, 0xc6, 0x1e, 0xff, 0x78];

export interface Sent {
  readonly from: number;
  readonly to: number;
}

export interface Stream {
  readonly bytes: readonly number[];
  readonly messages: readonly Sent[];
  readonly noise: Sent | null;
  /** Position of the damaged byte, or -1. */
  readonly damaged: number;
}

/** `damaged` counts bytes of the messages, noise excluded, so it stays on the same byte when noise comes and goes. */
export function buildStream(options: { readonly noise: boolean; readonly damaged: number | null }): Stream {
  const bytes: number[] = [];
  const messages: Sent[] = [];
  let noise: Sent | null = null;
  MESSAGES.forEach((message, index) => {
    if (options.noise && index === 1) {
      noise = { from: bytes.length, to: bytes.length + NOISE.length };
      bytes.push(...NOISE);
    }
    messages.push({ from: bytes.length, to: bytes.length + message.length });
    bytes.push(...message);
  });
  const quiet = noise as Sent | null;
  const damaged = options.damaged === null ? -1 : options.damaged + (quiet && options.damaged >= quiet.from ? NOISE.length : 0);
  if (damaged >= 0 && damaged < bytes.length) bytes[damaged]! ^= 0x5a;
  return { bytes, messages, noise, damaged };
}

/* ---------- the parser ---------- */

export interface Frame {
  readonly from: number;
  readonly to: number;
  readonly bytes: readonly number[];
  readonly kind: FrameKind;
  readonly serial: number;
  readonly crc: { readonly stated: number; readonly computed: number; readonly ok: boolean };
}

export type Outcome =
  | { readonly type: 'frame'; readonly from: number; readonly to: number; readonly frame: Frame }
  /** Not part of any frame the parser could see. */
  | { readonly type: 'skipped'; readonly from: number; readonly to: number }
  /** Taken together with the previous frame by mistake. */
  | { readonly type: 'swallowed'; readonly from: number; readonly to: number };

export interface Parser {
  push(chunk: readonly number[]): void;
  readonly outcomes: readonly Outcome[];
  /** Bytes kept for the next chunk start here (absolute position in the stream). */
  readonly consumed: number;
  readonly received: number;
}

/**
 * No message of these trackers is longer. A longer "length" is damage, and waiting for it would freeze the line.
 * A wrong length below this still makes the parser wait, but only until that many bytes have arrived: then the
 * missing end gives it away and everything held is read again from the next start.
 */
const LONGEST = 0x40;

/**
 * @param extra bytes taken beyond the end of each frame. 0 is right; 2 is the off-by-two that eats the
 *              start bits of whatever comes next.
 */
export function createParser(extra = 0): Parser {
  let buffer: number[] = [];
  let consumed = 0;
  const outcomes: Outcome[] = [];

  const drop = (count: number, type: 'skipped' | 'swallowed'): void => {
    if (count === 0) return;
    const previous = outcomes.at(-1);
    if (type === 'skipped' && previous?.type === 'skipped' && previous.to === consumed) {
      outcomes[outcomes.length - 1] = { type, from: previous.from, to: consumed + count };
    } else outcomes.push({ type, from: consumed, to: consumed + count });
    advance(count);
  };
  const advance = (count: number): void => {
    buffer = buffer.slice(count);
    consumed += count;
  };
  const isStart = (at: number): boolean => (buffer[at] === 0x78 || buffer[at] === 0x79) && buffer[at + 1] === buffer[at];

  /** One step. False when more bytes are needed. */
  const step = (): boolean => {
    let start = 0;
    while (start < buffer.length - 1 && !isStart(start)) start += 1;
    if (start >= buffer.length - 1) {
      // No start in sight, but the last byte may be the first half of one.
      const last = buffer.at(-1);
      drop(last === 0x78 || last === 0x79 ? buffer.length - 1 : buffer.length, 'skipped');
      return false;
    }
    drop(start, 'skipped');
    const long = buffer[0] === 0x79;
    const head = long ? 4 : 3;
    if (buffer.length < head) return false;
    const length = long ? (buffer[2]! << 8) | buffer[3]! : buffer[2]!;
    if (length < 5 || length > LONGEST) {
      drop(1, 'skipped');
      return true;
    }
    const total = head + length + 2;
    if (buffer.length < total + extra) return false;
    if (buffer[total - 2] !== 0x0d || buffer[total - 1] !== 0x0a) {
      // The length lied: this was not a frame. Move one byte and look again.
      drop(1, 'skipped');
      return true;
    }
    const bytes = buffer.slice(0, total);
    const stated = (bytes[total - 4]! << 8) | bytes[total - 3]!;
    const computed = crcItu(bytes.slice(2, total - 4));
    outcomes.push({
      type: 'frame', from: consumed, to: consumed + total,
      frame: {
        from: consumed, to: consumed + total, bytes,
        kind: KINDS[bytes[head]!] ?? 'unknown',
        serial: (bytes[total - 6]! << 8) | bytes[total - 5]!,
        crc: { stated, computed, ok: stated === computed },
      },
    });
    advance(total);
    drop(extra, 'swallowed');
    return true;
  };

  return {
    push(chunk) {
      buffer.push(...chunk);
      while (buffer.length > 0 && step());
    },
    outcomes,
    get consumed() {
      return consumed;
    },
    get received() {
      return consumed + buffer.length;
    },
  };
}

/** Which field of its frame a byte belongs to. */
export function fieldAt(frame: Pick<Frame, 'bytes' | 'kind'>, index: number): Field {
  const size = frame.bytes.length;
  const head = frame.bytes[0] === 0x79 ? 4 : 3;
  if (index < 2) return 'start';
  if (index < head) return 'length';
  if (index === head) return 'protocol';
  if (index >= size - 2) return 'stop';
  if (index >= size - 4) return 'crc';
  if (index >= size - 6) return 'serial';
  let offset = head + 1;
  for (const [field, length] of LAYOUT[frame.kind]) {
    if (index < offset + length) return field;
    offset += length;
  }
  return 'unknown';
}

export type Role = 'start' | 'length' | 'protocol' | 'payload' | 'crc' | 'stop';
export const roleOf = (field: Field): Role =>
  field === 'start' || field === 'length' || field === 'protocol' || field === 'crc' || field === 'stop' ? field : 'payload';

export type Reading =
  | { readonly kind: 'login'; readonly imei: string }
  | { readonly kind: 'position'; readonly latitude: number; readonly longitude: number; readonly speed: number; readonly time: string }
  | { readonly kind: 'heartbeat'; readonly battery: number; readonly signal: number }
  | { readonly kind: 'unknown' };

export function read(frame: Frame): Reading {
  const b = frame.bytes;
  const at = (index: number): number => b[index] ?? 0;
  const word = (index: number): number => ((at(index) << 24) | (at(index + 1) << 16) | (at(index + 2) << 8) | at(index + 3)) >>> 0;
  const two = (value: number): string => String(value).padStart(2, '0');
  switch (frame.kind) {
    case 'login':
      return { kind: 'login', imei: b.slice(4, 12).map((byte) => byte.toString(16).padStart(2, '0')).join('').slice(1).toUpperCase() };
    case 'position': {
      const course = (at(20) << 8) | at(21);
      return {
        kind: 'position',
        time: `${two(at(7))}:${two(at(8))}:${two(at(9))}`,
        latitude: (word(11) / DEGREE) * (course & 0x0400 ? 1 : -1),
        longitude: (word(15) / DEGREE) * (course & 0x0800 ? -1 : 1),
        speed: at(19),
      };
    }
    case 'heartbeat':
      return { kind: 'heartbeat', battery: at(5), signal: at(6) };
    default:
      return { kind: 'unknown' };
  }
}

/* ---------- a whole session ---------- */

export type Fate = 'waiting' | 'held' | 'read' | 'damaged' | 'lost';

export interface Session {
  readonly received: number;
  readonly consumed: number;
  readonly outcomes: readonly Outcome[];
  /** One per message sent. */
  readonly fates: readonly { readonly fate: Fate; readonly frame: Frame | null; /** The frame before it took its first bytes. */ readonly robbed: boolean }[];
}

export function receive(stream: Stream, chunkSize: number, chunks: number, extra: number): Session {
  const parser = createParser(extra);
  for (let i = 0; i < chunks; i += 1) parser.push(stream.bytes.slice(i * chunkSize, (i + 1) * chunkSize));
  const { received, consumed, outcomes } = parser;
  const frames = new Map(outcomes.flatMap((outcome) => (outcome.type === 'frame' ? [[outcome.from, outcome.frame] as const] : [])));
  return {
    received,
    consumed,
    outcomes,
    fates: stream.messages.map(({ from }) => {
      const frame = frames.get(from) ?? null;
      const robbed = outcomes.some((outcome) => outcome.type === 'swallowed' && outcome.from <= from && from < outcome.to);
      if (frame) return { frame, robbed, fate: frame.crc.ok ? 'read' : 'damaged' };
      return { frame, robbed, fate: from < consumed ? 'lost' : from < received ? 'held' : 'waiting' };
    }),
  };
}
