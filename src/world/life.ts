/** Everything that moves by itself: the bus on its trip and the machines underground. No drawing, only numbers. */
import type { JunctionId, Route } from '../contracts.ts';
import { DEPOT, HOUSES, RIVER_Z } from '../sim/routing.ts';
import type { Scene } from './capsules.ts';
import { stopsAlong } from './line.ts';
import { identity, mix, nearestOn, normalize, place, sub, type Mat4, type Track, type V3 } from './math.ts';
import { ARM, DRUMS, FLYWHEEL, GEARS, NEEDLE, PLATEN, READER, SHOULDER, SIGNAL_PIVOT, TURNSTILE_HUB, type PartName } from './rooms.ts';

const BUS_SPEED = 2.6;
const PAUSE_AT_STOP = 1.1;
const PAUSE_AT_SCHOOL = 2.4;

/** Where the trip crosses the river: no roof hides the bus there, and every framing of the town shows it. */
function onBridge({ points, length }: Track): number {
  const bridge = points.findIndex((p) => Math.abs(p[2] - RIVER_Z) < 0.4);
  return length * (bridge < 0 ? 0.3 : bridge / (points.length - 1));
}

export class Bus {
  readonly boarded = new Set<JunctionId>();
  size = 1;
  private track: Track | null = null;
  private stops: [JunctionId, number][] = [];
  private along = 0;
  private wait = 0;
  private bounce = 0;

  /** Goes on from the nearest point of the new route, as a driver would. */
  follow(route: Route, track: Track): void {
    const here = this.track ? this.track.at(this.along).point : null;
    this.track = track;
    this.stops = [...stopsAlong(route, track)];
    this.along = here ? nearestOn(track, here) : onBridge(track);
    this.boarded.clear();
    for (const id of HOUSES) if (!route.order.includes(id)) this.boarded.add(id);
    for (const [id, at] of this.stops) if (at < this.along) this.boarded.add(id);
  }

  step(dt: number, time: number): void {
    const { track } = this;
    if (!track) return;
    if (this.wait > 0) { this.wait -= dt; this.bounce = 0; return; }
    const before = this.along;
    const next = this.stops.find(([, at]) => at > before + 0.01);
    // Brakes before a stop and leaves it gently.
    const last = this.stops.reduce((best, [, at]) => (at <= before + 0.01 ? Math.max(best, at) : best), 0);
    const room = Math.min(next ? next[1] - before : 9, before - last + 0.05);
    this.along += dt * BUS_SPEED * Math.min(1, 0.22 + room * 0.9);
    this.bounce = Math.abs(Math.sin(time * 11)) * 0.01;
    if (next && this.along >= next[1]) {
      this.along = next[1] + 0.011;
      this.wait = next[0] === this.stops[this.stops.length - 1]?.[0] ? PAUSE_AT_SCHOOL : PAUSE_AT_STOP;
      this.boarded.add(next[0]);
    } else if (this.along >= track.length - 0.02) {
      this.along = 0;
      for (const [id] of this.stops) if (id !== DEPOT) this.boarded.delete(id);
    }
    this.size = Math.min(1, this.along / 0.5, Math.max(0, (track.length - this.along) / 0.02 + 0.6));
  }

  /** The designed still, and the place where the trip is first seen. */
  park(): void {
    if (!this.track) return;
    this.along = onBridge(this.track);
    this.size = 1;
    this.bounce = 0;
    this.wait = 0;
    for (const [id, at] of this.stops) if (at < this.along) this.boarded.add(id); else if (id !== DEPOT) this.boarded.delete(id);
  }

  pose(): { model: Mat4; at: V3; way: readonly [number, number]; size: number } {
    if (!this.track) return { model: identity(), at: [0, 0, 0], way: [1, 0], size: 0 };
    const { point } = this.track.at(this.along);
    const ahead = this.track.at(this.along + 0.32).point;
    const behind = this.track.at(this.along - 0.32).point;
    const d = normalize(sub(ahead, behind));
    const at: V3 = [point[0], 0.095 + this.bounce, point[2]];
    return { model: place(at, d, [0, 1, 0], this.size), at, way: [d[0], d[2]], size: this.size };
  }
}

const turnZ = (at: V3, angle: number): Mat4 => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, at[0], at[1], at[2], 1]);
};
const turnX = (at: V3, angle: number): Mat4 => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, at[0], at[1], at[2], 1]);
};
const toward = (from: number, to: number, rate: number, dt: number): number => from + (to - from) * (1 - Math.exp(-dt * rate));

