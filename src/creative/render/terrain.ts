/** The two landscapes: a snowy range around an open valley, and a canyon that repeats for as long as the course is. */
import { seededRandom, smoothstep } from '../geometry/numbers.ts';
import { cross, normalize, sub, type Vec3 } from '../geometry/vec.ts';
import type { Sliced } from './slices.ts';

export interface Mesh {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly indexes: Uint32Array;
}

/** Height of the sea of clouds. Everything that goes below it disappears in the mist. */
export const CLOUD_LEVEL = -1.75;
/** Width after which the canyon repeats itself. */
export const CANYON_PERIOD = 192;

const triangleGrid = (columns: number, rows: number): Uint32Array => {
  const indexes = new Uint32Array((columns - 1) * (rows - 1) * 6);
  let k = 0;
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < columns - 1; i++) {
      const a = j * columns + i;
      indexes.set([a, a + 1, a + columns, a + 1, a + columns + 1, a + columns], k);
      k += 6;
    }
  }
  return indexes;
};

/** Smooth noise from a table of random corners. `corner` decides how the table is read. */
const smoothNoise = (corner: (i: number, j: number) => number, x: number, y: number): number => {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = smoothstep(0, 1, x - i);
  const v = smoothstep(0, 1, y - j);
  return (corner(i, j) * (1 - u) + corner(i + 1, j) * u) * (1 - v) + (corner(i, j + 1) * (1 - u) + corner(i + 1, j + 1) * u) * v;
};

export function* mountainRange(columns: number, rows: number): Sliced<Mesh> {
  const random = seededRandom(42);
  const table = Float32Array.from({ length: 65536 }, random);
  const corner = (i: number, j: number): number => table[((i & 255) << 8) | (j & 255)]!;

  /** Ridged noise: sharp crests, each octave turned a little so no direction repeats. */
  const ridges = (startX: number, startY: number): number => {
    let x = startX;
    let y = startY;
    let sum = 0;
    let amplitude = 0.55;
    let weight = 1;
    for (let octave = 0; octave < 7; octave++) {
      let ridge = 1 - Math.abs(smoothNoise(corner, x, y) * 2 - 1);
      ridge *= ridge * weight;
      sum += ridge * amplitude;
      weight = Math.min(1, ridge * 2.1);
      amplitude *= 0.5;
      [x, y] = [x * 1.62 - y * 1.18, x * 1.18 + y * 1.62];
    }
    return sum;
  };

  const WEST = -95;
  const EAST = 95;
  const NEAR = -9;
  const FAR = -135;
  const positions = new Float32Array(columns * rows * 3);
  const normals = new Float32Array(columns * rows * 3);
  for (let j = 0; j < rows; j++) {
    const z = NEAR + (FAR - NEAR) * Math.pow(j / (rows - 1), 1.35);
    for (let i = 0; i < columns; i++) {
      const x = WEST + ((EAST - WEST) * i) / (columns - 1);
      // an open valley in the middle, peaks that rise towards the sides and the back
      const sideways = Math.abs(x - 5 + z * 0.17 + Math.sin(z * 0.05) * 4) / (11 - z * 0.19);
      const valley = Math.min(1.25, sideways * sideways * 0.95);
      const back = Math.min(1, Math.max(0, (-z - 60) / 60)) * 0.3;
      const height = ridges(x * 0.042 + 11.3, z * 0.042 + 4.1) * (valley + back) * (9 + -z * 0.13) * Math.min(1, (-z - 9) / 12);
      positions.set([x, CLOUD_LEVEL - 1.9 + height, z], (j * columns + i) * 3);
    }
    yield;
  }

  const at = (i: number, j: number): Vec3 => {
    const o = (Math.max(0, Math.min(rows - 1, j)) * columns + Math.max(0, Math.min(columns - 1, i))) * 3;
    return [positions[o]!, positions[o + 1]!, positions[o + 2]!];
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const normal = normalize(cross(sub(at(i + 1, j), at(i - 1, j)), sub(at(i, j + 1), at(i, j - 1))));
      normals.set(normal, (j * columns + i) * 3);
    }
    yield;
  }
  return { positions, normals, indexes: triangleGrid(columns, rows) };
}

export function* canyon(columns: number, rows: number): Sliced<Mesh> {
  const random = seededRandom(23);
  const table = Float32Array.from({ length: 65536 }, random);
  /** Noise that repeats every `period` cells along x, so the end of the canyon meets its beginning. */
  const noise = (x: number, y: number, period: number): number =>
    smoothNoise((i, j) => table[((((i % period) + period) % period) * 251 + j * 97) & 65535]!, x, y);

  const heightAt = (x: number, z: number): number => {
    const u = x / CANYON_PERIOD;
    const mass = noise(u * 8, z * 0.042 + 9, 8) * 0.58 + noise(u * 20, z * 0.105 + 40, 20) * 0.27 + noise(u * 56, z * 0.29 + 80, 56) * 0.15;
    const grain = noise(u * 160, z * 0.83 + 7, 160) * 0.05;
    const away = Math.min(1, (-z - 13) / 22);
    // four steep steps with flat tops: the profile of a mesa
    const steps =
      smoothstep(0.40, 0.445, mass + grain * 0.6) * 4.2 +
      smoothstep(0.49, 0.525, mass + grain * 0.6) * 6.5 +
      smoothstep(0.595, 0.625, mass + grain * 0.5) * 8 +
      smoothstep(0.69, 0.71, mass + grain * 0.4) * 7;
    return (steps * (0.35 + 0.65 * Math.min(1, -z / 90)) + mass * 3.4 + grain * 3) * away - 0.4;
  };

  const SLOPE = 0.35;
  const positions = new Float32Array(columns * rows * 3);
  const normals = new Float32Array(columns * rows * 3);
  for (let j = 0; j < rows; j++) {
    const z = -12 - 122 * Math.pow(j / (rows - 1), 1.3);
    for (let i = 0; i < columns; i++) {
      const x = (CANYON_PERIOD * i) / (columns - 1);
      const o = (j * columns + i) * 3;
      positions.set([x, CLOUD_LEVEL - 1.6 + heightAt(x, z), z], o);
      normals.set(normalize([heightAt(x - SLOPE, z) - heightAt(x + SLOPE, z), 2 * SLOPE, heightAt(x, z - SLOPE) - heightAt(x, z + SLOPE)]), o);
    }
    yield;
  }
  return { positions, normals, indexes: triangleGrid(columns, rows) };
}
