import { seededRandom } from '../geometry/numbers.ts';
import type { Sliced } from './slices.ts';

export const NOISE_SIZE = 256;
const OCTAVES = 5;

const wrap = (value: number, period: number): number => ((value % period) + period) % period;

/** Tileable value noise, one pattern per colour channel. Clouds, rock, snow and wood grain all read from it. */
export function* noisePixels(): Sliced<Uint8Array> {
  const random = seededRandom(7);
  const table = Float32Array.from({ length: 4096 }, random);
  const pixels = new Uint8Array(NOISE_SIZE * NOISE_SIZE * 4).fill(255);

  const corner = (x: number, y: number, period: number, layer: number): number => {
    const a = wrap(x, period);
    const b = wrap(y, period);
    return table[(a * 57 + b * 131 + layer * 911 + a * b * 17) & 4095]!;
  };
  const value = (x: number, y: number, period: number, layer: number): number => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const top = corner(xi, yi, period, layer) * (1 - u) + corner(xi + 1, yi, period, layer) * u;
    const bottom = corner(xi, yi + 1, period, layer) * (1 - u) + corner(xi + 1, yi + 1, period, layer) * u;
    return top * (1 - v) + bottom * v;
  };

  for (let y = 0; y < NOISE_SIZE; y++) {
    for (let x = 0; x < NOISE_SIZE; x++) {
      for (let channel = 0; channel < 3; channel++) {
        let sum = 0;
        let amplitude = 0.5;
        let period = 6 + channel * 2;
        for (let octave = 0; octave < OCTAVES; octave++) {
          sum += amplitude * value((x / NOISE_SIZE) * period, (y / NOISE_SIZE) * period, period, octave + channel * 9);
          amplitude *= 0.52;
          period *= 2;
        }
        pixels[(y * NOISE_SIZE + x) * 4 + channel] = Math.max(0, Math.min(255, ((sum - 0.5) * 1.5 + 0.5) * 255));
      }
    }
    yield;
  }
  return pixels;
}
