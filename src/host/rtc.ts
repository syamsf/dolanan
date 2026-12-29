import type { Rtc, RtcEvents } from './directLines.ts';

/** A browser that is still looking for its addresses after this long has said the ones that matter, ms. */
const GATHER_MS = 2000;

/** Everything the browser knows of itself, so that one message is enough. Only within the same network: nobody else is asked for an address. */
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

/** Opens one from this side. What is lost on the way is not said again: it would come too late, and what matters goes by the server too. */
export function openRtc(on: RtcEvents): Rtc {
  const pc = new RTCPeerConnection();
  const ch = pc.createDataChannel('dolanan', { ordered: false, maxRetransmits: 0 });
  ch.onopen = () => on.open();
  ch.onmessage = (e) => { if (typeof e.data === 'string') on.message(e.data); };
  ch.onclose = () => on.closed();
  pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') on.closed(); };
  return {
    offer: () => whole(pc),
    answer: (sdp) => pc.setRemoteDescription({ type: 'answer', sdp }),
    send(raw) { try { ch.send(raw); } catch { /* it has just closed */ } },
    close() { pc.close(); },
  };
}
