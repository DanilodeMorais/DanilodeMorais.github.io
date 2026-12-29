/** All the light of the model. Colours are lit in linear light with a cheap square curve and written back with a square root. */
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D; precision highp sampler2DShadow;
`;

/* The volume says how full the space around a point is; a flat wall alone counts as zero. */
const OCCLUSION = `
uniform sampler3D uVolume; uniform vec3 uVolumeLow, uVolumeSize;
float open(vec3 p, vec3 n) {
  vec3 q = (p - uVolumeLow) / uVolumeSize, s = n / uVolumeSize;
  float a = textureLod(uVolume, q + s * .30, 0.).r, b = textureLod(uVolume, q + s * .62, 1.).r, c = textureLod(uVolume, q + s * 1.35, 2.).r;
  return clamp(1. - .42 * a - .62 * max(0., b - .04) - .78 * max(0., c - .03), .12, 1.);
}`;

const SHADOW = `
float shade4(sampler2DShadow map, vec3 q, float spread) {
  vec2 t = spread / vec2(textureSize(map, 0)); float s = 0.;
  for (int i = 0; i < 9; i++) s += texture(map, vec3(q.xy + t * vec2(float(i % 3) - 1., float(i / 3) - 1.), q.z));
  return s / 9.;
}`;

/* Theatre light: around the room in view the section sinks into ink, which is also the ground of the page's text. */
const STAGE = `
uniform vec4 uStage, uFeather; uniform float uStaged;
vec3 staged(vec3 c, vec2 p) {
  vec2 q = max((uStage.xy - p) / uFeather.xy, (p - uStage.zw) / uFeather.zw);
  return mix(c, c * .035 + vec3(.0034, .025, .046), uStaged * smoothstep(.12, 1., length(max(q, 0.))));
}`;

const FINISH = `
vec3 finish(vec3 c) { c = c / (1. + max(max(c.r, c.g), c.b) * .16) * 1.1; return sqrt(max(c, 0.)); }`;

export const SOLID_VERTEX = `${HEAD}
layout(location=0) in vec3 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aC;
uniform mat4 uView, uModel;
out vec3 vP, vN, vC; flat out int vK;
void main() {
  vec4 p = uModel * vec4(aP, 1.);
  vP = p.xyz; vN = mat3(uModel) * aN.xyz; vC = aC.rgb; vK = int(aN.w + .5);
  gl_Position = uView * p;
}`;

export const TOWN_FRAGMENT = `${HEAD}
in vec3 vP, vN, vC; flat in int vK; out vec4 o;
uniform mat4 uSunView; uniform vec3 uSun, uEye; uniform float uTime, uAlpha; uniform vec4 uBus; uniform vec2 uBusWay; uniform sampler2DShadow uShadow;
${OCCLUSION}${SHADOW}${FINISH}
/* The bus is a box, so its shadow is worked out exactly and the big shadow map never has to be drawn again for it. */
float busShade(vec3 p) {
  vec3 d = p - uBus.xyz; if (uBus.w < .01 || dot(d, d) > 9.) return 1.;
  vec3 q = vec3(d.x * uBusWay.x + d.z * uBusWay.y, d.y - .4, -d.x * uBusWay.y + d.z * uBusWay.x), r = vec3(uSun.x * uBusWay.x + uSun.z * uBusWay.y, uSun.y, -uSun.x * uBusWay.y + uSun.z * uBusWay.x);
  float s = 0.;
  for (int i = 0; i < 3; i++) {
    vec3 h = vec3(.64, .30, .27) * uBus.w + (float(i) - 1.) * .035, a = (-h - q) / r, b = (h - q) / r, l = min(a, b), u = max(a, b);
    s += step(max(max(l.x, l.y), max(l.z, .02)), min(u.x, min(u.y, u.z)));
  }
  return 1. - s / 3.;
}
void main() {
  vec3 n = normalize(vN), c = vC * vC, eye = normalize(uEye - vP);
  if (vK == 1) {
    float w = sin(vP.x * 4.2 + uTime * .9 + sin(vP.z * 3.)) * sin(vP.z * 8. - uTime * .7 + vP.x * .8);
    c = mix(c, vec3(.62, .82, .84), smoothstep(.74, .92, w) * .55);
    n = normalize(n + vec3(w * .05, 0., cos(vP.x * 5. + uTime) * .05));
  }
  vec4 l = uSunView * vec4(vP + n * .05, 1.); vec3 q = l.xyz * .5 + .5; q.z -= .0008;
  float sun = max(dot(n, uSun), 0.);
  if (sun > 0.) sun *= shade4(uShadow, q, 1.15) * busShade(vP + n * .02);
  float ao = open(vP, n);
  vec3 sky = mix(vec3(.34, .33, .33), vec3(.47, .57, .68), n.y * .5 + .5);
  vec3 lit = c * (sky * ao + vec3(1.62, 1.30, .88) * sun);
  if (vK == 1) lit += vec3(.9, .85, .7) * pow(max(dot(reflect(-uSun, n), eye), 0.), 60.) * .5;
  if (vK == 4) lit += (vec3(.55, .65, .7) * pow(1. - max(dot(n, eye), 0.), 3.) * .5 + vec3(1., .9, .7) * pow(max(dot(n, normalize(uSun + eye)), 0.), 40.) * step(.01, sun) * .5) * ao;
  if (vK == 2) lit = lit * .35 + c * vec3(1.05, .86, .56);
  if (vK == 8) lit = lit * .45 + c * .72;
  o = vec4(finish(lit), uAlpha);
}`;

const PATTERNS = `
float hash(float x) { return fract(sin(x * 12.9898) * 43758.5453); }
float groove(float x, float wide) { float f = fwidth(x), d = abs(fract(x - .5) - .5); return smoothstep(wide + f, wide, d) * clamp(.35 / max(f, .001) * .2, 0., 1.); }
vec3 pattern(int kind, vec3 p, vec3 n, vec3 c) {
  vec2 u = abs(n.z) > .5 ? p.xy : abs(n.y) > .5 ? p.xz : p.zy; bool flat_ = abs(n.y) > .5;
  if (kind == 5) { u /= vec2(.46, .2); float row = floor(u.y); u.x += .5 * mod(row, 2.); c *= .92 + .14 * hash(floor(u.x) + row * 7.3); return c * (1. - .38 * max(groove(u.x, .025), groove(u.y, .06))); }
  if (kind == 6) { float b = (flat_ ? u.y : u.x) / .44, k = floor(b); float along = (flat_ ? u.x : u.y) / 3.1 + hash(k) * 5.; c *= .82 + .3 * hash(k + 3.1 * floor(along)); return c * (1. - .55 * max(groove(b, .03), groove(along, .004))); }
  if (kind == 7) { u /= .64; float k = mod(floor(u.x) + floor(u.y), 2.); c *= mix(1., .42, k); return c * (1. - .3 * max(groove(u.x, .02), groove(u.y, .02))); }
  return c;
}`;

export const ROOM_FRAGMENT = `${HEAD}
in vec3 vP, vN, vC; flat in int vK; out vec4 o;
uniform mat4 uLampView; uniform vec4 uLamp, uTile; uniform vec3 uLampColor, uBounce, uEye; uniform float uOn, uDay; uniform sampler2DShadow uShadow;
${OCCLUSION}${SHADOW}${FINISH}${STAGE}${PATTERNS}
void main() {
  vec3 n = normalize(vN), c = pattern(vK, vP, n, vC * vC), eye = normalize(uEye - vP);
  float ao = open(vP, n);
  /* Light that comes in through the open side: it only models the shapes. */
  vec3 lit = c * uBounce * (.42 + .75 * max(dot(n, normalize(vec3(-.25, .55, .8))), 0.)) * ao;
  float day = smoothstep(-3.4, .1, vP.y) * uDay;
  lit += c * vec3(.62, .66, .66) * day * (.45 + .55 * max(n.y, 0.)) * ao;
  if (uOn > .001) {
    vec3 to = vec3(clamp(vP.x, uLamp.x - uLamp.w, uLamp.x + uLamp.w), uLamp.yz) - vP; float d = length(to); to /= d;
    vec4 l = uLampView * vec4(vP + n * .045, 1.); vec3 q = l.xyz / l.w; float s = 1.;
    if (l.w > .3 && all(lessThan(abs(q.xy), vec2(.985)))) s = shade4(uShadow, vec3((q.xy * .5 + .5) * uTile.xy + uTile.zw, q.z * .5 + .5 - .0012 / l.w), 1.6);
    float fall = 1. / (d * d + 3.2) * mix(1., .3, smoothstep(.0, .75, -to.y));
    float face = max((dot(n, to) + .12) / 1.12, 0.);
    lit += c * uLampColor * uOn * fall * face * s * mix(.6, 1., ao);
    if (vK == 4) lit += uLampColor * uOn * fall * s * (pow(max(dot(n, normalize(to + eye)), 0.), 34.) * .55 + pow(1. - max(dot(n, eye), 0.), 4.) * .10) * ao;
  }
  if (vK == 3) lit = c * (vec3(.10, .12, .14) + vec3(2.1, 1.62, 1.02) * uOn);
  if (vK == 8) lit = lit * .5 + c * (.2 + .42 * max(uOn, uDay));
  o = vec4(finish(staged(lit, vP.xy)), 1.);
}`;

export const EARTH_FRAGMENT = `${HEAD}
in vec3 vP, vN, vC; flat in int vK; out vec4 o;
uniform sampler2D uField, uNoise; uniform vec4 uFieldBox, uRooms[4], uWater; uniform vec2 uHalf; uniform float uReveal, uSunlit;
${FINISH}${STAGE}
float box(vec2 p, vec4 r) { vec2 q = max(r.xy - p, p - r.zw); return length(max(q, 0.)) + min(max(q.x, q.y), 0.); }
void main() {
  bool front = vN.z > .5; vec2 p = front ? vP.xy : vec2(vP.z * 1.13 + 40., vP.y); float y = p.y, beyond = front ? abs(vP.x) - uHalf.x : -1.;
  if (beyond > uReveal * 105. - .001 && beyond > 0.) discard;
  float room = 9., dug = 9.;
  if (front) {
    for (int i = 0; i < 4; i++) room = min(room, box(vP.xy, uRooms[i]));
    vec2 q = (vP.xy - uFieldBox.xy) / uFieldBox.zw;
    if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) dug = texture(uField, q).r * 3.2 - 1.6;
    if (min(room, dug) < -fwidth(vP.y)) discard;
  } else if (abs(vP.z - uWater.x) < uWater.y) {
    if (y > uWater.z) discard;
    if (y > -1.25) { o = vec4(finish(vec3(.10, .32, .37) * (1.1 + .5 * y)), 1.); return; }
  }
  /* Turned samples hide the grid of the noise. */
  mat2 turn = mat2(.8, .6, -.6, .8);
  vec4 a = texture(uNoise, p * .045), b = .5 * (texture(uNoise, p * .19 + .37) + texture(uNoise, turn * p * .27)), g = .5 * (texture(uNoise, turn * p * .9) + texture(uNoise, p * 1.37));
  float bend = (a.r - .5) * 1.1 + (a.g - .5) * .5, h = y + bend * smoothstep(0., -1.2, y);
  /* Turf, top soil, clay with gravel, then rock that turns into ink. */
  vec3 soil = vec3(.095, .052, .034), clay = vec3(.23, .125, .062), marl = vec3(.105, .115, .098), ink = vec3(.0052, .040, .076), deep = vec3(.0022, .0185, .034);
  vec3 c = soil * (.75 + .6 * b.g);
  c = mix(c, clay * (.72 + .55 * b.b), smoothstep(-.92, -1.02, h));
  c = mix(c, marl * (.70 + .6 * b.g), smoothstep(-1.98, -2.08, h));
  float rock = smoothstep(-2.95, -3.1, h);
  vec3 bed = mix(ink, deep, smoothstep(-6., -23., y));
  float layer = floor(h * .72 + a.b * .3);
  bed *= .86 + .32 * fract(sin(layer * 91.7) * 43.3) + .12 * (b.b - .5);
  bed *= 1. + .5 * smoothstep(.05, .0, abs(fract(h * .72 + a.b * .3) - .02)) * step(.3, b.r);
  c = mix(c, bed, rock);
  c *= .82 + .36 * g.a;
  float turf = smoothstep(-.2 - .16 * b.b - .1 * g.b, -.14 - .16 * b.b - .1 * g.b, y);
  c = mix(c, vec3(.175, .255, .095) * (.8 + .45 * g.b), turf);
  /* Beyond the block the drawing calms down: it is the background of the text. */
  float calm = smoothstep(-.6, 3.5, beyond);
  c = mix(c, mix(bed, mix(soil, ink, smoothstep(-.2, -3.4, y)), .55), calm * (1. - turf) * .85);
  /* Hatching marks cut rock, as in a section drawing. */
  float near = min(room, dug), hatch = abs(fract((p.x + p.y) * 2.1) - .5), f = fwidth((p.x + p.y) * 2.1);
  c += vec3(.008, .024, .031) * smoothstep(.07 + f, .07 - f, hatch) * rock * (.3 + .7 * smoothstep(1.7, .25, near)) * (1. - calm);
  c *= mix(.5, 1., smoothstep(.0, .85, near)) ;
  float light = mix(1., mix(1.35, .95, smoothstep(0., -9., y)), .8);
  vec3 sun = vec3(1.55, 1.32, 1.02) * uSunlit * (front ? 1. : vP.x > 0. ? .42 : 1.25) * exp(min(y, 0.) * .13);
  vec3 lit = c * (sun + light);
  /* Masonry around the rooms, plaster around the tunnels: both cut, so both pale. */
  float px = fwidth(vP.y) + fwidth(vP.x);
  float wall = smoothstep(.30 + px * .5, .30 - px * .5, room), lining = smoothstep(.13 + px * .5, .13 - px * .5, dug);
  lit = mix(lit, vec3(.40, .34, .26) * (.85 + .3 * g.b), max(lining * step(y, -.02) * .8, 0.));
  lit = mix(lit, vec3(.62, .54, .41) * (.82 + .16 * b.g + .2 * g.a), wall);
  /* The edge of the cut is smoothed by the samples of the pixel. */
  float cover = front ? clamp(min(room, dug) / max(fwidth(vP.y), .0001) + .5, 0., 1.) : 1.;
  o = vec4(finish(staged(lit, front ? vP.xy : vec2(vP.x, y))), cover);
}`;

export const CAPSULE_VERTEX = `${HEAD}
layout(location=0) in vec3 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aC;
layout(location=3) in vec4 iAt; layout(location=4) in vec4 iAlong; layout(location=5) in vec4 iUp; layout(location=6) in vec4 iPaint;
uniform mat4 uView;
out vec3 vP, vN, vC, vL; flat out vec4 vPaint; flat out int vK, vLight; flat out float vHollow;
void main() {
  vec3 x = normalize(iAlong.xyz), z = normalize(cross(x, iUp.xyz)), y = cross(z, x); mat3 m = mat3(x, y, z);
  vP = iAt.xyz + m * aP * iAt.w; vN = m * aN.xyz; vC = aC.rgb; vL = aP; vPaint = iPaint; vK = int(aN.w + .5); vLight = int(iAlong.w + .5); vHollow = iUp.w;
  gl_Position = uView * vec4(vP, 1.);
}`;

export const CAPSULE_FRAGMENT = `${HEAD}
in vec3 vP, vN, vC, vL; flat in vec4 vPaint; flat in int vK, vLight; flat in float vHollow; out vec4 o;
uniform vec4 uLamps[4]; uniform vec3 uLampColors[4], uBounces[4], uEye, uSun;
${FINISH}${STAGE}
void main() {
  bool painted = vK >= 3; vec3 n = normalize(vN) * (gl_FrontFacing ? 1. : -1.), eye = normalize(uEye - vP);
  if (vHollow > .5 && painted) { float a = atan(vL.z, vL.y - .35); if (vK == 4 && abs(vL.x) < .19 && abs(fract(a * 1.2732) - .5) < .33) discard; if (vK == 3) discard; }
  vec3 c = vC * vC; if (painted) c *= vPaint.rgb * vPaint.rgb;
  /* One dark ring for each attempt that failed. */
  if (vK == 4 && vPaint.a > .5) { float k = (vL.x + .15) / .1; if (k > 0. && k < min(vPaint.a, 3.) && fract(k) < .5) c = vec3(.01, .035, .06); }
  vec3 fill = normalize(vec3(-.25, .6, .76)), lit; vec3 glow = vec3(0.);
  if (vLight < 4) {
    vec4 lamp = uLamps[vLight]; vec3 to = vec3(clamp(vP.x, lamp.x - lamp.w, lamp.x + lamp.w), lamp.yz) - vP; float d = length(to); to /= d;
    vec3 power = uLampColors[vLight] / (d * d + 3.2);
    lit = c * (uBounces[vLight] * (.7 + 1.1 * max(dot(n, fill), 0.)) + power * max((dot(n, to) + .25) / 1.25, 0.));
    glow = power * pow(max(dot(n, normalize(to + eye)), 0.), 46.) * .8;
  } else if (vLight == 4) lit = c * (vec3(.38) + vec3(.62, .58, .5) * max(dot(n, fill), 0.));
  else lit = c * (mix(vec3(.34), vec3(.47, .57, .68), n.y * .5 + .5) + vec3(1.62, 1.30, .88) * max(dot(n, uSun), 0.));
  if (vK >= 3) lit += glow + vec3(.5, .5, .46) * pow(max(dot(n, normalize(fill + eye)), 0.), 60.) * .35;
  if (!gl_FrontFacing) lit *= .45;
  if (vLight < 5) lit = staged(lit, vP.xy);
  o = vec4(finish(lit), 1.);
}`;

export const DEPTH_VERTEX = `${HEAD}
layout(location=0) in vec3 aP; uniform mat4 uView, uModel;
void main() { gl_Position = uView * uModel * vec4(aP, 1.); }`;
export const DEPTH_FRAGMENT = `${HEAD}
void main() {}`;
