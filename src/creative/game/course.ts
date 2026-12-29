/**
 * The course of the 45-second game, built by code from a fixed seed: everybody rides the same one,
 * so a score means the same from one attempt to the next. No drawing here; it runs in Node.
 */
import { clamp, seededRandom } from '../geometry/numbers.ts';
import { buildTrack, type Track } from '../geometry/track.ts';
import { length, type Vec3 } from '../geometry/vec.ts';

/** One continuous piece of track. Between two stretches there is a gap to jump. */
export interface Stretch extends Track {
  readonly startX: number;
  readonly endX: number;
  /** Loops, as pairs of point indexes: first and last point. */
  readonly loops: readonly (readonly [number, number])[];
  /** Index of the point under a given x. Points inside loops are left out. */
  indexAt(x: number): number;
}

export interface Course {
  readonly stretches: readonly Stretch[];
  /** Centres of the wooden rings that float over the crests. */
  readonly rings: readonly (readonly [number, number])[];
  readonly endX: number;
  /** Height of the canyon floor: the average of the track around x, so the scenery descends with it. */
  floorAt(x: number): number;
}

const SEED = 20;
const WAVES = 26;
/** Distance between the points of the drawn line and of the finished track. */
const DRAWN_STEP = 0.06;
const TRACK_STEP = 0.05;
const LOOP_POINTS = 150;
const LOOP_LANE = 0.5;

type Loop = { readonly stretch: number; readonly from: number; readonly to: number };

/** Draws the course from left to right, one shape after another, like moving a pen. */
class CoursePen {
  readonly lines: Vec3[][] = [];
  readonly rings: [number, number][] = [];
  readonly loops: Loop[] = [];
  private x = -4;
  private y = 0;
  private z = 0;
  private line: Vec3[] = [[-4, 0, 0]];

  /** Any shape: `height(u)` for u from 0 to 1 along `run` units. */
  private shape(run: number, height: (u: number) => number): void {
    const steps = Math.ceil(run / DRAWN_STEP);
    const { x, y } = this;
    for (let i = 1; i <= steps; i++) {
      this.z *= 0.965; // a loop leaves on another lane; come back to the middle little by little
      this.line.push([x + (run * i) / steps, y + height(i / steps), this.z]);
    }
    this.x = x + run;
    this.y = y + height(1);
  }

  flat(run: number): void {
    this.shape(run, () => 0);
  }
  descend(run: number, drop: number): void {
    this.shape(run, (u) => (-drop * (1 - Math.cos(Math.PI * u))) / 2);
  }
  climb(run: number, rise: number): void {
    this.shape(run, (u) => (rise * (1 - Math.cos(Math.PI * u))) / 2);
  }
  /** Ends pointing up, for a jump. */
  ramp(run: number, rise: number): void {
    this.shape(run, (u) => rise * (1 - Math.cos((Math.PI * u) / 2)));
  }
  /** Starts pointing down, to receive one. */
  landing(run: number, drop: number): void {
    this.shape(run, (u) => -drop * Math.sin((Math.PI * u) / 2));
  }
  ring(ahead: number, above: number): void {
    this.rings.push([this.x + ahead, this.y + above]);
  }
  gap(run: number, drop: number): void {
    this.lines.push(this.line);
    this.x += run;
    this.y -= drop;
    this.z = 0;
    this.line = [[this.x, this.y, 0]];
  }
  loop(radius: number): void {
    const from = this.line.length;
    for (let i = 1; i <= LOOP_POINTS; i++) {
      const angle = -Math.PI / 2 + (i / LOOP_POINTS) * Math.PI * 2;
      this.line.push([this.x + Math.cos(angle) * radius, this.y + radius + Math.sin(angle) * radius, -LOOP_LANE * (i / LOOP_POINTS)]);
    }
    this.z = -LOOP_LANE;
    this.loops.push({ stretch: this.lines.length, from, to: this.line.length - 1 });
  }
  finish(): void {
    this.lines.push(this.line);
  }
}

