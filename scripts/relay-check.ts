/**
 * Does a line go through the relay (deploy/relay.yaml), and how long does it take? A hidden Chrome opens both ends of a line itself.
 *   RELAY=140.245.56.242:3479 RELAY_SECRET_FILE=/path node --experimental-transform-types --no-warnings scripts/relay-check.ts
 * Says: both ends by the relay; one end by the relay and one as a home sees itself; a wrong password; a forbidden address.
 */
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { openPage } from './browser.ts';

const relay = process.env.RELAY ?? '';
const secret = readFileSync(process.env.RELAY_SECRET_FILE ?? '', 'utf8').trim();
if (!/^[\d.]+:\d+$/.test(relay)) throw new Error('RELAY=<ip>:<port>');

/** As server/relayPass.ts will make them (TURN REST). */
export function pass(secret: string, room: string, untilS: number): { user: string; pass: string } {
  const user = `${untilS}:${room}`;
  return { user, pass: createHmac('sha1', secret).update(user).digest('base64') };
}

const inPage = async (o: { relay: string; user: string; pass: string; a: 'relay' | 'all'; b: 'relay' | 'all'; n: number; extra?: string }): Promise<unknown> => {
  const ice = [{ urls: `turn:${o.relay}?transport=udp`, username: o.user, credential: o.pass }, { urls: `stun:${o.relay}` }];
  const mk = (p: 'relay' | 'all'): RTCPeerConnection => new RTCPeerConnection({ iceServers: ice, iceTransportPolicy: p });
  const [a, b] = [mk(o.a), mk(o.b)];
  const whole = async (pc: RTCPeerConnection): Promise<string> => {
    await pc.setLocalDescription();
    if (pc.iceGatheringState !== 'complete') await new Promise<void>((done) => { const t = setTimeout(done, 4000); pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); done(); } }; });
    return pc.localDescription!.sdp;
  };
  /** Nobody on the same computer may find the other by its own network: only what the relay or the outside shows. */
  const far = (sdp: string): string => sdp.split(/\r?\n/).filter((l) => !l.startsWith('a=candidate') || / typ (relay|srflx) /.test(l)).join('\r\n');
  const ch = a.createDataChannel('check', { ordered: false, maxRetransmits: 0 });
  b.ondatachannel = (e) => { e.channel.onmessage = (m) => e.channel.send(m.data); };
  const offer = await whole(a);
  const kinds = (sdp: string): string[] => [...sdp.matchAll(/ typ (\w+)/g)].map((m) => m[1]!);
  await b.setRemoteDescription({ type: 'offer', sdp: far(offer) + (o.extra ? `a=${o.extra}\r\n` : '') });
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

const page = await openPage('about:blank');
try {
  const good = pass(secret, 'CHECK', Math.floor(Date.now() / 1000) + 600);
  const run = (o: object): Promise<unknown> => page.run(`(${inPage.toString()})(${JSON.stringify({ relay, ...good, n: 200, ...o })})`);
  console.log('both ends by the relay:   ', JSON.stringify(await run({ a: 'relay', b: 'relay' })));
  console.log('one end by the relay:     ', JSON.stringify(await run({ a: 'relay', b: 'all' })));
  console.log('a wrong password:         ', JSON.stringify(await run({ a: 'relay', b: 'relay', pass: 'bm90IGl0', n: 5 })));
  console.log('an old password:          ', JSON.stringify(await run({ a: 'relay', b: 'relay', ...pass(secret, 'CHECK', Math.floor(Date.now() / 1000) - 60), n: 5 })));
  console.log('a forbidden address added:', JSON.stringify(await run({ a: 'relay', b: 'relay', n: 5, extra: 'candidate:9 1 udp 2130706431 10.0.0.252 443 typ host' })));
} finally {
  page.close();
}
