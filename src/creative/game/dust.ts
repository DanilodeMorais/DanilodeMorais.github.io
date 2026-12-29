import type { Vec3 } from '../geometry/vec.ts';
import { MAX_GRAINS } from '../render/renderer.ts';

interface Grain {
  x: number;
  y: number;
  z: number;
  velocityX: number;
  velocityY: number;
  velocityZ: number;
  /** From 1 to 0. */
  life: number;
  readonly seconds: number;
}

/** Dust raised by the wheels. Decoration only: it never touches the rules, so it may use plain randomness. */
export class Dust {
  private grains: Grain[] = [];

  puff(count: number, force: number, from: Vec3, speed: number): void {
    const spread = (width: number): number => (Math.random() - 0.5) * width;
    for (let i = 0; i < count; i++) {
      this.grains.push({
        x: from[0] - 0.15 + spread(0.4),
        y: from[1] + 0.03,
        z: from[2] + spread(0.3),
        velocityX: speed * 0.35 * Math.random() - force * 0.4,
        velocityY: Math.random() * force,
        velocityZ: spread(force),
        life: 1,
        seconds: 0.9 + Math.random() * 0.9,
      });
    }
  }

  advance(dt: number): void {
    const drag = 1 - dt * 1.6;
    for (const grain of this.grains) {
      grain.life -= dt / grain.seconds;
      grain.velocityY -= dt * 0.7;
      grain.x += grain.velocityX * dt;
      grain.y += grain.velocityY * dt;
      grain.z += grain.velocityZ * dt;
      grain.velocityX *= drag;
      grain.velocityY *= drag;
      grain.velocityZ *= drag;
    }
    this.grains = this.grains.filter((grain) => grain.life > 0).slice(-MAX_GRAINS);
  }

  /** Four numbers per grain, as the renderer wants them. */
  data(): Float32Array {
    return new Float32Array(this.grains.flatMap(({ x, y, z, life }) => [x, y, z, life]));
  }

  clear(): void {
    this.grains = [];
  }
}
