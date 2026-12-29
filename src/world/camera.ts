/** The camera is described by what must be seen and where on the screen it belongs. The rest is solved for any window. */
import { AT_GATE, AT_LEDGER, AT_QUEUE, AT_WORKER, FACE, HALF, LINE, ROOMS, ROOM_NAMES, type DugRoom } from './layout.ts';
import { clamp, lookAt, mix, multiply, perspective, project, smoothstep, type Mat4, type V3 } from './math.ts';

export interface Pose {
  readonly target: V3; readonly yaw: number; readonly pitch: number; readonly distance: number; readonly fov: number;
  readonly shiftX: number; readonly shiftY: number;
}

/** Part of the screen, as fractions from the top left corner. */
interface Area { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }
interface Shot { readonly points: readonly V3[]; readonly yaw: number; readonly pitch: number; readonly fov: number; readonly area: Area }

const area = (left: number, top: number, right: number, bottom: number): Area => ({ left, top, right, bottom });
const corners = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): V3[] => [x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [z0, z1].map((z): V3 => [x, y, z])));

const TOWN: readonly V3[] = [...corners(-HALF, HALF, 0, 0.4, -FACE, FACE), [12.6, 2.9, -11], [-12.6, 1.9, -11], [0, 1.9, -11.4]];
const REST: Readonly<Record<DugRoom, number>> = { gate: AT_GATE, queue: AT_QUEUE, worker: AT_WORKER, ledger: AT_LEDGER };

/** In a wide window the text stands beside the model; in any other it goes above or under it. The style sheets change at the same proportions. */
export const textBeside = (): boolean => matchMedia('(aspect-ratio >= 102/100)').matches;

function roomShot(room: DugRoom, wide: boolean, aspect: number): Shot {
  const { x0, x1, floor, ceiling } = ROOMS[room];
  if (wide) {
    // Between a tablet and a desktop the text needs a larger share.
    const left = mix(0.45, 0.365, smoothstep(1.1, 1.7, aspect));
    // The line turns round outside the worker's room, on the side of the text.
    return { points: corners(x0 - (room === 'worker' ? 1.7 : 0.1), x1 + 0.1, floor - 0.2, ceiling + 0.2, FACE, FACE), yaw: room === 'gate' || room === 'worker' ? 0.16 : -0.15, pitch: 0.13, fov: 0.5, area: area(left, 0.13, 0.985, 0.93) };
  }
  const half = 3.75;
  const lean = room === 'queue' ? -2.6 : room === 'gate' ? 0.9 : 0;
  const x = clamp(LINE.at(REST[room]).point[0] + lean, x0 + half, x1 - half);
  return { points: corners(x - half, x + half, floor - 0.1, ceiling + 0.1, FACE, FACE), yaw: 0.08, pitch: 0.12, fov: 0.5, area: area(-0.01, 0.09, 1.01, 0.56) };
}

/** From 0 on a phone to 1 on a tablet, where the same words take a smaller part of the screen. */
const tablet = (aspect: number): number => smoothstep(0.65, 0.78, aspect);

/**
 * The first screen of a tall window. The town is a little wider than the screen, so that the houses stay readable, and the bridge
 * with the bus stays above the second half of the sentence. On a phone the picture moves to the left: the school must be seen.
 */
function tallStreetArea(aspect: number): Area {
  const middle = mix(0.4, 0.5, smoothstep(0.5, 0.8, aspect));
  return area(middle - 0.72, mix(0.31, 0.22, tablet(aspect)), middle + 0.72, 0.69);
}

/** The whole section in a tall window: under the heading of the controls and above the buttons. */
function tallSectionArea(aspect: number): Area {
  return area(0.01, mix(0.215, 0.15, tablet(aspect)), 0.99, mix(0.7, 0.6, tablet(aspect)));
}

