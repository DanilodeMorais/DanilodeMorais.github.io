/**
 * Width of a line of text at build time, so that the SVG drawings can wrap and place labels without a browser.
 * Advance widths of the characters 32 to 126, in hundredths of an em, read from the font files.
 */
const WIDTHS = {
  condensed: [20,27,31,61,43,77,58,15,28,28,36,44,20,33,21,39,45,27,43,43,46,43,43,39,43,42,25,22,44,44,44,41,76,46,46,46,47,44,42,46,48,22,44,48,42,54,51,47,46,46,46,43,45,48,47,67,46,46,41,33,39,33,41,41,21,43,44,42,44,43,29,43,44,22,21,43,20,67,44,43,44,44,31,40,28,44,42,59,42,40,37,32,17,32,48],
  text: [20,32,26,66,56,85,66,13,26,26,40,50,26,39,28,40,56,35,54,52,55,51,52,47,52,52,34,31,50,50,50,46,83,61,63,61,62,61,57,61,65,26,58,61,57,72,68,62,59,58,61,58,57,65,59,88,59,57,55,38,40,38,45,48,20,51,55,52,55,53,36,54,54,26,25,50,23,83,54,55,55,55,36,48,36,54,48,72,48,46,45,30,17,30,50],
} as const;

export type Face = keyof typeof WIDTHS;

export function widthOf(text: string, face: Face, size: number): number {
  // An accent does not change the width of its letter: ç measures like c.
  const plain = text.normalize('NFD').replace(/\p{Mn}/gu, '');
  let total = 0;
  for (const character of plain) total += WIDTHS[face][character.charCodeAt(0) - 32] ?? 50;
  return (total * size) / 100;
}

export function wrap(text: string, face: Face, size: number, maximum: number): readonly string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const longer = line ? `${line} ${word}` : word;
    if (line && widthOf(longer, face, size) > maximum) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  return line ? [...lines, line] : lines;
}
