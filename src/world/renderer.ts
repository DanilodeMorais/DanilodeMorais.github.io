/** Turns the model into pictures. Holds everything that lives on the graphics card; knows nothing about time or input. */
import type { JunctionId } from '../contracts.ts';
import { CAPSULE_FLOATS, MAX_CAPSULES, buildCapsule } from './capsules.ts';
import { buildFaces, bury, digTunnels, noiseTexture, occupancy, type Volume } from './earth.ts';
import { Device, type Piece, type Program } from './gl.ts';
import { BACK, FACE, FIELD_REACH, HALF, ROOMS, ROOM_BACK, ROOM_NAMES, openings, tunnelField, type DugRoom } from './layout.ts';
import { add, identity, lookAt, multiply, normalize, orthographic, perspective, project, type Mat4, type V3 } from './math.ts';
import { PALETTE } from './palette.ts';
import { LAMPS, buildRooms, type PartName } from './rooms.ts';
import { CAPSULE_FRAGMENT, CAPSULE_VERTEX, DEPTH_FRAGMENT, DEPTH_VERTEX, EARTH_FRAGMENT, ROOM_FRAGMENT, SOLID_VERTEX, TOWN_FRAGMENT } from './shaders.ts';
import { RIVER, buildBus, buildTown } from './town.ts';

export const SUN: V3 = normalize([-0.64, 0.55, 0.45]);
const SUN_MAP = 2048;
const LAMP_MAP = 2048;
const LAMP_FOV = 2.35;

/** A build that says 'wait' has nothing to do until the graphics card has finished something. */
export type Pace = void | 'wait';

/** What changes from one frame to the next. */
export interface Frame {
  readonly view: Mat4;
  readonly eye: V3;
  readonly time: number;
  /** 0 to 1: how far the cut has opened beyond the block. */
  readonly reveal: number;
  /** Daylight on the face of the cut. */
  readonly sunlit: number;
  readonly lamps: readonly number[];
  /** The part of the section on stage (x0, y0, x1, y1), how dark the rest is, and over what distance it gets dark on each side. */
  readonly stage: { readonly box: readonly [number, number, number, number]; readonly amount: number; readonly feather: readonly [number, number, number, number] };
  readonly bus: { readonly model: Mat4; readonly at: V3; readonly way: readonly [number, number]; readonly size: number };
  readonly parts: Readonly<Record<PartName, Mat4>>;
  readonly keys: number;
  readonly volumes: number;
  /** Children already on the bus are not at the stop. */
  readonly boarded: ReadonlySet<JunctionId>;
  readonly capsules: { readonly data: Float32Array; readonly count: number };
  readonly routeShown: number;
  /** The previous route sinks into the street: 0 there, 1 gone. */
  readonly oldRoute: number;
  readonly highlight: number;
}

interface Part { readonly room: DugRoom; readonly piece: Piece }
interface Underground {
  readonly rooms: Readonly<Record<DugRoom, Piece>>;
  readonly tunnel: Piece; readonly faces: Piece; readonly capsule: Piece; readonly instances: WebGLBuffer;
  readonly keys: Piece; readonly keyEach: number; readonly keyTotal: number;
  readonly volumes: Piece; readonly volumeEach: number; readonly volumeTotal: number;
  readonly parts: ReadonlyMap<PartName, Part>;
  readonly volume: WebGLTexture; readonly volumeBox: Volume;
  readonly field: WebGLTexture; readonly fieldBox: readonly number[]; readonly noise: WebGLTexture;
  readonly lampMap: ReturnType<Device['shadowMap']>; readonly lampViews: Readonly<Record<DugRoom, Mat4>>;
  readonly roomProgram: Program; readonly earthProgram: Program; readonly capsuleProgram: Program;
}

export class Renderer {
  readonly device: Device;
  /** Rewritten when the visitor changes the route. */
  route!: Piece; routeBefore!: Piece; barriers!: Piece; lid!: Piece; thread!: Piece;
  private town!: Piece; private children!: Piece; private bus!: Piece;
  private groups: ReadonlyMap<JunctionId, readonly [number, number]> = new Map();
  private townProgram!: Program; private depthProgram!: Program;
  private townVolume!: WebGLTexture; private townBox!: Volume;
  private sunMap!: ReturnType<Device['shadowMap']>;
  private below: Underground | null = null;
  /** The sun only moves things that were built: the map is drawn again when barriers come or go. */
  sunMapStale = true;
  drawCalls = 0;
  private readonly sunView: Mat4;
  private readonly identity = identity();

