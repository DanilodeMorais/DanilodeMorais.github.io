/**
 * The creative engineering page: a name that is a bike track, the canyon behind its last letter
 * as a 45-second game, and the evolution of the game the rider comes from.
 *
 * Expects three regions inside `root`, in this order:
 *   <div data-creative="opening">, <div data-creative="game">, <div data-creative="evolution">
 * What they hold is replaced, and comes back on clean-up. Anything else in `root` marked with
 * `data-creative-static` (text for visitors without JavaScript) is hidden while this is mounted.
 */
import type { Lang } from '../contracts.ts';
import { creativeCopy } from './copy.ts';
import { showWhole } from './dom.ts';
import { mountEvolution } from './evolution/evolution.ts';
import { mountGame } from './game/game.ts';
import { createNotes } from './notes/notes.ts';
import { mountOpening } from './opening/opening.ts';

export interface CreativeOptions {
  readonly lang: Lang;
  readonly reducedMotion: boolean;
}

export function mountCreative(root: HTMLElement, { lang, reducedMotion }: CreativeOptions): () => void {
  const region = (name: string): HTMLElement => {
    const element = root.querySelector<HTMLElement>(`[data-creative="${name}"]`);
    if (!element) throw new Error(`The page has no region "${name}"`);
    return element;
  };
  const regions = { opening: region('opening'), game: region('game'), evolution: region('evolution') };
  const original = Object.values(regions).map((element) => [element, [...element.childNodes]] as const);
  const copy = creativeCopy(lang);
  root.toggleAttribute('data-creative-mounted', true);

  const notes = createNotes(copy);
  const evolution = mountEvolution(regions.evolution, { copy, reducedMotion });

  let still = false;
  let arrived = false;
  let canyonReady = false;
  const game = mountGame(regions.game, {
    copy,
    reducedMotion,
    onReady() {
      canyonReady = true;
      opening?.setCovered(arrived);
    },
    onPlaying: (playing) => root.toggleAttribute('data-playing', playing),
    onReading: notes.update,
  });
  regions.game.append(notes.element);

  const hasMainTitle = [...document.querySelectorAll('h1')].some((title) => !title.closest('[data-creative], [data-creative-static]'));
  const opening = mountOpening(regions.opening, {
    copy,
    reducedMotion,
    titleTag: hasMainTitle ? 'h2' : 'h1',
    onSkip() {
      void game.prepare();
      showWhole(game.element);
      game.focus();
    },
    onArrival(value) {
      arrived = value;
      game.element.classList.toggle('cr-arrived', arrived);
      opening.setCovered(arrived && canyonReady);
      // The game is now on top of the opening: the keyboard cannot stay on a button underneath it.
      if (arrived && opening.element.contains(document.activeElement)) game.focus();
    },
    onStill() {
      still = true;
      game.element.classList.remove('cr-over-opening');
    },
  });

  // Right after the opening, the game waits on top of its last picture, so the film inside the "o"
  // dissolves into the canyon where one can play. With anything in between, it is a section like the others.
  game.element.classList.toggle('cr-over-opening', !still && regions.opening.nextElementSibling === regions.game);

  return () => {
    opening.dispose();
    game.dispose();
    evolution.dispose();
    root.removeAttribute('data-playing');
    root.removeAttribute('data-creative-mounted');
    for (const [element, children] of original) element.replaceChildren(...children);
  };
}