export class Machines {
  workerRunning = true;
  ledgerRunning = true;
  stored = 0;
  /** Light of the four rooms, before the camera has its say. */
  readonly lamps: [number, number, number, number] = [1, 1, 1, 1];
  private turns = 0;
  private turned = 0;
  private shaft = 0;
  private digits = 0.4;
  private reader = 0;
  private hand = 0;
  private needle = -0.6;
  private signal = -0.7;
  private platen = 0;
  private wheel = 0;

  /** One quarter turn of the turnstile per capsule let through. */
  letThrough(count: number): void { this.turns += count; }

  step(dt: number, time: number, scene: Scene): void {
    const [worker, ledger] = [this.workerRunning ? 1 : 0, this.ledgerRunning ? 1 : 0];
    // A lamp goes out at once and comes back with a hesitation.
    const strike = (on: number, now: number): number => toward(now, on * (on && now < 0.75 && Math.sin(time * 41) > 0.2 ? 0.25 : 1), on ? 9 : 16, dt);
    this.lamps[2] = strike(worker, this.lamps[2]);
    this.lamps[3] = strike(ledger, this.lamps[3]);
    const drive = this.lamps[2] * worker;
    this.turned = toward(this.turned, this.turns, 6, dt);
    this.shaft += dt * drive * (0.45 + 1.5 * scene.workerBusy);
    this.digits += dt * drive * (0.12 + 3.4 * scene.workerBusy);
    this.reader = toward(this.reader, drive * scene.workerBusy * (0.72 + 0.28 * Math.sin(time * 9)), 11, dt);
    this.hand = toward(this.hand, drive * scene.workerBusy, 5, dt);
    this.needle = toward(this.needle, drive ? -0.7 + 1.5 * scene.workerBusy + Math.sin(time * 5.3) * 0.06 : -2.2, 4, dt);
    this.signal = toward(this.signal, worker ? -0.72 : 0, 7, dt);
    this.platen = toward(this.platen, ledger * scene.ledgerBusy * (Math.sin(time * 7) > -0.2 ? 1 : 0.35), 13, dt);
    this.wheel += dt * ledger * this.lamps[3] * (0.25 + 3 * scene.ledgerBusy);
  }

  /** The still for people who asked for less motion: every machine in the position that explains it best. */
  settle(scene: Scene): void {
    this.lamps[2] = this.workerRunning ? 1 : 0;
    this.lamps[3] = this.ledgerRunning ? 1 : 0;
    this.turned = this.turns;
    this.reader = this.workerRunning ? scene.workerBusy : 0;
    this.hand = this.reader;
    this.needle = this.workerRunning ? 0.3 : -2.2;
    this.signal = this.workerRunning ? -0.72 : 0;
    this.platen = this.ledgerRunning ? scene.ledgerBusy : 0;
  }

  pose(): Readonly<Record<PartName, Mat4>> {
    const gear = (name: keyof typeof GEARS): Mat4 => { const g = GEARS[name]; return turnZ(g.at, this.shaft * g.speed + g.phase); };
    // Two links reach a point: the law of cosines gives the elbow.
    const from: V3 = SHOULDER;
    const goal: V3 = [mix(from[0] - 0.75, READER[0] + 0.55, this.hand), mix(from[1] + 0.35, READER[1] - 0.98, this.hand), from[2]];
    const [dx, dy] = [goal[0] - from[0], goal[1] - from[1]];
    const d = Math.min(ARM.upper + ARM.fore - 0.02, Math.max(0.3, Math.hypot(dx, dy)));
    const a = Math.acos((ARM.upper ** 2 + d * d - ARM.fore ** 2) / (2 * ARM.upper * d));
    const upper = Math.atan2(dy, dx) - a;
    const elbow: V3 = [from[0] + Math.cos(upper) * ARM.upper, from[1] + Math.sin(upper) * ARM.upper, from[2] + 0.17];
    const fore = Math.atan2(from[1] + Math.sin(Math.atan2(dy, dx)) * d - elbow[1], from[0] + Math.cos(Math.atan2(dy, dx)) * d - elbow[0]);
    return {
      turnstile: turnZ(TURNSTILE_HUB, (this.turned * Math.PI) / 2),
      signal: turnZ(SIGNAL_PIVOT, this.signal),
      gearA: gear('gearA'), gearB: gear('gearB'), gearC: gear('gearC'), gearD: gear('gearD'),
      drums: turnX(DRUMS, this.digits),
      reader: turnZ([READER[0], READER[1] - this.reader * 0.68, READER[2]], 0),
      upperArm: turnZ(from, upper), foreArm: turnZ(elbow, fore),
      needle: turnZ(NEEDLE, -this.needle),
      platen: turnZ([PLATEN[0], PLATEN[1] - this.platen * 0.27, PLATEN[2]], 0),
      flywheel: turnZ(FLYWHEEL, this.wheel),
    };
  }
}
