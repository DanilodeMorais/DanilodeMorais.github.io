/** Sentences put together from the templates in the content folder. The build writes them first, the script writes them again. */
import type { Route, SiteCopy, StreetId } from '../contracts.ts';
import { COLUMNS, HOUSES, describeStreet, type Landmark } from '../sim/routing.ts';

type RouteCopy = SiteCopy['lab']['route'];

/** Fills "{name}" in a sentence. */
export const fill = (sentence: string, values: Readonly<Record<string, string | number | undefined>>): string =>
  sentence.replace(/\{(\w+)\}/g, (whole, key: string) => String(values[key] ?? whole));

/** What it is worth to compare every order, instead of always driving to the nearest stop. */
export function savedSentence({ saved, tie }: RouteCopy, best: Route, nearest: Route): string {
  const minutes = nearest.minutes - best.minutes;
  return minutes > 0 ? fill(saved, { n: minutes }) : tie;
}

/** A name that can be found on the map: whose street, which block, and what stands there. */
export function streetName({ streetNames: names }: RouteCopy, street: StreetId): string {
  // A street along a row carries the name of a child who lives on it; the list of names follows the rows.
  const row = (house: number): string | undefined => names.row[Math.floor((HOUSES[house] ?? 0) / COLUMNS)];
  const beside = (landmark: Landmark): string | undefined =>
    landmark.place === 'house' ? names.near[landmark.house] : landmark.place === 'school' ? names.bySchool : names.byDepot;

  const place = describeStreet(street);
  if (place.kind === 'bridge') return place.side === 'west' ? names.westBridge : names.eastBridge;
  if (place.kind === 'cross') return fill(names.cross, { n: place.number, from: row(place.from), to: row(place.to) });
  const block = fill(names.block, { street: row(place.house), n: place.block });
  return place.near ? `${block}, ${beside(place.near)}` : block;
}
