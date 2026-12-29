/**
 * The home page comes alive here: the section drawing with the simulation inside it, and the route lab.
 * Both work without WebGL. Then the still images stay, and the controls, the counters and the lists do the same work.
 */
import type { ExhibitContext, SiteCopy } from '../contracts.ts';
import { mountBench } from './bench.ts';
import { mountDescent } from './descent.ts';
import { one, watch } from './dom.ts';
import { createMotion } from './motion.ts';
import { mountRouteLab } from './route-lab.ts';

/** The part of the content that the page hands over as JSON. */
export interface HomeCopy {
  readonly controls: SiteCopy['section']['controls'];
  readonly route: SiteCopy['lab']['route'];
  readonly motion: SiteCopy['motion'];
}

export function mountHome({ reducedMotion }: ExhibitContext): void {
  const copy = JSON.parse(one('[data-copy]').textContent ?? '') as HomeCopy;
  const bench = mountBench(one('[data-panel]'), copy.controls);
  const motion = createMotion(copy.motion, reducedMotion);
  mountDescent(one('[data-descent]'), bench, motion);

  // The second drawing costs a graphics context of its own, so it waits until somebody is on the way to it.
  const lab = one('.route');
  const stop = watch(lab, '60% 0px', (near) => {
    if (!near) return;
    stop();
    mountRouteLab(lab, copy.route, motion);
  });
}
