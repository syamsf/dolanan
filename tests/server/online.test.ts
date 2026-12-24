import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { preview } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onlineBy, ownAddress } from '../../server/online.ts';
import { relayPlugin } from '../../server/plugin.ts';
import { Relay } from '../../server/relay.ts';
import { startTunnel, tunnelUrl } from '../../server/tunnel.ts';
import type { OnlineState } from '../../src/shared/protocol.ts';
import { talk } from './ws.ts';

const undo: (() => void | Promise<void>)[] = [];
afterEach(async () => { for (const f of undo.splice(0).reverse()) await f(); vi.restoreAllMocks(); });

const PRINTS = `2026-12-24T10:00:00Z INF Thank you for trying Cloudflare Tunnel.
2026-12-24T10:00:00Z INF Requesting new quick Tunnel on trycloudflare.com...
2026-12-24T10:00:03Z INF |  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |
2026-12-24T10:00:03Z INF |  https://seasonal-deck-organisms-sf.trycloudflare.com                                      |
2026-12-24T10:00:04Z INF Registered tunnel connection connIndex=0 location=cgk01 protocol=quic
`;

function folder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pt-online-'));
  undo.push(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'dist'));
  writeFileSync(join(dir, 'dist', 'index.html'), 'the game');
  return dir;
}
/** A pretend `cloudflared`: runs `code`, and notes its process and what it was asked. */
function pretend(dir: string, code: string): { command: string[]; pid(): number; args(): string[] } {
  const file = join(dir, 'cloudflared.cjs');
  const note = join(dir, 'note.json');
  writeFileSync(file, `require('fs').writeFileSync(${JSON.stringify(note)}, JSON.stringify([process.pid, process.argv.slice(2)]));\nconst PRINTS = ${JSON.stringify(PRINTS)};\n${code}`);
  return { command: [process.execPath, file], pid: () => JSON.parse(readFileSync(note, 'utf8'))[0], args: () => JSON.parse(readFileSync(note, 'utf8'))[1] };
}
const STAYS = 'process.stderr.write(PRINTS); setInterval(() => {}, 1000);';
const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };
const gone = (pid: number): Promise<void> => vi.waitFor(() => { if (alive(pid)) throw new Error('still there'); }, 4000);

