/**
 * Builds the site into dist/:  node tools/build.ts
 *
 * Content (typed objects) goes through templates (functions) and becomes pages. Assets get a hash in their name.
 * Everything is assembled in memory and checked; dist/ is only written when nothing is wrong.
 */
import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { loadData } from '../src/resume/schema.ts';
import { casePage } from '../src/templates/case.ts';
import { creativePage } from '../src/templates/creative.ts';
import { homePage } from '../src/templates/home.ts';
import { notFoundPage } from '../src/templates/not-found.ts';
import { allPages, createContext, LANGS, pathOf, type Assets, type Content, type Context, type PageId } from '../src/templates/site.ts';
import type { Markup } from '../src/templates/html.ts';
import { bundleClient, bundleCss } from './lib/bundle.ts';
import { measureBudgets, type Budget } from './lib/budgets.ts';
import { checkContent } from './lib/check-content.ts';
import { checkPages } from './lib/check-pages.ts';
import { buildFonts } from './lib/fonts.ts';
import { Output } from './lib/output.ts';
import { addResumes } from './lib/resume/files.ts';
import { redirectToHome, robots, sitemap } from './lib/site-files.ts';

const ROOT = resolve(import.meta.dirname, '..');

export class BuildError extends Error {
  readonly problems: readonly string[];
  constructor(problems: readonly string[]) {
    super(`The build found ${problems.length} problem${problems.length === 1 ? '' : 's'}:\n${problems.map((problem) => `  ${problem}`).join('\n')}`);
    this.problems = problems;
  }
}

export interface Result {
  readonly output: Output;
  readonly budgets: readonly Budget[];
}

/** Everything except writing: the tests call this with content that is wrong on purpose. */
export async function assemble(content: Content): Promise<Result> {
  stopOn(checkContent(content));
  const output = new Output();
  const images = join(ROOT, 'src/assets/img');

  const [fonts, shell, critical, home, study, creative, lost] = await Promise.all([
    buildFonts(join(ROOT, 'src/assets/fonts'), join(ROOT, '.cache/fonts'), output),
    bundleClient(ROOT, output),
    bundleCss(ROOT, ['src/styles/critical.css'], output),
    bundleCss(ROOT, ['src/styles/home.css'], output),
    bundleCss(ROOT, ['src/styles/case.css', ...(await stylesheetsIn('src/exhibits'))], output),
    bundleCss(ROOT, ['src/styles/creative-page.css', ...(await stylesheetsIn('src/creative'))], output),
    bundleCss(ROOT, ['src/styles/lost.css'], output),
  ]);
  // The licence of the fonts asks to travel with them.
  output.add('assets/OFL.txt', await readFile(join(ROOT, 'src/assets/fonts/OFL.txt')));
  // The creative page asks for its media while it runs, so those files keep their names.
  const media = join(ROOT, 'src/creative/media');
  for (const name of await listFiles(media)) output.add(`assets/creative/${name}`, await readFile(join(media, name)));
  const resumes = await addResumes(ROOT, loadData(), output);
  const pictures = new Map((await listFiles(images)).map((name) => [name, '']));
  for (const name of pictures.keys()) pictures.set(name, output.addHashed(name, await readFile(join(images, name))));

  const assets: Assets = {
    image(name) {
      const url = pictures.get(name);
      if (!url) throw new BuildError([`src/assets/img/${name} does not exist`]);
      return url;
    },
    fonts: fonts.preload,
    resumes,
    shell: shell.url,
    criticalCss: `${fonts.css}\n${critical}`,
    styles: { home: output.addHashed('home.css', home), case: output.addHashed('case.css', study), creative: output.addHashed('creative.css', creative), lost: output.addHashed('lost.css', lost) },
  };

  for (const lang of LANGS) {
    const context = createContext(content, lang, assets);
    for (const page of allPages(content)) output.add(`${pathOf(page, lang, content).slice(1)}index.html`, tidy(render(page, context)));
  }
  output.add('404.html', tidy(notFoundPage(createContext(content, 'en', assets))));
  output.add('en/index.html', redirectToHome);
  output.add('sitemap.xml', sitemap(content));
  output.add('robots.txt', robots);
  // Without this file GitHub Pages would run the site through Jekyll.
  output.add('.nojekyll', '');
  for (const icon of ['favicon.svg', 'apple-touch-icon.png']) output.add(icon, await readFile(join(images, icon)));

  stopOn(checkPages(output.files));
  dropUnused(output);
  const budgets = measureBudgets(output, shell);
  stopOn(budgets.filter(({ bytes, limit }) => bytes > limit).map(({ name, bytes, limit }) => `${name}: ${kilobytes(bytes)} is over the budget of ${kilobytes(limit)}`));
  return { output, budgets };
}

function render(page: PageId, context: Context): Markup {
  if (page === 'home') return homePage(context);
  if (page === 'creative') return creativePage(context);
  const index = context.cases[context.lang].findIndex((study) => page === `case:${study.key}`);
  return casePage(context, index);
}

/** Templates are indented for people; the visitor does not need the indentation. */
const tidy = (page: Markup): string => page.text.replace(/\n\s+/g, '\n').replace(/\n{2,}/g, '\n');

/** Images are hashed before the templates say which ones they use. The rest does not ship. */
function dropUnused(output: Output): void {
  const text = [...output.files].filter(([path]) => /\.(html|css|js)$/.test(path)).map(([, content]) => content.toString()).join('');
  for (const path of [...output.files.keys()]) if (/^assets\/[^/]+\.(webp|jpg|png|svg|mp4)$/.test(path) && !text.includes(path)) output.files.delete(path);
}

const listFiles = async (directory: string): Promise<readonly string[]> => (await readdir(directory, { recursive: true, withFileTypes: true }).catch(() => [])).filter((entry) => entry.isFile() && !entry.name.startsWith('.')).map((entry) => join(entry.parentPath, entry.name).slice(directory.length + 1));
const stylesheetsIn = async (directory: string): Promise<readonly string[]> => (await listFiles(join(ROOT, directory))).filter((file) => file.endsWith('.css')).sort().map((file) => join(directory, file));

function stopOn(problems: readonly string[]): void {
  if (problems.length) throw new BuildError(problems);
}

const kilobytes = (bytes: number): string => `${(bytes / 1000).toFixed(1)} kB`;

if (import.meta.main) {
  const start = performance.now();
  try {
    const { output, budgets } = await assemble((await import('../src/content/index.ts')) satisfies Content);
    await output.write(join(ROOT, 'dist'));
    const pages = [...output.files.keys()].filter((path) => path.endsWith('.html')).length;
    console.log(`dist/: ${pages} pages, ${output.files.size} files, ${Math.round(performance.now() - start)} ms`);
    for (const { name, bytes, limit } of budgets) console.log(`  ${name.padEnd(24)} ${kilobytes(bytes).padStart(9)} of ${kilobytes(limit)}`);
  } catch (error) {
    // esbuild's own failures already name the file and the line; a stack trace of its internals adds nothing.
    const expected = error instanceof BuildError || (error instanceof Error && 'errors' in error);
    console.error(expected ? error.message : error);
    process.exitCode = 1;
  }
}
