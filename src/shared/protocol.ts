export type ShotType = 'flat' | 'topspin' | 'lob' | 'slice';
export type SwingSide = 'fore' | 'back' | 'auto';
export type Screen = 'lobby' | 'match' | 'paused' | 'results';

export const PROTOCOL_VERSION = 3;

// Clock contract: phone times (swing.t, serveReady.t, pong.p) are milliseconds on one
// monotonic phone clock. On Android that is SystemClock.elapsedRealtimeNanos() / 1e6.
// Swing and serve times come from the triggering sensor event, converted to that clock.
// The host converts them to its own clock with its clock-offset estimate.

// phone -> server
export type PhoneMsg =
  | { type: 'join'; v: number; room: string; name: string; clientId: string }
  | { type: 'ready' }
  | { type: 'swing'; t: number; power: number; side: SwingSide; shot: ShotType; /** racket-face angle, degrees, +right; absent = use timing */ aim?: number; /** elevation of the phone's top edge at contact, degrees, + = top pointing up, range [-90, 90]; absent = unknown */ tip?: number }
  | { type: 'serveReady'; t: number }
  | { type: 'pickTeam'; team: 0 | 1 }
  | { type: 'pong'; id: number; h0: number; p: number };

// host -> phone (wrapped in toPhone, delivered unwrapped)
export type HostToPhone =
  | {
      type: 'state';
      screen: Screen;
      slot: number | null;
      team: 0 | 1 | null;
      score: string;
      prompt: 'serve' | 'serveSwing' | null;
      banner: string | null;
    }
  | { type: 'hit'; quality: 'perfect' | 'good' | 'weak' }
  | { type: 'ping'; id: number; h0: number };

// host -> server
export type HostMsg =
  | { type: 'host' }
  | { type: 'toPhone'; clientId: string | '*'; msg: HostToPhone };

// server -> host
export type ServerToHost =
  | { type: 'roomCreated'; room: string }
  | { type: 'phoneJoined'; clientId: string; name: string }
  | { type: 'phoneLeft'; clientId: string }
  | { type: 'fromPhone'; clientId: string; msg: PhoneMsg };

// server -> phone
export type ServerToPhone =
  | { type: 'joined'; room: string }
  | { type: 'error'; reason: 'noRoom' | 'full' | 'hostLeft' | 'badMessage' | 'outdated'; v?: number }
  | HostToPhone;

const SIDES: readonly string[] = ['fore', 'back', 'auto'];
const SHOTS: readonly string[] = ['flat', 'topspin', 'lob', 'slice'];
const SCREENS: readonly string[] = ['lobby', 'match', 'paused', 'results'];
const QUALITIES: readonly string[] = ['perfect', 'good', 'weak'];

const CLIENT_ID = /^[A-Za-z0-9-]{1,64}$/;

type Obj = Record<string, unknown>;

export function parseJson<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function parseObj(raw: string): Obj | null {
  const v = parseJson<unknown>(raw);
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null;
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown): v is string => typeof v === 'string';

function hostToPhone(v: unknown): HostToPhone | null {
  if (v === null || typeof v !== 'object') return null;
  const m = v as Obj;
  switch (m.type) {
    case 'state':
      if (
        !str(m.screen) || !SCREENS.includes(m.screen) ||
        !(m.slot === null || num(m.slot)) ||
        !(m.team === null || m.team === 0 || m.team === 1) ||
        !str(m.score) ||
        !(m.prompt === null || m.prompt === 'serve' || m.prompt === 'serveSwing') ||
        !(m.banner === null || str(m.banner))
      ) return null;
      return {
        type: 'state', screen: m.screen as Screen, slot: m.slot, team: m.team,
        score: m.score, prompt: m.prompt, banner: m.banner,
      };
    case 'hit':
      return str(m.quality) && QUALITIES.includes(m.quality)
        ? { type: 'hit', quality: m.quality as 'perfect' | 'good' | 'weak' }
        : null;
    case 'ping':
      return num(m.id) && num(m.h0) ? { type: 'ping', id: m.id, h0: m.h0 } : null;
    default:
      return null;
  }
}

export function parsePhoneMsg(raw: string): PhoneMsg | null {
  const m = parseObj(raw);
  if (!m) return null;
  switch (m.type) {
    case 'join': {
      if (!num(m.v) || !str(m.room) || !str(m.name) || !str(m.clientId)) return null;
      const room = m.room.trim().toUpperCase();
      if (!/^[A-Z]{4}$/.test(room) || !CLIENT_ID.test(m.clientId)) return null;
      return { type: 'join', v: m.v, room, name: m.name.trim().slice(0, 12), clientId: m.clientId };
    }
    case 'swing':
      if (!num(m.t) || !num(m.power) || m.power < 0 || m.power > 1) return null;
      if (!str(m.side) || !SIDES.includes(m.side)) return null;
      if (!str(m.shot) || !SHOTS.includes(m.shot)) return null;
      return {
        type: 'swing',
        t: m.t,
        power: m.power,
        side: m.side as SwingSide,
        shot: m.shot as ShotType,
        // Lenient: a bad aim is dropped, the swing still counts (timing decides the target).
        ...(num(m.aim) && m.aim >= -90 && m.aim <= 90 ? { aim: m.aim } : {}),
        // Lenient: same for tip.
        ...(num(m.tip) && m.tip >= -90 && m.tip <= 90 ? { tip: m.tip } : {}),
      };
    case 'ready':
      return { type: 'ready' };
    case 'serveReady':
      return num(m.t) ? { type: 'serveReady', t: m.t } : null;
    case 'pickTeam':
      return m.team === 0 || m.team === 1 ? { type: 'pickTeam', team: m.team } : null;
    case 'pong':
      return num(m.id) && num(m.h0) && num(m.p) ? { type: 'pong', id: m.id, h0: m.h0, p: m.p } : null;
    default:
      return null;
  }
}

export function parseHostMsg(raw: string): HostMsg | null {
  const m = parseObj(raw);
  if (!m) return null;
  if (m.type === 'host') return { type: 'host' };
  if (m.type === 'toPhone') {
    if (!str(m.clientId) || !m.clientId) return null;
    const msg = hostToPhone(m.msg);
    return msg ? { type: 'toPhone', clientId: m.clientId, msg } : null;
  }
  return null;
}
