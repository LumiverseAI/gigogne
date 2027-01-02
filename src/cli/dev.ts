// `gigogne dev`: shows a site on this machine, and makes it again when a file changes.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync, watch } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { STORE } from '../build/store.ts';
import { OUT } from '../build/write.ts';

const EVENTS = '/gigogne-events';
/** In the page: loads it again when the site was made again. */
export const LIVE_SCRIPT = `;new EventSource('${EVENTS}').onmessage=()=>location.reload();`;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf',
};

export function serve(folder: string, audience: string, port: number, isOffline: boolean) {
  const readers = new Set<ServerResponse>();
  const root = resolve(`${folder}/${OUT}/${audience}`);

  const server = createServer((request, response) => {
    // Another site must not read this one by giving its own name to this machine.
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.host ?? '')) {
      response.writeHead(403).end();
      return;
    }
    const pathname = URL.parse(request.url ?? '/', 'http://localhost')?.pathname ?? '/nothing';
    if (pathname === EVENTS) {
      response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      response.write(':\n\n');
      readers.add(response);
      request.on('close', () => readers.delete(response));
      return;
    }
    const file = resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`);
    if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) {
      response.writeHead(404, { 'content-type': 'text/plain' }).end('There is nothing here.');
      return;
    }
    const type = TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';
    response.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(readFileSync(file));
  });

  const page = `${root}/index.html`;
  const shown = () => (existsSync(page) ? readFileSync(page, 'utf8') : '');
  const make = () => {
    const before = shown();
    // In a program of its own: the settings and the extensions are then read again too.
    const args = [process.argv[1]!, 'build', '--site', folder, '--live', ...(isOffline ? ['--offline'] : [])];
    const child = spawn(process.execPath, [...process.execArgv, ...args], { stdio: 'inherit' });
    child.on('close', () => {
      isMaking = false;
      const isKnown = existsSync(root) || !existsSync(`${folder}/${OUT}`);
      if (!isKnown) console.error(`this site has no audience "${audience}": look in ${OUT}/`);
      // Many files change nothing that one sees: who reads stays where they are. Each picture has its name in the page.
      if (shown() !== before) for (const reader of readers) reader.write('data: made\n\n');
      if (isAsked) ask();
    });
  };
  let isMaking = false;
  let isAsked = false;
  const ask = () => {
    isAsked = isMaking;
    if (isMaking) return;
    isMaking = true;
    make();
  };

  let timer: NodeJS.Timeout | undefined;
  watch(folder, { recursive: true }, (_, file) => {
    const [top] = (file ?? '').split(/[\\/]/);
    if (!top || [OUT, STORE, '.git', 'node_modules'].includes(top)) return;
    clearTimeout(timer);
    timer = setTimeout(ask, 150);
  });
  server.on('error', (error: NodeJS.ErrnoException) => {
    const isTaken = error.code === 'EADDRINUSE';
    console.error(isTaken ? `the port ${port} is taken: choose another one, --port 4322` : error.message);
    process.exit(1);
  });
  server.listen(port, '127.0.0.1', () => {
    console.log(`http://localhost:${port} shows what "${audience}" sees`);
    console.log(`These pages load themselves again: run gigogne build before you publish`);
    ask();
  });
}
