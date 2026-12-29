/** The drawings on the rider's sheet, by what he is doing, and how he stands on a track. */
import type { TrackPoint } from './geometry/track.ts';
import { addScaled, cross, lerp3, normalize, sub, type Vec3 } from './geometry/vec.ts';

const PEDAL_FRAMES = 12;

/** Pedalling follows the distance covered, not the clock: wheels and legs agree at any speed. */
export const pedalFrame = (distance: number, perUnit: number): number => ((Math.floor(distance * perUnit) % PEDAL_FRAMES) + PEDAL_FRAMES) % PEDAL_FRAMES;
/** From standing on the pedals (0) to fully crouched (1). */
export const crouchFrame = (amount: number): number => 12 + Math.round(3 * amount);
/** From leaving the ramp (0) to stretched out behind the bike (3). */
export const flightFrame = (stage: number): number => 16 + Math.min(3, Math.floor(stage));
export const FLIP_FRAME = 26;
export const cheerFrame = (time: number): number => 28 + (Math.floor(time * 5) % 4);

/** Half the distance between the wheels, in units of track. */
export const HALF_WHEELBASE = 0.18;

export interface Stance {
  readonly position: Vec3;
  readonly tangent: Vec3;
  readonly normal: Vec3;
}

/** Both wheels touch the curve; the bike is the straight line between them. */
export function standBetween(rear: TrackPoint, front: TrackPoint): Stance {
  const tangent = normalize(sub(front.position, rear.position));
  const normal = normalize(cross(normalize(lerp3(rear.side, front.side, 0.5)), tangent));
  return { position: addScaled(lerp3(rear.position, front.position, 0.5), normal, 0.012), tangent, normal };
}

/** Free in the air, or falling: only an angle on the plane of the screen. */
export function floatAt(position: Vec3, angle: number): Stance {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { position, tangent: [c, s, 0], normal: [-s, c, 0] };
}
