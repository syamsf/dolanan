import { unzlibSync, zlibSync } from 'three/examples/jsm/libs/fflate.module.js';

/** What a moment may be once it is unpacked, bytes: more than any is. */
const room = new Uint8Array(256 * 1024);
/** And before that: no more work than this for whatever comes. */
const MOST = 64 * 1024;

/**
 * A text made small: a moment of a match then fits into one packet, and is not lost by the loss of either of two. At once, in a tenth of a millisecond or two: the browser's own
 * CompressionStream gives its result later, and on a page that is busy drawing that was up to a whole picture later (measured: 300 ms late in place of 200).
 */
export const squeeze = (text: string): Uint8Array<ArrayBuffer> => new Uint8Array(zlibSync(new TextEncoder().encode(text), { level: 6 }));

/** What `squeeze` has made; throws for anything else. */
export function unsqueeze(data: ArrayBuffer): string {
  if (data.byteLength > MOST) throw new Error('too large');
  const out = unzlibSync(new Uint8Array(data), { out: room }); // what goes beyond it is not written
  if (out.length >= room.length) throw new Error('too large');
  return new TextDecoder().decode(out);
}