/** `aspect` belongs to the canvas. It is a little wider than the window, which is what decides where the text goes. */
export function shotsFor(aspect: number, mode: 'section' | 'town', wide: boolean): readonly Shot[] {
  // The map of the lab is square or close to it, whatever the window.
  if (mode === 'town') return [{ points: TOWN, yaw: 0.3, pitch: 0.86, fov: 0.36, area: area(0.01, 0.06, 0.99, 0.96) }];
  const whole = corners(-HALF, HALF, ROOMS.ledger.floor - 0.9, 0, FACE, FACE);
  const street: Shot = wide
    ? { points: TOWN, yaw: 0.31, pitch: 0.55, fov: 0.36, area: area(mix(0.42, 0.335, smoothstep(1.1, 1.8, aspect)), 0.07, 0.992, 0.8) }
    : { points: TOWN, yaw: 0.34, pitch: 0.7, fov: 0.36, area: tallStreetArea(aspect) };
  const section: Shot = wide
    ? { points: [...whole, [0, 2.6, -11]], yaw: 0, pitch: 0.24, fov: 0.42, area: area(0.015, 0.1, 0.645, 0.985) }
    : { points: [...whole, [0, 2.6, -11]], yaw: 0, pitch: 0.22, fov: 0.42, area: tallSectionArea(aspect) };
  return [street, ...ROOM_NAMES.map((room) => roomShot(room, wide, aspect)), section];
}

/** Finds the distance and the lens shift that put the points of a shot inside its area. */
export function solve(shot: Shot, aspect: number): Pose {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const p of shot.points) for (let k = 0; k < 3; k++) { low[k] = Math.min(low[k] as number, p[k] as number); high[k] = Math.max(high[k] as number, p[k] as number); }
  const target = [0, 1, 2].map((k) => ((low[k] as number) + (high[k] as number)) / 2) as unknown as V3;
  const wantW = (shot.area.right - shot.area.left) * 2;
  const wantH = (shot.area.bottom - shot.area.top) * 2;
  const bounds = (distance: number): [number, number, number, number] => {
    const view = matrixOf({ target, yaw: shot.yaw, pitch: shot.pitch, distance, fov: shot.fov, shiftX: 0, shiftY: 0 }, aspect).view;
    let [l, r, b, t] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of shot.points) { const [x, y] = project(view, p); l = Math.min(l, x); r = Math.max(r, x); b = Math.min(b, y); t = Math.max(t, y); }
    return [l, r, b, t];
  };
  let [near, far] = [15, 400];
  for (let i = 0; i < 26; i++) {
    const middle = (near + far) / 2;
    const [l, r, b, t] = bounds(middle);
    if (r - l > wantW || t - b > wantH) near = middle; else far = middle;
  }
  const [l, r, b, t] = bounds(far);
  return {
    target, yaw: shot.yaw, pitch: shot.pitch, distance: far, fov: shot.fov,
    shiftX: shot.area.left + shot.area.right - 1 - (l + r) / 2,
    shiftY: 1 - (shot.area.top + shot.area.bottom) - (b + t) / 2,
  };
}

export function matrixOf(pose: Pose, aspect: number): { readonly view: Mat4; readonly eye: V3 } {
  const { target: t, yaw, pitch, distance: d } = pose;
  const eye: V3 = [t[0] + Math.sin(yaw) * Math.cos(pitch) * d, t[1] + Math.sin(pitch) * d, t[2] + Math.cos(yaw) * Math.cos(pitch) * d];
  return { view: multiply(perspective(pose.fov, aspect, Math.max(1, d - 42), d + 70, pose.shiftX, pose.shiftY), lookAt(eye, t)), eye };
}

/** Between two levels everything moves together; on the way down from the street the camera first straightens, then dives. */
export function between(a: Pose, b: Pose, t: number): Pose {
  const e = smoothstep(0, 1, t);
  return {
    target: [mix(a.target[0], b.target[0], e), mix(a.target[1], b.target[1], e), mix(a.target[2], b.target[2], e)],
    yaw: mix(a.yaw, b.yaw, e), pitch: mix(a.pitch, b.pitch, e), fov: mix(a.fov, b.fov, e),
    distance: Math.exp(mix(Math.log(a.distance), Math.log(b.distance), e)),
    shiftX: mix(a.shiftX, b.shiftX, e), shiftY: mix(a.shiftY, b.shiftY, e),
  };
}

