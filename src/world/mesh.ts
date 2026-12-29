import { clamp, cross, normalize, sub, type Track, type V3 } from './math.ts';

/** How a surface answers to light. Travels with every vertex. */
export const Surface = {
  matte: 0,
  water: 1,
  /** A window with somebody at home. */
  window: 2,
  /** Shines with the lamp of its room. */
  bulb: 3,
  gloss: 4,
  bricks: 5,
  planks: 6,
  tiles: 7,
  /** The line keeps its colour in any light: it is what the eye must follow. */
  line: 8,
} as const;
export type Surface = (typeof Surface)[keyof typeof Surface];

export const VERTEX_BYTES = 20;

export interface Box { readonly turn?: number; readonly surface?: Surface; readonly bevel?: number }

type Place = (p: V3) => V3;

/**
 * Flat-shaded triangles written straight into the layout the GPU reads:
 * position (3 floats), normal and surface (4 signed bytes), colour (4 bytes).
 */
export class Mesh {
  private bytes = new ArrayBuffer(VERTEX_BYTES * 4096);
  private floats = new Float32Array(this.bytes);
  private signed = new Int8Array(this.bytes);
  private unsigned = new Uint8Array(this.bytes);
  private origin: V3 = [0, 0, 0];
  count = 0;

  /** Moves where the next shapes are built. */
  from(x: number, y: number, z: number): this { this.origin = [x, y, z]; return this; }

  data(): Uint8Array { return this.unsigned.subarray(0, this.count * VERTEX_BYTES); }

  /** Adds all the triangles of another mesh. */
  append(other: Mesh): void {
    while ((this.count + other.count) * VERTEX_BYTES > this.bytes.byteLength) this.grow();
    this.unsigned.set(other.data(), this.count * VERTEX_BYTES);
    this.count += other.count;
  }

  tri(a: V3, b: V3, c: V3, color: V3, surface: Surface = Surface.matte): void {
    this.shaded(a, b, c, normalize(cross(sub(b, a), sub(c, a))), color, surface);
  }

  quad(a: V3, b: V3, c: V3, d: V3, color: V3, surface: Surface = Surface.matte): void {
    const n = normalize(cross(sub(c, a), sub(d, b)));
    this.shaded(a, b, c, n, color, surface);
    this.shaded(a, c, d, n, color, surface);
  }

  private shaded(a: V3, b: V3, c: V3, n: V3, color: V3, surface: Surface): void {
    if ((this.count + 3) * VERTEX_BYTES > this.bytes.byteLength) this.grow();
    for (const p of [a, b, c]) {
      const f = this.count * 5;
      const u = this.count * VERTEX_BYTES;
      for (let k = 0; k < 3; k++) {
        this.floats[f + k] = (p[k] as number) + (this.origin[k] as number);
        this.signed[u + 12 + k] = Math.round((n[k] as number) * 127);
        this.unsigned[u + 16 + k] = Math.round(clamp(color[k] as number) * 255);
      }
      this.signed[u + 15] = surface;
      this.count++;
    }
  }

  private grow(): void {
    const larger = new ArrayBuffer(this.bytes.byteLength * 2);
    new Uint8Array(larger).set(this.unsigned);
    this.bytes = larger;
    this.floats = new Float32Array(larger);
    this.signed = new Int8Array(larger);
    this.unsigned = new Uint8Array(larger);
  }

  /* ---------- shapes. `y` is always the bottom, `x` and `z` the middle ---------- */

  box(x: number, y: number, z: number, w: number, h: number, d: number, color: V3, { turn = 0, surface = Surface.matte, bevel = 0 }: Box = {}): void {
    const at = turned(x, z, turn);
    this.block(([px, py, pz]) => at(px, y + py, pz), w, h, d, color, surface, bevel);
  }

