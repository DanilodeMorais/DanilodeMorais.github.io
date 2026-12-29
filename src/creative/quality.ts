/**
 * Keeps the picture moving on slow devices: when frames take too long, it lowers the resolution, never the pace.
 * It only sees frame times, so it can be tested without a screen.
 */

/** Slower than this (in seconds) and a 60 Hz screen is visibly missing frames. */
const SLOW_FRAME = 0.0215;
const FRAMES_JUDGED = 50;
/** Each step keeps 84% of the resolution on each side: about 30% fewer pixels. */
export const QUALITY_STEP = 0.84;
export const LOWEST_QUALITY = 0.49;
/** Time for the effect of a change to show, in milliseconds. */
const SETTLE_MS = 1500;
/** A step down that does not make frames at least this much faster was useless. */
const WORTHWHILE = 0.92;
const USELESS_STEPS = 3;

const median = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[values.length >> 1]!;

export class QualityGovernor {
  /** Share of the full resolution to draw with, on each side of the picture. */
  scale = 1;
  /** Median duration of the last frames judged, in seconds. */
  frameTime = 0;
  private frames: number[] = [];
  private lastChange = -Infinity;
  private slowTimes: number[] = [];
  private settled = false;

  /** Call once per frame. Returns true when `scale` changed and the canvas needs a new size. */
  sample(dt: number, now: number): boolean {
    this.frames.push(dt);
    if (this.frames.length < FRAMES_JUDGED) return false;
    this.frameTime = median(this.frames);
    this.frames = [];
    if (this.settled || this.frameTime <= SLOW_FRAME || now - this.lastChange < SETTLE_MS) return false;

    // A phone in low-power mode shows 30 frames per second whatever we draw. If several steps down
    // bought no speed, resolution is not the problem: give all of it back and stop trying.
    this.slowTimes.push(this.frameTime);
    const [first] = this.slowTimes;
    const useless = this.slowTimes.length > USELESS_STEPS && this.frameTime > first! * WORTHWHILE;
    if (!useless && this.scale * QUALITY_STEP < LOWEST_QUALITY) return false;
    this.scale = useless ? 1 : this.scale * QUALITY_STEP;
    this.settled = useless;
    this.lastChange = now;
    return true;
  }
}
