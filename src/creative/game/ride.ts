/**
 * The rules of the game: physics, tricks and score, with no screen, no clock and no input device.
 * `step` always advances exactly 1/120 s, so the same presses give the same ride on any machine.
 */
import { clamp, ease, wrapAngle } from '../geometry/numbers.ts';
import { addScaled, type Vec3 } from '../geometry/vec.ts';
import { groundAt, type Course, type Ground } from './course.ts';

export const RIDE_SECONDS = 45;
export const PHYSICS_STEP = 1 / 120;
/** Metres in one unit of track, judged by the height of the rider. */
export const METRES_PER_UNIT = 3.15;

export const GRAVITY = 6.4;
const TOP_SPEED = 15;
const CRASH_SECONDS = 1.05;
const CRASH_COST = 120;
const MAX_COMBO = 5;

export type RideEvent =
  | { readonly type: 'jump' }
  | { readonly type: 'touchdown'; readonly impact: number }
  | { readonly type: 'clean-landing'; readonly gained: number }
  | { readonly type: 'flip'; readonly gained: number; readonly flips: number }
  | { readonly type: 'ring'; readonly gained: number }
  | { readonly type: 'crash'; readonly cause: 'gap' | 'landing'; readonly lost: number }
  | { readonly type: 'finish' };

export class Ride {
  readonly course: Course;

  position: Vec3 = [0, 0, 0];
  /** Angle of the bike, in radians. */
  angle = 0;
  grounded = true;
  held = false;

  /** On the track: which stretch, how far along it, and how fast. */
  stretch = 0;
  distance = 1.5;
  speed = 5;
  /** Grows while the button is held and gives the jump its strength. */
  charge = 0;

  /** In the air: velocity, turning speed, angle turned so far and time since take-off. */
  velocityX = 0;
  velocityY = 0;
  spin = 0;
  turned = 0;
  airTime = 0;

  /** Seconds left of the current fall; 0 when riding. */
  crash = 0;
  timeLeft = RIDE_SECONDS;
  finished = false;

  score = 0;
  metres = 0;
  combo = 1;
  flips = 0;
  topSpeed = 0;
  readonly ringsTaken = new Set<number>();

  private jumped = false;
  private readonly notify: (event: RideEvent) => void;

  constructor(course: Course, notify: (event: RideEvent) => void = () => {}) {
    this.course = course;
    this.notify = notify;
  }

  get currentSpeed(): number {
    return this.grounded ? this.speed : Math.hypot(this.velocityX, this.velocityY);
  }

  step(pressed: boolean): void {
    const released = this.held && !pressed;
    this.held = pressed;
    const pushing = this.advanceClock() && pressed;
    if (this.crash > 0) this.crash = Math.max(0, this.crash - PHYSICS_STEP);
    if (this.grounded) this.roll(pushing, released);
    else this.fly(pushing);
    this.takeRings();
    this.measure();
  }

