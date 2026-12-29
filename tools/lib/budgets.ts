import { gzipSync } from 'node:zlib';
import type { Output } from './output.ts';
import type { Script } from './bundle.ts';

export interface Budget {
  readonly name: string;
  readonly bytes: number;
  readonly limit: number;
}

const KB = 1000;
/** Text travels compressed; fonts and images already are. */
const travel = (output: Output, path: string): number => {
  const content = output.files.get(path.replace(/^\//, ''));
  if (!content) throw new Error(`"${path}" is not in the output`);
  return /\.(html|css|js|svg)$/.test(path) ? gzipSync(content).length : content.length;
};

/** What a visitor downloads for the home page, against the limits the project promised itself. */
export function measureBudgets(output: Output, shell: Script): readonly Budget[] {
  const sum = (paths: readonly string[]): number => paths.reduce((total, path) => total + travel(output, path), 0);
  const home = output.files.get('index.html')?.toString() ?? '';
  const requested = [...home.matchAll(/<link rel="(?:preload|stylesheet)"[^>]*href="([^"]+)"/g)].map(([, path = '']) => path);
  // The wide and the tall still are alternatives: one visitor gets one of them, so count the heavier.
  const stills = requested.filter((path) => path.includes('/hero-'));
  const rest = requested.filter((path) => !stills.includes(path));
  const world = shell.later['src/client/home.ts'] ?? [];
  return [
    { name: 'home, first load', bytes: travel(output, 'index.html') + sum(rest) + sum(shell.eager) + Math.max(0, ...stills.map((path) => travel(output, path))), limit: 250 * KB },
    { name: 'shell script', bytes: sum(shell.eager), limit: 15 * KB },
    { name: 'world and its controls', bytes: sum(world), limit: 45 * KB },
  ];
}
