/**
 * A track is one curve sampled at equal steps.
 * The boards, the rails, the trestles, the camera and the physics all ask this same curve where they are.
 */
import { cross, dot, length, lerp3, normalize, sub, type Vec3 } from './vec.ts';

/** A place on the track: position, direction of travel, sideways and "up" from the boards. */
export interface TrackPoint {
  readonly position: Vec3;
  readonly tangent: Vec3;
  readonly side: Vec3;
  readonly normal: Vec3;
}

export interface Track {
  readonly points: readonly TrackPoint[];
  /** Distance between two neighbouring points. */
  readonly step: number;
  readonly length: number;
  /** The place at a distance from the start, between two points when needed. */
  at(distance: number): TrackPoint;
}

/** Points per stretch between two control points. */
const CURVE_DETAIL = 40;

/** Centripetal Catmull-Rom. Unlike the uniform kind, it makes no loops of its own at the narrow tips of the letters. */
function catmullRom(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, u: number): Vec3 {
  const knot = (a: Vec3, b: Vec3): number => Math.max(1e-4, Math.sqrt(length(sub(a, b))));
  const t1 = knot(p0, p1);
  const t2 = t1 + knot(p1, p2);
  const t3 = t2 + knot(p2, p3);
  const t = t1 + (t2 - t1) * u;
  const between = (a: Vec3, b: Vec3, ta: number, tb: number): Vec3 => lerp3(a, b, (t - ta) / (tb - ta));
  const a1 = between(p0, p1, 0, t1);
  const a2 = between(p1, p2, t1, t2);
  const a3 = between(p2, p3, t2, t3);
  return between(between(a1, a2, 0, t2), between(a2, a3, t1, t3), t1, t2);
}

/** A fine line that passes through every control point. */
export function smoothCurve(controls: readonly Vec3[]): Vec3[] {
  const distinct = controls.filter((p, i) => i === 0 || length(sub(p, controls[i - 1]!)) > 0.02);
  const last = distinct.length - 1;
  const line: Vec3[] = [];
  for (let i = 0; i < last; i++) {
    const before = distinct[Math.max(0, i - 1)]!;
    const after = distinct[Math.min(last, i + 2)]!;
    for (let k = 0; k < CURVE_DETAIL; k++) line.push(catmullRom(before, distinct[i]!, distinct[i + 1]!, after, k / CURVE_DETAIL));
  }
  line.push(distinct[last]!);
  return line;
}

/** Points at equal distances along a line, whatever the spacing of the original points. */
function resample(line: readonly Vec3[], step: number): Vec3[] {
  const out: Vec3[] = [line[0]!];
  let missing = step;
  for (let i = 1; i < line.length; i++) {
    let from = line[i - 1]!;
    const to = line[i]!;
    let left = length(sub(to, from));
    while (left >= missing) {
      from = lerp3(from, to, missing / left);
      out.push(from);
      left = length(sub(to, from));
      missing = step;
    }
    missing -= left;
  }
  return out;
}

/** The part of `v` that is square to the unit vector `axis`. */
const perpendicular = (v: Vec3, axis: Vec3): Vec3 => {
  const along = dot(v, axis);
  return normalize([v[0] - axis[0] * along, v[1] - axis[1] * along, v[2] - axis[2] * along]);
};

/** Turns a fine line into a track with a direction, a width and an "up" at every point. */
export function buildTrack(line: readonly Vec3[], step: number): Track {
  const positions = resample(line, step);
  const count = positions.length;
  const points: TrackPoint[] = [];

  // The side starts facing the viewer and follows the curve without twisting. Where the track runs
  // across the screen it is eased back towards the viewer, so the boards never end up edge-on.
  let side: Vec3 = [0, 0, 1];
  for (let i = 0; i < count; i++) {
    const tangent = normalize(sub(positions[Math.min(count - 1, i + 2)]!, positions[Math.max(0, i - 2)]!));
    side = perpendicular(side, tangent);
    if (Math.abs(tangent[2]) < 0.35) {
      const facing: Vec3 = [0, 0, Math.sign(side[2]) || 1];
      side = normalize(lerp3(side, perpendicular(facing, tangent), 0.12));
    }
    points.push({ position: positions[i]!, tangent, side, normal: cross(side, tangent) });
  }

  return {
    points,
    step,
    length: (count - 1) * step,
    at(distance) {
      const f = Math.min(count - 1.001, Math.max(0, distance / step));
      const i = Math.trunc(f);
      const u = f - i;
      const a = points[i]!;
      const b = points[i + 1]!;
      return {
        position: lerp3(a.position, b.position, u),
        tangent: normalize(lerp3(a.tangent, b.tangent, u)),
        side: normalize(lerp3(a.side, b.side, u)),
        normal: normalize(lerp3(a.normal, b.normal, u)),
      };
    },
  };
}
