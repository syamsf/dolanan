import type { HostToPhone } from '../shared/protocol.ts';
import type { MatchConfig } from '../games/tennis/match.ts';
import type { Quality, Timing } from '../games/tennis/shot.ts';
import type { Lobby, Mode } from './lobby.ts';

const isLoopback = (h: string): boolean => h === 'localhost' || h.startsWith('127.') || h === '::1' || h === '[::1]';
const isIpv4 = (h: string): boolean => /^\d{1,3}(\.\d{1,3}){3}$/.test(h);

/**
 * The URL a phone opens to join `room` (the `/join` landing page, which hands over to the app). The
 * host is the page's own address when that is a non-loopback IPv4 literal, else the laptop's LAN IP.
 */
export function joinUrl(lanIp: string | null, hostname: string, port: string, room: string): string {
  const host = isIpv4(hostname) && !isLoopback(hostname) ? hostname : (lanIp ?? hostname);
  return `http://${host}${port ? `:${port}` : ''}/join?room=${room}`;
}

export type LatencyColor = 'green' | 'yellow' | 'red' | 'none';

/** Latency dot for a phone's round-trip time in ms (null: no sample yet). */
export function latencyColor(rttMs: number | null): LatencyColor {
  if (rttMs === null) return 'none';
  return rttMs < 60 ? 'green' : rttMs < 150 ? 'yellow' : 'red';
}

/** The label shown above a hitter. An on-time swing is only weak when it was on the wrong side. */
export function timingText(quality: Quality, timing: Timing): string {
  if (quality === 'perfect') return 'NICE!';
  if (timing === 'early') return 'EARLY';
  if (timing === 'late') return 'LATE';
  return 'WRONG SIDE';
}

export function matchConfigFrom(lobby: Lobby, seed: number): MatchConfig {
  const controllers: Record<number, 'human' | 'ai'> = {};
  for (const s of lobby.activeSlots()) controllers[s] = lobby.slotController(s);
  return {
    mode: lobby.mode === 'doubles' ? 'doubles' : 'singles',
    gamesToWin: lobby.gamesToWin,
    controllers,
    difficulty: lobby.difficulty,
    seed,
  };
}

export function cameraFor(mode: Mode): 'solo' | 'broadcast' {
  return mode === 'solo' ? 'solo' : 'broadcast';
}

export interface SlotCard {
  slot: number;
  team: 0 | 1;
  label: string;
  kind: 'human' | 'ai' | 'empty' | 'off';
  connected: boolean;
  ready: boolean;
  latency: LatencyColor;
}

/** The four lobby slot cards: the player's name, AI, Empty, or off (not used in this mode). */
export function slotCards(lobby: Lobby, rttOf: (clientId: string) => number | null): SlotCard[] {
  const active = lobby.activeSlots();
  return [0, 1, 2, 3].map((slot) => {
    const team = slot < 2 ? 0 : 1;
    const p = lobby.players().find((q) => q.slot === slot);
    if (p) return { slot, team, label: p.name, kind: 'human', connected: p.connected, ready: p.ready, latency: latencyColor(rttOf(p.clientId)) };
    const on = active.includes(slot);
    const ai = on && (lobby.mode === 'doubles' || (lobby.mode === 'solo' && slot === 2));
    const kind = !on ? 'off' : ai ? 'ai' : 'empty';
    return { slot, team, label: kind === 'off' ? '\u2014' : ai ? 'AI' : 'Empty', kind, connected: true, ready: true, latency: 'none' };
  });
}

/** The `state` a phone gets on the lobby screen (slot null: benched). */
export function lobbyState(slot: number | null): Extract<HostToPhone, { type: 'state' }> {
  return {
    type: 'state', screen: 'lobby', slot, team: slot === null ? null : slot < 2 ? 0 : 1,
    score: '', prompt: null, banner: slot === null ? 'On the bench' : null,
  };
}