describe('the tunnel', () => {
  it('reads its address from what the program prints', () => {
    expect(tunnelUrl(PRINTS)).toBe('https://seasonal-deck-organisms-sf.trycloudflare.com');
    expect(tunnelUrl('failed to request quick Tunnel: Post "https://api.trycloudflare.com/tunnel": dial tcp')).toBeNull();
  });

  const run = (dir: string, code: string | null): { said: string[]; tunnel: { stop(): void }; p: ReturnType<typeof pretend> } => {
    const p = pretend(dir, code ?? '');
    const said: string[] = [];
    const tunnel = startTunnel(5999, { up: (u) => said.push(u), end: (w) => said.push(w) }, code === null ? [join(dir, 'not-there')] : p.command);
    undo.push(tunnel.stop);
    return { said, tunnel, p };
  };
  it('says when it stands, and when it breaks off', async () => {
    const { said, p } = run(folder(), STAYS);
    await vi.waitFor(() => expect(said).toEqual(['https://seasonal-deck-organisms-sf.trycloudflare.com']), 4000);
    expect(p.args()).toEqual(['tunnel', '--no-autoupdate', '--url', 'http://127.0.0.1:5999']);
    process.kill(p.pid());
    await vi.waitFor(() => expect(said[1]).toBe('ended'), 4000);
  });
  it('waits until it is really connected', async () => {
    const { said } = run(folder(), 'process.stderr.write(PRINTS.slice(0, PRINTS.indexOf("Registered"))); setInterval(() => {}, 1000);');
    await new Promise((r) => setTimeout(r, 300));
    expect(said).toEqual([]);
  });
  it('says that the program is missing, or could not do it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const [a, b] = [run(folder(), null), run(folder(), 'process.stderr.write("ERR no network"); process.exit(1);')];
    await vi.waitFor(() => { expect(a.said).toEqual(['missing']); expect(b.said).toEqual(['failed']); }, 4000);
  });
  it('ends when told, also a program that does not listen, and says nothing more', async () => {
    const { said, tunnel, p } = run(folder(), `process.on('SIGTERM', () => {}); ${STAYS}`);
    await vi.waitFor(() => expect(said.length).toBe(1), 4000);
    tunnel.stop();
    await gone(p.pid());
    expect(said.length).toBe(1);
  });
  it.each(['SIGINT', 'SIGTERM', 'SIGHUP'] as const)('does not outlive a server that is ended by %s', async (signal) => {
    const dir = folder();
    const p = pretend(dir, `process.on('SIGTERM', () => {}); process.on('SIGINT', () => {}); ${STAYS}`);
    const main = join(dir, 'main.mjs');
    writeFileSync(main, `import { startTunnel } from ${JSON.stringify(resolve('server/tunnel.ts'))};\nstartTunnel(5999, { up: () => console.log('up'), end: () => {} }, ${JSON.stringify(p.command)}); setInterval(() => {}, 1000);`);
    const server = spawn(process.execPath, [main], { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((r) => server.stdout.once('data', r));
    const ended = new Promise<string | null>((r) => server.on('exit', (_c, s) => r(s)));
    server.kill(signal);
    expect(await ended).toBe(signal);
    await gone(p.pid());
  });
});

describe('going online', () => {
  function start(code: string, look: () => Promise<boolean>, lookMs = { first: 30, every: 20, last: 200 }) {
    const dir = folder();
    const p = pretend(dir, code);
    const relay: Relay = new Relay();
    const said: OnlineState[] = [];
    const looked: string[] = [];
    const going = onlineBy({ relay: () => relay, dist: join(dir, 'dist'), apk: join(dir, 'x.apk'), command: p.command, lookMs, look: (u) => { looked.push(u); return look(); } })('ABCD', (s) => said.push(s));
    undo.push(going.stop);
    return { p, said, looked, going };
  }
  it('gives the link once it answers, with a new key each time', async () => {
    let n = 0;
    const a = start(STAYS, async () => ++n >= 3);
    const b = start(STAYS, async () => true);
    await vi.waitFor(() => { expect(a.said.length).toBe(1); expect(b.said.length).toBe(1); }, 4000);
    expect(a.looked.length).toBe(3);
    const [x, y] = [a, b].map((s) => (s.said[0] as { url: string }).url);
    expect(x).toMatch(/^https:\/\/seasonal-deck-organisms-sf\.trycloudflare\.com\/\?room=ABCD&key=[\w-]{24}$/);
    expect(x).not.toBe(y);
  });
  it('says so when the link never answers, or cannot be made', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const slow = start(STAYS, async () => false);
    const failed = start('process.exit(1)', async () => true);
    await vi.waitFor(() => { expect(slow.said).toEqual([{ state: 'off', why: 'slow' }]); expect(failed.said).toEqual([{ state: 'off', why: 'failed' }]); }, 4000);
    expect(slow.looked.length).toBeGreaterThan(4);
  });
  it('can be stopped while it starts, and leaves nothing open', async () => {
    const s = start(STAYS, async () => true, { first: 300, every: 300, last: 900 });
    await vi.waitFor(() => s.p.pid(), 4000);
    s.going.stop();
    await gone(s.p.pid());
    await new Promise((r) => setTimeout(r, 400));
    expect(s.said).toEqual([]);
    expect(s.looked).toEqual([]);
  });
});

