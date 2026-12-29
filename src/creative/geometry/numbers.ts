export const clamp = (x: number, low: number, high: number): number => Math.min(high, Math.max(low, x));

/** 0 before `from`, 1 after `to`, and a soft S in between. */
export const smoothstep = (from: number, to: number, x: number): number => {
  const t = clamp((x - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Share of the remaining distance to cover in `dt` seconds. Same result at any frame rate. */
export const ease = (rate: number, dt: number): number => 1 - Math.exp(-dt * rate);

/** Wraps an angle to the range from -PI to PI. */
export const wrapAngle = (angle: number): number => {
  const turned = (angle + Math.PI) % (Math.PI * 2);
  return (turned < 0 ? turned + Math.PI * 2 : turned) - Math.PI;
};

/** Repeatable random numbers from 0 to 1: the same seed always builds the same scenery and the same course. */
export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
