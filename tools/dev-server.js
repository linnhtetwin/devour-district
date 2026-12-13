// Local server: serves dist and runs the leaderboard API on a local SQLite file.
// Run with: npm run dev   (then open http://127.0.0.1:8788)
// npm run dev -- --min-run-seconds=5   lets you post a score without playing a full game.
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createD1 } from './d1-shim.js';
import * as runs from '../functions/api/runs.js';
import * as scores from '../functions/api/scores.js';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const port = Number(process.env.PORT ?? 8788);
mkdirSync(new URL('../.local/', import.meta.url), { recursive: true });
const env = {
  DB: createD1(fileURLToPath(new URL('../.local/leaderboard.sqlite', import.meta.url))),
  MIN_RUN_SECONDS: process.argv.find((arg) => arg.startsWith('--min-run-seconds='))?.split('=')[1],
};
const routes = { '/api/runs': runs, '/api/scores': scores };
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8',
};

createServer(async (incoming, outgoing) => {
  const url = new URL(incoming.url, `http://${incoming.headers.host}`);
  const route = routes[url.pathname];
  if (route) {
    const method = incoming.method[0] + incoming.method.slice(1).toLowerCase();
    const handler = route[`onRequest${method}`];
    if (!handler) return outgoing.writeHead(405).end();
    const chunks = [];
    for await (const chunk of incoming) chunks.push(chunk);
    const request = new Request(url, { method: incoming.method, headers: incoming.headers,
      body: chunks.length ? Buffer.concat(chunks) : undefined });
    const response = await handler({ request, env });
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    return outgoing.end(Buffer.from(await response.arrayBuffer()));
  }
  let path = normalize(join(root, decodeURIComponent(url.pathname)));
  if (!path.startsWith(normalize(root))) return outgoing.writeHead(403).end();
  try {
    if (statSync(path).isDirectory()) path = join(path, 'index.html');
    outgoing.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    outgoing.end(readFileSync(path));
  } catch {
    outgoing.writeHead(404).end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`Devour District with leaderboard: http://127.0.0.1:${port}`));
