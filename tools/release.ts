/**
 * Puts the built site where GitHub Pages serves it: the root of this branch, next to the source.
 * A manifest remembers which files belong to the last release, so files that left the site leave the branch too
 * and nothing written by hand is ever touched.
 */
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const root = join(import.meta.dirname, '..');
const built = join(root, 'dist');
const manifest = join(root, 'tools', 'release.json');
const SOURCE = new Set(['src', 'tools', 'tests', 'docs', 'node_modules', '.git', 'package.json', 'package-lock.json', 'tsconfig.json', 'README.md', '.gitignore', 'LICENSE']);

const previous = JSON.parse(await readFile(manifest, 'utf8').catch(() => '[]')) as string[];
const entries = await readdir(built, { recursive: true, withFileTypes: true });
const files = entries
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name).slice(built.length + 1))
  .sort();

if (!files.includes('index.html')) throw new Error('dist/ holds no site. Run "npm run check" first.');
const top = (file: string): string => file.split('/')[0] ?? file;
const clash = files.find((file) => SOURCE.has(top(file)));
if (clash) throw new Error(`${clash} would overwrite the source.`);

for (const file of previous) {
  if (!files.includes(file) && !SOURCE.has(top(file))) await rm(join(root, file), { force: true });
}
for (const file of files) {
  await mkdir(dirname(join(root, file)), { recursive: true });
  await cp(join(built, file), join(root, file));
}
await writeFile(manifest, `${JSON.stringify(files, null, 2)}\n`);
console.log(`${files.length} files released to the root of the branch.`);
