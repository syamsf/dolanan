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
  return pc.localDescription!.sdp;
}

/** `helper`: where to ask how this browser is seen from outside (server/stun.ts). Without it only those on the same network find each other. */
const connection = (helper: string | null): RTCPeerConnection => new RTCPeerConnection(helper === null ? {} : { iceServers: [{ urls: helper }] });

function listen(pc: RTCPeerConnection, on: RtcEvents): void {
  pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed') on.closed(); });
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
export function openRtc(on: RtcEvents, helper: string | null = null): Rtc {
  const pc = connection(helper);
  const ch = pc.createDataChannel('dolanan', { ordered: false, maxRetransmits: 0 });
  attach(ch, on);
  listen(pc, on);
  return { offer: () => whole(pc), answer: (sdp) => pc.setRemoteDescription({ type: 'answer', sdp }), send: (raw) => say(ch, raw), close: () => pc.close() };
}

/** Answers one that the page of a match has opened. */
export function answerRtc(offer: string, on: RtcEvents, helper: string | null): RtcAnswer {
  const pc = connection(helper);
  let ch: RTCDataChannel | null = null;
  pc.ondatachannel = ({ channel }) => { ch = channel; attach(channel, on); };
  listen(pc, on);
  return { answer: pc.setRemoteDescription({ type: 'offer', sdp: offer }).then(() => whole(pc)), send: (raw) => say(ch, raw), close: () => pc.close() };
}
