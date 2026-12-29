import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface Answer { status: number; body: string; headers: Record<string, unknown> }

/** A folder with a built game in it, and with things that are nobody's business. `apk`: the app is there too. */
export function gameFolder(undo: (() => void)[], apk = false): string {
  const root = mkdtempSync(join(tmpdir(), 'pt-door-'));
  undo.push(() => rmSync(root, { recursive: true, force: true }));
  const put = (path: string, text: string): void => { mkdirSync(join(root, path, '..'), { recursive: true }); writeFileSync(join(root, path), text); };
  put('dist/index.html', '<!doctype html>the game');
  put('dist/assets/main-1a2b.js', 'console.log("game")');
  put('dist/fonts/f.ttf', 'font');
  put('dist/assets/archer-0-1a2b.bin', 'a player');
  put('dist/assets/tile-1a2b.jpg', 'a picture');
  put('dist/notes.map', 'not for anyone');
  put('package.json', '{"secret":1}');
  put('docker/.env', 'POSTGRES_PASSWORD=secret');
  if (apk) put('dist-apk/dolanan.apk', 'PK');
  return root;
}

/** Not tidied up on the way, as `fetch` would. */
export const getFrom = (port: number) => (path: string, method = 'GET', headers = {}): Promise<Answer> => new Promise((done, fail) => {
  const r = request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
    let body = '';
    res.on('data', (d) => { body += d; }).on('end', () => done({ status: res.statusCode!, body, headers: res.headers }));
  });
  r.on('error', fail).end();
});

/** What a stranger may ask for, and must not get. */
export const NOTHING = [
  '/package.json', '/src/host/main.ts', '/docker/.env', '/api/info', '/notes.map', '/dist/index.html', '/calibration', '/ws', '/joined', '/join/x', '/assets', '/assets/',
  '/../package.json', '/assets/../../package.json', '/%2e%2e/package.json', '/..%2fpackage.json', '//package.json', '/@fs/etc/passwd', '/index.html/', '/\\..\\package.json', '/__proto__', '/constructor',
];
