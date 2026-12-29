/** One headless Chrome, a page served from memory, and pictures of it. Shared by the preview and the stills. */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';

export interface Shot { readonly width: number; readonly height: number; readonly ratio?: number; readonly query: string; readonly wait?: number; readonly run?: string }
export interface Browser {
  shoot(shot: Shot): Promise<Buffer>;
  evaluate(expression: string): Promise<unknown>;
  readonly errors: string[];
  close(): Promise<void>;
}

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

export async function openBrowser(): Promise<Browser> {
  const bundle = await build({ entryPoints: [join(import.meta.dirname, 'page.ts')], bundle: true, write: false, format: 'esm', target: 'es2022' });
  const script = bundle.outputFiles[0]?.text ?? '';
  const html = '<!doctype html><title>world</title><style>html,body{margin:0;height:100%;background:#dfeae9}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas><script type="module" src="/page.js"></script>';
  const server = createServer((request, response) => {
    const code = request.url === '/page.js';
    response.writeHead(200, { 'content-type': code ? 'text/javascript' : 'text/html' }).end(code ? script : html);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;

  const profile = mkdtempSync(join(tmpdir(), 'world-'));
  const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--mute-audio', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--use-angle=metal', '--no-first-run', '--hide-scrollbars', 'about:blank']);
  const endpoint = await new Promise<string>((done) => chrome.stderr.on('data', (data: Buffer) => { const found = /ws:\/\/\S+/.exec(data.toString()); if (found) done(found[0]); }));
  const target = (await (await fetch(`http://127.0.0.1:${new URL(endpoint).port}/json/new?about:blank`, { method: 'PUT' })).json()) as { webSocketDebuggerUrl: string };
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done) => { socket.onopen = done; });

  interface Reply { id?: number; method?: string; result?: Record<string, unknown>; error?: { message: string }; params?: Record<string, unknown> }
  const waiting = new Map<number, (reply: Reply) => void>();
  const errors: string[] = [];
  let next = 0;
  socket.onmessage = (event) => {
    const reply = JSON.parse(String(event.data)) as Reply;
    if (reply.id !== undefined) waiting.get(reply.id)?.(reply);
    else if (reply.method === 'Runtime.exceptionThrown' || (reply.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(String(reply.params?.['type']))) || reply.method === 'Log.entryAdded') errors.push(JSON.stringify(reply.params).slice(0, 1500));
  };
  const send = (method: string, params: object = {}): Promise<Record<string, unknown>> => new Promise((done, fail) => {
    waiting.set(++next, (reply) => (reply.error ? fail(new Error(`${method}: ${reply.error.message}`)) : done(reply.result ?? {})));
    socket.send(JSON.stringify({ id: next, method, params }));
  });
  for (const domain of ['Page', 'Runtime', 'Log']) await send(`${domain}.enable`);
  const evaluate = async (expression: string): Promise<unknown> => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) errors.push(JSON.stringify(exceptionDetails).slice(0, 600));
    return (result as { value?: unknown } | undefined)?.value;
  };

  return {
    errors,
    evaluate,
    async shoot({ width, height, ratio = 1, query, wait = 900, run }) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: ratio, mobile: false });
      await send('Page.navigate', { url: `http://127.0.0.1:${port}/?${query}` });
      for (let i = 0; i < 150 && !(await evaluate('window.readyAfter !== undefined || document.title !== "world"')); i++) await pause(60);
      if (run) await evaluate(run);
      await pause(wait);
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      return Buffer.from(String(data), 'base64');
    },
    async close() {
      socket.close();
      chrome.kill();
      server.close();
      await pause(400);
      rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}
