/** Vectors, matrices and curves: only what the world needs. Matrices are column-major, as WebGL reads them. */

export type V3 = readonly [x: number, y: number, z: number];
export type Mat4 = Float32Array;

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a: V3): V3 => scale(a, 1 / (length(a) || 1));
export const lerp3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp = (x: number, low = 0, high = 1): number => Math.min(high, Math.max(low, x));
export const smoothstep = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Small seeded generator (mulberry32): the same town for everybody. */
export function randomFrom(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const identity = (): Mat4 => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += (a[k * 4 + r] as number) * (b[c * 4 + k] as number);
      out[c * 4 + r] = sum;
    }
  }
  return out;
}

/** Perspective whose picture is moved by (shiftX, shiftY) in clip units, like the shift lens of an architecture photograph. */
export function perspective(fov: number, aspect: number, near: number, far: number, shiftX = 0, shiftY = 0): Mat4 {
  const t = 1 / Math.tan(fov / 2);
  return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, -shiftX, -shiftY, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
}

export function orthographic(left: number, right: number, bottom: number, top: number, near: number, far: number): Mat4 {
  return new Float32Array([
    2 / (right - left), 0, 0, 0, 0, 2 / (top - bottom), 0, 0, 0, 0, -2 / (far - near), 0,
    -(right + left) / (right - left), -(top + bottom) / (top - bottom), -(far + near) / (far - near), 1,
  ]);
}

export function lookAt(eye: V3, target: V3, up: V3 = [0, 1, 0]): Mat4 {
  const z = normalize(sub(eye, target));
  const x = normalize(cross(up, z));
  const y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
}

/** Clip-space point; the fourth number is the distance along the view. */
export function project(m: Mat4, p: V3): [x: number, y: number, z: number, w: number] {
  const at = (row: number): number => (m[row] as number) * p[0] + (m[4 + row] as number) * p[1] + (m[8 + row] as number) * p[2] + (m[12 + row] as number);
  const w = at(3);
  return [at(0) / w, at(1) / w, at(2) / w, w];
}

/** Placement from a point, a forward direction (+x of the model) and an up direction (+y). */
export function place(at: V3, forward: V3, up: V3 = [0, 1, 0], size = 1): Mat4 {
  const x = normalize(forward);
  const z = normalize(cross(x, up));
  const y = cross(z, x);
  return new Float32Array([x[0] * size, x[1] * size, x[2] * size, 0, y[0] * size, y[1] * size, y[2] * size, 0, z[0] * size, z[1] * size, z[2] * size, 0, at[0], at[1], at[2], 1]);
}

/* ---------- curves ---------- */

/** A line sampled at a constant step, so a distance along it is a position. */
export interface Track {
  readonly points: readonly V3[];
  readonly tangents: readonly V3[];
  readonly step: number;
  readonly length: number;
  at(distance: number): { readonly point: V3; readonly tangent: V3 };
}

/** Straight stretches joined by rounded corners. Each corner says how far before and after it the bend starts. */
export function roundedTrack(corners: readonly (readonly [point: V3, bend: number])[], step: number): Track {
  const raw: V3[] = [];
  corners.forEach(([corner, bend], i) => {
    const before = corners[i - 1]?.[0];
    const after = corners[i + 1]?.[0];
    if (!before || !after) { raw.push(corner); return; }
    const back = length(sub(before, corner));
    const ahead = length(sub(after, corner));
    const a = lerp3(corner, before, Math.min(bend, back / 2) / back);
    const b = lerp3(corner, after, Math.min(bend, ahead / 2) / ahead);
    for (let k = 0; k <= 14; k++) raw.push(lerp3(lerp3(a, corner, k / 14), lerp3(corner, b, k / 14), k / 14));
  });
  return resample(raw, step);
}

export function resample(raw: readonly V3[], wanted: number): Track {
  let total = 0;
  for (let i = 1; i < raw.length; i++) total += length(sub(raw[i] as V3, raw[i - 1] as V3));
  const count = Math.max(2, Math.round(total / wanted));
  const step = total / count;
  const points: V3[] = [raw[0] as V3];
  let walked = 0;
  for (let i = 1; i < raw.length; i++) {
    const a = raw[i - 1] as V3;
    const b = raw[i] as V3;
    const d = length(sub(b, a));
    while (points.length <= count && points.length * step <= walked + d + 1e-9) points.push(lerp3(a, b, d === 0 ? 0 : (points.length * step - walked) / d));
    walked += d;
  }
  if (points.length <= count) points.push(raw[raw.length - 1] as V3);
  const tangents = points.map((_, i) => normalize(sub(points[Math.min(points.length - 1, i + 1)] as V3, points[Math.max(0, i - 1)] as V3)));
  return {
    points, tangents, step, length: total,
    at(distance) {
      const f = clamp(distance / step, 0, points.length - 1);
      const i = Math.min(points.length - 2, Math.floor(f));
      const t = f - i;
      return { point: lerp3(points[i] as V3, points[i + 1] as V3, t), tangent: normalize(lerp3(tangents[i] as V3, tangents[i + 1] as V3, t)) };
    },
  };
}

/** Distance along the track of its point nearest to `p`, looking only after `from`. */
export function nearestOn(track: Track, p: V3, from = 0): number {
  let best = from;
  let near = Infinity;
  for (let i = Math.ceil(from / track.step); i < track.points.length; i++) {
    const d = length(sub(track.points[i] as V3, p));
    if (d < near) { near = d; best = i * track.step; }
  }
  return best;
}