describe('an address of one\'s own', () => {
  it('is read from .env', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dir = folder();
    expect(ownAddress(dir)).toBeNull();
    const says = (text: string): string | null => { writeFileSync(join(dir, '.env'), text); return ownAddress(dir); };
    expect(says('ONLINE_URL=https://play.example.com/')).toBe('https://play.example.com');
    expect(says('# mine\nONLINE_URL=play.example.com\n')).toBe('https://play.example.com');
    expect(says('ONLINE_URL=\n')).toBeNull();
    expect(warn).not.toHaveBeenCalled();
    for (const bad of ['http://play.example.com', 'my tunnel', 'localhost']) expect(says(`ONLINE_URL=${bad}`), bad).toBeNull();
    expect(warn).toHaveBeenCalledTimes(3);
  });

  /** The tunnel is somebody else's: here the door is looked at directly. */
  async function own(o: { door: boolean }) {
    const dir = folder();
    const taken = createServer((_req, res) => res.end('something else'));
    await new Promise<void>((r) => taken.listen(0, '127.0.0.1', r));
    const other = (taken.address() as AddressInfo).port;
    undo.push(() => { taken.close(); });
    let ownPort = other;
    if (o.door) { taken.close(); await new Promise((r) => setTimeout(r, 20)); } else ownPort = 0;
    const p = pretend(dir, STAYS);
    const relay: Relay = new Relay();
    const said: OnlineState[] = [];
    const going = onlineBy({ relay: () => relay, dist: join(dir, 'dist'), apk: join(dir, 'x.apk'), command: p.command, own: () => `http://127.0.0.1:${other}`, ownPort, lookMs: { first: 10, every: 20, last: 100 } })('ABCD', (s) => said.push(s));
    undo.push(going.stop);
    await vi.waitFor(() => expect(said.length).toBe(1), 4000);
    return { said: said[0]!, going, p, at: `http://127.0.0.1:${other}` };
  }
  it('leads to the door, without another tunnel, until it is stopped', async () => {
    const { said, going, p, at } = await own({ door: true });
    expect(said).toMatchObject({ state: 'on', url: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+\/\?room=ABCD&key=[\w-]{24}$/) });
    expect(() => p.pid()).toThrow(); // never started
    going.stop();
    await vi.waitFor(async () => { await expect(fetch(at)).rejects.toThrow(); }, 4000);
  });
  it('is not given out when it leads to something else', async () => {
    expect((await own({ door: false })).said).toEqual({ state: 'off', why: 'address' });
  });
});

describe('npm start', () => {
  it('plays as npm run dev does, goes online on request, and takes the tunnel along when it closes', async () => {
    const dir = folder();
    const p = pretend(dir, STAYS);
    let door = 0;
    const server = await preview({
      configFile: false, logLevel: 'silent', root: dir, preview: { host: '127.0.0.1', port: 0 },
      plugins: [relayPlugin({ online: { command: p.command, lookMs: { first: 10, every: 10, last: 100 }, look: async () => { door = Number(p.args()[3]!.split(':')[2]); return true; } } })],
    });
    undo.push(() => server.close());
    const port = (server.httpServer.address() as AddressInfo).port;
    expect(await (await fetch(`http://127.0.0.1:${port}/`)).text()).toBe('the game');
    expect(await (await fetch(`http://127.0.0.1:${port}/api/info`)).json()).toHaveProperty('lanIp');
    const host = await talk(`ws://127.0.0.1:${port}/ws`);
    host.ws.send('{"type":"host"}');
    const { room } = await host.next();
    host.ws.send('{"type":"online","on":true}');
    expect(await host.next()).toEqual({ type: 'online', state: 'starting' });
    const { state, url } = await host.next();
    expect(state).toBe('on');
    const link = new URL(url);
    expect(link.searchParams.get('room')).toBe(room);
    const friend = await talk(`ws://127.0.0.1:${door}/ws?key=${link.searchParams.get('key')}`);
    friend.ws.send(JSON.stringify({ type: 'screen', v: 4, room, id: 'tv' }));
    expect((await friend.next()).type).toBe('screenJoined');
    expect((await host.next()).type).toBe('screenJoined');
    host.ws.send('{"type":"online","on":false}');
    expect(await friend.next()).toEqual({ type: 'ended' });
    await friend.closed;
    await gone(p.pid());
    host.ws.terminate();
  });
});