function drawCourse(): CoursePen {
  const pen = new CoursePen();
  const random = seededRandom(SEED);
  const between = (a: number, b: number): number => a + (b - a) * random();

  // The first seconds only ask for the basic gesture: hold on the way down, let go on the way up.
  pen.flat(5);
  pen.descend(8, 3.4);
  pen.climb(4.2, 1.5);
  pen.ring(1.6, 1.0);
  pen.descend(8, 3.6);
  pen.climb(4.2, 1.7);
  pen.descend(7, 2.8);
  pen.flat(3);
  pen.loop(1.25);
  pen.flat(3.5);
  pen.descend(8, 3.6);
  pen.ramp(3.2, 1.35);
  pen.ring(2.6, 1.05);
  pen.gap(5.4, 0.9);
  pen.landing(6, 2.6);
  pen.flat(1.5);

  // From here on, waves that grow, with a gap and a loop in every five.
  for (let i = 0; i < WAVES; i++) {
    const growth = 1 + Math.min(0.55, i * 0.04);
    const drop = between(3.0, 3.9) * growth;
    pen.descend(between(7, 9) * growth, drop);
    if (i % 5 === 2) {
      pen.ramp(3.3, 1.45);
      pen.ring(3.0, 1.2);
      pen.gap(between(6.6, 8.2), between(0.9, 1.4));
      pen.landing(6.5, 2.8);
      pen.flat(1.5);
    } else if (i % 5 === 4) {
      pen.flat(2);
      pen.loop(between(1.2, 1.6));
      pen.flat(3);
    } else {
      pen.climb(between(3.8, 4.8) * growth, drop * between(0.40, 0.52));
      if (i % 2 === 0) pen.ring(between(1.4, 2.6), between(1.0, 1.7));
    }
  }
  pen.flat(20);
  pen.finish();
  return pen;
}

/** The point of a track closest to `target`, searching forward from `from` until the distance grows again. */
function nearestIndex(track: Track, target: Vec3, from: number): number {
  let best = 0;
  let bestDistance = Infinity;
  for (let i = from; i < track.points.length; i++) {
    const [x, y, z] = track.points[i]!.position;
    const d = length([x - target[0], y - target[1], (z - target[2]) * 3]);
    if (d < bestDistance) {
      bestDistance = d;
      best = i;
    }
    if (d > bestDistance + 3) break;
  }
  return best;
}

function buildStretch(line: readonly Vec3[], drawnLoops: readonly Loop[]): Stretch {
  const track = buildTrack(line, TRACK_STEP);
  const loops = drawnLoops.map((loop): [number, number] => {
    const from = nearestIndex(track, line[loop.from]!, 0);
    return [from, nearestIndex(track, line[loop.to]!, from + 20)];
  });
  const startX = track.points[0]!.position[0];
  const endX = track.points.at(-1)!.position[0];
  const column = (x: number): number => Math.round((x - startX) / TRACK_STEP);

  // A table from x to point makes "what is below the bike?" a single read, 120 times per second.
  const byColumn = new Int32Array(Math.ceil((endX - startX) / TRACK_STEP) + 2).fill(-1);
  track.points.forEach((point, i) => {
    if (!loops.some(([from, to]) => i > from && i < to)) byColumn[column(point.position[0])] = i;
  });
  for (let c = 1; c < byColumn.length; c++) if (byColumn[c]! < 0) byColumn[c] = byColumn[c - 1]!;

  return { ...track, startX, endX, loops, indexAt: (x) => byColumn[column(x)]! };
}

function buildFloor(stretches: readonly Stretch[], endX: number): (x: number) => number {
  const SPACING = 2;
  const REACH = 14;
  const samples: number[] = [];
  for (let x = -8; x <= endX + 8; x += SPACING) {
    let sum = 0;
    let count = 0;
    for (const stretch of stretches) {
      for (let k = x - REACH; k <= x + REACH; k += SPACING) {
        if (k < stretch.startX || k > stretch.endX) continue;
        sum += stretch.points[stretch.indexAt(k)]!.position[1];
        count++;
      }
    }
    samples.push(count ? sum / count : samples.at(-1)!);
  }
  return (x) => {
    const f = clamp((x + 8) / SPACING, 0, samples.length - 1.01);
    const i = Math.trunc(f);
    return samples[i]! + (samples[i + 1]! - samples[i]!) * (f - i) - 0.9;
  };
}

export function buildCourse(): Course {
  const { lines, loops, rings } = drawCourse();
  const stretches = lines.map((line, index) => buildStretch(line, loops.filter((loop) => loop.stretch === index)));
  const endX = stretches.at(-1)!.endX;
  return { stretches, rings, endX, floorAt: buildFloor(stretches, endX) };
}

export interface Ground {
  readonly stretch: number;
  readonly index: number;
  readonly height: number;
  readonly tangent: Vec3;
}

/** The track under x, or null over a gap. */
export function groundAt(course: Course, x: number): Ground | null {
  for (const [k, stretch] of course.stretches.entries()) {
    if (x < stretch.startX || x > stretch.endX) continue;
    const index = stretch.indexAt(x);
    const point = stretch.points[index]!;
    return { stretch: k, index, height: point.position[1], tangent: point.tangent };
  }
  return null;
}
