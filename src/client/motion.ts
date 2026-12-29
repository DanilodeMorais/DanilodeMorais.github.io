/** Whether the drawings move by themselves: the visitor's system decides first, and a button on the page after that. */
import type { World } from '../contracts.ts';
import type { HomeCopy } from './home.ts';
import { all } from './dom.ts';

export interface Motion {
  /** The system asks for reduced motion. It does not change while the page is open. */
  readonly reduced: boolean;
  still: boolean;
  /** Keeps a drawing in step with the button, from now on. */
  govern(world: World): void;
}

export function createMotion(words: HomeCopy['motion'], reduced: boolean): Motion {
  const worlds: World[] = [];
  const buttons = all<HTMLButtonElement>('[data-motion]');
  const motion: Motion = {
    reduced,
    still: reduced,
    govern(world) {
      worlds.push(world);
      if (motion.still) world.setStill?.(true);
      // With nothing moving, or nothing drawn, there is nothing to stop.
      if (!reduced) for (const button of buttons) button.hidden = false;
    },
  };
  const show = (): void => {
    for (const button of buttons) {
      button.toggleAttribute('data-still', motion.still);
      button.ariaLabel = button.title = (motion.still ? words?.start : words?.stop) ?? '';
    }
  };
  for (const button of buttons) {
    button.addEventListener('click', () => {
      motion.still = !motion.still;
      for (const world of worlds) world.setStill?.(motion.still);
      show();
    });
  }
  show();
  return motion;
}
