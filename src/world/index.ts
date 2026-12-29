/**
 * The drawn world: a miniature town and, below it, the rooms where its messages are handled.
 * This file owns time, size and state. The model is built in town, rooms and earth; the light is in shaders; the frame in renderer.
 */
import type { CapsuleView, CreateWorld, Route, StreetId, World, WorldOptions } from '../contracts.ts';
import { JUNCTIONS, STREETS, TODAY, findRoute } from '../sim/routing.ts';
import { between, matrixOf, shotsFor, solve, textBeside, type Pose } from './camera.ts';
import { CapsuleStage } from './capsules.ts';
import { AT_GATE, AT_LEDGER, AT_QUEUE, AT_WORKER, FACE, LINE, ROOMS, ROOM_NAMES } from './layout.ts';
import { Bus, Machines } from './life.ts';
import { mapThread, routeRibbon, routeTrack, streetLid } from './line.ts';
import { clamp, mix, project, smoothstep, type Mat4, type V3 } from './math.ts';
import { Renderer, type Frame, type Pace } from './renderer.ts';
import { mapSpot } from './rooms.ts';
import { anchorOf, buildBarriers } from './town.ts';

/** Building may take this long before giving the thread back. */
const SLICE_MS = 7;
const MAX_RATIO = 2;
const MAX_PIXELS = 3_700_000;
const SLOW_FRAME = 21;
const WAIT_FOR_CONTEXT = 5000;
/** Volumes and keys of the days before this one, so the archive never looks abandoned. */
const OLD_VOLUMES = 62;
const OLD_KEYS = 30;

export const createWorld: CreateWorld = (canvas, options) => {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, failIfMajorPerformanceCaveat: true });
  return gl ? new Model(canvas, gl, options) : null;
};

class Model implements World {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly options: WorldOptions;
  private renderer: Renderer;
  private job: Generator<Pace, void> | null = null;
  /** The model is on the graphics card and can take changes. */
  private built = false;
  private readonly abort = new AbortController();
  private readonly observers: { disconnect(): void }[] = [];
  private readonly callbacks: ((dt: number) => void)[] = [];

  private depth = 0;
  private wantedDepth = 0;
  private drop = 0;
  private route: Route | null = null;
  private closed: ReadonlySet<StreetId> = new Set();
  private readonly bus = new Bus();
  private readonly machines = new Machines();
  private readonly stage = new CapsuleStage();
  private views: readonly CapsuleView[] = [];
  private readonly past = new Set<number>();
  private routeShown = 1;
  private oldRoute = 1;
  private lit: StreetId | null = null;
  private litAmount = 0;
  private sway: [number, number] = [0, 0];
  private pointer: [number, number] = [0, 0];

  private width = 0;
  private height = 0;
  /** The arrangement of the page: text beside the drawing. */
  private wide = false;
  private poses: readonly Pose[] = [];
  private view: Mat4 | null = null;
  private time = 3;
  private last = 0;
  private request = 0;
  private timer = 0;
  private onScreen = true;
  private drawing = false;
  private disposed = false;
  private still: boolean;
  private quality = 1;
  private readonly laps: number[] = [];
  private calm = 0;
  private raises = 0;

  constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, options: WorldOptions) {
    this.canvas = canvas;
    this.gl = gl;
    this.options = options;
    this.still = options.reducedMotion;
    this.renderer = new Renderer(gl);
    const { signal } = this.abort;
    canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); this.contextLost(); }, { signal });
    canvas.addEventListener('webglcontextrestored', () => { clearTimeout(this.timer); this.renderer = new Renderer(gl); this.build(); }, { signal });
    document.addEventListener('visibilitychange', () => this.wake(), { signal });
    const seen = new IntersectionObserver((entries) => {
      this.onScreen = entries[entries.length - 1]?.isIntersecting ?? true;
      this.wake();
    }, { rootMargin: '80px' });
    seen.observe(canvas);
    const sized = new ResizeObserver(() => { this.measure(); this.wake(); });
    sized.observe(canvas);
    this.observers.push(seen, sized);
    if (!options.reducedMotion && matchMedia('(hover: hover)').matches) {
      addEventListener('pointermove', (event) => {
        this.pointer = [(event.clientX / innerWidth) * 2 - 1, (event.clientY / innerHeight) * 2 - 1];
      }, { signal, passive: true });
    }
    this.route = findRoute(TODAY);
    this.build();
  }

  /* ---------- life cycle ---------- */

  private build(): void {
    this.built = false;
    this.job = this.warmUp();
    const channel = new MessageChannel();
    const { job } = this;
    channel.port1.onmessage = () => {
      if (this.disposed || this.job !== job || !job) { channel.port1.close(); return; }
      const start = performance.now();
      let step: IteratorResult<Pace, void>;
      do step = job.next(); while (!step.done && step.value !== 'wait' && performance.now() - start < SLICE_MS);
      if (step.done) {
        channel.port1.close();
        this.finishBuild();
      } else setTimeout(() => channel.port2.postMessage(0), step.value === 'wait' ? 8 : 1);
    };
    channel.port2.postMessage(0);
  }

  /** The last slices: a first frame drawn out of sight of the clock, until the card has really finished it. */
  private *warmUp(): Generator<Pace, void> {
    yield* this.renderer.build(this.options.mode);
    this.prepare();
    yield;
    this.measure();
    if (!this.width || !this.height) return;
    this.paint(0, true);
    const { gl } = this;
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    while (fence && !gl.isContextLost() && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) yield 'wait';
    if (fence) gl.deleteSync(fence);
  }

  private finishBuild(): void {
    this.job = null;
    if (this.disposed) return;
    this.wake();
  }

  private prepare(): void {
    this.built = true;
    const { route } = this;
    if (route) this.showRoute(route, true);
    this.renderer.device.fill(this.renderer.barriers, buildBarriers(this.closed));
    this.lightStreet();
  }

  private contextLost(): void {
    cancelAnimationFrame(this.request);
    this.request = 0;
    this.job = null;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { if (!this.disposed) { this.dispose(); this.options.onLost?.(); } }, WAIT_FOR_CONTEXT);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.job = null;
    cancelAnimationFrame(this.request);
    clearTimeout(this.timer);
    this.abort.abort();
    for (const observer of this.observers) observer.disconnect();
    this.callbacks.length = 0;
    this.renderer.dispose();
    this.canvas.width = this.canvas.height = 1;
  }

  /** Asks for a frame, if there is anybody to see it. */
  private wake(): void {
    if (this.request || this.disposed || this.job || this.drawing || !this.onScreen || document.hidden || this.gl.isContextLost()) return;
    this.last = 0;
    this.request = requestAnimationFrame(this.loop);
  }

  private readonly loop = (now: number): void => {
    this.request = 0;
    if (this.disposed || this.job || !this.onScreen || document.hidden || this.gl.isContextLost()) return;
    const lap = this.last ? now - this.last : 16;
    this.last = now;
    const { still } = this;
    if (!still) this.watchSpeed(lap);
    this.frame(still ? 0 : Math.min(lap, 60) / 1000, still);
    if (!still && !this.disposed) this.request = requestAnimationFrame(this.loop);
  };

  /** Fewer pixels before fewer frames; and back again, cautiously, when there is room. */
  private watchSpeed(lap: number): void {
    if (lap > 250) { this.laps.length = 0; return; }
    this.laps.push(lap);
    if (this.laps.length < 40) return;
    const middle = this.laps.sort((a, b) => a - b)[20] as number;
    this.laps.length = 0;
    if (middle > SLOW_FRAME && this.quality > 0.5) { this.quality *= 0.84; this.calm = 0; this.resize(); }
    else if (middle < SLOW_FRAME - 3 && this.quality < 1 && this.raises < 2 && ++this.calm > 12) {
      this.quality = Math.min(1, this.quality / 0.84);
      this.calm = 0;
      this.raises++;
      this.resize();
    }
  }

  private measure(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.wide = textBeside();
    if (w && h) this.poses = shotsFor(w / h, this.options.mode, this.wide).map((shot) => solve(shot, w / h));
    this.resize();
    this.aim(0);
  }

  private resize(): void {
    const ratio = Math.min(devicePixelRatio || 1, MAX_RATIO, Math.sqrt(MAX_PIXELS / Math.max(1, this.width * this.height))) * this.quality;
    const [w, h] = [Math.max(1, Math.round(this.width * ratio)), Math.max(1, Math.round(this.height * ratio))];
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
  }

  /* ---------- one frame ---------- */

  private aim(dt: number): V3 {
    const last = this.poses.length - 1;
    if (last < 0) return [0, 0, 0];
    const depth = clamp(this.depth, 0, last);
    const i = Math.min(last, Math.floor(depth));
    const from = this.poses[i] as Pose;
    const pose = between(from, this.poses[Math.min(last, i + 1)] as Pose, depth - i);
    const ease = 1 - Math.exp(-dt * 3);
    this.sway = [mix(this.sway[0], this.pointer[0], ease), mix(this.sway[1], this.pointer[1], ease)];
    const shiftY = pose.shiftY - 2 * this.drop * smoothstep(last - 1, last, depth);
    const { view, eye } = matrixOf({ ...pose, shiftY, yaw: pose.yaw + this.sway[0] * 0.045, pitch: Math.max(0.05, pose.pitch - this.sway[1] * 0.025) }, this.width / this.height);
    this.view = view;
    return eye;
  }

  private frame(dt: number, instant: boolean): void {
    if (!this.width || !this.height) this.measure();
    if (!this.width || !this.height) return;
    this.drawing = true;
    for (const callback of this.callbacks) callback(dt);
    this.drawing = false;
    if (!this.disposed) this.paint(dt, instant);
  }

  private paint(dt: number, instant: boolean): void {
    this.time += dt;
    this.depth = instant || Math.abs(this.wantedDepth - this.depth) < 0.0004 ? this.wantedDepth : mix(this.depth, this.wantedDepth, 1 - Math.exp(-dt * 10));
    this.stage.update(this.views, dt, instant);
    if (instant) {
      this.bus.park();
      this.machines.settle(this.stage.scene);
      this.routeShown = this.oldRoute = 1;
      this.litAmount = this.lit === null ? 0 : 1;
    }
    else {
      this.bus.step(dt, this.time);
      this.machines.step(dt, this.time, this.stage.scene);
      this.routeShown = Math.min(1, this.routeShown + dt / 1.15);
      this.oldRoute = Math.min(1, this.oldRoute + dt / 0.45);
      this.litAmount = mix(this.litAmount, this.lit === null ? 0 : 1, 1 - Math.exp(-dt * 14));
    }

    const { depth } = this;
    const eye = this.aim(dt);
    const under = smoothstep(0, 1, depth);
    const near = clamp(depth - 1, 0, 3);
    const [here, there] = [ROOMS[ROOM_NAMES[Math.floor(near)] ?? 'ledger'], ROOMS[ROOM_NAMES[Math.min(3, Math.floor(near) + 1)] ?? 'ledger']];
    const step = smoothstep(0, 1, near % 1);
    const staged = smoothstep(0.35, 1, depth) * smoothstep(4.97, 4.7, depth);
    // The room in view is the bright one; from far away all of them are.
    const focus = (i: number): number => mix(1, mix(1, 0.35, clamp(Math.abs(depth - 1 - i))), staged);
    // The light of a room fades out before the text beside it. The rail leaves the ledger on that side, so there it ends sooner.
    const feather: Frame['stage']['feather'] = this.wide ? [mix(2.1, 0.8, clamp(depth - 3)), 4.5, 4.5, 4.5] : [4, 2.4, 4, 4];
    this.renderer.draw({
      view: this.view as Mat4, eye, time: this.time,
      reveal: smoothstep(0.12, 0.92, depth) ** 2,
      sunlit: mix(1, mix(0.12, 0.3, smoothstep(4, 5, depth)), under),
      lamps: this.machines.lamps.map((on, i) => on * focus(i)),
      stage: {
        box: [mix(here.x0, there.x0, step), mix(here.floor, there.floor, step), mix(here.x1, there.x1, step), mix(here.ceiling, there.ceiling, step)],
        amount: staged, feather,
      },
      bus: this.bus.pose(), boarded: this.bus.boarded,
      parts: this.machines.pose(),
      keys: OLD_KEYS + this.machines.stored, volumes: OLD_VOLUMES + this.machines.stored,
      capsules: { data: this.stage.instances, count: this.stage.count },
      routeShown: smoothstep(0, 1, this.routeShown), oldRoute: this.oldRoute, highlight: this.litAmount,
    }, this.canvas.width, this.canvas.height);
  }

  render(): void {
    if (this.disposed || this.gl.isContextLost()) return;
    if (this.job) { while (!this.built) this.job.next(); this.job = null; this.wake(); }
    this.measure();
    this.frame(0, true);
  }

  onFrame(callback: (dt: number) => void): void { this.callbacks.push(callback); }

  setStill(still: boolean): void { this.still = still || this.options.reducedMotion; this.wake(); }

  /* ---------- state ---------- */

  setDepth(depth: number, drop = 0): void {
    if (depth === this.wantedDepth && drop === this.drop) return;
    this.wantedDepth = depth;
    this.drop = drop;
    this.wake();
  }

  setRoute(route: Route, closed: ReadonlySet<StreetId>): void {
    const samePath = this.route !== null && route.path.join() === this.route.path.join() && route.order.join() === this.route.order.join();
    const sameStreets = closed.size === this.closed.size && [...closed].every((id) => this.closed.has(id));
    this.route = route;
    this.closed = new Set(closed);
    if (!this.built || (samePath && sameStreets)) return;
    if (!sameStreets) {
      this.renderer.device.fill(this.renderer.barriers, buildBarriers(this.closed));
      this.renderer.sunMapStale = true;
    }
    if (!samePath) this.showRoute(route, false);
    this.wake();
  }

  private showRoute(route: Route, atOnce: boolean): void {
    const { renderer } = this;
    const track = routeTrack(route.path);
    [renderer.route, renderer.routeBefore] = [renderer.routeBefore, renderer.route];
    renderer.device.fill(renderer.route, routeRibbon(track));
    if (this.options.mode === 'section') renderer.device.fill(renderer.thread, mapThread(route.path, mapSpot));
    this.bus.follow(route, track);
    this.routeShown = atOnce ? 1 : 0;
    this.oldRoute = atOnce ? 1 : 0;
  }

  setCapsules(capsules: readonly CapsuleView[]): void {
    let passed = 0;
    for (const c of capsules) if (c.segment === 'gate>queue' && !this.past.has(c.id)) { this.past.add(c.id); passed++; }
    if (this.past.size > 400) {
      const alive = new Set(capsules.map((c) => c.id));
      for (const id of this.past) if (!alive.has(id)) this.past.delete(id);
    }
    if (passed > 0) this.machines.letThrough(passed);
    this.views = capsules;
    if (this.still) this.wake();
  }

  setMachines({ workerRunning, ledgerRunning, stored }: { workerRunning: boolean; ledgerRunning: boolean; stored: number }): void {
    const { machines } = this;
    if (machines.workerRunning === workerRunning && machines.ledgerRunning === ledgerRunning && machines.stored === stored) return;
    Object.assign(machines, { workerRunning, ledgerRunning, stored });
    this.wake();
  }

  highlight(street: StreetId | null): void {
    if (street === this.lit) return;
    this.lit = street;
    if (this.built) this.lightStreet();
    this.wake();
  }

  private lightStreet(): void { if (this.lit !== null) this.renderer.device.fill(this.renderer.lid, streetLid(this.lit)); }

  /* ---------- between the model and the page ---------- */

  private toPage(p: V3): { x: number; y: number } | null {
    if (!this.view) this.measure();
    if (!this.view || !this.width) return null;
    const [x, y, , w] = project(this.view, p);
    return w > 0 ? { x: ((x + 1) / 2) * this.width, y: ((1 - y) / 2) * this.height } : null;
  }

  streetAt(x: number, y: number): StreetId | null {
    // Underground the streets are above the picture, not in it.
    if (this.options.mode === 'section' && this.depth > 0.5 && this.depth < 4.5) return null;
    let best: StreetId | null = null;
    let near = Infinity;
    STREETS.forEach(([a, b], id) => {
      const [ax, az] = JUNCTIONS[a] ?? [0, 0];
      const [bx, bz] = JUNCTIONS[b] ?? [0, 0];
      const p = this.toPage([mix(ax, bx, 0.14), 0.05, mix(az, bz, 0.14)]);
      const q = this.toPage([mix(ax, bx, 0.86), 0.05, mix(az, bz, 0.86)]);
      if (!p || !q) return;
      const [dx, dy] = [q.x - p.x, q.y - p.y];
      const t = clamp(((x - p.x) * dx + (y - p.y) * dy) / (dx * dx + dy * dy || 1));
      const d = Math.hypot(p.x + dx * t - x, p.y + dy * t - y);
      if (d < near) { near = d; best = id; }
    });
    return near < Math.max(20, this.width * 0.022) ? best : null;
  }

  private placeInWorld(place: Parameters<World['locate']>[0]): V3 {
    if ('junction' in place) return anchorOf(place.junction);
    if ('sign' in place) return [ROOMS[place.sign].x0, ROOMS[place.sign].ceiling, FACE];
    if (place.room === 'street') return this.bus.pose().at;
    return LINE.at({ gate: AT_GATE, queue: AT_QUEUE, worker: AT_WORKER, ledger: AT_LEDGER }[place.room]).point;
  }

  locate(place: Parameters<World['locate']>[0]): { x: number; y: number } | null {
    const at = this.toPage(this.placeInWorld(place));
    return at && at.x >= 0 && at.y >= 0 && at.x <= this.width && at.y <= this.height ? at : null;
  }
}
