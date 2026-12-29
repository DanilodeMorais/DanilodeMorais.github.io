/** Compiles all the shaders of a world without freezing the page. */
import { PROGRAMS, shaderSources, type ProgramName } from './shaders.ts';
import { nextTask } from './slices.ts';
import type { WorldName } from './worlds.ts';

export interface Program {
  readonly handle: WebGLProgram;
  readonly uniforms: ReadonlyMap<string, WebGLUniformLocation>;
  attribute(name: string): number;
}

export type Programs = Readonly<Record<ProgramName, Program>>;

interface Pending {
  readonly name: ProgramName;
  readonly handle: WebGLProgram;
  readonly shaders: readonly WebGLShader[];
}

function start(gl: WebGL2RenderingContext, name: ProgramName, sources: readonly [string, string]): Pending {
  const handle = gl.createProgram();
  const shaders = ([gl.VERTEX_SHADER, gl.FRAGMENT_SHADER] as const).map((type, i) => {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('The WebGL context was lost while compiling');
    gl.shaderSource(shader, sources[i]!);
    gl.compileShader(shader);
    gl.attachShader(handle, shader);
    return shader;
  });
  gl.linkProgram(handle);
  return { name, handle, shaders };
}

function finish(gl: WebGL2RenderingContext, { name, handle, shaders }: Pending): Program {
  if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
    const reasons = [...shaders.map((shader) => gl.getShaderInfoLog(shader)), gl.getProgramInfoLog(handle)];
    throw new Error(`Shader "${name}": ${reasons.filter(Boolean).join('\n') || 'context lost'}`);
  }
  for (const shader of shaders) gl.deleteShader(shader);
  const uniforms = new Map<string, WebGLUniformLocation>();
  const count = Number(gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS));
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(handle, i);
    const location = info && gl.getUniformLocation(handle, info.name);
    if (location) uniforms.set(info.name, location);
  }
  return { handle, uniforms, attribute: (attribute) => gl.getAttribLocation(handle, attribute) };
}

/**
 * Asks for everything at once and only looks at the results when the browser says they are ready:
 * asking earlier would force it to compile one by one, on the main thread.
 */
export async function compilePrograms(gl: WebGL2RenderingContext, world: WorldName): Promise<Programs> {
  const sources = shaderSources(world);
  const pending = PROGRAMS.map((name) => start(gl, name, sources[name]));
  const parallel = gl.getExtension('KHR_parallel_shader_compile') as { readonly COMPLETION_STATUS_KHR: number } | null;
  if (parallel) {
    const isReady = ({ handle }: Pending): boolean => gl.isContextLost() || Boolean(gl.getProgramParameter(handle, parallel.COMPLETION_STATUS_KHR));
    while (!pending.every(isReady)) await nextTask(16);
  }
  const ready: Partial<Record<ProgramName, Program>> = {};
  for (const program of pending) {
    ready[program.name] = finish(gl, program);
    await nextTask();
  }
  return ready as Programs;
}
