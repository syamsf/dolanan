import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { Live, type LiveOptions } from '../../server/live.ts';
import type { Conn, Relay } from '../../server/relay.ts';

const undo: (() => void)[] = [];
afterEach(() => { for (const f of undo.splice(0).reverse()) f(); });

/** One visitor, and the server's end of its line. */
async function visitor(opts: Partial<LiveOptions>): Promise<{ ws: WebSocket; conn: Conn; live: Live }> {
  let conn: Conn | null = null;
  const live = new Live({ onConnect: (c: Conn) => { conn = c; }, onMessage: () => {}, onClose: () => {}, isMember: () => true } as unknown as Relay, { maxPayload: 4096, ...opts });
  const server = createServer().on('upgrade', (req, socket, head) => live.accept(req, socket, head));
  await new Promise<void>((r) => { server.listen(0, '127.0.0.1', r); });
  const ws = new WebSocket(`ws://127.0.0.1:${(server.address() as AddressInfo).port}`);
  undo.push(() => { ws.terminate(); live.close(); server.close(); });
  await new Promise((r) => { ws.once('open', r); });
  return { ws, conn: conn!, live };
}
const wait = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });

it('leaves someone who does not listen, before what they have not heard fills the memory', async () => {
  const { ws, conn, live } = await visitor({ maxBehind: 1_000_000 });
  ws.pause();
  const big = 'x'.repeat(60_000);
  for (let i = 0; i < 400 && live.count > 0; i++) { conn.send(big); if (i % 20 === 0) await wait(1); }
  await wait(50);
  expect(live.count).toBe(0);
});

it('but nobody who does, however much it is', async () => {
  const { ws, conn, live } = await visitor({ maxBehind: 1_000_000 });
  let heard = 0;
  ws.on('message', () => { heard++; });
  for (let i = 0; i < 200; i++) { conn.send('x'.repeat(60_000)); await wait(1); }
  await expect.poll(() => heard).toBe(200);
  expect(live.count).toBe(1);
});
