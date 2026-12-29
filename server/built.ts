import { readdir, readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

/** The built page, as strangers get to see it. */

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.bin': 'application/octet-stream',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8',
};
const SMALLER = new Set(['.html', '.js', '.css', '.wasm', '.svg', '.ttf', '.bin']);

interface Page { body: Buffer; packed: Buffer | null; type: string; keep: boolean }

/** Every file of the built page, by its path. `mark`: see builtPages. */
async function filesOf(dist: string, mark: string): Promise<Map<string, Page>> {
  const all = new Map<string, Page>();
  const found = await readdir(dist, { recursive: true, withFileTypes: true });
  await Promise.all(found.filter((f) => f.isFile()).map(async (f) => {
    const file = join(f.parentPath, f.name);
    const ext = extname(f.name);
    const type = TYPES[ext];
    if (!type) return;
    const path = file.slice(dist.length).replaceAll('\\', '/').replace(/^\/*/, '/');
    const read = await readFile(file);
    const body = path === '/index.html' && mark !== '' ? Buffer.from(read.toString('utf8').replace(/<html\b[^>]*/, (tag) => `${tag} ${mark}`)) : read;
    all.set(path, { body, packed: SMALLER.has(ext) ? await promisify(gzip)(body) : null, type, keep: path.startsWith('/assets/') });
  }));
  const index = all.get('/index.html');
  if (!index) throw new Error('the game is not built');
  all.set('/', index);
  return all;
}

/** What a browser is told about every answer. */
export function safeHeaders(res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer'); // the address holds the key
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('X-Frame-Options', 'DENY');
}

/** What is not in `dist` now does not exist for a stranger. `mark`: something for the page to know, in its `html` tag. `send`: true when it was one of its files, which is then on its way. */
export async function builtPages(dist: string, mark = ''): Promise<{ send(req: IncomingMessage, res: ServerResponse): boolean }> {
  const files = await filesOf(dist, mark);
  return {
    send(req, res): boolean {
      const page = req.method === 'GET' || req.method === 'HEAD' ? files.get((req.url ?? '').split('?')[0]!) : undefined;
      if (!page) return false;
      const packed = page.packed && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? '')) ? page.packed : null;
      const body = packed ?? page.body;
      res.setHeader('Content-Type', page.type);
      res.setHeader('Cache-Control', page.keep ? 'public, max-age=31536000, immutable' : 'no-store');
      res.setHeader('Vary', 'Accept-Encoding');
      if (packed) res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', String(body.length));
      res.end(req.method === 'HEAD' ? undefined : body);
      return true;
    },
  };
}

export function notFound(res: ServerResponse): void {
  res.statusCode = 404;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end('Not found');
}
