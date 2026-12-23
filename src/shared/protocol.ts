import { FELT, parseSaveMatch, type Felt, type SaveMatch } from './matchData.ts';

export type ShotType = 'flat' | 'topspin' | 'lob' | 'slice';
export type SwingSide = 'fore' | 'back' | 'auto';
export type Screen = 'lobby' | 'match' | 'paused' | 'results';

export type HitKind = 'smash' | 'drop' | 'save' | 'offBalance';

export const PROTOCOL_VERSION = 4;

/** Raw swing measurements the phone attaches while the host is in calibration (state.debug). */
export interface SwingDbg {
  peak?: number; tilt?: number; faceElev?: number; elev?: number; zHeading?: number;
  zHoriz?: number; faceAt?: number; travel?: number; tipDir?: number; fwd?: number;
  /** the phone top's vertical travel at contact, degrees, + = up */
  rise?: number;
  anchored?: boolean;
}

/** What the phone is, to tell two players with one name apart. No serial number or account. */
export interface Device { model: string; android: string; app: string }

// Clock contract: phone times (swing.t, serveReady.t, pong.p) are milliseconds on one
// monotonic phone clock. On Android that is SystemClock.elapsedRealtimeNanos() / 1e6.
// Swing and serve times come from the triggering sensor event, converted to that clock.
// The host converts them to its own clock with its clock-offset estimate.

// phone -> server
export type PhoneMsg =
  | { type: 'join'; v: number; room: string; name: string; clientId: string; device?: Device }
  | { type: 'ready' }
  | { type: 'swing'; t: number; power: number; side: SwingSide; shot: ShotType; /** racket-face angle, degrees, +right; absent = use timing */ aim?: number; /** elevation of the phone's top edge at contact, degrees, + = top pointing up, range [-90, 90]; absent = unknown */ tip?: number; /** where the racket (the phone's top edge) points at contact, degrees from the forward anchor, + = right, range [-180, 180]; absent = unknown */ point?: number; /** the drop-shot button was held */ drop?: true; /** calibration only */ dbg?: SwingDbg }
  | { type: 'swingFollow'; t: number; follow?: number; tipEnd?: number }
  | { type: 'serveReady'; t: number }
  | { type: 'pickTeam'; team: 0 | 1 }
  /** how the match felt, asked by `state.ask` */
  | { type: 'felt'; felt: Felt }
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
      /** true only during calibration: the phone then attaches dbg and swingFollow */
      debug: boolean;
      /** show the drop-shot button */
      drop?: true;
      /** on the results: ask how hard the match felt */
      ask?: true;
    }
  /** `kind`: what was special about it, for the vibration; absent for an ordinary hit */
  | { type: 'hit'; quality: 'perfect' | 'good' | 'weak'; kind?: HitKind }
  | { type: 'ping'; id: number; h0: number };

/** A player's learned aim directions, degrees from the phone's forward (see src/core/aim.ts). */
export interface AimAngles { left: number; middle: number; right: number }

// host -> server
export type HostMsg =
  | { type: 'host' }
  | { type: 'toPhone'; clientId: string | '*'; msg: HostToPhone }
  /** `phoneId`: the calibrated phone, so the run is stored with its player (absent for a keyboard player). */
  | { type: 'saveCalibration'; game: string; data: unknown; phoneId?: string }
  | { type: 'loadAim'; game: string; phoneId: string }
  /** null drops the player's aim for the game. */
  | { type: 'saveAim'; game: string; phoneId: string; profile: AimAngles | null }
  /** a match as it stands, with one finished point; safe to send again */
  | ({ type: 'saveMatch' } & SaveMatch);

// server -> host
export type ServerToHost =
  | { type: 'roomCreated'; room: string }
  | { type: 'phoneJoined'; clientId: string; name: string }
  | { type: 'phoneLeft'; clientId: string }
  | { type: 'fromPhone'; clientId: string; msg: PhoneMsg }
  /** `stored`: whether the run also went into the database (absent when the relay has none). */
  | { type: 'calibrationSaved'; path: string; stored?: boolean }
  | { type: 'calibrationError'; reason: 'tooBig' | 'unavailable' | 'writeFailed' | 'tooSoon' | 'full'; stored?: boolean }
  /** failed: the database was asked and did not answer, as opposed to holding no aim for the phone. */
  | { type: 'aim'; game: string; phoneId: string; profile: AimAngles | null; failed?: true }
  | { type: 'aimSaved'; game: string; phoneId: string; ok: boolean }
  /** `no`: the point it answers for, null for a save without one */
  | { type: 'matchSaved'; id: string; no: number | null; ok: boolean };

// server -> phone
export type ServerToPhone =
  | { type: 'joined'; room: string }
  | { type: 'error'; reason: 'noRoom' | 'full' | 'hostLeft' | 'badMessage' | 'outdated'; v?: number }
  | HostToPhone;

const SIDES: readonly string[] = ['fore', 'back', 'auto'];
const SHOTS: readonly string[] = ['flat', 'topspin', 'lob', 'slice'];
const SCREENS: readonly string[] = ['lobby', 'match', 'paused', 'results'];
const QUALITIES: readonly string[] = ['perfect', 'good', 'weak'];
const KINDS: readonly string[] = ['smash', 'drop', 'save', 'offBalance'];

