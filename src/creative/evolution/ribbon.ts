/** The same track as in the opening, drawn flat: two orange rails with light boards in between. */
export type Point = readonly [number, number];

interface Place {
  readonly x: number;
  readonly y: number;
  readonly directionX: number;
  readonly directionY: number;
}

const BOARDS = ['#f3dfb8', '#e6cd9f', '#eed7ad', '#dcc192'] as const;
const RAIL = '#d9330f';
const UNDERSIDE = '#6b2413';

/** Turns a list of points into something that answers "where am I after this distance?". */
function measureLine(points: readonly Point[]): { readonly length: number; at(distance: number): Place } {
  const travelled = [0];
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i]!;
    const [px, py] = points[i - 1]!;
    travelled.push(travelled[i - 1]! + Math.hypot(x - px, y - py));
  }
  return {
    length: travelled.at(-1)!,
    at(distance) {
      let i = 1;
      while (i < points.length - 1 && travelled[i]! < distance) i++;
      const [ax, ay] = points[i - 1]!;
      const [bx, by] = points[i]!;
      const span = travelled[i]! - travelled[i - 1]! || 1;
      const u = (distance - travelled[i - 1]!) / span;
      return { x: ax + (bx - ax) * u, y: ay + (by - ay) * u, directionX: (bx - ax) / span, directionY: (by - ay) / span };
    },
  };
}

export function drawRibbon(g: CanvasRenderingContext2D, points: readonly Point[], width: number): void {
  const line = measureLine(points);
  /** A line that runs beside the middle one, `offset` pixels to its side. */
  const trace = (offset: number): void => {
    const pieces = Math.max(2, Math.ceil(line.length / 4));
    g.beginPath();
    for (let i = 0; i <= pieces; i++) {
      const { x, y, directionX, directionY } = line.at((line.length * i) / pieces);
      g.lineTo(x - directionY * offset, y + directionX * offset);
    }
    g.stroke();
  };

  g.save();
  g.lineCap = g.lineJoin = 'round';

  g.save();
  g.translate(width * 0.32, 0);
  g.strokeStyle = 'rgb(0 0 0 / .11)';
  for (const spread of [1.7, 1.4, 1.1]) {
    g.lineWidth = width * spread;
    trace(0);
  }
  g.restore();

  g.strokeStyle = UNDERSIDE;
  g.lineWidth = width * 0.8;
  trace(0);

  const spacing = width * 0.42;
  g.lineCap = 'butt';
  g.lineWidth = spacing * 0.8;
  for (let i = 0; i * spacing <= line.length; i++) {
    const { x, y, directionX, directionY } = line.at(i * spacing);
    const reachX = -directionY * width * 0.4;
    const reachY = directionX * width * 0.4;
    g.strokeStyle = BOARDS[(i * 7) & 3]!;
    g.beginPath();
    g.moveTo(x + reachX, y + reachY);
    g.lineTo(x - reachX, y - reachY);
    g.stroke();
  }

  g.lineCap = 'round';
  g.strokeStyle = RAIL;
  g.lineWidth = width * 0.24;
  for (const hand of [-1, 1]) trace(hand * width * 0.42);
  g.restore();
}