  /** A box placed by any function, with the edges optionally cut so that they catch the light. */
  block(at: Place, w: number, h: number, d: number, color: V3, surface: Surface = Surface.matte, bevel = 0): void {
    const a = w / 2;
    const b = d / 2;
    const e = Math.min(bevel, a * 0.9, b * 0.9, h * 0.45);
    const p = (x: number, y: number, z: number): V3 => at([x, y, z]);
    const i = a - e;
    const k = b - e;
    const l = 0;
    const t = h - e;
    this.quad(p(-i, l, b), p(i, l, b), p(i, t, b), p(-i, t, b), color, surface);
    this.quad(p(i, l, -b), p(-i, l, -b), p(-i, t, -b), p(i, t, -b), color, surface);
    this.quad(p(a, l, k), p(a, l, -k), p(a, t, -k), p(a, t, k), color, surface);
    this.quad(p(-a, l, -k), p(-a, l, k), p(-a, t, k), p(-a, t, -k), color, surface);
    this.quad(p(-i, h, k), p(i, h, k), p(i, h, -k), p(-i, h, -k), color, surface);
    this.quad(p(-a, 0, -b), p(a, 0, -b), p(a, 0, b), p(-a, 0, b), color, surface);
    if (e <= 0) return;
    for (const [s, u] of [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const) {
      const flip = s * u < 0;
      const face = (q: readonly [V3, V3, V3, V3]): void => {
        if (flip) this.quad(q[3], q[2], q[1], q[0], color, surface);
        else this.quad(...q, color, surface);
      };
      face([p(s * i, l, u * b), p(s * a, l, u * k), p(s * a, t, u * k), p(s * i, t, u * b)]);
      const corner = (q: readonly [V3, V3, V3]): void => {
        if (flip) this.tri(q[2], q[1], q[0], color, surface);
        else this.tri(...q, color, surface);
      };
      corner([p(s * i, t, u * b), p(s * a, t, u * k), p(s * i, h, u * k)]);
    }
    for (const u of [1, -1]) {
      this.quad(p(-i * u, t, u * b), p(i * u, t, u * b), p(i * u, h, u * k), p(-i * u, h, u * k), color, surface);
      this.quad(p(u * a, t, u * k), p(u * a, t, -u * k), p(u * i, h, -u * k), p(u * i, h, u * k), color, surface);
    }
  }

  /** A gabled roof with a real thickness at the eaves. */
  roof(x: number, y: number, z: number, w: number, h: number, d: number, color: V3, turn = 0, over = 0.12, thick = 0.07): void {
    const at = turned(x, z, turn);
    const a = w / 2 + over;
    const b = d / 2 + over;
    const low = y - (h * over) / (d / 2);
    const p = (px: number, py: number, pz: number): V3 => at(px, py, pz);
    const dark: V3 = [color[0] * 0.78, color[1] * 0.78, color[2] * 0.78];
    for (const s of [1, -1]) {
      this.quad(p(-a * s, low + thick, b * s), p(a * s, low + thick, b * s), p(a * s, y + h + thick, 0), p(-a * s, y + h + thick, 0), color);
      this.quad(p(-a * s, low, b * s), p(a * s, low, b * s), p(a * s, low + thick, b * s), p(-a * s, low + thick, b * s), dark);
      this.quad(p(a * s, low, b * s), p(-a * s, low, b * s), p(-a * s, y + h, 0), p(a * s, y + h, 0), dark);
      for (const e of [1, -1]) {
        const q: [V3, V3, V3, V3] = [p(a * e, low, b * s), p(a * e, y + h, 0), p(a * e, y + h + thick, 0), p(a * e, low + thick, b * s)];
        if (e * s > 0) this.quad(...q, dark); else this.quad(q[3], q[2], q[1], q[0], dark);
      }
    }
  }

  /** The triangular wall under a gabled roof. */
  gable(x: number, y: number, z: number, w: number, h: number, d: number, color: V3, turn = 0): void {
    const at = turned(x, z, turn);
    for (const s of [1, -1]) this.tri(at((w / 2) * s, y, (d / 2) * s), at((w / 2) * s, y, (-d / 2) * s), at((w / 2) * s, y + h, 0), color);
  }

  cone(x: number, y: number, z: number, radius: number, h: number, color: V3, sides = 7, phase = 0): void {
    for (let i = 0; i < sides; i++) {
      const [a, b] = [phase + (i / sides) * Math.PI * 2, phase + ((i + 1) / sides) * Math.PI * 2];
      const q: V3 = [x + Math.cos(a) * radius, y, z + Math.sin(a) * radius];
      const r: V3 = [x + Math.cos(b) * radius, y, z + Math.sin(b) * radius];
      this.tri(r, q, [x, y + h, z], color);
      this.tri(q, r, [x, y, z], color);
    }
  }

  /** A faceted ball: foliage, stones, heads. */
  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, color: V3, phase = 0, sides = 6): void {
    const ring = (h: number, shift: number): V3[] => Array.from({ length: sides }, (_, i) => {
      const a = phase + ((i + shift) / sides) * Math.PI * 2;
      const r = Math.sqrt(1 - h * h);
      return [x + Math.cos(a) * r * rx, y + h * ry, z + Math.sin(a) * r * rz];
    });
    const up = ring(0.42, 0);
    const low = ring(-0.42, 0.5);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      const [a, b, c, d] = [up[i] as V3, up[j] as V3, low[i] as V3, low[j] as V3];
      this.tri(b, a, [x, y + ry, z], color);
      this.tri(a, b, c, color);
      this.tri(c, b, d, color);
      this.tri(c, d, [x, y - ry, z], color);
    }
  }

  /** Turned on a lathe around the x axis of `at`: canisters, wheels, bulbs, columns. Profile: [along, radius]. */
  lathe(at: Place, profile: readonly (readonly [number, number])[], color: V3, surface: Surface = Surface.matte, sides = 12): void {
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const b = ((s + 1) / sides) * Math.PI * 2;
      const p = (k: number, angle: number): V3 => {
        const [x, r] = profile[k] as readonly [number, number];
        return at([x, Math.cos(angle) * r, Math.sin(angle) * r]);
      };
      for (let k = 1; k < profile.length; k++) {
        const r0 = (profile[k - 1] as readonly [number, number])[1];
        const r1 = (profile[k] as readonly [number, number])[1];
        if (r0 > 0 && r1 > 0) this.quad(p(k - 1, a), p(k - 1, b), p(k, b), p(k, a), color, surface);
        else if (r1 > 0) this.tri(p(k - 1, a), p(k, b), p(k, a), color, surface);
        else if (r0 > 0) this.tri(p(k - 1, a), p(k - 1, b), p(k, a), color, surface);
      }
    }
  }

  /** A round bar between two points. */
  rod(a: V3, b: V3, radius: number, color: V3, surface: Surface = Surface.matte, sides = 8): void {
    const [at, long] = along(a, b);
    this.lathe(at, [[0, 0], [0, radius], [long, radius], [long, 0]], color, surface, sides);
  }

  /** A squared beam between two points: `w` across, `h` high. */
  beam(a: V3, b: V3, w: number, h: number, color: V3, surface: Surface = Surface.matte): void {
    const [at, long] = along(a, b);
    this.block(([x, y, z]) => at([x + long / 2, y - h / 2, z]), long, h, w, color, surface);
  }

  /** A toothed wheel in the plane of x and y of `at`, facing +z, with spokes. */
  gear(at: Place, radius: number, thick: number, teeth: number, color: V3, hub: V3, spokes = 5): void {
    const n = teeth * 4;
    const inner = radius * 0.74;
    const r = (i: number): number => (((i % 4) + 4) % 4 < 2 ? radius : radius - 0.11);
    const p = (i: number, rr: number, z: number): V3 => {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      return at([Math.cos(a) * rr, Math.sin(a) * rr, z]);
    };
    for (let i = 0; i < n; i++) {
      this.quad(p(i, inner, thick), p(i, r(i), thick), p(i + 1, r(i + 1), thick), p(i + 1, inner, thick), color, Surface.gloss);
      this.quad(p(i, r(i), 0), p(i + 1, r(i + 1), 0), p(i + 1, r(i + 1), thick), p(i, r(i), thick), color, Surface.gloss);
      this.quad(p(i + 1, inner, 0), p(i, inner, 0), p(i, inner, thick), p(i + 1, inner, thick), color, Surface.gloss);
    }
    for (let s = 0; s < spokes; s++) {
      const a = (s / spokes) * Math.PI * 2;
      const [c, d] = [Math.cos(a), Math.sin(a)];
      this.block(([x, y, z]) => at([(x + inner / 2) * c - (y - 0.05) * d, (x + inner / 2) * d + (y - 0.05) * c, z + thick / 2]), inner, 0.1, thick * 0.7, color, Surface.gloss);
    }
    this.lathe(([x, y, z]) => at([y, z, x]), [[0, radius * 0.24], [thick * 1.5, radius * 0.24], [thick * 1.9, radius * 0.12], [thick * 1.9, 0]], hub, Surface.gloss, 14);
  }

  /** A tube that follows a track. */
  tube(track: Track, radius: number, color: V3, sides = 7, surface: Surface = Surface.matte): void {
    const ring = (i: number): V3[] => {
      const t = track.tangents[i] as V3;
      const u = normalize(cross(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
      const v = cross(t, u);
      const c = track.points[i] as V3;
      return Array.from({ length: sides }, (_, s) => {
        const a = (s / sides) * Math.PI * 2;
        const [p, q] = [Math.cos(a) * radius, Math.sin(a) * radius];
        return [c[0] + u[0] * p + v[0] * q, c[1] + u[1] * p + v[1] * q, c[2] + u[2] * p + v[2] * q];
      });
    };
    let last = ring(0);
    for (let i = 1; i < track.points.length; i++) {
      const next = ring(i);
      for (let s = 0; s < sides; s++) {
        const e = (s + 1) % sides;
        this.quad(last[s] as V3, last[e] as V3, next[e] as V3, next[s] as V3, color, surface);
      }
      last = next;
    }
  }
}

/** Places a point that was turned around the vertical axis. */
export function turned(x: number, z: number, turn: number): (dx: number, y: number, dz: number) => V3 {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return (dx, y, dz) => [x + dx * c + dz * s, y, z - dx * s + dz * c];
}

function along(a: V3, b: V3): [Place, number] {
  const d = sub(b, a);
  const long = Math.hypot(d[0], d[1], d[2]);
  const x = normalize(d);
  const z = normalize(cross(x, Math.abs(x[1]) > 0.95 ? [0, 0, -1] : [0, 1, 0]));
  const y = cross(z, x);
  return [([px, py, pz]) => [a[0] + x[0] * px + y[0] * py + z[0] * pz, a[1] + x[1] * px + y[1] * py + z[1] * pz, a[2] + x[2] * px + y[2] * py + z[2] * pz], long];
}

export const shade = (color: V3, k: number): V3 => [color[0] * k, color[1] * k, color[2] * k];
