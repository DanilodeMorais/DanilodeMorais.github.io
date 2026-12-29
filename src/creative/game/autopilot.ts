/**
 * Presses the button like a good player. It rides the demo while nobody plays, tells beginners
 * when to hold and when to let go, and checks in the tests that the course can be ridden well.
 */
import { groundAt, type Course } from './course.ts';
import { GRAVITY, type Ride } from './ride.ts';

export type Pilot = (ride: Ride) => boolean;

/** Worth flipping only when the flight lasts longer than this. */
const FLIP_SECONDS = 1.02;

function flightSeconds(course: Course, ride: Ride): number {
  const TICK = 1 / 30;
  let [x, y] = ride.position;
  let velocityY = ride.velocityY;
  let ticks = 0;
  for (; ticks < 90; ticks++) {
    x += ride.velocityX * TICK;
    velocityY -= GRAVITY * TICK;
    y += velocityY * TICK;
    const ground = groundAt(course, x);
    if (ground && y < ground.height) break;
  }
  return ticks * TICK;
}

export function createAutopilot(course: Course, style: 'jumps' | 'flips'): Pilot {
  let flipping = false;
  return (ride) => {
    if (ride.grounded) {
      flipping = false;
      const stretch = course.stretches[ride.stretch]!;
      const slope = stretch.at(ride.distance + ride.speed * 0.06).tangent[1];
      const left = stretch.length - ride.distance;
      const gapAhead = left < 0.35 + ride.speed * 0.02 && ride.stretch < course.stretches.length - 1;
      if (gapAhead) return false;
      return slope < 0.13 && !(!ride.held && slope > -0.02);
    }
    if (style === 'jumps') return false;
    if (!flipping && ride.airTime < 0.12) flipping = flightSeconds(course, ride) > FLIP_SECONDS;
    return flipping && ride.turned < Math.PI * 2 - 0.75;
  };
}
