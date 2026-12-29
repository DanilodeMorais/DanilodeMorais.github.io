export interface FrameLoop {
  /** Asks for a frame. Does nothing while the target is off screen; it is drawn when it comes back. */
  request(): void;
  dispose(): void;
}

/** Longest time a frame may stand for. After a stall the picture continues from where it was instead of jumping. */
export const LONGEST_FRAME = 0.1;

/**
 * Runs `frame` once per screen refresh, only while `target` is near the screen and only while `frame` returns true.
 * Every moving picture on this page uses it, so what cannot be seen costs nothing.
 */
export function createFrameLoop(target: Element, frame: (dt: number, now: number) => boolean, margin = '0px'): FrameLoop {
  let pending = 0;
  let previous = 0;
  let visible = false;

  const run = (now: number): void => {
    pending = 0;
    const dt = Math.min(LONGEST_FRAME, Math.max(0, now - previous) / 1000);
    previous = now;
    if (frame(dt, now)) request();
  };
  const request = (): void => {
    if (pending || !visible) return;
    if (performance.now() - previous > 1000 * LONGEST_FRAME) previous = performance.now(); // it was asleep: that time does not count
    pending = requestAnimationFrame(run);
  };

  const watcher = new IntersectionObserver(
    (entries) => {
      visible = entries.at(-1)?.isIntersecting ?? false;
      if (visible) request();
      else if (pending) {
        cancelAnimationFrame(pending);
        pending = 0;
      }
    },
    { rootMargin: margin },
  );
  watcher.observe(target);

  return {
    request,
    dispose() {
      visible = false;
      watcher.disconnect();
      cancelAnimationFrame(pending);
    },
  };
}
