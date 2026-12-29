import { cross, dot, normalize, sub, type Vec3 } from './vec.ts';

/** 4 by 4 matrices in column order, as WebGL expects them. */
export type Mat4 = readonly number[];

/** `shiftY` moves the picture up or down without tilting the camera, like the shift of an architectural lens. */
export function perspective(fov: number, aspect: number, near: number, far: number, shiftY = 0): Mat4 {
  const t = 1 / Math.tan(fov / 2);
  return [t / aspect, 0, 0, 0, 0, t, 0, 0, 0, shiftY, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
}

export function lookAt(eye: Vec3, target: Vec3): Mat4 {
  const z = normalize(sub(eye, target));
  const x = normalize(cross([0, 1, 0], z));
  const y = cross(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
}

export function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16).fill(0);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row]! * b[column * 4 + k]!;
      out[column * 4 + row] = sum;
    }
  }
  return out;
}

/** Where a point lands on the screen (-1 to 1 on both axes) and its depth in front of the camera. */
export function project(m: Mat4, p: Vec3): { readonly x: number; readonly y: number; readonly depth: number } {
  const row = (r: number): number => m[r]! * p[0] + m[4 + r]! * p[1] + m[8 + r]! * p[2] + m[12 + r]!;
  const depth = row(3);
  return { x: row(0) / depth, y: row(1) / depth, depth };
}
