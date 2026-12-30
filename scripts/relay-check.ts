/**
 * Does a line go through the relay (deploy/relay.yaml), and how long does it take? A hidden Chrome opens both ends of a line itself.
 *   RELAY=140.245.56.242:3479 RELAY_SECRET_FILE=/path node --experimental-transform-types --no-warnings scripts/relay-check.ts
 */
import { readFileSync } from 'node:fs';
import { relayPass } from '../server/relayPass.ts';
import { openPage } from './browser.ts';
import { askRelay } from './turn.ts';

const relay = process.env.RELAY ?? '';
const secret = readFileSync(process.env.RELAY_SECRET_FILE ?? '', 'utf8').trim();
if (!/^[\d.]+:\d+$/.test(relay)) throw new Error('RELAY=<ip>:<port>');

const [ip, port] = [relay.split(':')[0]!, Number(relay.split(':')[1])];
const at = { ip, port, secret };

const inPage = async (o: { relay: string; user: string; pass: string; a: 'relay' | 'all'; b: 'relay' | 'all'; n: number; hide?: boolean }): Promise<unknown> => {
  const ice = [{ urls: `turn:${o.relay}?transport=udp`, username: o.user, credential: o.pass }, { urls: `stun:${o.relay}` }];
  const mk = (p: 'relay' | 'all'): RTCPeerConnection => new RTCPeerConnection({ iceServers: ice, iceTransportPolicy: p });
  const [a, b] = [mk(o.a), mk(o.b)];
  const whole = async (pc: RTCPeerConnection): Promise<string> => {
    await pc.setLocalDescription();
    if (pc.iceGatheringState !== 'complete') await new Promise<void>((done) => { const t = setTimeout(done, 4000); pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); done(); } }; });
    return pc.localDescription!.sdp;
  };
  /** Nobody on the same computer may find the other by its own network: only what the relay or the outside shows. */
  const far = (sdp: string): string => sdp.split(/\r?\n/).filter((l) => !l.startsWith('a=candidate') || (o.hide ? / typ relay / : / typ (relay|srflx) /).test(l)).join('\r\n');
  const ch = a.createDataChannel('check', { ordered: false, maxRetransmits: 0 });
  b.ondatachannel = (e) => { e.channel.onmessage = (m) => e.channel.send(m.data); };
  const offer = await whole(a);
  const kinds = (sdp: string): string[] => [...sdp.matchAll(/ typ (\w+)/g)].map((m) => m[1]!);
  await b.setRemoteDescription({ type: 'offer', sdp: far(offer) });
  const answer = await whole(b);
  await a.setRemoteDescription({ type: 'answer', sdp: far(answer) });
  const open = await new Promise<boolean>((done) => { ch.onopen = () => done(true); setTimeout(() => done(false), 12_000); });
  if (!open) return { open, offered: kinds(offer), answered: kinds(answer), state: a.iceConnectionState };
  const sent = new Map<number, number>();
  const took: number[] = [];
  ch.onmessage = (m) => { const t = sent.get(Number(m.data)); if (t !== undefined) took.push(performance.now() - t); };
  for (let i = 0; i < o.n; i++) { sent.set(i, performance.now()); ch.send(String(i)); await new Promise((r) => setTimeout(r, 25)); }
  await new Promise((r) => setTimeout(r, 600));
  const stats = [...(await a.getStats()).values()];
  const pair = stats.find((s) => s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded');
  const kind = (id: string): string => stats.find((s) => s.id === id)?.candidateType ?? '?';
  took.sort((x, y) => x - y);
  a.close(); b.close();
  return { open, pair: pair ? `${kind(pair.localCandidateId)} - ${kind(pair.remoteCandidateId)}` : '?', back: took.length, of: o.n, median: Math.round(took[took.length >> 1] ?? -1), high: Math.round(took[Math.floor(took.length * 0.9)] ?? -1) };
};

let bad = 0;
const check = (what: string, ok: boolean, more: unknown): void => { console.log(`${ok ? 'ok   ' : 'WRONG'}  ${what} ${JSON.stringify(more)}`); if (!ok) bad++; };
const good = relayPass(at, 'CHECK', Date.now());
const old = relayPass(at, 'CHECK', Date.now() - 3 * 3600_000);
const said = await askRelay({ ...good, peers: [ip, '8.8.8.8', '10.0.0.1', '127.0.0.1', '169.254.169.254'] });
check('it passes on to its own ends, and to nobody else', said.relayed === ip && said.peers.join() === 'ok,403,403,403,403', said);
check('it refuses a wrong password', (await askRelay({ ...good, pass: 'x' })).error === 401, '');
check('it refuses an old one', (await askRelay(old)).error === 401, '');
// Each end is reckoned with all that it may ever send: the relay has to have room for a few full rooms all the same.
const MANY = 240;
let let_go = (): void => {};
const hold = new Promise<void>((r) => { let_go = r; });
let n = 0;
const all = Array.from({ length: MANY }, (_, i) => askRelay({ ...relayPass(at, `ROOM${i % 10}`, Date.now()), hold, held: () => { if (++n === MANY) let_go(); } }).catch(() => null));
setTimeout(let_go, 8000);
const refusedAt = (await Promise.all(all)).filter((s) => s?.relayed !== ip);
check(`it holds ${MANY} ends at once, of ten rooms`, refusedAt.length === 0, { refused: refusedAt.length, error: refusedAt[0]?.error });
const page = await openPage('about:blank');
try {
  const run = (o: object): Promise<any> => page.run(`(${inPage.toString()})(${JSON.stringify({ relay, user: good.user, pass: good.pass, n: 200, ...o })})`);
  const both = await run({ a: 'relay', b: 'relay' });
  check('two browsers find each other by it', both.open && both.pair === 'relay - relay' && both.back >= 180, both);
  // An end that is not at the relay is not let in: the browsers have to find the way with both ends there by themselves.
  const free = await run({ a: 'all', b: 'all', hide: true });
  check('... also when they may try all ways, but none leads there', free.open && free.pair.includes('relay') && free.back >= 180, free);
} finally {
  page.close();
}
setTimeout(() => process.exit(bad ? 1 : 0), 400);