  /** Returns false once the time is up: from then on the bike only brakes. */
  private advanceClock(): boolean {
    if (this.finished) {
      this.speed = Math.max(0, this.speed - 6 * PHYSICS_STEP);
      return false;
    }
    this.timeLeft -= PHYSICS_STEP;
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.finished = true;
      this.notify({ type: 'finish' });
    }
    return true;
  }

  private roll(pushing: boolean, released: boolean): void {
    const dt = PHYSICS_STEP;
    const stretch = this.course.stretches[this.stretch]!;
    const here = stretch.at(this.distance);
    const [forward, up] = here.tangent;
    const index = this.distance / stretch.step;
    const inLoop = stretch.loops.some(([from, to]) => index >= from - 6 && index <= to + 2);

    // Holding makes the rider heavier: faster downhill, slower uphill. That is the whole game.
    const weight = pushing && !this.crash ? 1.85 : 1;
    if (pushing) this.charge = Math.min(1, this.charge + dt * 2.4);
    const drag = pushing ? 0.0125 : 0.018;
    let acceleration = -GRAVITY * up * (inLoop ? 0.55 : weight) - drag * this.speed * this.speed - 0.15;
    if (!this.finished && !this.crash && this.speed < 3.8) acceleration += 3.4; // pedals when slow, so nobody gets stuck
    this.speed = clamp(this.speed + acceleration * dt, this.finished ? 0 : 1.6, TOP_SPEED);
    if (inLoop && !this.finished) this.speed = Math.max(5.2, this.speed);

    const ahead = stretch.at(Math.min(stretch.length, this.distance + 0.12)).tangent;
    const bend = wrapAngle(Math.atan2(ahead[1], ahead[0]) - Math.atan2(up, forward)) / 0.12;
    if (!this.crash && !inLoop && released) {
      const strength = 1.5 + 2.9 * this.charge;
      this.takeOff(forward * this.speed + here.normal[0] * strength * 0.55, up * this.speed + here.normal[1] * strength);
      this.jumped = true;
      this.notify({ type: 'jump' });
    } else if (!inLoop && -bend * this.speed * this.speed > GRAVITY * here.normal[1] * weight * 1.12) {
      this.takeOff(forward * this.speed, up * this.speed); // the crest falls away faster than gravity can follow
    }

    if (!pushing) this.charge = 0;
    this.distance += this.speed * dt;
    this.position = this.grounded ? stretch.at(this.distance).position : addScaled(here.position, [0, 1, 0], 0.01);
    this.angle = Math.atan2(up, forward);

    if (this.grounded && this.distance >= stretch.length) {
      if (this.stretch < this.course.stretches.length - 1) this.takeOff(forward * this.speed, up * this.speed);
      else {
        this.distance = stretch.length;
        this.speed = 0;
      }
    }
  }

  private takeOff(velocityX: number, velocityY: number): void {
    this.grounded = false;
    this.velocityX = velocityX;
    this.velocityY = velocityY;
    this.turned = 0;
    this.spin = 0;
    this.airTime = 0;
    this.jumped = false;
  }

  private fly(pushing: boolean): void {
    const dt = PHYSICS_STEP;
    this.airTime += dt;
    this.velocityY -= GRAVITY * dt;
    const x = this.position[0] + this.velocityX * dt;
    const y = this.position[1] + this.velocityY * dt;

    if (pushing && !this.crash && !this.finished) this.spin = Math.min(8.4, this.spin + 34 * dt);
    else {
      this.spin *= Math.exp(-dt * 9);
      this.levelOut(x, y);
    }
    this.angle += this.spin * dt;
    this.turned += this.spin * dt;
    this.position = [x, y, this.position[2] * Math.exp(-dt * 3)];

    const ground = groundAt(this.course, x);
    if (ground && y <= ground.height) {
      if (ground.height - y > 0.9) this.hitEdge(ground, x, y);
      else this.land(ground);
    } else if (!ground && y < this.course.floorAt(x) - 1.5) {
      this.fallIntoGap(x);
    }
  }

  /** With the button free, the bike turns by itself to match the ground it is about to touch. */
  private levelOut(x: number, y: number): void {
    const below = groundAt(this.course, x + this.velocityX * 0.12);
    const goal = below && y - below.height < 2.2
      ? Math.atan2(below.tangent[1], below.tangent[0])
      : clamp(Math.atan2(this.velocityY, this.velocityX), -0.62, 0.7);
    this.angle += wrapAngle(goal - this.angle) * ease(4.2, PHYSICS_STEP);
  }

  private land(ground: Ground): void {
    const [tx, ty] = ground.tangent;
    const tilt = Math.abs(wrapAngle(this.angle - Math.atan2(ty, tx)));
    const flips = Math.floor((this.turned + 1.3) / (Math.PI * 2));
    const impact = Math.max(0, this.velocityX * ty - this.velocityY * tx);

    this.grounded = true;
    this.stretch = ground.stretch;
    this.distance = ground.index * this.course.stretches[ground.stretch]!.step;
    this.speed = Math.max(1.6, this.velocityX * tx + this.velocityY * ty);
    this.charge = 0;

    if (this.crash || this.finished) return; // still rolling from a fall, or the time is over
    if (tilt > 0.95) {
      this.fall('landing');
      return;
    }
    if (flips > 0) {
      this.flips += flips;
      this.notify({ type: 'flip', gained: this.earn(75 * flips * (flips + 1)), flips });
      this.combo = Math.min(MAX_COMBO, this.combo + flips);
    }
    if (tilt >= 0.4) {
      this.speed *= 0.86;
      if (flips === 0) this.combo = 1;
    } else if (this.airTime > 0.45) {
      this.speed = Math.min(TOP_SPEED, this.speed * 1.03 + (flips ? 1.1 : 0.35));
      if (!flips && this.jumped) this.notify({ type: 'clean-landing', gained: this.earn(20) });
    }
    this.notify({ type: 'touchdown', impact });
  }

  /** Reached the next stretch too low and hit its edge. */
  private hitEdge(ground: Ground, x: number, y: number): void {
    this.position = [x, y, 0];
    this.fall('gap');
    this.restartOn(ground.stretch, 2);
  }

  private fallIntoGap(x: number): void {
    const next = this.course.stretches.findIndex((stretch) => stretch.startX > x - 0.5);
    if (next < 0) return;
    this.restartOn(next, 3);
    this.position = this.course.stretches[next]!.at(1).position;
    this.fall('gap');
    this.speed = 3;
  }

  private restartOn(stretch: number, speed: number): void {
    this.grounded = true;
    this.stretch = stretch;
    this.distance = 1;
    this.velocityX = 0;
    this.speed = speed;
  }

  private fall(cause: 'gap' | 'landing'): void {
    const lost = Math.min(this.score, CRASH_COST);
    this.score -= lost;
    this.crash = CRASH_SECONDS;
    this.combo = 1;
    this.speed = 2.6;
    this.notify({ type: 'crash', cause, lost: Math.round(lost) });
  }

  private earn(points: number): number {
    const gained = Math.round(points * this.combo);
    this.score += gained;
    return gained;
  }

  private takeRings(): void {
    for (const [i, [x, y]] of this.course.rings.entries()) {
      if (this.ringsTaken.has(i)) continue;
      if (Math.abs(this.position[0] - x) >= 0.35 || Math.abs(this.position[1] + 0.35 - y) >= 0.95) continue;
      this.ringsTaken.add(i);
      this.notify({ type: 'ring', gained: this.earn(60) });
    }
  }

  private measure(): void {
    this.topSpeed = Math.max(this.topSpeed, this.currentSpeed);
    const metres = Math.max(0, Math.floor(this.position[0] * METRES_PER_UNIT));
    if (this.finished || metres <= this.metres) return;
    this.score += metres - this.metres; // one point per metre
    this.metres = metres;
  }
}
