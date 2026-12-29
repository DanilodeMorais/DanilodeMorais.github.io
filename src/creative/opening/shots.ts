/**
 * The opening as a function of one number: how far the visitor scrolled, from 0 to 1.
 * The camera starts in front of the whole name, rides beside the bike, faces the "o" and goes through it.
 */
import { clamp, smoothstep } from '../geometry/numbers.ts';
import { addScaled, lerp3, normalize, sub, type Vec3 } from '../geometry/vec.ts';
import type { Portal, RiderPose } from '../render/renderer.ts';
import { crouchFrame, flightFrame, floatAt, pedalFrame, standBetween, HALF_WHEELBASE } from '../rider.ts';
import type { NameTrack } from './lettering.ts';

export const FOV = (34 * Math.PI) / 180;
/** The last ramp throws him into the air: he keeps going this far after the track ends. */
const FLIGHT = 4.2;
/** The picture inside the "o" stands a little behind its boards. */
const PORTAL_Z = -0.27;
const PORTAL_RADIUS = 0.53;

/** What the page tells the camera about its shape. */
export interface Frame {
  readonly aspect: number;
  /** The name is written on three rows. */
  readonly tall: boolean;
  /** Share of the height that text covers at the top and at the bottom. */
  readonly coveredTop: number;
  readonly coveredBottom: number;
}

export interface RestingShot {
  readonly eye: Vec3;
  readonly target: Vec3;
  readonly shiftY: number;
  readonly sun: Vec3;
  readonly sunRadius: number;
  /** Where on the track the rider waits. */
  readonly startDistance: number;
}

export interface OpeningShot {
  readonly eye: Vec3;
  readonly target: Vec3;
  readonly shiftY: number;
  readonly rider: RiderPose;
}

/** Places the camera so the whole name fits in the part of the screen that has no text over it. */
export function restingShot(track: NameTrack, { aspect, tall, coveredTop, coveredBottom }: Frame): RestingShot {
  const halfView = Math.tan(FOV / 2);
  const left = tall ? -0.75 : -2.35;
  const right = Math.max(...track.lines.map((line) => line.endX + 0.2 * line.baseline)) + (tall ? 0.55 : 0.75);
  const top = track.lines[0]!.baseline + (tall ? 2.2 : 2.1);
  const free = clamp(1 - coveredTop - coveredBottom, 0.45, tall ? 1 : 0.62);
  const distance = Math.max((right - left) / 2 / (halfView * aspect), top / 2 / halfView / free);

  // The sun is the dot of the "i": the camera height is chosen so that both meet, low over the horizon.
  const sunSpot: Vec3 = [track.dot[0] + 0.13, track.dot[1] + 0.5, 0];
  const looksUp = ((tall ? 7.5 : 6.2) * Math.PI) / 180;
  const eye: Vec3 = [(left + right) / 2, sunSpot[1] - distance * Math.tan(looksUp), distance];

  let startDistance = 0;
  while (track.at(startDistance).position[0] < (tall ? -0.45 : -1.75)) startDistance += 0.02;
  return {
    eye,
    target: [eye[0], eye[1], 0],
    shiftY: (top / 2 - eye[1]) / (distance * halfView) - (tall ? coveredBottom - coveredTop : 0.16),
    sun: normalize(sub(sunSpot, eye)),
    sunRadius: 0.155 / distance,
    startDistance,
  };
}

/** Distance along the track at a point of the scroll. Goes beyond the end of the track: that is the jump. */
export function riderDistance(track: NameTrack, rest: RestingShot, progress: number): number {
  const steady = clamp((progress - 0.02) / 0.78, 0, 1);
  const share = 0.35 * smoothstep(0.02, 0.8, progress) + 0.65 * steady;
  return rest.startDistance + (track.length + FLIGHT - rest.startDistance) * share;
}

export function riderPose(track: NameTrack, distance: number, visible: boolean): RiderPose {
  const lastContact = track.length - HALF_WHEELBASE;
  if (distance <= lastContact) {
    const stance = standBetween(track.at(distance - HALF_WHEELBASE), track.at(distance + HALF_WHEELBASE));
    const up = track.at(distance).normal[1];
    const coasting = stance.tangent[1] < -0.25 || up < 0.35; // downhill or on the wall of a loop: stops pedalling and crouches
    return { ...stance, frame: coasting ? crouchFrame(smoothstep(0.9, -0.6, up)) : pedalFrame(distance, 5.2), visible, shadow: 1 };
  }
  const flown = distance - lastContact;
  const ramp = track.at(lastContact);
  const [x, y, z] = addScaled(ramp.position, ramp.tangent, flown * 1.25);
  const angle = Math.atan2(ramp.tangent[1], ramp.tangent[0]) - flown * 0.22;
  return { ...floatAt([x, y - flown * flown * 0.16, z], angle), frame: flightFrame(flown * 2.2), visible, shadow: 0 };
}

export interface OpeningMoment {
  readonly progress: number;
  /** Where the rider is on the track. */
  readonly distance: number;
  readonly riderVisible: boolean;
  /** Pointer position from -1 to 1 on both axes: the camera leans a little towards it. */
  readonly lean: readonly [number, number];
}

export function openingShot(track: NameTrack, rest: RestingShot, tall: boolean, moment: OpeningMoment): OpeningShot {
  const { progress, distance } = moment;
  const [leanX, leanY] = moment.lean;
  const beside = smoothstep(0.02, 0.17, progress);
  const facing = smoothstep(0.7, 0.85, progress);
  const through = clamp((progress - 0.83) / 0.17, 0, 1);

  // Beside the bike, swinging slowly around it so the loops show their depth.
  const near = tall ? 6.4 : 5;
  const swing = -0.34 + Math.sin(progress * 11) * 0.42;
  const followed = lerp3(track.at(Math.max(0, distance - 0.6)).position, track.at(Math.min(track.length, distance + 0.9)).position, 0.5);
  const sideEye: Vec3 = [
    followed[0] + Math.sin(swing) * near + leanX * 0.5,
    followed[1] + 0.55 + Math.cos(progress * 7) * 0.5 - leanY * 0.3,
    followed[2] * 0.6 + Math.cos(swing) * near,
  ];
  const sideTarget: Vec3 = [followed[0] + 0.15, followed[1] + 0.35, followed[2]];

  // Straight at the hole of the "o", ending almost against the picture inside it.
  const [holeX, holeY] = track.hole;
  const holeEye: Vec3 = [holeX, holeY, 4.2 * Math.pow(1 - through, 2.2) + PORTAL_Z + 0.03];
  const holeTarget: Vec3 = [holeX, holeY, PORTAL_Z - 3];

  const restLean: Vec3 = [leanX * 0.55 * (1 - beside), -leanY * 0.28 * (1 - beside), 0];
  const eye = addScaled(lerp3(rest.eye, sideEye, beside), restLean, 1);
  return {
    eye: lerp3(eye, holeEye, facing),
    target: lerp3(lerp3(rest.target, sideTarget, beside), holeTarget, facing),
    shiftY: rest.shiftY * (1 - beside),
    rider: riderPose(track, distance, moment.riderVisible),
  };
}

/** The picture inside the "o". It opens as soon as that stretch of track is built. */
export function openingPortal(track: NameTrack, assembled: number): Portal | null {
  const opened = clamp((assembled - (track.length - 5.5)) / 2, 0, 1);
  if (opened === 0) return null;
  return { centre: [track.hole[0], track.hole[1], PORTAL_Z], radii: [PORTAL_RADIUS * opened, PORTAL_RADIUS * opened] };
}
