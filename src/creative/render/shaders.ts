/**
 * GLSL for every kind of thing on screen. Each entry is [vertex, fragment].
 * All of them share the same sky, the same clouds and the same mist, so everything sits in one air.
 */
import { SLANT } from '../opening/lettering.ts';
import type { Vec3 } from '../geometry/vec.ts';
import { CLOUD_LEVEL } from './terrain.ts';
import { WORLDS, type WorldName, type WorldPalette } from './worlds.ts';

export const PROGRAMS = ['sky', 'clouds', 'terrain', 'timber', 'rails', 'rider', 'portal', 'flakes', 'dust'] as const;
export type ProgramName = (typeof PROGRAMS)[number];
export type ShaderSources = Readonly<Record<ProgramName, readonly [vertex: string, fragment: string]>>;

const float = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(n));
const vec3 = (v: Vec3): string => `vec3(${v.map(float).join(', ')})`;

const HEADER = `#version 300 es
precision highp float;
precision highp sampler2D;
`;

const sharedAir = (world: WorldPalette): string => `${HEADER}
uniform vec3 uCamera, uSun;
uniform float uTime, uFloor;
uniform sampler2D uNoise;
#define CLOUDS (${float(CLOUD_LEVEL)} + uFloor)

vec3 skyColour(vec3 direction) {
  float e = max(direction.y, 0.);
  float g[6] = float[6](${world.skySteps.map(float).join(', ')});
  vec3 c = mix(${vec3(world.sky[0])}, ${vec3(world.sky[1])}, smoothstep(g[0], g[1], e));
  c = mix(c, ${vec3(world.sky[2])}, smoothstep(g[2], g[3], e));
  c = mix(c, ${vec3(world.sky[3])}, smoothstep(g[4], g[5], e));
  float s = max(dot(direction, uSun), 0.);
  c = mix(c, ${vec3(world.sunHalo)}, .62 * pow(s, 34.));
  return mix(c, ${vec3(world.sunGlow)}, .55 * pow(s, 420.));
}

// The detail level comes from the distance: inside a loop the GPU cannot work it out by itself.
float fluff(vec2 p) {
  float level = max(log2(distance(p, uCamera.xz) * .03), 0.);
  vec2 warp = textureLod(uNoise, p * .011 + uTime * .0009, 0.).rg - .5;
  return textureLod(uNoise, p * .021 + warp * .22 - uTime * .0013, level).r * .62
       + textureLod(uNoise, p * .067 + warp * .3 + uTime * .002, level + 1.2).g * .27
       + textureLod(uNoise, p * .21, level + 2.4).r * .11;
}

float cloudTop(vec2 p) { return CLOUDS - 1.15 + smoothstep(.22, .74, fluff(p)) * ${float(world.cloud.relief)}; }

vec3 horizonMist(vec3 c, float away) { return mix(c, skyColour(vec3(0., .004, -1.)), 1. - exp(-max(away - 6., 0.) * .0135)); }

vec3 cloudColour(vec3 p, float away) {
  float e = .22 + away * .012, h = cloudTop(p.xz);
  vec3 n = normalize(vec3(h - cloudTop(p.xz + vec2(e, 0.)), e * .95, h - cloudTop(p.xz + vec2(0., e))));
  float lit = max(dot(n, normalize(vec3(-.55, .42, .40))), 0.);
  float behind = pow(max(dot(n, normalize(uSun + vec3(0., .35, 0.))), 0.), 2.);
  float height = smoothstep(CLOUDS - 1.1, CLOUDS + .5, p.y);
  vec3 c = mix(${vec3(world.cloud.shade)}, ${vec3(world.cloud.body)}, height * .75 + lit * .25);
  c = mix(c, ${vec3(world.cloud.lit)}, lit * (.35 + .65 * height)) + ${vec3(world.cloud.backlight)} * behind * height;
  return horizonMist(c, away);
}

// Whatever goes down disappears into the clouds, and whatever is far takes the colour of the air.
vec3 inAir(vec3 c, vec3 p) {
  float away = distance(p, uCamera);
  c = mix(mix(${vec3(world.air)}, skyColour(normalize(p - uCamera)), .55), c, exp(-away * .0105));
  float top = cloudTop(p.xz);
  return mix(horizonMist(${vec3(world.mist)}, away), c, smoothstep(top - .05, top + .75 + away * .014, p.y));
}
`;

/** A quad that covers the screen, at a fixed depth. */
const fullScreen = (depth: string): string => `${HEADER}
in vec2 aPlane;
out vec2 vPlane;
void main() { vPlane = aPlane; gl_Position = vec4(aPlane, ${depth}, 1.); }`;

