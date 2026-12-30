/** What a line (WebRTC) says of the addresses at its ends, one to a line of its `sdp`, and who is told which. */
const isAddress = (l: string): boolean => l.startsWith('a=candidate');
const HOME = /^a=candidate:\S+ \d+ udp \d+ (10\.\d+|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+ \d+ typ host\b/i;
/** Above the list a browser writes one address and port once more, which may be how it is seen from outside; nobody goes by them. */
const plain = (l: string): string => l.replace(/^c=IN IP[46] .*/, 'c=IN IP4 0.0.0.0').replace(/^m=application \d+ /, 'm=application 9 ');
const keep = (sdp: string, which: (address: string) => boolean): string => sdp.split(/\r?\n/).filter((l) => !isAddress(l) || which(l)).map(plain).join('\r\n');

/** Whether an address leads to an end at our relay, which is at `relay`. */
function atRelay(l: string, relay: string | null): boolean {
  const [, , transport, , address, , typ, kind] = l.split(' ');
  return relay !== null && transport?.toLowerCase() === 'udp' && address === relay && typ === 'typ' && kind === 'relay';
}

/**
 * Only the addresses on a home network, and at our relay. The app gives no others; but whoever has the link of this game could, and this browser would
 * then knock there and tell them where it is on the internet.
 */
export const homeOnly = (sdp: string, relay: string | null = null): string => keep(sdp, (l) => HOME.test(l) || atRelay(l, relay));

/** For a phone: without how this computer is seen from outside. It would not go there, and has no need to know. */
export const toPhone = (sdp: string): string => keep(sdp, (l) => !/ typ (srflx|prflx)\b/.test(l));

/** An end at the relay also says from where it is held: that is nobody's business. The words have to be there. */
export const ownHidden = (sdp: string): string => sdp.replace(/^(a=candidate.* typ relay) raddr \S+ rport \d+/gm, '$1 raddr 0.0.0.0 rport 0');
