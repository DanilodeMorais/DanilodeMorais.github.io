import type { ExhibitContext, ExhibitId, MountExhibit } from '../contracts.ts';

/** One chunk each: a case study only downloads its own exhibit. */
const LOADERS: Readonly<Record<ExhibitId, () => Promise<{ readonly mount: MountExhibit }>>> = {
  'walking-area': () => import('./walking-area.ts'),
  'tracker-frames': () => import('./tracker-frames.ts'),
  'auction-referee': () => import('./auction-referee.ts'),
  'bid-gate': () => import('./bid-gate.ts'),
  'two-phones': () => import('./two-phones.ts'),
};

const isExhibit = (id: string | undefined): id is ExhibitId => id !== undefined && Object.hasOwn(LOADERS, id);

/**
 * Loads and mounts the exhibit named in `data-exhibit`. Resolves to its clean-up.
 * If anything fails the static alternative already in `host` stays (or is put back) and the promise rejects.
 */
export async function mountExhibit(host: HTMLElement, context: ExhibitContext): Promise<() => void> {
  const id = host.dataset['exhibit'];
  if (!isExhibit(id)) throw new Error(`Unknown exhibit: ${id ?? '(none)'}`);
  const alternative = [...host.childNodes];
  const { mount } = await LOADERS[id]();
  try {
    return mount(host, context);
  } catch (error) {
    host.replaceChildren(...alternative);
    throw error;
  }
}
