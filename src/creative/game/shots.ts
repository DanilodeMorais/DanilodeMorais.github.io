/** Where the camera and the rider are at each moment of the game. Reads the ride, never changes it. */
import { ease } from '../geometry/numbers.ts';
import { normalize, type Vec3 } from '../geometry/vec.ts';
import type { RiderPose } from '../render/renderer.ts';
import { cheerFrame, crouchFrame, FLIP_FRAME, flightFrame, floatAt, HALF_WHEELBASE, pedalFrame, standBetween } from '../rider.ts';
import { groundAt } from './course.ts';
import type { Ride } from './ride.ts';

export const FOV = (36 * Math.PI) / 180;
export const SUN: Vec3 = normalize([0.42, 0.17, -0.9]);
export const SUN_RADIUS = 0.021;

const CRASH_SECONDS = 1.05;

export function riderPose(ride: Ride, time: number): RiderPose {
  const shadow = ride.grounded ? 1 : 0;
  if (ride.crash > 0) return { ...tumble(ride), frame: flightFrame(1), visible: true, shadow };
  if (!ride.grounded) {
    const frame = ride.spin > 2 ? FLIP_FRAME : ride.airTime < 0.25 ? crouchFrame(0) : ride.velocityY < 0 && ride.airTime > 1.1 ? flightFrame(1) : flightFrame(0);
    return { ...floatAt(ride.position, ride.angle), frame, visible: true, shadow };
  }
  const stretch = ride.course.stretches[ride.stretch]!;
  const stance = standBetween(stretch.at(ride.distance - HALF_WHEELBASE), stretch.at(ride.distance + HALF_WHEELBASE));
  const coasting = stance.normal[1] < 0.6 || stance.tangent[1] < -0.3;
  const frame = ride.finished && ride.speed < 5 ? cheerFrame(time)
    : ride.held ? crouchFrame(ride.charge)
    : coasting ? crouchFrame(1 / 3)
    : pedalFrame(ride.distance, 4.2);
  return { ...stance, frame, visible: true, shadow };
}

/** A fall: one turn forward with a small hop, whatever the bike was doing. */
function tumble(ride: Ride): ReturnType<typeof floatAt> {
  const turned = Math.min(Math.PI * 2, (CRASH_SECONDS - ride.crash) * 7.5);
  const [x, y, z] = ride.position;
  return floatAt([x, y + 0.42 * Math.sin(turned / 2), z], ride.angle - turned);
}

/** Follows the ride from the side. On a tall screen it turns to look further ahead along the track. */
export class ChaseCamera {
  private followY: number | null = null;
  private distance = 0;
  private shake = 0;
  /** 1 leaves room for the text of the menu, 0 puts the bike in the middle. */
  private aside = 1;

  reset(): void {
    this.followY = null;
  }

  jolt(strength: number): void {
    this.shake = Math.max(this.shake, strength);
  }

  view(ride: Ride, { aspect, menu, time, dt }: { aspect: number; menu: boolean; time: number; dt: number }): { eye: Vec3; target: Vec3; tall: boolean } {
    const tall = aspect < 0.95;
    const speed = ride.currentSpeed;
    const [x, y] = ride.position;
    const ground = groundAt(ride.course, x + speed * 0.25)?.height ?? ride.course.floorAt(x + speed * 0.25) + 0.5;

    // Looks at a point between the bike and the ground it will land on, so both stay in the picture.
    const targetX = x + (tall ? 0.55 + speed * 0.02 : 1.7 * Math.min(1, aspect / 1.6) + speed * 0.05);
    const targetY = (Math.max(ground, y - 2.6) + y) / 2 + (tall ? -0.2 : 0.35);
    const targetDistance = tall ? 9.4 + speed * 0.24 : 6 + speed * 0.2;
    if (this.followY === null) {
      this.followY = targetY;
      this.distance = targetDistance;
    } else {
      this.followY += (targetY - this.followY) * ease(7, dt);
      this.distance += (targetDistance - this.distance) * ease(2, dt);
    }
    this.aside += ((menu ? 1 : 0) - this.aside) * ease(3, dt);
    this.shake *= Math.exp(-dt * 6);

    const jolt = this.shake * 0.14;
    const target: Vec3 = [
      targetX - this.aside * (tall ? 0.2 : 3.4) + Math.sin(time * 61) * jolt,
      this.followY - this.aside * (tall ? 1.5 : 0.2) + Math.sin(time * 53) * jolt,
      0,
    ];
    const turn = tall ? -0.62 : -0.3;
    const eye: Vec3 = [
      target[0] + Math.sin(turn) * this.distance,
      target[1] + (tall ? 1.9 : 1) + this.distance * 0.03,
      Math.cos(turn) * this.distance,
    ];
    return { eye, target, tall };
  }
}