  constructor(gl: WebGL2RenderingContext) {
    this.device = new Device(gl);
    this.sunView = sunViewFor();
  }

  /** Builds in slices. Each `yield` is a chance to give the page its thread back. */
  *build(mode: 'section' | 'town'): Generator<Pace, void> {
    const { device } = this;
    const { gl } = device;
    this.townProgram = device.program(SOLID_VERTEX, TOWN_FRAGMENT);
    this.depthProgram = device.program(DEPTH_VERTEX, DEPTH_FRAGMENT);
    const section = mode === 'section';
    const programs = section ? {
      roomProgram: device.program(SOLID_VERTEX, ROOM_FRAGMENT),
      earthProgram: device.program(SOLID_VERTEX, EARTH_FRAGMENT),
      capsuleProgram: device.program(CAPSULE_VERTEX, CAPSULE_FRAGMENT),
    } : null;
    yield;
    const field = section ? yield* tunnelField() : null;
    yield;
    const trenches = field ? openings(field, -HALF, HALF, (x) => [x, -0.02]) : [];
    const town = yield* buildTown(trenches, !section);
    const rooms = field ? yield* buildRooms(field) : null;
    // The rail that runs in the open air belongs to the town: the sun lights it.
    if (rooms) town.solid.append(rooms.surface);
    yield;
    const townBox = yield* occupancy([town.solid], [-HALF - 0.4, -1, BACK - 0.4], [HALF + 0.4, 3.4, FACE + 0.4], 0.2);
    this.townBox = townBox;
    this.townVolume = this.volumeTexture(townBox);
    yield;
    this.town = device.piece(town.solid);
    this.children = device.piece(town.children);
    this.groups = town.groups;
    this.bus = device.piece(buildBus());
    this.route = device.piece(); this.routeBefore = device.piece(); this.barriers = device.piece(); this.lid = device.piece(); this.thread = device.piece();
    this.sunMap = device.shadowMap(SUN_MAP);
    yield;

    if (field && rooms && programs) {
      yield* digTunnels(rooms.tunnel, field);
      yield;
      bury(rooms.tunnel, field);
      yield;
      const box = yield* occupancy([rooms.tunnel, ...ROOM_NAMES.map((name) => rooms.solid[name])], [-HALF - 0.4, -21.4, ROOM_BACK - 0.4], [HALF + 0.4, 0.4, FACE + 0.3], 0.2);
      const volume = this.volumeTexture(box);
      yield;
      const capsule = device.piece(buildCapsule());
      const parts = new Map<PartName, Part>();
      for (const [name, { room, mesh }] of Object.entries(rooms.parts)) parts.set(name as PartName, { room, piece: device.piece(mesh) });
      const pieces = {} as Record<DugRoom, Piece>;
      const lampViews = {} as Record<DugRoom, Mat4>;
      for (const name of ROOM_NAMES) {
        pieces[name] = device.piece(rooms.solid[name]);
        const at = LAMPS[name].at;
        lampViews[name] = multiply(perspective(LAMP_FOV, 1, 0.35, 16), lookAt(at, add(at, [0, -1, -0.62])));
        yield;
      }
      const texels = new Uint8Array(field.values.length);
      field.values.forEach((d, i) => { texels[i] = Math.max(0, Math.min(255, Math.round(((d + FIELD_REACH) / (2 * FIELD_REACH)) * 255))); });
      const linear = [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const;
      const noise = yield* noiseTexture(256);
      yield;
      const keys = device.piece(rooms.keys.mesh);
      const volumes = device.piece(rooms.volumes.mesh);
      const tunnel = device.piece(rooms.tunnel);
      yield;
      const lampMap = device.shadowMap(LAMP_MAP);
      yield;
      this.below = {
        rooms: pieces, tunnel, faces: device.piece(buildFaces()), capsule, instances: device.instanced(capsule, CAPSULE_FLOATS * MAX_CAPSULES * 4),
        keys, keyEach: rooms.keys.each, keyTotal: rooms.keys.total,
        volumes, volumeEach: rooms.volumes.each, volumeTotal: rooms.volumes.total,
        parts, volume, volumeBox: box,
        field: device.texture(gl.TEXTURE_2D, () => {
          gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, field.columns, field.rows, 0, gl.RED, gl.UNSIGNED_BYTE, texels);
        }, linear),
        // Texel centres sit on the grid points, hence the half cell.
        fieldBox: [field.x0 - field.cell / 2, field.y0 - field.cell / 2, field.columns * field.cell, field.rows * field.cell],
        noise: device.texture(gl.TEXTURE_2D, () => {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, noise);
          gl.generateMipmap(gl.TEXTURE_2D);
        }, [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]),
        lampMap, lampViews, ...programs,
      };
    }
    const all = [this.townProgram, this.depthProgram, ...(programs ? Object.values(programs) : [])];
    while (!all.every((p) => p.ready())) yield 'wait';
    if (this.below) { yield; this.drawLampMap(this.below); }
  }

  private volumeTexture(v: Volume): WebGLTexture {
    const { gl } = this.device;
    const parameters = [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE],
    ] as const;
    return this.device.texture(gl.TEXTURE_3D, () => {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, ...v.size, 0, gl.RED, gl.UNSIGNED_BYTE, v.data);
      gl.generateMipmap(gl.TEXTURE_3D);
    }, parameters);
  }

  private piece(piece: Piece, start = 0, count = piece.count): void { if (count > 0) { this.device.draw(piece, start, count); this.drawCalls++; } }

  /** The rooms never change shape, so their lamps throw their shadows once. */
  private drawLampMap(below: Underground): void {
    const { gl } = this.device;
    const half = LAMP_MAP / 2;
    gl.bindFramebuffer(gl.FRAMEBUFFER, below.lampMap.frame);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
    gl.viewport(0, 0, LAMP_MAP, LAMP_MAP);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    this.depthProgram.use();
    gl.uniformMatrix4fv(this.depthProgram.at('uModel'), false, this.identity);
    ROOM_NAMES.forEach((name, i) => {
      gl.viewport((i % 2) * half, (i >> 1) * half, half, half);
      gl.uniformMatrix4fv(this.depthProgram.at('uView'), false, below.lampViews[name]);
      this.piece(below.rooms[name]);
    });
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private drawSunMap(): void {
    const { gl } = this.device;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sunMap.frame);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.2, 2);
    gl.viewport(0, 0, SUN_MAP, SUN_MAP);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    this.depthProgram.use();
    gl.uniformMatrix4fv(this.depthProgram.at('uModel'), false, this.identity);
    gl.uniformMatrix4fv(this.depthProgram.at('uView'), false, this.sunView);
    this.piece(this.town);
    this.piece(this.children);
    this.piece(this.barriers);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.sunMapStale = false;
  }

  draw(frame: Frame, width: number, height: number): void {
    const { gl } = this.device;
    this.drawCalls = 0;
    if (this.sunMapStale) this.drawSunMap();
    const { below } = this;
    gl.viewport(0, 0, width, height);
    if (below) gl.clearColor(...PALETTE.air, 1); else gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND);
    if (below) this.drawBelow(below, frame);
    if (seen(frame.view, -HALF, HALF, -0.5, 3.2, BACK, FACE)) this.drawTown(frame);
    if (below) {
      const p = below.earthProgram;
      p.use();
      gl.uniformMatrix4fv(p.at('uView'), false, frame.view);
      gl.uniformMatrix4fv(p.at('uModel'), false, this.identity);
      this.device.bind(0, gl.TEXTURE_2D, below.field); gl.uniform1i(p.at('uField'), 0);
      this.device.bind(1, gl.TEXTURE_2D, below.noise); gl.uniform1i(p.at('uNoise'), 1);
      gl.uniform4fv(p.at('uFieldBox'), below.fieldBox);
      gl.uniform4fv(p.at('uRooms'), ROOM_NAMES.flatMap((name) => { const r = ROOMS[name]; return [r.x0, r.floor, r.x1, r.ceiling]; }));
      gl.uniform4f(p.at('uWater'), RIVER.z, RIVER.half, RIVER.water, 0);
      gl.uniform2f(p.at('uHalf'), HALF, FACE);
      gl.uniform1f(p.at('uReveal'), frame.reveal);
      gl.uniform1f(p.at('uSunlit'), frame.sunlit);
      this.stage(p, frame);
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.colorMask(true, true, true, false);
      this.piece(below.faces);
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.colorMask(true, true, true, true);
    }
    gl.bindVertexArray(null);
  }

  private drawTown(frame: Frame): void {
    const { gl } = this.device;
    const p = this.townProgram;
    p.use();
    gl.uniformMatrix4fv(p.at('uView'), false, frame.view);
    gl.uniformMatrix4fv(p.at('uModel'), false, this.identity);
    gl.uniformMatrix4fv(p.at('uSunView'), false, this.sunView);
    gl.uniform3f(p.at('uSun'), ...SUN);
    gl.uniform3f(p.at('uEye'), ...frame.eye);
    gl.uniform1f(p.at('uTime'), frame.time);
    gl.uniform1f(p.at('uAlpha'), 1);
    gl.uniform4f(p.at('uBus'), ...frame.bus.at, frame.bus.size);
    gl.uniform2f(p.at('uBusWay'), ...frame.bus.way);
    this.volume(p, this.townVolume, this.townBox);
    this.device.bind(1, gl.TEXTURE_2D, this.sunMap.texture); gl.uniform1i(p.at('uShadow'), 1);
    this.piece(this.town);
    for (const [id, [start, count]] of this.groups) if (!frame.boarded.has(id)) this.piece(this.children, start, count);
    this.piece(this.barriers);
    this.piece(this.route, 0, Math.floor((this.route.count / 24) * frame.routeShown) * 24);
    if (frame.oldRoute < 1 && this.routeBefore.count > 0) {
      const sink = identity();
      sink[13] = -frame.oldRoute * 0.13;
      gl.uniformMatrix4fv(p.at('uModel'), false, sink);
      this.piece(this.routeBefore);
    }
    // The bus carries its own shadow test, so it must not shade itself.
    gl.uniform4f(p.at('uBus'), 0, 0, 0, 0);
    gl.uniformMatrix4fv(p.at('uModel'), false, frame.bus.model);
    if (frame.bus.size > 0.01) this.piece(this.bus);
    if (frame.highlight > 0.01 && this.lid.count > 0) {
      gl.uniformMatrix4fv(p.at('uModel'), false, this.identity);
      gl.uniform1f(p.at('uAlpha'), 0.9 * frame.highlight);
      gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.piece(this.lid);
      gl.disable(gl.BLEND);
    }
  }

  private stage(p: Program, { stage }: Frame): void {
    this.device.gl.uniform4f(p.at('uStage'), ...stage.box);
    this.device.gl.uniform4f(p.at('uFeather'), ...stage.feather);
    this.device.gl.uniform1f(p.at('uStaged'), stage.amount);
  }

  private volume(p: Program, texture: WebGLTexture, box: Volume): void {
    const { gl } = this.device;
    this.device.bind(0, gl.TEXTURE_3D, texture);
    gl.uniform1i(p.at('uVolume'), 0);
    gl.uniform3f(p.at('uVolumeLow'), ...box.origin);
    gl.uniform3f(p.at('uVolumeSize'), box.size[0] * box.cell, box.size[1] * box.cell, box.size[2] * box.cell);
  }

  private drawBelow(below: Underground, frame: Frame): void {
    const { gl } = this.device;
    const p = below.roomProgram;
    p.use();
    gl.uniformMatrix4fv(p.at('uView'), false, frame.view);
    gl.uniform3f(p.at('uEye'), ...frame.eye);
    this.stage(p, frame);
    this.volume(p, below.volume, below.volumeBox);
    this.device.bind(1, gl.TEXTURE_2D, below.lampMap.texture); gl.uniform1i(p.at('uShadow'), 1);
    ROOM_NAMES.forEach((name, i) => {
      const box = ROOMS[name];
      if (!seen(frame.view, box.x0, box.x1, box.floor, box.ceiling, ROOM_BACK, FACE)) return;
      const lamp = LAMPS[name];
      const on = frame.lamps[i] ?? 1;
      gl.uniform4f(p.at('uLamp'), ...lamp.at, lamp.span);
      gl.uniform3f(p.at('uLampColor'), lamp.color[0] * lamp.power, lamp.color[1] * lamp.power, lamp.color[2] * lamp.power);
      gl.uniform3f(p.at('uBounce'), ...bounceOf(name, on));
      gl.uniform1f(p.at('uOn'), on);
      gl.uniform1f(p.at('uDay'), 0);
      gl.uniformMatrix4fv(p.at('uLampView'), false, below.lampViews[name]);
      gl.uniform4f(p.at('uTile'), 0.5, 0.5, (i % 2) * 0.5, (i >> 1) * 0.5);
      gl.uniformMatrix4fv(p.at('uModel'), false, this.identity);
      this.piece(below.rooms[name]);
      if (name === 'gate') this.piece(below.keys, 0, Math.min(below.keyTotal, frame.keys) * below.keyEach);
      if (name === 'ledger') this.piece(below.volumes, 0, Math.min(below.volumeTotal, frame.volumes) * below.volumeEach);
      if (name === 'worker') this.piece(this.thread);
      for (const [part, { room, piece }] of below.parts) {
        if (room !== name) continue;
        gl.uniformMatrix4fv(p.at('uModel'), false, frame.parts[part]);
        this.piece(piece);
      }
    });
    gl.uniform1f(p.at('uOn'), 0);
    gl.uniform1f(p.at('uDay'), 1);
    gl.uniform3f(p.at('uBounce'), 0.62, 0.6, 0.56);
    gl.uniformMatrix4fv(p.at('uModel'), false, this.identity);
    this.piece(below.tunnel);

    const { count, data } = frame.capsules;
    if (count === 0) return;
    const c = below.capsuleProgram;
    c.use();
    gl.disable(gl.CULL_FACE);
    gl.uniformMatrix4fv(c.at('uView'), false, frame.view);
    gl.uniform3f(c.at('uEye'), ...frame.eye);
    this.stage(c, frame);
    gl.uniform3f(c.at('uSun'), ...SUN);
    gl.uniform4fv(c.at('uLamps'), ROOM_NAMES.flatMap((name) => [...LAMPS[name].at, LAMPS[name].span]));
    gl.uniform3fv(c.at('uLampColors'), ROOM_NAMES.flatMap((name, i) => LAMPS[name].color.map((k) => k * LAMPS[name].power * (frame.lamps[i] ?? 1))));
    gl.uniform3fv(c.at('uBounces'), ROOM_NAMES.flatMap((name, i) => bounceOf(name, frame.lamps[i] ?? 1)));
    gl.bindBuffer(gl.ARRAY_BUFFER, below.instances);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * CAPSULE_FLOATS);
    gl.bindVertexArray(below.capsule.array);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, below.capsule.count, count);
    this.drawCalls++;
    gl.enable(gl.CULL_FACE);
  }

  dispose(): void { this.device.dispose(); }
}

