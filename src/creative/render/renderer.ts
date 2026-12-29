/**
 * Draws one of the two worlds: sky, landscape, a sea of clouds, wooden track, rider.
 * It knows nothing about scrolling, games or time. It receives a `Shot` and draws it.
 */
import { lookAt, multiply, perspective, project } from '../geometry/matrix.ts';
import { seededRandom } from '../geometry/numbers.ts';
import type { Track } from '../geometry/track.ts';
import type { Vec3 } from '../geometry/vec.ts';
import { BOX_FLOATS, buildRails, buildRing, buildTimber, RAIL_FLOATS, type Terrain } from './carpentry.ts';
import { NOISE_SIZE, noisePixels } from './noise.ts';
import { compilePrograms } from './programs.ts';
import type { ProgramName } from './shaders.ts';
import { nextTask, runInSlices } from './slices.ts';
import { canyon, CANYON_PERIOD, mountainRange } from './terrain.ts';
import type { WorldName } from './worlds.ts';

/** Something wooden that is already in the memory of the GPU. */
export interface Structure {
  /** How many boxes it has: boards, posts and braces. All of them go in one draw call. */
  readonly boxes: number;
  readonly timber: WebGLVertexArrayObject;
  readonly rails: { readonly mesh: WebGLVertexArrayObject; readonly count: number } | null;
  readonly startX: number;
  readonly endX: number;
}

export interface RiderPose {
  readonly position: Vec3;
  readonly tangent: Vec3;
  readonly normal: Vec3;
  /** Drawing on the sheet, 0 to 31. */
  readonly frame: number;
  readonly visible: boolean;
  /** 1 on the boards, 0 in the air. */
  readonly shadow: number;
}

export interface Portal {
  readonly centre: Vec3;
  readonly radii: readonly [number, number];
}

export interface Shot {
  readonly eye: Vec3;
  readonly target: Vec3;
  readonly fov: number;
  readonly shiftY: number;
  /** Direction towards the sun and its angular radius. */
  readonly sun: Vec3;
  readonly sunRadius: number;
  readonly time: number;
  /** Distance along the track up to which it is already built. */
  readonly assembled: number;
  readonly structures: readonly Structure[];
  readonly rider: RiderPose;
  readonly portal?: Portal;
  /** Height added to the landscape and to the clouds. */
  readonly floor?: number;
  /** Dust grains, four numbers each: position and life left. */
  readonly dust?: Float32Array;
}

export interface RendererOptions {
  readonly world: WorldName;
  /** Coarser landscape and shorter cloud rays, for phones. */
  readonly light: boolean;
}

export interface Renderer {
  addTrack(track: Track & Terrain, boardSpacing: number): Structure;
  addRing(x: number, y: number, radius: number): Structure;
  remove(structure: Structure): void;
  setRider(sheet: ImageBitmap): void;
  setPortalPicture(picture: TexImageSource): void;
  draw(shot: Shot): void;
  dispose(): void;
}

/** Side of the square drawing of the rider, in units of track. */
const RIDER_SIZE = 0.92;
/** Value of `assembled` for a track that is already built. */
export const FULLY_ASSEMBLED = 1e4;
export const MAX_GRAINS = 160;
const NEAR = 0.02;
const FAR = 400;

const TEXTURE = { noise: 0, rider: 1, portal: 2 } as const;

type Field = readonly [attribute: string, size: number, offset: number];
interface Layout {
  readonly buffer: WebGLBuffer;
  /** Numbers per vertex or per instance. */
  readonly stride: number;
  readonly perInstance?: boolean;
  readonly fields: readonly Field[];
}

/** The noise is the same for both worlds: it is worked out once. */
let sharedNoise: Promise<Uint8Array> | undefined;

function unitBox(): Float32Array {
  const data: number[] = [];
  for (const axis of [0, 1, 2]) {
    for (const sign of [-1, 1]) {
      const corner = (a: number, b: number): number[] => {
        const position = [0, 0, 0];
        const normal = [0, 0, 0];
        position[axis] = sign * 0.5;
        position[(axis + 1) % 3] = a * 0.5 * sign;
        position[(axis + 2) % 3] = b * 0.5;
        normal[axis] = sign;
        return [...position, ...normal];
      };
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) data.push(...corner(a, b));
    }
  }
  return new Float32Array(data);
}

function unitDisc(sides: number): Float32Array {
  const data = [0, 0];
  for (let i = 0; i <= sides; i++) data.push(Math.cos((i / sides) * Math.PI * 2), Math.sin((i / sides) * Math.PI * 2));
  return new Float32Array(data);
}

