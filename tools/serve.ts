/**
 * Serves dist/ the way GitHub Pages does (gzip, 404.html, folders with index.html):
 *   node tools/serve.ts [--port 4190] [--watch]
 * With --watch it rebuilds when a source changes and reloads the open pages.
 */
import { spawn } from 'node:child_process';
import { watch } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';

const ROOT = resolve(import.meta.dirname, '..');
const DIST = join(ROOT, 'dist');
const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml',
  '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.pdf': 'application/pdf', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
const COMPRESSED = new Set(['.html', '.css', '.js', '.svg', '.xml', '.txt']);

const { values } = parseArgs({ options: { port: { type: 'string', default: '4190' }, watch: { type: 'boolean', default: false } } });
const listeners = new Set<ServerResponse>();

const server = createServer(async (request, response) => {
  const path = pathOf(request.url ?? '/');
  if (path === null) return response.writeHead(400).end();
  if (values.watch && path === '/__changes') return listen(response);
  if (values.watch && path === '/__reload.js') return response.writeHead(200, { 'content-type': TYPES['.js'] }).end("new EventSource('/__changes').onmessage = () => location.reload();");

  const file = join(DIST, normalize(path.endsWith('/') ? `${path}index.html` : path));
  const found = await readFile(file).catch(() => null);
  if (!found && !extname(path) && (await readFile(join(file, 'index.html')).catch(() => null))) return response.writeHead(301, { location: `${path}/` }).end();
  let body = found ?? (await readFile(join(DIST, '404.html')).catch(() => Buffer.from('Not built yet')));
  const type = found ? extname(file) : '.html';
  if (values.watch && type === '.html') body = Buffer.from(body.toString().replace('</head>', '<script type="module" src="/__reload.js"></script></head>'));

  const headers: Record<string, string | number> = { 'content-type': TYPES[type] ?? 'application/octet-stream', 'cache-control': 'no-cache', 'accept-ranges': 'bytes' };
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '');
  if (range && found) {
    // Safari does not play a video from a server that ignores ranges.
    const start = Number(range[1]);
    const end = Math.min(range[2] ? Number(range[2]) : body.length - 1, body.length - 1);
    return response.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${body.length}`, 'content-length': end - start + 1 }).end(body.subarray(start, end + 1));
  }
  if (COMPRESSED.has(type) && request.headers['accept-encoding']?.includes('gzip')) {
    body = gzipSync(body);
    headers['content-encoding'] = 'gzip';
  }
  response.writeHead(found ? 200 : 404, { ...headers, 'content-length': body.length }).end(request.method === 'HEAD' ? undefined : body);
});

/** Null when the address is badly encoded, such as `/%`. */
function pathOf(url: string): string | null {
  try {
    return decodeURIComponent(new URL(url, 'http://localhost').pathname);
  } catch {
    return null;
  }
}

function listen(response: ServerResponse): void {
  response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }).write('\n');
  listeners.add(response);
  response.on('close', () => listeners.delete(response));
}

/** A fresh process for every build: Node keeps modules it has already loaded, and the templates are modules. */
const rebuild = (): Promise<boolean> => new Promise((done) => spawn(process.execPath, [join(ROOT, 'tools/build.ts')], { stdio: 'inherit' }).on('exit', (code) => done(code === 0)));

if (values.watch) {
  await rebuild();
  let running = false;
  let again = false;
  const changed = async (): Promise<void> => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    do {
      again = false;
      // Editors save in several steps; wait for the last one.
      await new Promise((resume) => setTimeout(resume, 80));
      if (await rebuild()) for (const response of listeners) response.write('data: changed\n\n');
    } while (again);
    running = false;
  };
  for (const folder of ['src', 'tools']) watch(join(ROOT, folder), { recursive: true }, () => void changed());
}

server.listen(Number(values.port), 'localhost', () => {
  // With --port 0 the system picks a free one.
  const address = server.address();
  console.log(`http://localhost:${typeof address === 'object' && address ? address.port : values.port}/`);
});