const SKY = `
in vec2 vPlane;
out vec4 colour;
uniform vec3 uRight, uUp, uForward;
uniform float uSunRadius;
void main() {
  vec3 direction = normalize(uRight * vPlane.x + uUp * vPlane.y + uForward);
  float angle = acos(clamp(dot(direction, uSun), -1., 1.));
  vec3 c = mix(SUN_DISC, skyColour(direction), smoothstep(uSunRadius, uSunRadius + fwidth(angle) * 1.5, angle));
  colour = vec4(c, 1.);
}`;

/**
 * Walks along the ray until it goes under the cloud tops, then narrows the crossing down by false position.
 * High above the clouds it takes long strides: a hill of a known steepness cannot reach the ray before that.
 */
const CLOUDS = `
#define STEEPEST .7
in vec2 vPlane;
out vec4 colour;
uniform vec3 uRight, uUp, uForward;
uniform mat4 uViewProjection;
uniform float uSteps;
void main() {
  vec3 direction = normalize(uRight * vPlane.x + uUp * vPlane.y + uForward);
  if (direction.y > -.0015) discard;
  float highest = CLOUDS + CLOUD_CEILING, lowest = CLOUDS - 1.16;
  float t0 = max((highest - uCamera.y) / direction.y, .05), t1 = min((lowest - uCamera.y) / direction.y, t0 + 45.);
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  float shortest = (t1 - t0) / uSteps * .55;
  float t = t0 + shortest * grain, before = t0, gapBefore = 1., gap = 1.;
  for (float i = 0.; i < uSteps; i++) {
    vec3 p = uCamera + direction * t;
    gap = p.y - cloudTop(p.xz);
    if (gap < 0. || t >= t1) break;
    before = t; gapBefore = gap;
    t = min(t + max(gap / (STEEPEST - direction.y), shortest), t1);
  }
  if (gap < 0.) for (int k = 0; k < 4; k++) {
    float middle = mix(before, t, clamp(gapBefore / (gapBefore - gap), .1, .9));
    vec3 p = uCamera + direction * middle;
    float g = p.y - cloudTop(p.xz);
    if (g < 0.) { t = middle; gap = g; } else { before = middle; gapBefore = g; }
  }
  vec3 p = uCamera + direction * t;
  vec4 projected = uViewProjection * vec4(p, 1.);
  gl_FragDepth = clamp(projected.z / projected.w * .5 + .5, 0., .99999);
  colour = vec4(cloudColour(p, t), 1.);
}`;

const TERRAIN_VERTEX = `
in vec3 aPosition, aNormal;
uniform mat4 uViewProjection;
uniform float uShift;
out vec3 vPosition, vNormal;
void main() {
  vPosition = aPosition + vec3(uShift, uFloor, 0.);
  vNormal = aNormal;
  gl_Position = uViewProjection * vec4(vPosition, 1.);
}`;

const SNOW_AND_ROCK = `
  float snow = smoothstep(.50, .62, n.y + r.x * .7 + (vPosition.y - 5.) * .022);
  vec3 rock = mix(vec3(.085, .205, .290), vec3(.560, .430, .380), lit * .9) * (.92 + fine.x * .7);
  vec3 white = mix(vec3(.330, .550, .675), vec3(1., .930, .830), smoothstep(.10, .85, lit));
  vec3 c = mix(rock, white, snow) + vec3(.22, .12, .05) * behind;`;

const LAYERED_ROCK = `
  float y = vPosition.y - uFloor;
  float band = texture(uNoise, vec2(.13, y * .085 + r.x * .02)).r, vein = texture(uNoise, vec2(.71, y * .36 + r.y * .03)).g;
  vec3 stone = mix(vec3(.300, .125, .120), vec3(.600, .285, .205), smoothstep(.32, .62, band));
  stone = mix(stone, vec3(.780, .545, .430), smoothstep(.60, .74, vein) * .5);
  stone = mix(stone, vec3(.520, .255, .200), smoothstep(.70, .92, n.y)) * (.94 + fine.x * .35);
  vec3 c = stone * mix(vec3(.50, .46, .66), vec3(1.30, 1.08, .88), smoothstep(.0, .80, lit)) + vec3(.20, .09, .03) * behind;`;

/** Noise read from three sides and blended by the normal, so steep walls do not stretch it. */
const terrainFragment = (name: WorldName): string => `
in vec3 vPosition, vNormal;
out vec4 colour;
vec3 fromThreeSides(vec3 weight, float scale) {
  return texture(uNoise, vPosition.zy * scale).rgb * weight.x + texture(uNoise, vPosition.xz * scale).rgb * weight.y
       + texture(uNoise, vPosition.xy * scale).rgb * weight.z - .5;
}
void main() {
  vec3 weight = pow(abs(normalize(vNormal)), vec3(3.));
  weight /= weight.x + weight.y + weight.z;
  vec3 r = fromThreeSides(weight, .11), fine = fromThreeSides(weight, .47);
  vec3 n = normalize(vNormal + vec3(r.x, r.z * .5, r.y) + vec3(fine.x, 0., fine.y) * .7);
  float lit = max(dot(n, normalize(${vec3(WORLDS[name].rockLight)})), 0.);
  float behind = max(dot(n, normalize(uSun * vec3(1., 1., .4) + vec3(0., .5, 0.))), 0.);
  ${name === 'canyon' ? LAYERED_ROCK : SNOW_AND_ROCK}
  colour = vec4(inAir(c, vPosition), 1.);
}`;

