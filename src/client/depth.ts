/** How far down the camera is, from where the texts are on the screen. */

/** Share of the way between two texts that the camera stands still, half before leaving and half after arriving. */
const REST = 0.46;

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

/**
 * `distances` says, for the street, the four rooms and the controls, how many pixels each one still has to travel before
 * it is the one being read (negative: already past). The answer is 0 for the first, 1 for the second, and in between
 * while the page scrolls from one to the next. Near each text the camera rests, so it does not swim while somebody reads.
 */
export function depthAt(distances: readonly number[]): number {
  const next = distances.findIndex((distance) => distance > 0);
  if (next === 0) return 0;
  if (next < 0) return distances.length - 1;
  const passed = -(distances[next - 1] ?? 0);
  const share = passed / (passed + (distances[next] ?? 0));
  return next - 1 + clamp((share - REST / 2) / (1 - REST));
}
