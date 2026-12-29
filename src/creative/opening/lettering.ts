/**
 * Writes "danilo" as one track. Every round letter is a real loop: the line enters at the base,
 * goes all the way round and leaves on another lane (z), so nothing ever crosses itself.
 */
import { buildTrack, smoothCurve, type Track } from '../geometry/track.ts';
import type { Vec3 } from '../geometry/vec.ts';

/** Distance between the lanes on which a loop is entered and left. */
const LANE = 0.5;
/** Slant of the handwriting: how far x moves per unit of height. */
export const SLANT = 0.2;
const LINE_HEIGHT = 3.05;
const SAMPLE_STEP = 0.02;

interface Letter {
  readonly controls: readonly Vec3[];
  /** Where the next letter starts. */
  readonly exitX: number;
  /** Centre of the hole of the "o". */
  readonly hole?: Vec3;
  /** Where the dot of the "i" floats. In this scene the dot is the sun. */
  readonly dot?: Vec3;
}

export interface WrittenLine {
  readonly endX: number;
  readonly baseline: number;
}

export interface NameTrack extends Track {
  readonly lines: readonly WrittenLine[];
  readonly hole: Vec3;
  readonly dot: Vec3;
}

function loop(centreX: number, y: number, radiusX: number, radiusY: number): Vec3[] {
  return Array.from({ length: 9 }, (_, i): Vec3 => {
    const angle = -Math.PI / 2 + (i / 8) * Math.PI * 2;
    return [centreX + Math.cos(angle) * radiusX, y + radiusY + Math.sin(angle) * radiusY, -LANE * (i / 8)];
  });
}

/** Moves the control points of a letter drawn at the origin to its place. */
const placed = (x: number, y: number, points: readonly Vec3[]): Vec3[] => points.map(([px, py, pz]): Vec3 => [x + px, y + py, pz]);

const LETTERS: Readonly<Record<string, (x: number, y: number) => Letter>> = {
  d(x, y) {
    const c = x + 0.55;
    const stem = placed(c, y, [[0.40, 0.24, -0.46], [0.52, 0.95, -0.34], [0.52, 1.72, -0.23], [0.66, 1.93, -0.21], [0.80, 1.72, -0.19], [0.74, 0.8, -0.08], [0.80, 0.18, 0]]);
    return { exitX: c + 1.12, controls: [...loop(c, y, 0.52, 0.5), ...stem] };
  },
  a(x, y) {
    const c = x + 0.5;
    const stem = placed(c, y, [[0.38, 0.22, -0.42], [0.48, 0.74, -0.27], [0.60, 0.96, -0.23], [0.73, 0.74, -0.19], [0.74, 0.2, -0.05]]);
    return { exitX: c + 1.2, controls: [...loop(c, y, 0.5, 0.5), ...stem] };
  },
  n(x, y) {
    const firstHump: Vec3[] = [[0, 0, 0], [0.18, 0.38, 0], [0.26, 0.82, 0], [0.36, 0.96, 0], [0.47, 0.78, 0], [0.49, 0.16, 0], [0.58, 0.09, 0]];
    const secondHump: Vec3[] = [[0.67, 0.18, 0], [0.73, 0.68, 0], [0.92, 0.97, 0], [1.18, 0.95, 0], [1.35, 0.62, 0], [1.42, 0.16, 0]];
    return { exitX: x + 1.74, controls: placed(x, y, [...firstHump, ...secondHump]) };
  },
  i(x, y) {
    const stroke = placed(x, y, [[0, 0, 0], [0.16, 0.36, 0], [0.24, 0.80, 0], [0.36, 0.96, 0], [0.48, 0.76, 0], [0.56, 0.18, 0]]);
    return { exitX: x + 0.94, dot: [x + 0.36, y + 1.0, 0], controls: stroke };
  },
  l(x, y) {
    const up: Vec3[] = [[0, 0, 0], [0.34, 0.42, -0.04], [0.62, 1.3, -0.14], [0.62, 1.92, -0.22], [0.44, 2.12, -0.28]];
    const down: Vec3[] = [[0.27, 1.86, -0.34], [0.24, 1.1, -0.38], [0.34, 0.3, -0.3], [0.62, 0.0, -0.14]];
    return { exitX: x + 1.0, controls: placed(x, y, [...up, ...down]) };
  },
  o(x, y) {
    const c = x + 0.55;
    return { exitX: c + 0.6, hole: [c, y + 0.5, 0], controls: loop(c, y, 0.54, 0.54) };
  },
};

const slant = ([x, y, z]: Vec3): Vec3 => [x + SLANT * y, y, z];

/** One entry per line of text: ['danilo'] on a wide screen, ['da', 'ni', 'lo'] on a tall one. */
export function writeName(rows: readonly string[]): NameTrack {
  const controls: Vec3[] = [];
  const lines: WrittenLine[] = [];
  let hole: Vec3 = [0, 0, 0];
  let dot: Vec3 = [0, 0, 0];
  let y = (rows.length - 1) * LINE_HEIGHT;

  controls.push(...placed(0, y, [[-5.6, 2.5, 0], [-4.2, 2.05, 0], [-2.7, 0.95, 0], [-1.6, 0.2, 0], [-0.7, 0, 0]]));
  rows.forEach((row, index) => {
    let x = 0;
    for (const character of row) {
      const letter = LETTERS[character];
      if (!letter) throw new Error(`No track for the letter "${character}"`);
      const drawn = letter(x, y);
      controls.push(...drawn.controls);
      hole = drawn.hole ?? hole;
      dot = drawn.dot ?? dot;
      x = drawn.exitX;
    }
    lines.push({ endX: x, baseline: y });
    if (index === rows.length - 1) {
      controls.push(...placed(x, y, [[0.5, 0.02, -0.3], [1.2, 0.16, 0], [2.0, 0.55, 0], [2.7, 1.1, 0]])); // the last ramp
      return;
    }
    // round the back and downhill to the start of the next row
    controls.push(...placed(x, y, [[0.2, 0, 0], [1.5, -0.04, -0.7], [1.9, -0.14, -2.2], [0.6, -0.28, -3.4]]), [x * 0.4, y - 0.42, -3.7]);
    controls.push(...placed(0, y, [[-1.4, -0.66, -3.5], [-3.3, -1.35, -2.7], [-3.7, -2.25, -1.3], [-2.6, -2.9, -0.25], [-1.2, -LINE_HEIGHT, 0]]));
    y -= LINE_HEIGHT;
  });

  return { ...buildTrack(smoothCurve(controls.map(slant)), SAMPLE_STEP), lines, hole: slant(hole), dot: slant(dot) };
}
