import { createReadStream, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pipeline } from 'node:stream';
import { joinPageHtml, type JoinPageOptions } from './join-page.ts';

const HOST_RE = /^[A-Za-z0-9.-]+(?::(\d{1,5}))?$/;

function apkSize(path: string): number | null {
  try {
    const s = statSync(path);
    return s.isFile() ? s.size : null;
  } catch {
    return null;
  }
}

function text(res: ServerResponse, status: number, say: string): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end(say);
}

/** Of those we speak, the one a browser asks for first. */
export const langOf = (accept: string | undefined): 'en' | 'id' => (/^\s*id\b/i.test(accept ?? '') ? 'id' : 'en');

/** The page a phone lands on from a QR code; with a `key` it is for one that comes over the internet. `kept`: see JoinPageOptions; other than on a friend's computer, it is the public site. */
export function sendJoinPage(req: IncomingMessage, res: ServerResponse, apk: string, key?: string, kept: JoinPageOptions['kept'] = 'friend'): void {
  const m = HOST_RE.exec(req.headers.host ?? '');
  if (!m) return text(res, 400, 'Bad Host header');
  const raw = new URL(`http://x/?${(req.url ?? '').split('?')[1] ?? ''}`).searchParams.get('room')?.toUpperCase() ?? '';
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(joinPageHtml({
    host: req.headers.host!.split(':')[0]!,
    port: m[1] ? Number(m[1]) : key === undefined ? 80 : 443,
    room: /^[A-Z]{4}$/.test(raw) ? raw : null,
    apk: apkSize(apk) !== null,
    ...(key !== undefined ? { key, kept } : {}),
    ...(kept !== 'friend' ? { lang: langOf(req.headers['accept-language']), apple: /\b(iPhone|iPad|iPod)\b/.test(req.headers['user-agent'] ?? '') } : {}),
  }));
}

/** The app to download. The page asks with HEAD whether there is one. */
export function sendApk(req: IncomingMessage, res: ServerResponse, apk: string): void {
  const size = apkSize(apk);
  if (size === null) return text(res, 404, 'APK not built yet \u2014 run npm run apk');
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', 'attachment; filename="dolanan.apk"');
  res.setHeader('Content-Length', String(size));
  res.setHeader('Cache-Control', 'no-store'); // or Cloudflare hands out the old app after a new one is built
  if (req.method === 'HEAD') return void res.end();
  pipeline(createReadStream(apk), res, () => {}); // closes the file also when the visitor goes away
}
