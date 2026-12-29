import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import subset from 'subset-font';
import type { Output } from './output.ts';

/** Basic Latin, the Latin-1 letters that Portuguese and Spanish use, and the punctuation of a careful text. */
const CHARACTERS = `${String.fromCharCode(...Array.from({ length: 95 }, (_, index) => 32 + index))}ÀÁÂÃÇÉÊÍÑÓÔÕÚÜàáâãçéêíñóôõúü\u00a0ªº°«»·×–—‘’“”…€−`;

const FACES = [
  { file: 'BarlowCondensed-Bold', family: 'Barlow Condensed', weight: 700, preload: true },
  { file: 'BarlowCondensed-SemiBold', family: 'Barlow Condensed', weight: 600, preload: true },
  { file: 'Barlow-Regular', family: 'Barlow', weight: 400, preload: true },
  { file: 'Barlow-Medium', family: 'Barlow', weight: 500, preload: false },
] as const;

/**
 * System fonts stretched to the width of Barlow, used until the real files arrive.
 * Lines break at the same words, so the page does not jump when they are swapped.
 */
const FALLBACKS = `@font-face{font-family:"Barlow Condensed Fallback";src:local("Arial Narrow Bold"),local("ArialNarrow-Bold");size-adjust:92.6%;ascent-override:108%;descent-override:21.6%;line-gap-override:0%}
@font-face{font-family:"Barlow Fallback";src:local("Arial"),local("ArialMT");size-adjust:96.4%;ascent-override:103.7%;descent-override:20.7%;line-gap-override:0%}`;

export interface Fonts {
  readonly css: string;
  readonly preload: readonly string[];
}

export async function buildFonts(source: string, cache: string, output: Output): Promise<Fonts> {
  const faces = await Promise.all(FACES.map(async (face) => {
    const woff2 = await cached(cache, await readFile(join(source, `${face.file}.ttf`)));
    return { ...face, url: output.addHashed(`${face.file}.woff2`, woff2) };
  }));
  const rules = faces.map(({ family, weight, url }) => `@font-face{font-family:"${family}";font-weight:${weight};font-display:swap;src:url(${url}) format("woff2")}`);
  return { css: [...rules, FALLBACKS].join('\n'), preload: faces.filter(({ preload }) => preload).map(({ url }) => url) };
}

/** Subsetting takes most of a build, and its input almost never changes. */
async function cached(cache: string, font: Buffer): Promise<Buffer> {
  const file = join(cache, `${createHash('sha256').update(font).update(CHARACTERS).digest('hex').slice(0, 16)}.woff2`);
  try {
    return await readFile(file);
  } catch {
    const result = await subset(font, CHARACTERS, { targetFormat: 'woff2' });
    await mkdir(cache, { recursive: true });
    await writeFile(file, result);
    return result;
  }
}