/** Every wooden part is one box, placed by the numbers of its instance. Parts fly in as uAssembled passes them. */
const TIMBER_VERTEX = `
in vec3 aVertex, aNormal;
in vec3 iPosition, iTangent, iSide, iSize, iColour;
in vec2 iExtra; // distance along the track, random
uniform mat4 uViewProjection;
uniform float uAssembled;
out vec3 vPosition, vNormal, vColour, vLocal;
out float vRandom;
void main() {
  vec3 up = cross(iSide, iTangent);
  float k = clamp((uAssembled - iExtra.x) / 1.6, 0., 1.), settled = 1. - pow(1. - k, 3.);
  vec3 local = aVertex * iSize * smoothstep(0., .25, k);
  vPosition = iPosition + iTangent * local.x + up * local.y + iSide * local.z
            + (up * .9 + iSide * (iExtra.y - .5) * 1.4 + vec3(0., .5, 0.)) * (1. - settled);
  vNormal = iTangent * aNormal.x + up * aNormal.y + iSide * aNormal.z;
  vColour = iColour; vLocal = aVertex * iSize; vRandom = iExtra.y;
  gl_Position = uViewProjection * vec4(vPosition, 1.);
}`;

const TIMBER_FRAGMENT = `
in vec3 vPosition, vNormal, vColour, vLocal;
in float vRandom;
out vec4 colour;
uniform vec4 uShadow; // centre of the shadow under the bike, strength
void main() {
  vec3 n = normalize(vNormal), view = normalize(uCamera - vPosition);
  float grain = texture(uNoise, vec2(vLocal.z * .55 + vRandom * 7., vLocal.x * 5. + vLocal.y * 4. + vRandom * 3.)).g - .5;
  vec3 c = vColour * (1. + grain * .42) * (.88 + vRandom * .2);
  float key = max(dot(n, normalize(vec3(-.45, .62, .66))), 0.);
  vec3 light = vec3(.40, .50, .60) * mix(.62, 1.12, .5 + .5 * n.y) + vec3(1.02, .86, .70) * key * .78;
  float rim = pow(1. - max(dot(n, view), 0.), 3.) * max(dot(-view, uSun), 0.);
  c = c * light + vec3(1., .72, .42) * rim * .5;
  c *= 1. - .5 * uShadow.w * smoothstep(.46, .05, distance(vPosition, uShadow.xyz));
  colour = vec4(inAir(c, vPosition), 1.);
}`;

const RAILS_VERTEX = `
in vec3 aPosition, aNormal;
in float aDistance;
uniform mat4 uViewProjection;
out vec3 vPosition, vNormal;
out float vDistance;
void main() { vPosition = aPosition; vNormal = aNormal; vDistance = aDistance; gl_Position = uViewProjection * vec4(aPosition, 1.); }`;

const RAILS_FRAGMENT = `
in vec3 vPosition, vNormal;
in float vDistance;
out vec4 colour;
uniform float uAssembled;
void main() {
  if (vDistance > uAssembled - .9) discard;
  vec3 n = normalize(vNormal), view = normalize(uCamera - vPosition);
  float wear = texture(uNoise, vec2(vDistance * .9, vPosition.y * .35 + vPosition.z)).r - .5;
  vec3 c = vec3(.900, .215, .095) * (1. + wear * .16);
  float key = max(dot(n, normalize(vec3(-.45, .62, .66))), 0.);
  vec3 light = vec3(.46, .50, .56) * mix(.66, 1.1, .5 + .5 * n.y) + vec3(1.02, .88, .74) * key * .74;
  c = c * light + vec3(1., .66, .36) * pow(1. - max(dot(n, view), 0.), 3.) * max(dot(-view, uSun), 0.) * .6;
  colour = vec4(inAir(c, vPosition), 1.);
}`;

/** The rider is a flat drawing, 8 by 4 poses on one sheet, standing on the track. */
const RIDER_VERTEX = `
in vec2 aPlane;
uniform mat4 uViewProjection;
uniform vec3 uPosition, uTangent, uNormal;
uniform float uSize;
uniform vec2 uCell;
out vec2 vSheet;
void main() {
  vec3 p = uPosition + uTangent * aPlane.x * .5 * uSize + uNormal * (aPlane.y * .5 + .3255) * uSize;
  vSheet = (uCell + vec2(aPlane.x * .5 + .5, .5 - aPlane.y * .5)) / vec2(8., 4.);
  gl_Position = uViewProjection * vec4(p, 1.);
}`;

