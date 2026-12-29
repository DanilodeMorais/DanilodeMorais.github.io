/**
 * Heavy geometry is written as generators that yield often. `runInSlices` spends a few milliseconds
 * on one at a time and gives the thread back in between, so the page keeps scrolling while a world is built.
 * The first slice also waits for its turn: whoever asks may be in the middle of a long task already.
 */
export type Sliced<T> = Generator<void, T, void>;

const SLICE_MS = 7;

export const nextTask = (ms = 0): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export async function runInSlices<T>(work: Sliced<T>): Promise<T> {
  await nextTask();
  let deadline = performance.now() + SLICE_MS;
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
    if (performance.now() < deadline) continue;
    await nextTask();
    deadline = performance.now() + SLICE_MS;
  }
}
