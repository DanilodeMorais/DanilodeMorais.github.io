import { createHash } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, parse } from 'node:path';

/**
 * The site while it is being built: a map from path to content. Nothing touches the disk until every check has passed,
 * so a broken build never leaves a broken dist/ behind.
 */
export class Output {
  readonly files = new Map<string, Buffer>();

  add(path: string, content: string | Uint8Array): void {
    this.files.set(path, Buffer.from(content as Uint8Array));
  }

  /** Adds a file whose name contains the hash of its content, and returns its URL. It can be cached forever. */
  addHashed(name: string, content: string | Uint8Array): string {
    const hash = createHash('sha256').update(content).digest('hex').slice(0, 8);
    const { name: stem, ext } = parse(name);
    const path = `assets/${stem}-${hash}${ext}`;
    this.add(path, content);
    return `/${path}`;
  }

  /** Writes beside the target and swaps at the end, so the dev server never serves half a site. */
  async write(directory: string): Promise<void> {
    const next = `${directory}.next`;
    await rm(next, { recursive: true, force: true });
    await Promise.all([...this.files].map(async ([path, content]) => {
      const file = join(next, path);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, content);
    }));
    await rm(directory, { recursive: true, force: true });
    await rename(next, directory);
  }
}