const DBG_NUMS = ['peak', 'tilt', 'faceElev', 'elev', 'zHeading', 'zHoriz', 'faceAt', 'travel', 'tipDir', 'fwd', 'rise'] as const;
const GAME_ID = /^[a-z0-9-]{1,32}$/;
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

/** Short plain text from a phone, or nothing when any part is missing. */
function parseDevice(v: unknown): Device | null {
  if (v === null || typeof v !== 'object') return null;
  const { model, android, app } = v as Obj;
  const text = (s: unknown): string => (str(s) ? s.replace(/[^\x20-\x7e]/g, '').trim().slice(0, 40) : '');
  const d = { model: text(model), android: text(android), app: text(app) };
  return d.model && d.android && d.app ? d : null;
}

/** Keeps only whitelisted keys of the right type (finite numbers); never rejects. */
function parseDbg(v: unknown): SwingDbg | null {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Obj;
  const out: SwingDbg = {};
  for (const k of DBG_NUMS) if (num(o[k])) out[k] = o[k];
  if (typeof o.anchored === 'boolean') out.anchored = o.anchored;
  return out;
}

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
        !(m.banner === null || str(m.banner)) ||
        typeof m.debug !== 'boolean'
      ) return null;
      return {
        type: 'state', screen: m.screen as Screen, slot: m.slot, team: m.team,
        score: m.score, prompt: m.prompt, banner: m.banner, debug: m.debug,
        ...(m.drop === true ? { drop: true } : {}),
        ...(m.ask === true ? { ask: true } : {}),
      };
    case 'hit':
      return str(m.quality) && QUALITIES.includes(m.quality)
        ? {
          type: 'hit', quality: m.quality as 'perfect' | 'good' | 'weak',
          // Lenient: an unknown kind is dropped, the hit still buzzes.
          ...(str(m.kind) && KINDS.includes(m.kind) ? { kind: m.kind as HitKind } : {}),
        }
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
      const device = parseDevice(m.device);
      return { type: 'join', v: m.v, room, name: m.name.trim().slice(0, 12), clientId: m.clientId, ...(device ? { device } : {}) };
    }
    case 'swing':
      if (!num(m.t) || !num(m.power) || m.power < 0 || m.power > 1) return null;
      if (!str(m.side) || !SIDES.includes(m.side)) return null;
      if (!str(m.shot) || !SHOTS.includes(m.shot)) return null;
      const dbg = parseDbg(m.dbg);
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
        // Lenient: same for point.
        ...(num(m.point) && m.point >= -180 && m.point <= 180 ? { point: m.point } : {}),
        // Lenient: anything but true is no drop shot.
        ...(m.drop === true ? { drop: true as const } : {}),
        // Lenient: dbg is diagnostics only, a bad one is dropped.
        ...(dbg ? { dbg } : {}),
      };
    case 'swingFollow':
      if (!num(m.t)) return null;
      return {
        type: 'swingFollow', t: m.t,
        ...(num(m.follow) ? { follow: m.follow } : {}),
        ...(num(m.tipEnd) ? { tipEnd: m.tipEnd } : {}),
      };
    case 'ready':
      return { type: 'ready' };
    case 'serveReady':
      return num(m.t) ? { type: 'serveReady', t: m.t } : null;
    case 'pickTeam':
      return m.team === 0 || m.team === 1 ? { type: 'pickTeam', team: m.team } : null;
    case 'felt':
      return (FELT as readonly unknown[]).includes(m.felt) ? { type: 'felt', felt: m.felt as Felt } : null;
    case 'pong':
      return num(m.id) && num(m.h0) && num(m.p) ? { type: 'pong', id: m.id, h0: m.h0, p: m.p } : null;
    default:
      return null;
  }
}

const angle = (v: unknown): v is number => num(v) && v >= -180 && v <= 180;

function aimAngles(v: unknown): AimAngles | null {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  return angle(o.left) && angle(o.middle) && angle(o.right) ? { left: o.left, middle: o.middle, right: o.right } : null;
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
  if (m.type === 'saveMatch') {
    const s = parseSaveMatch(m);
    return s && { type: 'saveMatch', ...s };
  }
  if (m.type === 'saveCalibration') {
    if (!str(m.game) || !GAME_ID.test(m.game)) return null;
    if (m.data === null || typeof m.data !== 'object' || Array.isArray(m.data)) return null;
    if (m.phoneId !== undefined && !(str(m.phoneId) && CLIENT_ID.test(m.phoneId))) return null;
    return { type: 'saveCalibration', game: m.game, data: m.data, ...(m.phoneId !== undefined ? { phoneId: m.phoneId } : {}) };
  }
  if (m.type === 'loadAim' || m.type === 'saveAim') {
    if (!str(m.game) || !GAME_ID.test(m.game) || !str(m.phoneId) || !CLIENT_ID.test(m.phoneId)) return null;
    if (m.type === 'loadAim') return { type: 'loadAim', game: m.game, phoneId: m.phoneId };
    if (m.profile === null) return { type: 'saveAim', game: m.game, phoneId: m.phoneId, profile: null };
    const p = aimAngles(m.profile);
    return p ? { type: 'saveAim', game: m.game, phoneId: m.phoneId, profile: p } : null;
  }
  return null;
}
