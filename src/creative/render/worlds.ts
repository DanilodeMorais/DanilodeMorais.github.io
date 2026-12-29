/** Colours and light of the two worlds. The shaders are the same; only these numbers change. */
import type { Vec3 } from '../geometry/vec.ts';

export type WorldName = 'clouds' | 'canyon';

export interface WorldPalette {
  /** Sky colours from the horizon up, and the heights at which each one blends into the next. */
  readonly sky: readonly [Vec3, Vec3, Vec3, Vec3];
  readonly skySteps: readonly [number, number, number, number, number, number];
  readonly sunHalo: Vec3;
  readonly sunGlow: Vec3;
  readonly sunDisc: Vec3;
  readonly cloud: { readonly shade: Vec3; readonly body: Vec3; readonly lit: Vec3; readonly backlight: Vec3; readonly relief: number };
  readonly air: Vec3;
  readonly mist: Vec3;
  /** Direction the light on the rock comes from. */
  readonly rockLight: Vec3;
}

export const WORLDS: Readonly<Record<WorldName, WorldPalette>> = {
  clouds: {
    sky: [[0.94, 0.8, 0.66], [0.6, 0.775, 0.8], [0.3, 0.59, 0.69], [0.085, 0.33, 0.47]],
    skySteps: [0, 0.15, 0.1, 0.38, 0.3, 0.85],
    sunHalo: [0.975, 0.7, 0.47],
    sunGlow: [0.99, 0.8, 0.52],
    sunDisc: [1, 0.925, 0.64],
    cloud: { shade: [0.36, 0.56, 0.67], body: [0.8, 0.87, 0.88], lit: [1, 0.965, 0.905], backlight: [0.34, 0.17, 0.05], relief: 1.75 },
    air: [0.56, 0.735, 0.8],
    mist: [0.78, 0.86, 0.88],
    rockLight: [-0.62, 0.42, 0.3],
  },
  canyon: {
    sky: [[0.965, 0.735, 0.56], [0.83, 0.6, 0.56], [0.52, 0.43, 0.56], [0.205, 0.215, 0.4]],
    skySteps: [0, 0.13, 0.08, 0.34, 0.26, 0.8],
    sunHalo: [1, 0.64, 0.36],
    sunGlow: [1, 0.8, 0.52],
    sunDisc: [1, 0.93, 0.74],
    cloud: { shade: [0.39, 0.215, 0.225], body: [0.76, 0.48, 0.4], lit: [0.985, 0.72, 0.53], backlight: [0.3, 0.13, 0.03], relief: 1.1 },
    air: [0.8, 0.56, 0.5],
    mist: [0.85, 0.59, 0.49],
    rockLight: [-0.55, 0.4, 0.52],
  },
};
