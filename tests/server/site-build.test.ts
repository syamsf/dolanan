import { spawn } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { build } from 'vite';
import { talk } from './ws.ts';

const undo: (() => void)[] = [];
afterEach(() => { for (const f of undo.splice(0).reverse()) f(); });

const freePort = (): Promise<number> => new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as AddressInfo; s.close(() => done(port)); }); });

it('the built server runs by itself, with nothing but Node, and writes nothing', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dolanan-built-'));
  undo.push(() => { chmodSync(join(root, 'app'), 0o755); rmSync(root, { recursive: true, force: true }); });
  await build({ configFile: resolve('vite.site.config.ts'), logLevel: 'error', build: { outDir: join(root, 'out') } });
  expect(readdirSync(join(root, 'out'))).toEqual(['site.js']);
  const app = join(root, 'app');
  mkdirSync(join(app, 'dist'), { recursive: true });
  copyFileSync(join(root, 'out', 'site.js'), join(app, 'site.js'));
  writeFileSync(join(app, 'package.json'), '{"type":"module"}');
  writeFileSync(join(app, 'dist', 'index.html'), '<html lang="en">the game');
  chmodSync(app, 0o555);
  const [port, ops] = [await freePort(), await freePort()];
  const PASS = 'the-pass-of-the-box-01';
  const child = spawn(process.execPath, ['site.js'], { cwd: app, env: { PATH: process.env.PATH, SITE_PASS: PASS, SITE_PORT: String(port), SITE_OPS_PORT: String(ops), SITE_VERSION: 'v-test', SITE_DB: 'site', DB_HOST: '127.0.0.1', DB_PORT: '1', POSTGRES_USER: 'site', POSTGRES_PASSWORD: 'secret-of-the-db' } });
  let said = '';
  child.stdout.on('data', (d) => { said += d; });
  child.stderr.on('data', (d) => { said += d; });
  const gone = new Promise<number | null>((r) => { child.once('exit', r); });
  undo.push(() => child.kill('SIGKILL'));
  await expect.poll(() => fetch(`http://127.0.0.1:${port}/`).then((r) => r.text(), () => said), { timeout: 8000 }).toContain('the game');
  const h = await talk(`ws://127.0.0.1:${port}/ws`);
  h.ws.send(JSON.stringify({ type: 'host', key: 'a-secret-of-this-page', pass: PASS }));
  expect(await h.next()).toMatchObject({ type: 'roomCreated' });
  expect(said, 'it goes on without its database').toContain('[db] unavailable');
  for (const secret of [PASS, 'secret-of-the-db']) expect(said).not.toContain(secret);
  expect(readdirSync(app).sort()).toEqual(['dist', 'package.json', 'site.js']);
  child.kill('SIGTERM');
  expect(await gone).toBe(0);
}, 30_000);
