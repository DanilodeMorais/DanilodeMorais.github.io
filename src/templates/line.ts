import { svg, type Markup } from './html.ts';

/**
 * THE line. Every drawing on the site uses this one shape: an orange rail with pale sleepers,
 * the same line that is the bus route on the street and the rail for the events below it.
 */
export const line = (path: string, className = ''): Markup => svg`<g class="line ${className}"><path class="line-rail" d="${path}"/><path class="line-ties" d="${path}"/></g>`;

export interface Point {
  readonly x: number;
  readonly y: number;
}

const near = (from: Point, to: Point, distance: number): string => {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const reach = Math.min(distance, length / 2) / length;
  return `${round(from.x + (to.x - from.x) * reach)} ${round(from.y + (to.y - from.y) * reach)}`;
};

export const round = (value: number): number => Math.round(value * 10) / 10;

/** A polyline with its corners rounded, the way a street or a pipe turns. */
export function bend(points: readonly Point[], radius: number): string {
  const [first] = points;
  const last = points.at(-1);
  if (!first || !last) return '';
  const middle = points.slice(1, -1).map((corner, index) => {
    const before = points[index] ?? first;
    const after = points[index + 2] ?? last;
    return `L${near(corner, before, radius)}Q${round(corner.x)} ${round(corner.y)} ${near(corner, after, radius)}`;
  });
  return `M${round(first.x)} ${round(first.y)}${middle.join('')}L${round(last.x)} ${round(last.y)}`;
}

/** A closed curve that passes between the points. */
export function blob(points: readonly Point[]): string {
  const half = (a: Point, b: Point): string => `${round((a.x + b.x) / 2)} ${round((a.y + b.y) / 2)}`;
  const at = (index: number): Point => points[(index + points.length) % points.length] ?? { x: 0, y: 0 };
  return `M${half(at(-1), at(0))}${points.map((point, index) => `Q${round(point.x)} ${round(point.y)} ${half(point, at(index + 1))}`).join('')}Z`;
}
