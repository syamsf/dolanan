import type { LineWay, RelayPass } from '../shared/protocol.ts';
import { ownHidden } from './addresses.ts';
import type { RtcAnswer } from './friendLine.ts';
import type { Rtc, RtcEvents } from './lines.ts';

/** A browser that is still looking for its addresses after this long has said the ones that matter, ms. */
const GATHER_MS = 2000;

/** Everything the browser knows of itself, so that one message is enough. */
async function whole(pc: RTCPeerConnection): Promise<string> {
  await pc.setLocalDescription();
  if (pc.iceGatheringState !== 'complete') {
    await new Promise<void>((done) => {
      const t = setTimeout(done, GATHER_MS);
      pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); done(); } });
    });
  }
  return ownHidden(pc.localDescription!.sdp);
}

/** `helper`: where to ask how this browser is seen from outside (server/stun.ts). `relay`: for when no way leads there straight. Without both only those on the same network find each other. */
export interface Help { helper?: string | null; relay?: RelayPass | null }
const connection = ({ helper, relay }: Help): RTCPeerConnection => new RTCPeerConnection({ iceServers: [
  ...(helper ? [{ urls: helper }] : []),
  ...(relay ? [{ urls: `turn:${relay.ip}:${relay.port}?transport=udp`, username: relay.user, credential: relay.pass }] : []),
] });

/** How often it is looked how a line goes, ms: a browser may begin with one way and then find a better one. */
const LOOK_MS = 1000;

/** How it goes now; null when the browser does not say. */
async function wayOf(pc: RTCPeerConnection): Promise<LineWay | null> {
  const all = new Map<string, any>();
  (await pc.getStats()).forEach((s) => all.set(s.id, s));
  const every = [...all.values()];
  const pair = all.get(every.find((s) => s.type === 'transport' && s.selectedCandidatePairId)?.selectedCandidatePairId) ?? every.find((s) => s.type === 'candidate-pair' && s.selected);
  if (!pair) return null;
  return [pair.localCandidateId, pair.remoteCandidateId].some((id) => all.get(id)?.candidateType === 'relay') ? 'relay' : 'direct';
}

function listen(pc: RTCPeerConnection, on: RtcEvents): void {
  pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed') on.closed(); });
  if (!on.way) return;
  let said: LineWay | null = null;
  const look = setInterval(() => {
    if (pc.connectionState === 'closed') return clearInterval(look);
    if (pc.connectionState !== 'connected') return;
    void wayOf(pc).then((w) => { if (w !== null && w !== said) on.way!(said = w); }, () => {});
  }, LOOK_MS);
}
function attach(ch: RTCDataChannel, on: RtcEvents): void {
  ch.onopen = () => on.open();
  ch.binaryType = 'arraybuffer';
  ch.onmessage = (e: MessageEvent<unknown>) => { if (typeof e.data === 'string') on.message(e.data); else if (e.data instanceof ArrayBuffer) on.packed?.(e.data); };
  ch.onclose = () => on.closed();
}
function say(ch: RTCDataChannel | null, raw: string | ArrayBuffer): void {
  try { if (typeof raw === 'string') ch?.send(raw); else ch?.send(raw); } catch { /* it has just closed */ }
}

/** Opens one from this side. What is lost on the way is not said again: it would come too late, and what matters goes by the server too. */
export function openRtc(on: RtcEvents, help: Help = {}): Rtc {
  const pc = connection(help);
  const ch = pc.createDataChannel('dolanan', { ordered: false, maxRetransmits: 0 });
  attach(ch, on);
  listen(pc, on);
  return { offer: () => whole(pc), answer: (sdp) => pc.setRemoteDescription({ type: 'answer', sdp }), send: (raw) => say(ch, raw), close: () => pc.close() };
}

/** Answers one that the page of a match has opened. */
export function answerRtc(offer: string, on: RtcEvents, help: Help): RtcAnswer {
  const pc = connection(help);
  let ch: RTCDataChannel | null = null;
  pc.ondatachannel = ({ channel }) => { ch = channel; attach(channel, on); };
  listen(pc, on);
  return { answer: pc.setRemoteDescription({ type: 'offer', sdp: offer }).then(() => whole(pc)), send: (raw) => say(ch, raw), close: () => pc.close() };
}
