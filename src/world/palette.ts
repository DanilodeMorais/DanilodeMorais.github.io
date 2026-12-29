import type { V3 } from './math.ts';

/** Colours of the page and of the model. The orange belongs to the line and to nothing else. */
const hex = (value: number): V3 => [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];

export const PALETTE = {
  air: hex(0xdfeae9),
  ink: hex(0x0d3145),
  deep: hex(0x08222f),
  line: hex(0xd9330f),
  lamp: hex(0xffd166),
  paper: hex(0xfff6e6),

  /* wood, metal, enamel */
  sleeper: hex(0xe3c592),
  wood: hex(0xa8764a),
  woodDark: hex(0x6e4a32),
  woodPale: hex(0xcfa877),
  brass: hex(0xc99a45),
  iron: hex(0x35444c),
  steel: hex(0x7d929a),
  teal: hex(0x3f7f86),
  tealDark: hex(0x2b5c66),
  tealPale: hex(0x9dbfbd),
  cream: hex(0xeadfc6),
  creamDark: hex(0xcdbd9c),
  ghost: hex(0x8fa9b5),

  /* town */
  /** Roof of a house with a stop: the yellow of the bus, a little deeper. */
  stopRoof: hex(0xe9ae3c),
  grass: hex(0x8ba56a),
  grassDark: hex(0x78955d),
  road: hex(0x66727d),
  roadMark: hex(0xeee9da),
  kerb: hex(0xd9d0bc),
  water: hex(0x5a9fad),
  trunk: hex(0x73503a),
  glass: hex(0x47616e),
  bus: hex(0xfbbd2c),
  stone: hex(0xb9b2a4),
} as const;

export const WALLS: readonly V3[] = [hex(0xf6eedf), hex(0xf0dcb6), hex(0xd5e2de), hex(0xecccb6), hex(0xe4e4cb)];
/** Clay, teal, ochre, slate, wine: all duller than the line. */
export const ROOFS: readonly V3[] = [hex(0xa3604a), hex(0x41707c), hex(0xb98d57), hex(0x5f6573), hex(0x7f4c4e)];
export const LEAVES: readonly V3[] = [hex(0x4c8259), hex(0x679455), hex(0x94a04b), hex(0x3d7263)];
export const SPINES: readonly V3[] = [PALETTE.tealDark, hex(0x8d4346), PALETTE.cream, PALETTE.brass, PALETTE.teal, PALETTE.woodDark, hex(0x9fb3a4), hex(0x274b5c)];
export const COATS: readonly V3[] = [PALETTE.teal, PALETTE.lamp, hex(0x8d4346), PALETTE.paper, hex(0x4c8259)];
