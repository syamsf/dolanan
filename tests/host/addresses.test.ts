import { expect, it } from 'vitest';
import { homeOnly, ownHidden, toPhone } from '../../src/host/addresses.ts';

const c = (a: string, more = 'typ host generation 0'): string => `a=candidate:1 1 udp 2113937151 ${a} 5000 ${more}`;
const sdp = (...lines: string[]): string => ['v=0', ...lines, 'a=mid:0', ''].join('\r\n');
const RELAY = '203.0.113.7';

it('takes an address of a phone only when it is on a home network', () => {
  const kept = ['192.168.1.34', '10.0.0.7', '172.16.0.2', '172.31.255.1'].map((a) => c(a));
  const gone = [c('8.8.8.8'), c('172.32.0.1'), c('192.169.1.1'), c('2001:db8::1'), c('abc.local'), c('192.168.1.34', 'typ srflx raddr 1.2.3.4'), c('8.8.8.8 192.168.1.1'), 'a=candidate:1 1 tcp 1 192.168.1.1 9 typ host'];
  expect(homeOnly(sdp(...gone, ...kept))).toBe(sdp(...kept));
  expect(homeOnly(sdp(c(RELAY, 'typ relay raddr 0.0.0.0 rport 0')))).toBe(sdp());
});

it('... or at our own relay', () => {
  const at = c(RELAY, 'typ relay raddr 0.0.0.0 rport 0');
  expect(homeOnly(sdp(at, c('192.168.1.5')), RELAY)).toBe(sdp(at, c('192.168.1.5')));
  const others = [c('203.0.113.70', 'typ relay'), c('203a0b113c7', 'typ relay'), c(RELAY, 'typ srflx'), c(RELAY), c('8.8.8.8', `typ relay raddr ${RELAY}`), `a=candidate:1 1 udp 1 8.8.8.8 9 typ host ${RELAY} 9 typ relay`];
  expect(homeOnly(sdp(...others), RELAY)).toBe(sdp());
});

it('tells a phone nothing of where this computer is on the internet', () => {
  const kept = [c('3f2a-11.local'), c('192.168.1.14'), c(RELAY, 'typ relay raddr 0.0.0.0 rport 0')];
  expect(toPhone(sdp(...kept, c('198.51.100.9', 'typ srflx raddr 0.0.0.0 rport 0'), c('198.51.100.9', 'typ prflx')))).toBe(sdp(...kept));
});

it('says nothing of the internet address elsewhere either: where the relay gives no end, a browser writes it over the list', () => {
  const said = ['v=0', 'o=- 1 2 IN IP4 127.0.0.1', 'm=application 40123 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 198.51.100.9', c('192.168.1.5'), ''].join('\r\n');
  const clean = ['v=0', 'o=- 1 2 IN IP4 127.0.0.1', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0', c('192.168.1.5'), ''].join('\r\n');
  expect([toPhone(said), homeOnly(said), homeOnly(said, RELAY)]).toEqual([clean, clean, clean]);
  expect(toPhone(said.replace('IP4 198.51.100.9', 'IP6 2001:db8::1'))).toBe(clean);
});

it('takes its own address out of what it says of its end at the relay', () => {
  expect(ownHidden(sdp(c(RELAY, 'typ relay raddr 198.51.100.9 rport 40123 generation 0'), c('192.168.1.5'))))
    .toBe(sdp(c(RELAY, 'typ relay raddr 0.0.0.0 rport 0 generation 0'), c('192.168.1.5')));
});