/** With the lamp out only a little blue light from the tunnels is left. */
function bounceOf(room: DugRoom, on: number): [number, number, number] {
  const { bounce } = LAMPS[room];
  const dark: V3 = [0.055, 0.085, 0.115];
  return [dark[0] + bounce[0] * on, dark[1] + bounce[1] * on, dark[2] + bounce[2] * on];
}

/** The sun sees exactly the block of the town, whatever its size. */
function sunViewFor(): Mat4 {
  const turn = lookAt(SUN, [0, 0, 0]);
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const x of [-HALF, HALF]) for (const y of [-1.4, 3.2]) for (const z of [BACK, FACE]) {
    const p = project(turn, [x, y, z]);
    for (let k = 0; k < 3; k++) { low[k] = Math.min(low[k] as number, p[k] as number); high[k] = Math.max(high[k] as number, p[k] as number); }
  }
  return multiply(orthographic(low[0] as number, high[0] as number, low[1] as number, high[1] as number, -(high[2] as number) - 1, -(low[2] as number) + 1), turn);
}

/** Whether any part of a box can be on screen. */
function seen(view: Mat4, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): boolean {
  const out = [0, 0, 0, 0];
  for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
    const p = project(view, [x, y, z]);
    if (p[3] <= 0) return true;
    if (p[0] < -1) out[0] = (out[0] as number) + 1;
    if (p[0] > 1) out[1] = (out[1] as number) + 1;
    if (p[1] < -1) out[2] = (out[2] as number) + 1;
    if (p[1] > 1) out[3] = (out[3] as number) + 1;
  }
  return out.every((n) => n < 8);
}