const RIDER_FRAGMENT = `
in vec2 vSheet;
out vec4 colour;
uniform sampler2D uSheet;
void main() {
  vec4 c = texture(uSheet, vSheet, -.6);
  if (c.a < .01) discard;
  colour = vec4(c.rgb * vec3(1.10, 1.06, 1.03), c.a);
}`;

/** The hole of the "o" shows the next world. As the camera comes closer, its picture grows to fill the screen. */
const PORTAL_VERTEX = `
in vec2 aPlane;
uniform mat4 uViewProjection;
uniform vec3 uCentre;
uniform vec2 uRadii;
out vec2 vPlane;
void main() {
  vPlane = aPlane;
  gl_Position = uViewProjection * vec4(uCentre + vec3(aPlane.x * uRadii.x + aPlane.y * uRadii.y * ${float(SLANT)}, aPlane.y * uRadii.y, 0.), 1.);
}`;

const PORTAL_FRAGMENT = `
in vec2 vPlane;
out vec4 colour;
uniform sampler2D uPicture;
uniform vec2 uPictureCentre, uScreen;
uniform float uPictureHeight;
void main() {
  vec2 q = (gl_FragCoord.xy - uPictureCentre) / uPictureHeight;
  q.x /= 16. / 9.;
  vec3 c = texture(uPicture, vec2(.5 + q.x, .5 - q.y)).rgb;
  float edge = .72 + .28 * smoothstep(1., .93, length(vPlane));
  colour = vec4(c * mix(1., edge, step(uPictureHeight, uScreen.y * .98)), 1.);
}`;

/** Snow or pollen: a small box of points that travels with the camera and wraps around it. */
const FLAKES_VERTEX = `
in vec3 aPosition;
uniform mat4 uViewProjection;
uniform float uPixels;
out float vOpacity;
void main() {
  vec3 p = aPosition, reach = vec3(7., 4., 14.);
  p.y -= uTime * (.10 + fract(aPosition.x * 7.3) * .10);
  p.x += sin(uTime * .3 + aPosition.y * 3.) * .3 + uTime * .16;
  p = uCamera + mod(p - uCamera + reach, reach * vec3(2., 2., 1.)) - reach;
  gl_Position = uViewProjection * vec4(p, 1.);
  float away = gl_Position.w;
  gl_PointSize = uPixels * (.012 + fract(aPosition.z * 5.1) * .016) / away;
  vOpacity = smoothstep(.5, 2.5, away) * smoothstep(14., 7., away) * .75;
}`;

const FLAKES_FRAGMENT = `
in float vOpacity;
out vec4 colour;
void main() { float a = smoothstep(.5, .1, length(gl_PointCoord - .5)) * vOpacity; colour = vec4(vec3(1., .97, .9) * a, a); }`;

const DUST_VERTEX = `
in vec4 aGrain; // position, life left
uniform mat4 uViewProjection;
uniform float uPixels;
out float vLife;
void main() {
  gl_Position = uViewProjection * vec4(aGrain.xyz, 1.);
  gl_PointSize = uPixels * (.05 + .30 * (1. - aGrain.w)) / gl_Position.w;
  vLife = aGrain.w;
}`;

const DUST_FRAGMENT = `
in float vLife;
out vec4 colour;
void main() { float a = smoothstep(.5, .0, length(gl_PointCoord - .5)) * vLife * .5; colour = vec4(vec3(.93, .66, .48) * a, a); }`;

export function shaderSources(name: WorldName): ShaderSources {
  const world = WORLDS[name];
  const air = sharedAir(world);
  return {
    sky: [fullScreen('.9999'), air + SKY.replace('SUN_DISC', vec3(world.sunDisc))],
    clouds: [fullScreen('0.'), air + CLOUDS.replace('CLOUD_CEILING', float(world.cloud.relief - 1.14))],
    terrain: [air + TERRAIN_VERTEX, air + terrainFragment(name)],
    timber: [air + TIMBER_VERTEX, air + TIMBER_FRAGMENT],
    rails: [air + RAILS_VERTEX, air + RAILS_FRAGMENT],
    rider: [air + RIDER_VERTEX, air + RIDER_FRAGMENT],
    portal: [air + PORTAL_VERTEX, air + PORTAL_FRAGMENT],
    flakes: [air + FLAKES_VERTEX, air + FLAKES_FRAGMENT],
    dust: [air + DUST_VERTEX, air + DUST_FRAGMENT],
  };
}
