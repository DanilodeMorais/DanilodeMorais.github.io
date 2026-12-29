/** Runs checks in a few lanes at the same time, one after the other inside each lane, and prints what happened. */
export interface Check { readonly name: string; run(): Promise<void> }

export async function runLanes(lanes: readonly (readonly Check[])[]): Promise<boolean> {
  let [passed, failed] = [0, 0];
  await Promise.all(lanes.map(async (checks) => {
    for (const { name, run } of checks) {
      const start = performance.now();
      try {
        await run();
        passed++;
        console.log(`ok    ${name} (${seconds(start)})`);
      } catch (error) {
        failed++;
        console.log(`FAIL  ${name} (${seconds(start)})\n      ${String(error instanceof Error ? error.message : error).replaceAll('\n', '\n      ')}`);
      }
    }
  }));
  console.log(`\n${passed} passed, ${failed} failed`);
  return failed === 0;
}

const seconds = (start: number): string => `${((performance.now() - start) / 1000).toFixed(1)} s`;

export function expect(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