/** Returns null when the browser has no WebGL 2; the page then shows its still picture. */
export async function createRenderer(canvas: HTMLCanvasElement, { world, light }: RendererOptions): Promise<Renderer | null> {
  await nextTask(); // the first context of a page starts the graphics process: not in the task that builds the markup
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!context) return null;
  const gl = context;

  sharedNoise ??= runInSlices(noisePixels());
  const isCanyon = world === 'canyon';
  const landscape = isCanyon
    ? canyon(...((light ? [260, 90] : [460, 150]) as [number, number]))
    : mountainRange(...((light ? [200, 120] : [340, 200]) as [number, number]));
  const [programs, noise, terrain] = await Promise.all([compilePrograms(gl, world), sharedNoise, runInSlices(landscape)]);

  /* ---------- buffers, layouts and textures ---------- */

  const buffers = new Set<WebGLBuffer>();
  const layouts = new Set<WebGLVertexArrayObject>();
  const structureBuffers = new Map<Structure, readonly WebGLBuffer[]>();

  const upload = (data: Float32Array | Uint32Array, target: GLenum = gl.ARRAY_BUFFER): WebGLBuffer => {
    const buffer = gl.createBuffer();
    buffers.add(buffer);
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return buffer;
  };

  const layout = (program: ProgramName, parts: readonly Layout[], indexes?: WebGLBuffer): WebGLVertexArrayObject => {
    const array = gl.createVertexArray();
    layouts.add(array);
    gl.bindVertexArray(array);
    for (const { buffer, stride, perInstance = false, fields } of parts) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      for (const [name, size, offset] of fields) {
        const location = programs[program].attribute(name);
        if (location < 0) continue; // the compiler drops attributes the shader does not use
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
        gl.vertexAttribDivisor(location, perInstance ? 1 : 0);
      }
    }
    if (indexes) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexes);
    gl.bindVertexArray(null);
    return array;
  };

  const texture = (unit: number, filter: GLenum, wrap: GLenum): WebGLTexture => {
    const handle = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, handle);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return handle;
  };
  const singlePixel = (rgba: readonly number[]): void => {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
  };

  const textures = [texture(TEXTURE.noise, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT)];
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, NOISE_SIZE, NOISE_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, noise);
  gl.generateMipmap(gl.TEXTURE_2D);
  textures.push(texture(TEXTURE.rider, gl.LINEAR_MIPMAP_LINEAR, gl.CLAMP_TO_EDGE));
  singlePixel([0, 0, 0, 0]);
  textures.push(texture(TEXTURE.portal, gl.LINEAR, gl.CLAMP_TO_EDGE));
  singlePixel([214, 160, 130, 255]);
  await nextTask();

  /* ---------- the fixed parts of the world ---------- */

  const plane: Layout = { buffer: upload(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])), stride: 2, fields: [['aPlane', 2, 0]] };
  const screenMesh = { sky: layout('sky', [plane]), clouds: layout('clouds', [plane]) };
  const riderMesh = layout('rider', [plane]);
  const terrainMesh = layout(
    'terrain',
    [
      { buffer: upload(terrain.positions), stride: 3, fields: [['aPosition', 3, 0]] },
      { buffer: upload(terrain.normals), stride: 3, fields: [['aNormal', 3, 0]] },
    ],
    upload(terrain.indexes, gl.ELEMENT_ARRAY_BUFFER),
  );
  const DISC_SIDES = 64;
  const portalMesh = layout('portal', [{ buffer: upload(unitDisc(DISC_SIDES)), stride: 2, fields: [['aPlane', 2, 0]] }]);

  const random = seededRandom(5);
  const flakeCount = light ? 90 : 220;
  const flakePositions = Float32Array.from({ length: flakeCount * 3 }, () => random() * 40);
  const flakesMesh = layout('flakes', [{ buffer: upload(flakePositions), stride: 3, fields: [['aPosition', 3, 0]] }]);

  const dustBuffer = gl.createBuffer();
  buffers.add(dustBuffer);
  gl.bindBuffer(gl.ARRAY_BUFFER, dustBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, MAX_GRAINS * 4 * 4, gl.DYNAMIC_DRAW);
  const dustMesh = layout('dust', [{ buffer: dustBuffer, stride: 4, fields: [['aGrain', 4, 0]] }]);

  const boxCorners: Layout = { buffer: upload(unitBox()), stride: 6, fields: [['aVertex', 3, 0], ['aNormal', 3, 3]] };
  const BOX_VERTICES = 36;

  /* ---------- structures ---------- */

  const boxesLayout = (buffer: WebGLBuffer): WebGLVertexArrayObject =>
    layout('timber', [
      boxCorners,
      {
        buffer,
        stride: BOX_FLOATS,
        perInstance: true,
        fields: [['iPosition', 3, 0], ['iTangent', 3, 3], ['iSide', 3, 6], ['iSize', 3, 9], ['iColour', 3, 12], ['iExtra', 2, 15]],
      },
    ]);

  const keep = (structure: Structure, ...owned: WebGLBuffer[]): Structure => {
    structureBuffers.set(structure, owned);
    return structure;
  };

  function addTrack(track: Track & Terrain, boardSpacing: number): Structure {
    const timber = buildTimber(track, boardSpacing);
    const rails = buildRails(track);
    const boxBuffer = upload(timber);
    const railBuffer = upload(rails.vertices);
    const railIndexes = upload(rails.indexes, gl.ELEMENT_ARRAY_BUFFER);
    const railFields: Field[] = [['aPosition', 3, 0], ['aNormal', 3, 3], ['aDistance', 1, 6]];
    const structure: Structure = {
      boxes: timber.length / BOX_FLOATS,
      timber: boxesLayout(boxBuffer),
      rails: { mesh: layout('rails', [{ buffer: railBuffer, stride: RAIL_FLOATS, fields: railFields }], railIndexes), count: rails.indexes.length },
      startX: track.points[0]!.position[0],
      endX: track.points.at(-1)!.position[0],
    };
    return keep(structure, boxBuffer, railBuffer, railIndexes);
  }

  function addRing(x: number, y: number, radius: number): Structure {
    const boxes = buildRing(x, y, radius);
    const buffer = upload(boxes);
    return keep({ boxes: boxes.length / BOX_FLOATS, timber: boxesLayout(buffer), rails: null, startX: x, endX: x }, buffer);
  }

  function remove(structure: Structure): void {
    for (const array of [structure.timber, structure.rails?.mesh]) {
      if (!array) continue;
      gl.deleteVertexArray(array);
      layouts.delete(array);
    }
    for (const buffer of structureBuffers.get(structure) ?? []) {
      gl.deleteBuffer(buffer);
      buffers.delete(buffer);
    }
    structureBuffers.delete(structure);
  }

  /* ---------- one frame ---------- */

  function draw(shot: Shot): void {
    const width = canvas.width;
    const height = canvas.height;
    const aspect = width / height;
    const halfHeight = Math.tan(shot.fov / 2);
    const view = lookAt(shot.eye, shot.target);
    const viewProjection = multiply(perspective(shot.fov, aspect, NEAR, FAR, shot.shiftY), view);

    let uniforms: ReadonlyMap<string, WebGLUniformLocation>;
    const at = (name: string): WebGLUniformLocation | null => uniforms.get(name) ?? null;
    const use = (name: ProgramName): void => {
      const program = programs[name];
      uniforms = program.uniforms;
      gl.useProgram(program.handle);
      gl.uniformMatrix4fv(at('uViewProjection'), false, viewProjection);
      gl.uniform3fv(at('uCamera'), shot.eye);
      gl.uniform3fv(at('uSun'), shot.sun);
      gl.uniform1f(at('uTime'), shot.time);
      gl.uniform1f(at('uFloor'), shot.floor ?? 0);
      gl.uniform1i(at('uNoise'), TEXTURE.noise);
    };

    gl.viewport(0, 0, width, height);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    // Nearest things first: whatever they cover, the expensive clouds behind do not have to work out.
    use('timber');
    gl.uniform1f(at('uAssembled'), shot.assembled);
    gl.uniform4f(at('uShadow'), ...shot.rider.position, shot.rider.shadow);
    for (const { timber, boxes } of shot.structures) {
      gl.bindVertexArray(timber);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, BOX_VERTICES, boxes);
    }

    use('rails');
    gl.uniform1f(at('uAssembled'), shot.assembled);
    for (const { rails } of shot.structures) {
      if (!rails) continue;
      gl.bindVertexArray(rails.mesh);
      gl.drawElements(gl.TRIANGLES, rails.count, gl.UNSIGNED_INT, 0);
    }

    use('terrain');
    gl.bindVertexArray(terrainMesh);
    const period = Math.floor((shot.eye[0] + 40) / CANYON_PERIOD);
    for (const shift of isCanyon ? [(period - 1) * CANYON_PERIOD, period * CANYON_PERIOD] : [0]) {
      gl.uniform1f(at('uShift'), shift);
      gl.drawElements(gl.TRIANGLES, terrain.indexes.length, gl.UNSIGNED_INT, 0);
    }

    if (shot.portal) {
      const { centre, radii } = shot.portal;
      const seen = project(viewProjection, centre);
      const holeHeight = Math.abs((radii[1] / halfHeight / Math.max(NEAR, seen.depth)) * height);
      const coverHeight = Math.max(height, (width * 9) / 16);
      // The picture starts the size of the hole and ends the size of the screen, centred on it.
      const growth = Math.min(1, (holeHeight * 1.3) / coverHeight);
      const centred = growth ** 8;
      use('portal');
      gl.uniform1i(at('uPicture'), TEXTURE.portal);
      gl.uniform3fv(at('uCentre'), centre);
      gl.uniform2f(at('uRadii'), radii[0], radii[1]);
      gl.uniform2f(at('uPictureCentre'), (seen.x * 0.5 * (1 - centred) + 0.5) * width, (seen.y * 0.5 * (1 - centred) + 0.5) * height);
      gl.uniform2f(at('uScreen'), width, height);
      gl.uniform1f(at('uPictureHeight'), coverHeight * growth);
      gl.bindVertexArray(portalMesh);
      gl.drawArrays(gl.TRIANGLE_FAN, 0, DISC_SIDES + 2);
    }

    for (const name of ['clouds', 'sky'] as const) {
      use(name);
      const wide = halfHeight * aspect;
      const lift = halfHeight * shot.shiftY;
      gl.uniform3f(at('uRight'), view[0]! * wide, view[4]! * wide, view[8]! * wide);
      gl.uniform3f(at('uUp'), view[1]! * halfHeight, view[5]! * halfHeight, view[9]! * halfHeight);
      gl.uniform3f(at('uForward'), view[1]! * lift - view[2]!, view[5]! * lift - view[6]!, view[9]! * lift - view[10]!);
      gl.uniform1f(at('uSunRadius'), shot.sunRadius);
      gl.uniform1f(at('uSteps'), light ? 16 : 30);
      gl.bindVertexArray(screenMesh[name]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // colours arrive already multiplied by their opacity
    gl.depthMask(false);

    if (shot.rider.visible) {
      use('rider');
      gl.uniform1i(at('uSheet'), TEXTURE.rider);
      gl.uniform3fv(at('uPosition'), shot.rider.position);
      gl.uniform3fv(at('uTangent'), shot.rider.tangent);
      gl.uniform3fv(at('uNormal'), shot.rider.normal);
      gl.uniform1f(at('uSize'), RIDER_SIZE);
      gl.uniform2f(at('uCell'), shot.rider.frame % 8, Math.floor(shot.rider.frame / 8));
      gl.bindVertexArray(riderMesh);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    if (shot.dust?.length) {
      const grains = Math.min(MAX_GRAINS, shot.dust.length / 4);
      use('dust');
      gl.bindBuffer(gl.ARRAY_BUFFER, dustBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, shot.dust, 0, grains * 4);
      gl.uniform1f(at('uPixels'), (height / halfHeight) * 0.5);
      gl.bindVertexArray(dustMesh);
      gl.drawArrays(gl.POINTS, 0, grains);
    }

    use('flakes');
    gl.uniform1f(at('uPixels'), height);
    gl.bindVertexArray(flakesMesh);
    gl.drawArrays(gl.POINTS, 0, flakeCount);

    gl.depthMask(true);
    gl.bindVertexArray(null);
  }

  return {
    addTrack,
    addRing,
    remove,
    draw,
    setRider(sheet) {
      gl.activeTexture(gl.TEXTURE0 + TEXTURE.rider);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
      gl.generateMipmap(gl.TEXTURE_2D);
    },
    setPortalPicture(picture) {
      gl.activeTexture(gl.TEXTURE0 + TEXTURE.portal);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, picture);
    },
    dispose() {
      for (const array of layouts) gl.deleteVertexArray(array);
      for (const buffer of buffers) gl.deleteBuffer(buffer);
      for (const handle of textures) gl.deleteTexture(handle);
      for (const program of Object.values(programs)) gl.deleteProgram(program.handle);
      // Browsers allow only a few live contexts per page: give this one back now, not when the collector runs.
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
