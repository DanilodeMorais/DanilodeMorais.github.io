import { relative, resolve } from 'node:path';
import { build, type BuildOptions, type Metafile } from 'esbuild';
import type { Output } from './output.ts';

/** Browsers from 2023 on: esbuild rewrites what is newer than them, CSS nesting included. */
const TARGET = ['chrome115', 'safari16.4', 'firefox115'];

const common = {
  bundle: true,
  minify: true,
  write: false,
  metafile: true,
  target: TARGET,
  publicPath: '/',
  assetNames: 'assets/[name]-[hash]',
  chunkNames: 'assets/[name]-[hash]',
  entryNames: 'assets/[name]-[hash]',
  loader: { '.webp': 'file', '.jpg': 'file', '.png': 'file', '.svg': 'file', '.mp4': 'file' },
  logLevel: 'silent',
} satisfies BuildOptions;

export interface Script {
  readonly url: string;
  /** Files that load with it, and with each part it asks for later. Paths inside the output, the file itself included. */
  readonly eager: readonly string[];
  readonly later: Readonly<Record<string, readonly string[]>>;
}

/** Bundles the client. shell.ts is the only entry: everything heavy hangs from it as a dynamic import, in its own chunk. */
export async function bundleClient(root: string, output: Output): Promise<Script> {
  const result = await build({ ...common, absWorkingDir: root, entryPoints: ['src/client/shell.ts'], format: 'esm', splitting: true, outdir: '.' });
  for (const file of result.outputFiles) output.add(relative(root, file.path), file.contents);
  const outputs = result.metafile.outputs;
  const entry = Object.keys(outputs).find((path) => outputs[path]?.entryPoint === 'src/client/shell.ts');
  if (!entry) throw new Error('esbuild did not produce the shell');
  const eager = closure(outputs, entry);
  const parts = (outputs[entry]?.imports ?? []).filter(({ kind }) => kind === 'dynamic-import');
  const later = parts.map(({ path }) => [outputs[path]?.entryPoint ?? path, closure(outputs, path).filter((file) => !eager.includes(file))] as const);
  return { url: `/${entry}`, eager, later: Object.fromEntries(later) };
}

/** A file and everything it imports statically. */
function closure(outputs: Metafile['outputs'], path: string, seen = new Set<string>()): readonly string[] {
  if (!seen.has(path)) {
    seen.add(path);
    for (const { path: next, kind } of outputs[path]?.imports ?? []) if (kind === 'import-statement') closure(outputs, next, seen);
  }
  return [...seen];
}

/** Joins and minifies stylesheets, in order. Returns the text; the caller decides whether it is inlined or becomes a file. */
export async function bundleCss(root: string, files: readonly string[], output: Output): Promise<string> {
  const contents = files.map((file) => `@import ${JSON.stringify(`./${relative(root, resolve(root, file))}`)};`).join('\n');
  const result = await build({ ...common, absWorkingDir: root, stdin: { contents, loader: 'css', resolveDir: root }, outdir: '.' });
  let css = '';
  for (const file of result.outputFiles) {
    if (file.path.endsWith('.css')) css = file.text.trim();
    else output.add(relative(root, file.path), file.contents);
  }
  return css;
}
