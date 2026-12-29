/** Capsules: small enamelled canisters on a bogie. The simulation says where each one is; here it becomes a place on the rail. */
import type { CapsuleView } from '../contracts.ts';
import { AT_GATE, AT_LEDGER, AT_QUEUE, AT_WORKER, CHUTE, LINE, LINE_END, QUEUE_SEEN, ROOM_NAMES, SLOT, railUp, roomAt } from './layout.ts';
import { add, clamp, mix, scale, smoothstep, type V3 } from './math.ts';
import { Mesh, Surface } from './mesh.ts';
import { PALETTE as C } from './palette.ts';

export const CAPSULE_FLOATS = 16;
export const MAX_CAPSULES = 96;
/** Light index of a capsule: 0 to 3 is a room, then the tunnels, then daylight. */
const IN_TUNNEL = 4;
const IN_DAYLIGHT = 5;

const PAINT: Readonly<Record<CapsuleView['kind'], V3>> = { position: C.paper, late: C.lamp, duplicate: C.ghost, decision: C.line };

/** Looks along +x and stands on y = 0. White takes the colour of the instance. */
export function buildCapsule(): Mesh {
  const m = new Mesh();
  const white: V3 = [1, 1, 1];
  const body = ([x, y, z]: V3): V3 => [x, y + 0.35, z];
  m.lathe(body, [[-0.33, 0.19], [-0.29, 0.235], [0.29, 0.235], [0.33, 0.19]], white, Surface.gloss, 16);
  for (const s of [-1, 1]) {
    m.lathe(([x, y, z]) => body([x * s, y, z * s]), [[0.33, 0.19], [0.345, 0.14], [0.345, 0]], white, Surface.bulb, 16);
    m.lathe(body, s < 0 ? [[-0.265, 0.235], [-0.265, 0.262], [-0.205, 0.262], [-0.205, 0.235]] : [[0.205, 0.235], [0.205, 0.262], [0.265, 0.262], [0.265, 0.235]], C.iron, Surface.matte, 16);
    m.lathe(([x, y, z]) => body([x * s, y, z * s]), [[0.345, 0.05], [0.385, 0.05], [0.385, 0]], C.iron, Surface.matte, 8);
    m.box(s * 0.2, 0.05, 0, 0.1, 0.09, 0.44, C.iron);
    for (const w of [-0.24, 0.24]) m.lathe(([x, y, z]) => [s * 0.2 - z, 0.06 + y, w + x], [[-0.03, 0], [-0.03, 0.075], [0.03, 0.075], [0.03, 0]], C.iron, Surface.matte, 10);
  }
  m.box(0, 0.09, 0, 0.5, 0.05, 0.16, C.iron);
  return m;
}

interface Shown { along: number; lift: number; aside: number; onChute: boolean; seen: number }

export interface Scene { readonly gateBusy: number; readonly workerBusy: number; readonly ledgerBusy: number }

/** Remembers where every capsule was drawn, so that a new place in the queue is a movement and never a jump. */
export class CapsuleStage {
  readonly instances = new Float32Array(CAPSULE_FLOATS * MAX_CAPSULES);
  count = 0;
  /** How close a capsule is to the middle of each machine, from 0 to 1. The machines answer to it. */
  scene: Scene = { gateBusy: 0, workerBusy: 0, ledgerBusy: 0 };
  /** Something still has to travel to its place. */
  moving = false;
  private readonly shown = new Map<number, Shown>();
  private tick = 0;

  update(views: readonly CapsuleView[], dt: number, instant: boolean): void {
    this.tick++;
    let waiting = 0;
    for (const v of views) if (v.room === 'queue') waiting = Math.max(waiting, v.slot + 1);
    const tail = AT_QUEUE - Math.min(waiting, QUEUE_SEEN - 1) * SLOT;
    const ease = instant ? 1 : 1 - Math.exp(-dt * 13);
    const near = { gateBusy: 0, workerBusy: 0, ledgerBusy: 0 };
    this.count = 0;
    this.moving = false;

    for (const v of views) {
      let size = 1;
      let along = 0;
      let lift = 0;
      const p = v.segment === null ? 0 : mix(v.progress, smoothstep(0, 1, v.progress), 0.7);
      switch (v.segment) {
        case 'street>gate': along = mix(0, AT_GATE, p); size = smoothstep(0, 0.05, v.progress); break;
        case 'gate>out': along = mix(0, CHUTE.length, p * p); size = 1 - smoothstep(0.88, 1, v.progress); break;
        case 'gate>queue': along = mix(AT_GATE, tail, p); break;
        case 'queue>worker': along = mix(AT_QUEUE, AT_WORKER, p); break;
        case 'worker>queue': along = mix(AT_WORKER, tail, p); lift = smoothstep(AT_QUEUE + 1.6, AT_QUEUE + 0.4, along) * smoothstep(1, 0.86, p); break;
        case 'worker>ledger': along = mix(AT_WORKER, AT_LEDGER, p); break;
        case 'ledger>street': along = mix(AT_LEDGER, LINE_END, p); size = 1 - smoothstep(0.96, 1, v.progress); break;
        case null:
          if (v.room === 'gate') along = AT_GATE;
          else if (v.room === 'queue') { along = AT_QUEUE - v.slot * SLOT; if (v.slot >= QUEUE_SEEN) size = 0; }
          else if (v.room === 'worker') along = AT_WORKER;
          else if (v.room === 'ledger') along = AT_LEDGER;
          else size = 0;
      }
      const onChute = v.segment === 'gate>out';
      let s = this.shown.get(v.id);
      if (!s || s.onChute !== onChute) { s = { along, lift, aside: 0, onChute, seen: 0 }; this.shown.set(v.id, s); }
      if (Math.abs(along - s.along) > 0.004) this.moving = true;
      s.along += (along - s.along) * ease;
      s.lift += (lift - s.lift) * ease;
      s.seen = this.tick;
      if (!onChute) {
        near.gateBusy = Math.max(near.gateBusy, clamp(1 - Math.abs(s.along - AT_GATE - 0.6) / 1.3));
        near.workerBusy = Math.max(near.workerBusy, clamp(1.35 - Math.abs(s.along - AT_WORKER) / 0.9));
        near.ledgerBusy = Math.max(near.ledgerBusy, clamp(1.35 - Math.abs(s.along - AT_LEDGER) / 0.9));
      }
      if (size > 0.01 && this.count < MAX_CAPSULES) this.write(v, s, size);
    }
    for (const [id, s] of this.shown) if (s.seen !== this.tick) this.shown.delete(id);
    this.scene = near;
  }

  private write(v: CapsuleView, s: Shown, size: number): void {
    const { point, tangent } = (s.onChute ? CHUTE : LINE).at(s.along);
    const up = railUp(tangent);
    const at = add(point, scale(up, s.lift * 1.28));
    const room = roomAt(at[0], at[1]);
    const light = room ? ROOM_NAMES.indexOf(room) : at[1] > -0.3 ? IN_DAYLIGHT : IN_TUNNEL;
    const paint = PAINT[v.kind];
    this.instances.set([...at, size, ...tangent, light, ...up, v.kind === 'duplicate' ? 1 : 0, ...paint, Math.max(0, v.attempt - 1)], this.count * CAPSULE_FLOATS);
    this.count++;
  }
}
