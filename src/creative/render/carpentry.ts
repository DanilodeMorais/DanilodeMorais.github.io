/** Builds the wooden parts of a track. Boards, posts and braces are the same box, repeated with other sizes. */
import { seededRandom } from '../geometry/numbers.ts';
import type { Track, TrackPoint } from '../geometry/track.ts';
import { addScaled, cross, lerp3, normalize, type Vec3 } from '../geometry/vec.ts';
import { CLOUD_LEVEL } from './terrain.ts';

/** Numbers per box: position 3, direction 3, side 3, size 3, colour 3, distance along the track 1, random 1. */
export const BOX_FLOATS = 17;
/** Numbers per rail vertex: position 3, normal 3, distance along the track 1. */
export const RAIL_FLOATS = 7;

const TRACK_WIDTH = 0.36;
const BOARD_COLOUR: Vec3 = [0.98, 0.86, 0.67];
const POST_COLOUR: Vec3 = [0.36, 0.25, 0.24];
const RAIL_COLOUR: Vec3 = [0.93, 0.235, 0.115];
const UP: Vec3 = [0, 1, 0];

/** Extra data a track can carry so the posts reach the ground of a landscape that descends. */
export interface Terrain {
  floorAt?(x: number): number;
}

interface Support {
  readonly at: TrackPoint;
  readonly distance: number;
}

/** One support every so often, always under the lowest pass and only where the boards face up. */
function findSupports(track: Track): Support[] {
  const lowest = new Map<string, Support>();
  for (let distance = 0; distance < track.length; distance += 0.05) {
    const at = track.at(distance);
    if (at.normal[1] < 0.75) continue;
    const cell = `${Math.round(at.position[0] / 0.85)}:${Math.round(at.position[2] / 1.2)}`;
    const other = lowest.get(cell);
    if (!other || at.position[1] < other.at.position[1]) lowest.set(cell, { at, distance });
  }
  const supports = [...lowest.values()];
  const hasTrackBelow = ({ at }: Support): boolean =>
    supports.some(({ at: other }) =>
      other !== at &&
      Math.abs(other.position[0] - at.position[0]) < 0.42 &&
      Math.abs(other.position[2] - at.position[2]) < 0.5 &&
      other.position[1] < at.position[1] - 0.3);
  return supports.filter((support) => !hasTrackBelow(support));
}

export function buildTimber(track: Track & Terrain, boardSpacing: number): Float32Array {
  const random = seededRandom(99);
  const data: number[] = [];
  const addBox = (position: Vec3, direction: Vec3, side: Vec3, size: Vec3, colour: Vec3, distance: number): void => {
    data.push(...position, ...direction, ...side, ...size, ...colour, distance, random());
  };

  for (let distance = 0.03; distance < track.length; distance += boardSpacing) {
    const at = track.at(distance);
    const shade = 0.9 + random() * 0.12;
    const size: Vec3 = [boardSpacing - 0.018, 0.03, TRACK_WIDTH * (0.97 + random() * 0.05)];
    addBox(addScaled(at.position, at.normal, -0.018), at.tangent, at.side, size, [BOARD_COLOUR[0] * shade, BOARD_COLOUR[1] * shade, BOARD_COLOUR[2] * shade], distance);
  }

  for (const { at, distance } of findSupports(track)) {
    const [x, y, z] = at.position;
    const top = y - 0.09;
    const foot = CLOUD_LEVEL - 1.6 + (track.floorAt?.(x) ?? 0);
    const along = normalize([at.tangent[0], 0, at.tangent[2]]);
    const across = normalize(cross(along, UP));
    for (const hand of [-1, 1]) {
      const post: Vec3 = [x + across[0] * hand * 0.15, (top + foot) / 2, z + across[2] * hand * 0.15];
      addBox(post, UP, across, [top - foot, 0.036, 0.036], POST_COLOUR, distance + 0.6);
    }
    for (let height = top - 0.5; height > foot; height -= 0.95) {
      const lean = Math.round(height * 3) % 2 ? 0.32 : -0.32;
      const diagonal = normalize(lerp3(UP, across, lean));
      addBox([x, height, z], diagonal, normalize(cross(diagonal, along)), [0.62, 0.022, 0.03], POST_COLOUR, distance + 0.8);
      addBox([x, height + 0.3, z], across, along, [0.36, 0.03, 0.03], POST_COLOUR, distance + 0.7);
    }
  }
  return new Float32Array(data);
}

/** A loose "o" in the air, made of the same boards. */
export function buildRing(x: number, y: number, radius: number): Float32Array {
  const BOARDS = 30;
  const boardLength = ((Math.PI * 2 * radius) / BOARDS) * 1.12;
  const data: number[] = [];
  for (let i = 0; i < BOARDS; i++) {
    const angle = (i / BOARDS) * Math.PI * 2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const colour = i % 2 ? [1, 0.9, 0.72] : RAIL_COLOUR;
    data.push(x, y + s * radius, c * radius, 0, c, -s, 1, 0, 0, boardLength, 0.1, 0.26, ...colour, -9, 0.5);
  }
  return new Float32Array(data);
}

export interface Rails {
  readonly vertices: Float32Array;
  readonly indexes: Uint32Array;
}

/** The two painted rails: a continuous bar on each side of the boards, with sharp corners. */
export function buildRails(track: Track): Rails {
  const count = track.points.length;
  const vertices = new Float32Array(count * 2 * 4 * 2 * RAIL_FLOATS);
  const indexes = new Uint32Array((count - 1) * 2 * 4 * 6);
  const FACE_NORMALS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
  let v = 0;
  let k = 0;

  for (const hand of [-1, 1]) {
    const middle = hand * (TRACK_WIDTH / 2 - 0.012);
    // corners of the bar, as (height above the boards, distance to the side)
    const corners = [[-0.012, middle - 0.026], [-0.012, middle + 0.026], [-0.1, middle + 0.026], [-0.1, middle - 0.026]] as const;
    FACE_NORMALS.forEach(([normalUp, normalSide], face) => {
      const edges = [corners[face]!, corners[(face + 1) % 4]!];
      const base = v / RAIL_FLOATS;
      track.points.forEach(({ position, normal, side }, i) => {
        const facing = addScaled([normal[0] * normalUp, normal[1] * normalUp, normal[2] * normalUp], side, normalSide);
        for (const [up, out] of edges) {
          vertices.set(addScaled(addScaled(position, normal, up), side, out), v);
          vertices.set(facing, v + 3);
          vertices[v + 6] = i * track.step;
          v += RAIL_FLOATS;
        }
        if (i === 0) return;
        const c = base + i * 2;
        indexes.set([c - 2, c - 1, c, c - 1, c + 1, c], k);
        k += 6;
      });
    });
  }
  return { vertices, indexes };
}
