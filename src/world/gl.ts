/** Thin helpers over WebGL2. Everything created here is remembered, so that one call frees it all. */
import { VERTEX_BYTES, type Mesh } from './mesh.ts';

export interface Program { readonly use: () => void; readonly at: (name: string) => WebGLUniformLocation | null; readonly ready: () => boolean }

/** A mesh on the graphics card. */
export interface Piece { readonly array: WebGLVertexArrayObject; readonly buffer: WebGLBuffer; count: number }

export class Device {
  private readonly garbage: (() => void)[] = [];
  private readonly parallel: { COMPLETION_STATUS_KHR: number } | null;
  readonly gl: WebGL2RenderingContext;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.parallel = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
  }

  /** Starts compiling and returns at once; `ready` says when the driver has finished, without waiting for it. */
  program(vertex: string, fragment: string): Program {
    const { gl } = this;
    const program = gl.createProgram();
    const shaders = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] .map(([type, source]) => {
      const shader = gl.createShader(type as number) as WebGLShader;
      gl.shaderSource(shader, source as string);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      return shader;
    });
    gl.linkProgram(program);
    this.garbage.push(() => gl.deleteProgram(program));
    const places = new Map<string, WebGLUniformLocation | null>();
    let checked = false;
    return {
      ready: () => {
        if (!checked && this.parallel && !gl.getProgramParameter(program, this.parallel.COMPLETION_STATUS_KHR)) return false;
        if (!checked) {
          checked = true;
          if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(shaders.map((s) => gl.getShaderInfoLog(s)).join('\n') || gl.getProgramInfoLog(program) || 'Shader failed');
          for (const s of shaders) gl.deleteShader(s);
        }
        return true;
      },
      use: () => gl.useProgram(program),
      at: (name) => {
        let place = places.get(name);
        if (place === undefined) { place = gl.getUniformLocation(program, name); places.set(name, place); }
        return place;
      },
    };
  }

  piece(mesh?: Mesh): Piece {
    const { gl } = this;
    const piece: Piece = { array: gl.createVertexArray(), buffer: gl.createBuffer(), count: 0 };
    gl.bindVertexArray(piece.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, piece.buffer);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, VERTEX_BYTES, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, false, VERTEX_BYTES, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, VERTEX_BYTES, 16);
    gl.bindVertexArray(null);
    this.garbage.push(() => { gl.deleteVertexArray(piece.array); gl.deleteBuffer(piece.buffer); });
    if (mesh) this.fill(piece, mesh);
    return piece;
  }

  fill(piece: Piece, mesh: Mesh): void {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, piece.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.data(), gl.STATIC_DRAW);
    piece.count = mesh.count;
  }

  draw(piece: Piece, start = 0, count = piece.count): void {
    if (count <= 0) return;
    this.gl.bindVertexArray(piece.array);
    this.gl.drawArrays(this.gl.TRIANGLES, start, count);
  }

  /** Adds four instanced vectors to a piece, from attribute 3 on. */
  instanced(piece: Piece, bytes: number): WebGLBuffer {
    const { gl } = this;
    const buffer = gl.createBuffer();
    gl.bindVertexArray(piece.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.DYNAMIC_DRAW);
    for (let k = 0; k < 4; k++) { gl.enableVertexAttribArray(3 + k); gl.vertexAttribPointer(3 + k, 4, gl.FLOAT, false, 64, k * 16); gl.vertexAttribDivisor(3 + k, 1); }
    gl.bindVertexArray(null);
    this.garbage.push(() => gl.deleteBuffer(buffer));
    return buffer;
  }

  texture(target: number, build: (gl: WebGL2RenderingContext) => void, settings: readonly (readonly [number, number])[]): WebGLTexture {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(target, texture);
    build(gl);
    for (const [name, value] of settings) gl.texParameteri(target, name, value);
    gl.bindTexture(target, null);
    this.garbage.push(() => gl.deleteTexture(texture));
    return texture;
  }

  /** A square depth map that shaders can compare against, with its framebuffer. */
  shadowMap(size: number): { readonly texture: WebGLTexture; readonly frame: WebGLFramebuffer; readonly size: number } {
    const { gl } = this;
    const texture = this.texture(gl.TEXTURE_2D, () => gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size), [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL],
    ]);
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.garbage.push(() => gl.deleteFramebuffer(frame));
    return { texture, frame, size };
  }

  bind(unit: number, target: number, texture: WebGLTexture): void {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(target, texture);
  }

  dispose(): void { for (const free of this.garbage.splice(0)) free(); }
}
