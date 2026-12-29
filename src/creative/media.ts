/** Files this page needs. The build copies `src/creative/media/*` to `/assets/creative/`. */
const BASE = '/assets/creative/';

export const SCENES = ['start', 'jump', 'village', 'finish'] as const;
export type SceneName = (typeof SCENES)[number];

export const media = {
  rider: `${BASE}rider.webp`,
  riderSmall: `${BASE}rider-small.webp`,
  canyonStill: `${BASE}canyon.webp`,
  canyonFilm: `${BASE}canyon.mp4`,
  openingWide: `${BASE}opening-wide.webp`,
  openingTall: `${BASE}opening-tall.webp`,
  scene: (name: SceneName, version: 'first' | 'final'): string => `${BASE}${name}-${version}.webp`,
} as const;

/** Downloads and decodes a picture away from the main thread. */
export async function loadBitmap(url: string): Promise<ImageBitmap> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  // WebGL blends with colours already multiplied by their opacity; asking here saves doing it during the upload
  return createImageBitmap(await response.blob(), { premultiplyAlpha: 'premultiply' });
}

export const loadRiderSheet = (small: boolean): Promise<ImageBitmap> => loadBitmap(small ? media.riderSmall : media.rider);
