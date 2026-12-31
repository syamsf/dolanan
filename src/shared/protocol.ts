import { FELT, parseSaveMatch, type Felt, type SaveMatch } from './matchData.ts';

export type ShotType = 'flat' | 'topspin' | 'lob' | 'slice';
export type SwingSide = 'fore' | 'back' | 'auto';
export type Screen = 'lobby' | 'match' | 'paused' | 'results';

export type HitKind = 'smash' | 'drop' | 'save' | 'offBalance';
/** What a thrown ball or an arrow did, for that player's phone to buzz. */
export type BallKind = 'pins' | 'strike' | 'arrow' | 'ten';
/** What a sword did, for the phone that is one: hit, was hit, stopped a swing, was stopped, fell into the water. */
export type SwordKind = 'cut' | 'struck' | 'block' | 'blocked' | 'splash';
/** An item was won; the meter is full. */
export type ItemBuzz = 'item' | 'full';
/** At a table with a gun: it points at this player; it was fired without a bang, or with one; something small, such as a stroke of the saw. */
export type TableKind = 'beat' | 'click' | 'bang' | 'tick';
/** What a phone shows in a sport of throwing: the buttons to aim and throw, one to skip the computer's turn, or nothing to do. */
export type LaneTurn = 'throw' | 'skip' | 'watch' | 'steer';
/** The same in a sport with a bow: its string to pull. */
export type BowTurn = 'shoot' | 'skip' | 'watch';
/** In a sport with a sword: the phone is one, or its player only looks on. */
export type SwordTurn = 'fight' | 'watch';

/** What a phone shows in a game at a table. Sentences are keys, not words: the phone has its own language. */
export interface TableState {
  /** `take`: one of the others' things, for a glove; `kind`: live or blank; `thing`: one of their own, which goes; `whom`: one of `aims`; `dare`, `bargain`: yes or no; `tale`: a line of the story, next or skip. */
  do: 'choose' | 'move' | 'watch' | 'take' | 'stall' | 'ask' | 'kind' | 'thing' | 'whom' | 'dare' | 'bargain' | 'tale';
  /** For each player, their own first. */
  lamps: [lit: number, of: number][];
  /** What the others are called, in that order; absent against Dalang. */
  names?: string[];
  /** With more than one other: the slot of each, in that order. */
  who?: number[];
  /** They are out, or not in this round, which their lamps show: none of none. `say` is then the news of the table. */
  out?: true;
  /** `no`: the key of why it cannot be used now. */
  items: { id: number; kind: string; no?: string }[];
  /** The slots that may be shot at: the others first, themselves last. */
  aims: number[];
  /** `k`: how far it is, 0..1; `touch`: a finger may do it; `back`: the thing may be put back. */
  move?: { job: string; k: number; touch: boolean; back: boolean };
  /** To take from, and the whole seconds left for it. `of`: whose it is, by place in `names`. */
  others?: { id: number; kind: string; of?: number }[];
  left?: number;
  /** The shells this player has seen, by place from 1, the chamber. */
  known?: { place: number; kind: string }[];
  /** How many things they have, and how many there may be. */
  full?: [n: number, of: number];
  /** Whole seconds until the gun goes off at them, where a turn has a clock. */
  clock?: number;
  /** What is for sale, `kind` charm, item, shell or lamp; `fresh`: what other things cost; and their own charms, from left to right, and what each would bring; `kept`: that one cannot be sold. */
  stall?: { points: number; fresh: number; goods: { id: number; kind: string; what: string; price: number; sold: boolean; no?: string }[]; own: { what: string; sell: number; kept?: true }[]; /** Among friends: whole seconds until it closes, and whether they are done. */ left?: number; ready?: true };
  /** Their own points, among friends with a stall. */
  pot?: number;
  /** What asks that. */
  about?: string;
  /** What waits there for them: under their cloth, and a doll. */
  lies?: { trap?: string; doll?: true };
  /** Live and blank ones of this load, once the screen does not say so any more because somebody there must not know. */
  told?: [live: number, blank: number];
  /** They have chili in their eyes, and know nothing. */
  blind?: true;
  /** A night is won: go home with so many points, or on; `next`: to another night, the dawn, or his seat. */
  ask?: { night: number; points: number; next?: string };
  /** The line that is told now. */
  tale?: { key: string; last?: true };
  /** What they are dared to, and whether they took it. */
  dare?: { which: string; taken?: true };
  /** What they are offered, for a lamp in every round. */
  bargain?: { what: string };
  /** The next shell that is fired counts twice. */
  echo?: true;
  say?: { key: string; parts?: Record<string, string | number> };
}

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

/**
 * A direct line between a phone and the page: the page's offer, and the phone's answer to it (`id`). It is WebRTC, and `sdp` has all addresses in it.
 * What is said on that line are the same messages as by the server.
 */
export interface Direct { type: 'direct'; id: number; sdp: string }
/** With a direct line a message may come by both ways: the number tells that it is the same one. */
export interface Numbered { n?: number }

/**
 * A direct line to a phone at another screen, whose browser has one end of it: that screen is on the phone's Wi-Fi. `phone`: a name made up for it by the page of the match; `id`: which try.
 * That page says what to `do`, `answer` with the phone's `sdp`; the screen says its offer as `sdp`, or the `state`;
 * and of one that is open, once it is known, whether it goes by the `relay`.
 */
export interface PhoneLine { type: 'phoneLine'; phone: string; id: number; do?: 'open' | 'answer' | 'close'; sdp?: string; state?: 'open' | 'closed'; relay?: boolean }
/**
 * From the public site to everyone in a room: a server that passes on what two of them say (TURN), for a line where there is no direct way. `ip`: its address,
 * the only one that a phone may be led to outside its own network. The password is good for a while, and a new one comes in time.
 */
export interface RelayPass { type: 'relay'; ip: string; port: number; user: string; pass: string }

/** How a line of WebRTC goes: from one end to the other, or by our relay between them. */
export type LineWay = 'direct' | 'relay';

/** What is said there, passed on by the screen as it is, both ways, and only over its own direct line to the page of the match. */
export interface PhoneSay { type: 'phoneSay'; phone: string; raw: string }

export type Way = -1 | 0 | 1;

// phone -> server
export type PhoneMsg =
  | { type: 'join'; v: number; room: string; name: string; clientId: string; device?: Device }
  | { type: 'ready' }
  | { type: 'swing'; t: number; power: number; side: SwingSide; shot: ShotType; /** racket-face angle, degrees, +right; absent = use timing */ aim?: number; /** elevation of the phone's top edge at contact, degrees, + = top pointing up, range [-90, 90]; absent = unknown */ tip?: number; /** where the racket (the phone's top edge) points at contact, degrees from the forward anchor, + = right, range [-180, 180]; absent = unknown */ point?: number; /** compass headings at contact, degrees in [-180, 180], + = to the right, only good for comparing swings: where the racket points, and where its tip travels; absent = unknown */ head?: number; way?: number; /** the drop-shot button was held */ drop?: true; /** calibration only */ dbg?: SwingDbg }
  | { type: 'swingFollow'; t: number; follow?: number; tipEnd?: number }
  | { type: 'serveReady'; t: number }
  | { type: 'pickTeam'; team: 0 | 1 }
  /** step aside and turn, + = right, until the next one; `t`: when, from app 1.7 on */
  | { type: 'aim'; move: Way; turn: Way; t?: number }
  /** while the throw button is held, how far the arm is: 0 ready, 1 fully back, then towards 2 swinging forward; absent = let go */
  | { type: 'arm'; swing?: number }
  /** the arm swung a ball: how fast at `t`, deg/s; how far the wrist turned meanwhile, degrees, + = to the left; the compass heading of the swing, only good for comparing throws */
  | { type: 'throw'; t: number; dps: number; twist: number; dir?: number }
  /** only when `state.debug`: the turning rates around the throw at `t`, x y z in deg/s for every `step` ms, from the turn (w x y z) `q` */
  | { type: 'throwTrace'; t: number; q: [number, number, number, number]; step: number; g: number[] }
  /** about 65 times a second while a finger holds the string: how far back it is, 0..1, and the phone's turn (w x y z) in a world whose z is up */
  | { type: 'draw'; t: number; pull: number; q: [number, number, number, number] }
  /** the finger left the string; `pull` 0: broken off, not to be a shot */
  | { type: 'loose'; t: number; pull: number }
  /** while the phone is a sword, about 100 times a second: its turn (w x y z) at `t`, in a world whose z is up, and `g`, six numbers for each reading, `step` ms apart, the last one at `t`: turning about its x y z, deg/s, and the push along them without gravity, cm/s2 */
  | { type: 'blade'; t: number; q: [number, number, number, number]; step: number; g: number[] }
  /** no need to see the computer's turn */
  | { type: 'skip' }
  /** at a table: something was chosen, such as 'item:3', 'at:2' or 'use' (TableInput in src/core/game.ts) */
  | { type: 'choose'; what: string }
  /**
   * A thumb on the pad (`state.pad`), from app 1.26 on. A stick: where it is, + = right and up, from -1 to 1, and 0, 0 when it is let go of. To turn: how far it has gone in all, in
   * widths of the pad, which goes on from one touch to the next.
   */
  | { type: 'pad'; t: number; x: number; y: number }
  /** ... and a finger moves what the phone should: from -1, back, to 1, forward */
  | { type: 'slide'; t: number; x: number }
  /** how the match felt, asked by `state.ask` */
  | { type: 'felt'; felt: Felt }
  | { type: 'pong'; id: number; h0: number; p: number }
  | Direct;

/** What a phone that is moved about says of itself. */
export type Blade = Pick<Extract<PhoneMsg, { type: 'blade' }>, 't' | 'q' | 'step' | 'g'>;

/** A button on the phone: `id` is said by `choose` when it is pressed, or, with `hold`, `id:down` and `id:up`. `main`: the one that matters most now. */
export interface PadButton { id: string; text: readonly [en: string, id: string]; hold?: true; main?: true }
/** What there is to touch in a sport of quick moves: a place for the thumb, to run or to turn with, and at most four buttons. */
export interface Pad { drag?: 'stick' | 'turn'; buttons?: readonly PadButton[] }

export interface PhoneItems { held: string[]; set?: true; mix?: string; full?: true; great?: true; sent?: string[]; from?: string }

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
      /** during calibration: the phone then attaches dbg and swingFollow; with `lane`: it sends throwTrace */
      debug: boolean;
      /** a sport of throwing: what this phone is for now */
      lane?: LaneTurn;
      /** a sport with a bow: what this phone is for now */
      bow?: BowTurn;
      /** a sport with a sword: what this phone is for now */
      sword?: SwordTurn;
      /** ... or another one that is played with such quick moves: how to hold it, in English and Indonesian, in place of the words about a sword (from app 1.25) */
      how?: readonly [en: string, id: string];
      /** ... and what there is to touch in it (from app 1.26) */
      pad?: Pad;
      /** a game at a table: what this phone shows now */
      table?: TableState;
      /** a match with items: what this player's side holds, the older one first, and whether their next hit uses it; `mix`: what those two are together, if that has a name. Pressed: `choose` with 'use'. `full`: so is their meter, and held straight up it says `choose` with 'power'; `great`: that was done. In a sport of turns `sent`: what a rival sent for this one, and `from`: who */
      items?: PhoneItems;
      /** show the drop-shot button */
      drop?: true;
      /** on the results: ask how hard the match felt */
      ask?: true;
    }
  /** `kind`: what was special about it, for the vibration; absent for an ordinary hit */
  | { type: 'hit'; quality: 'perfect' | 'good' | 'weak'; kind?: HitKind | BallKind | SwordKind | TableKind | ItemBuzz }
  /** `ok`, on a direct line only: the phone was heard there lately, so what it says there arrives. */
  | { type: 'ping'; id: number; h0: number; ok?: true }
  | Direct;

/** A player's learned aim directions, degrees from the phone's forward (see src/core/aim.ts). */
export interface AimAngles { left: number; middle: number; right: number }

/** The most one message to another screen may hold. */
export const MAX_SCREEN_MSG = 64 * 1024;

/**
 * From another screen to the host, a few times a second. `s`: the time there. `at`: the newest moment of the match it has, and
 * `late`: how late its people see the match, its own screen's delay included. Times in ms, `at` on the host's clock.
 */
/** `z`, on a direct line: this screen can take moments that were made small (core/online/squeeze.ts). */
export interface Got { type: 'got'; s: number; at: number | null; late: number; z?: true }

// another screen -> server; all it says after joining is `got`, and `direct` to answer the offer of a line, or, with id 0, to ask for one
/** `id`: its own, so that it keeps its room code when it comes back. `slow`: pretend that it is far away, for a trial. */
export interface ScreenJoin { type: 'screen'; v: number; room: string; id: string; slow?: true }

// server -> another screen; what the host sends it comes unwrapped (src/core/online/messages.ts)
export type ServerToScreen =
  /** `room`: the code for its own phones. Said again when the host's page has been reloaded: all begins anew. */
  | { type: 'screenJoined'; room: string; /** as in ServerToHost */ echoes?: true }
  | Echo
  | Awake
  /** `replaced`: the same page was opened once more, and that one goes on. */
  | { type: 'error'; reason: 'noRoom' | 'full' | 'outdated' | 'badMessage' | 'replaced' }
  /** Now and then from the public site: the line is still there. */
  | { type: 'beat' }
  | RelayPass
  | { type: 'ended' };

/**
 * Whether friends elsewhere can join, and the link to send them. `why` it is off, when that was not asked for: no `cloudflared` on this
 * computer; it could not make a link; the link never answered; it broke off; asked from another computer; or served by `npm run dev`.
 */
export type OnlineState =
  | { state: 'off'; why?: 'missing' | 'failed' | 'slow' | 'address' | 'ended' | 'elsewhere' | 'dev' }
  | { state: 'starting' }
  | { state: 'on'; url: string };

// host -> server
/** From the page of a match or another screen, and back at once as it is: so it knows how long its own way takes. `t`: the time there, ms. */
export interface Echo { type: 'echo'; t: number }
/** For nobody, and answered with the same: only so that the Wi-Fi of that computer does not doze off between two others (core/keepAwake.ts). */
export interface Awake { type: 'awake' }

export type HostMsg =
  /** Only to a server that said `echoes`. */
  | Echo
  | Awake
  /** `key`: a secret of this page; with it, a page that was reloaded gets its room back if other screens were there. */
  | { type: 'host'; key?: string; /** it was here before, and only wants its own room */ back?: true; /** the owner's secret, for a site that is not open to everyone */ pass?: string }
  /** Once a minute on the public site: a match is on, also when nobody has a phone. `on`: it is over. */
  | { type: 'playing'; on?: false }
  /** `msg`: see ToScreen in src/core/online/messages.ts */
  | { type: 'toScreen'; screen: string; msg: object }
  | { type: 'toPhone'; clientId: string | '*'; msg: HostToPhone & Numbered }
  /** Open the room to friends elsewhere, or close it again; answered by `online`. */
  | { type: 'online'; on: boolean }
  /** `phoneId`: the calibrated phone, so the run is stored with its player (absent for a keyboard player). */
  | { type: 'saveCalibration'; game: string; data: unknown; phoneId?: string }
  | { type: 'loadAim'; game: string; phoneId: string }
  /** null drops the player's aim for the game. */
  | { type: 'saveAim'; game: string; phoneId: string; profile: AimAngles | null }
  /** a match as it stands, with one finished point; safe to send again */
  | ({ type: 'saveMatch' } & SaveMatch);

// server -> host
export type ServerToHost =
  /** `key`: on the public site, for the links into this room; `here`: the phones that are there, when the page is back */
  | { type: 'roomCreated'; room: string; key?: string; here?: string[]; /** it knows `echo` and `awake` */ echoes?: true }
  | Echo
  | Awake
  | { type: 'beat' }
  /** A newer version of the public site is waiting for the matches that are on: no new one can begin. */
  | { type: 'updating' }
  | RelayPass
  /** `closed`: this page may not make a room; `gone`: its room has ended; `replaced`: another page with its secret goes on; `busy`: there are as many rooms as there may be; `idle`: nobody has played in its room for long; `updating`: a newer version is about to start */
  | { type: 'refused'; why: 'closed' | 'gone' | 'replaced' | 'busy' | 'idle' | 'updating' }
  /** `app`: the version of the phone's app, when it says so; `screen`: the other screen whose code it used; `ready`: it was so before the page was reloaded; `no`: on the public site, which phone of the room it is, from 1, and `line`: by which connection it is there, another each time it comes */
  | { type: 'phoneJoined'; clientId: string; name: string; no?: number; line?: number; app?: string; screen?: string; ready?: true }
  /** Another screen is there, with this code for its phones; or not any more. */
  | { type: 'screenJoined'; screen: string; room: string }
  | { type: 'screenLeft'; screen: string }
  | { type: 'fromScreen'; screen: string; msg: Got | Direct | PhoneLine }
  | ({ type: 'online' } & OnlineState)
  | { type: 'phoneLeft'; clientId: string }
  | { type: 'fromPhone'; clientId: string; msg: PhoneMsg & Numbered }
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
  /** Only to an app that knows it, from 1.24 on. */
  | RelayPass
  | { type: 'error'; reason: 'noRoom' | 'full' | 'hostLeft' | 'badMessage' | 'outdated'; v?: number }
  | HostToPhone;

const SIDES: readonly string[] = ['fore', 'back', 'auto'];
const SHOTS: readonly string[] = ['flat', 'topspin', 'lob', 'slice'];
const SCREENS: readonly string[] = ['lobby', 'match', 'paused', 'results'];
const QUALITIES: readonly string[] = ['perfect', 'good', 'weak'];
const KINDS: readonly string[] = ['smash', 'drop', 'save', 'offBalance', 'pins', 'strike', 'arrow', 'ten', 'cut', 'struck', 'block', 'blocked', 'splash', 'beat', 'click', 'bang', 'tick', 'item', 'full'];
const LANE_TURNS: readonly unknown[] = ['throw', 'skip', 'watch', 'steer'];
const BOW_TURNS: readonly unknown[] = ['shoot', 'skip', 'watch'];
const SWORD_TURNS: readonly unknown[] = ['fight', 'watch'];
const TABLE_DOES: readonly unknown[] = ['choose', 'move', 'watch', 'take', 'stall', 'ask', 'kind', 'thing', 'whom', 'dare', 'bargain', 'tale'];
/** As many shells as a gun holds. */
const MAX_SHELLS = 9;
/** Things on a phone at a table, and players there. */
const MAX_ITEMS = 20;
const MAX_SEATS = 4;
/** Before three others lie twelve each at most. */
const MAX_OTHERS = 36;
/** For sale at once, and charms of one's own. */
const MAX_GOODS = 8;
function isPad(v: unknown): v is Pad {
  if (v === null || typeof v !== 'object') return false;
  const { drag, buttons } = v as Pad;
  return (drag === undefined || drag === 'stick' || drag === 'turn')
    && (buttons === undefined || (Array.isArray(buttons) && buttons.length <= 4 && buttons.every((b) => b && str(b.id) && CHOICE.test(b.id) && Array.isArray(b.text) && b.text.length === 2 && b.text.every((s: unknown) => str(s)))));
}
const CHOICE = /^[a-z]{1,8}(:(\d{1,6}|down|up))?$/;
/** An arm is not faster than this, deg/s. */
const MAX_DPS = 3000;
/** Two seconds of a trace, every 10 ms. */
const MAX_TRACE = 600;
/** Readings in one message of a sword. */
const MAX_BLADE = 10;
/** The largest turn (deg/s) and push (cm/s2) that may be true, with room to spare. */
const MAX_READING = 100_000;

const DBG_NUMS = ['peak', 'tilt', 'faceElev', 'elev', 'zHeading', 'zHoriz', 'faceAt', 'travel', 'tipDir', 'fwd', 'rise'] as const;
const GAME_ID = /^[a-z0-9-]{1,32}$/;
const CLIENT_ID = /^[A-Za-z0-9-]{1,64}$/;
const ROOM = /^[A-Z]{4}$/;
const HOST_KEY = /^[A-Za-z0-9-]{16,64}$/;
const MAX_PASS = 64;
/** What a line with a dozen addresses needs, and less than a phone may send. */
export const MAX_SDP = 3500;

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
const way = (v: unknown): v is Way => v === -1 || v === 0 || v === 1;
const nums = (v: unknown): v is number[] => Array.isArray(v) && v.every(num);
const quat = (v: unknown): v is [number, number, number, number] => nums(v) && v.length === 4;
/** From 1: a message without it, or with nonsense, has none. */
const numbered = (o: Obj): Numbered => (Number.isSafeInteger(o.n) && (o.n as number) > 0 ? { n: o.n as number } : {});
const direct = (o: Obj): Direct | null => (Number.isSafeInteger(o.id) && str(o.sdp) && o.sdp.length > 0 && o.sdp.length <= MAX_SDP ? { type: 'direct', id: o.id as number, sdp: o.sdp } : null);
const part = (v: unknown): v is number => num(v) && v >= 0 && v <= 1;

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

const obj = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v);
/** At most `most` of them, each of them right. */
const list = (v: unknown, most: number, right: (x: unknown) => boolean): boolean => Array.isArray(v) && v.length <= most && v.every(right);
const parts = (v: unknown): boolean => v === undefined || (obj(v) && Object.values(v).every((x) => str(x) || num(x)));

/** All of it or nothing: a phone cannot show half a table. */
function isTable(v: unknown): v is TableState {
  if (!obj(v) || !TABLE_DOES.includes(v.do)) return false;
  const { lamps, items, aims, who, out, move, others, left, known, full, clock, stall, ask, about, lies, blind, told, pot, dare, bargain, tale, echo, say } = v;
  return list(lamps, MAX_SEATS, (x) => nums(x) && x.length === 2)
    && list(items, MAX_ITEMS, (x) => obj(x) && num(x.id) && str(x.kind) && (x.no === undefined || str(x.no)))
    && list(aims, MAX_SEATS, num)
    && (move === undefined || (obj(move) && str(move.job) && part(move.k) && typeof move.touch === 'boolean' && typeof move.back === 'boolean'))
    && (who === undefined || list(who, MAX_SEATS, num))
    && (out === undefined || out === true)
    && (others === undefined || list(others, MAX_OTHERS, (x) => obj(x) && num(x.id) && str(x.kind) && (x.of === undefined || num(x.of))))
    && (left === undefined || num(left))
    && (known === undefined || list(known, MAX_SHELLS, (x) => obj(x) && num(x.place) && str(x.kind)))
    && (full === undefined || (nums(full) && full.length === 2))
    && (clock === undefined || num(clock))
    && (stall === undefined || (obj(stall) && num(stall.points) && num(stall.fresh) && (stall.left === undefined || num(stall.left)) && (stall.ready === undefined || stall.ready === true)
      && list(stall.goods, MAX_GOODS, (x) => obj(x) && num(x.id) && str(x.kind) && str(x.what) && num(x.price) && typeof x.sold === 'boolean' && (x.no === undefined || str(x.no)))
      && list(stall.own, MAX_GOODS, (x) => obj(x) && str(x.what) && num(x.sell) && (x.kept === undefined || x.kept === true))))
    && (about === undefined || str(about))
    && (lies === undefined || (obj(lies) && (lies.trap === undefined || str(lies.trap)) && (lies.doll === undefined || lies.doll === true)))
    && (blind === undefined || blind === true)
    && (pot === undefined || num(pot))
    && (told === undefined || (nums(told) && told.length === 2))
    && (dare === undefined || (obj(dare) && str(dare.which) && (dare.taken === undefined || dare.taken === true)))
    && (bargain === undefined || (obj(bargain) && str(bargain.what)))
    && (echo === undefined || echo === true)
    && (ask === undefined || (obj(ask) && num(ask.night) && num(ask.points) && (ask.next === undefined || str(ask.next))))
    && (tale === undefined || (obj(tale) && str(tale.key) && (tale.last === undefined || tale.last === true)))
    && (say === undefined || (obj(say) && str(say.key) && parts(say.parts)));
}

const isItems = (v: unknown): v is PhoneItems =>
  obj(v) && Array.isArray(v.held) && v.held.length <= 2 && v.held.every(str) && (v.set === undefined || v.set === true) && (v.mix === undefined || str(v.mix))
  && (v.full === undefined || v.full === true) && (v.great === undefined || v.great === true)
  && (v.sent === undefined || list(v.sent, 4, str)) && (v.from === undefined || str(v.from));

function hostToPhone(v: unknown): (HostToPhone & Numbered) | null {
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
        ...(LANE_TURNS.includes(m.lane) ? { lane: m.lane as LaneTurn } : {}),
        ...(BOW_TURNS.includes(m.bow) ? { bow: m.bow as BowTurn } : {}),
        ...(SWORD_TURNS.includes(m.sword) ? { sword: m.sword as SwordTurn } : {}),
        ...(Array.isArray(m.how) && m.how.length === 2 && m.how.every((s) => str(s)) ? { how: [m.how[0], m.how[1]] as const } : {}),
        ...(isPad(m.pad) ? { pad: m.pad } : {}),
        ...(isTable(m.table) ? { table: m.table } : {}),
        ...(isItems(m.items) ? { items: m.items } : {}),
        ...(m.drop === true ? { drop: true } : {}),
        ...(m.ask === true ? { ask: true } : {}),
      };
    case 'hit':
      return str(m.quality) && QUALITIES.includes(m.quality)
        ? {
          type: 'hit', quality: m.quality as 'perfect' | 'good' | 'weak',
          // Lenient: an unknown kind is dropped, the hit still buzzes.
          ...(str(m.kind) && KINDS.includes(m.kind) ? { kind: m.kind as HitKind | BallKind | SwordKind | TableKind | ItemBuzz } : {}),
          ...numbered(m),
        }
        : null;
    case 'ping':
      return num(m.id) && num(m.h0) ? { type: 'ping', id: m.id, h0: m.h0 } : null;
    case 'direct':
      return direct(m);
    default:
      return null;
  }
}

export function parseScreenJoin(raw: string): ScreenJoin | null {
  const m = parseObj(raw);
  if (m?.type !== 'screen' || !num(m.v) || !str(m.room) || !str(m.id)) return null;
  const room = m.room.trim().toUpperCase();
  if (!ROOM.test(room) || !CLIENT_ID.test(m.id)) return null;
  return { type: 'screen', v: m.v, room, id: m.id, ...(m.slow === true ? { slow: true } : {}) };
}

/** What another screen may say by the server. */
export function parseScreenMsg(raw: string): Got | Direct | PhoneLine | Echo | Awake | null {
  const m = parseObj(raw);
  if (m?.type === 'echo' || m?.type === 'awake') return alone(m);
  return m?.type === 'direct' ? direct(m) : m?.type === 'phoneLine' ? phoneLine(m) : parseGot(raw);
}

const PHONE = /^[a-z0-9]{1,16}$/;
function phoneLine(m: Obj): PhoneLine | null {
  const { phone, id, sdp, state } = m;
  if (!str(phone) || !PHONE.test(phone) || !Number.isSafeInteger(id)) return null;
  const line = { type: 'phoneLine', phone, id: id as number } as const;
  if (str(sdp)) return sdp.length > 0 && sdp.length <= MAX_SDP ? { ...line, sdp } : null;
  return state === 'open' || state === 'closed' ? { ...line, state, ...(state === 'open' && typeof m.relay === 'boolean' ? { relay: m.relay } : {}) } : null;
}

/** What a phone at another screen has said, on that screen's direct line. */
export function parsePhoneSay(raw: string): PhoneSay | null {
  const m = parseObj(raw);
  return m?.type === 'phoneSay' && str(m.phone) && PHONE.test(m.phone) && str(m.raw) ? { type: 'phoneSay', phone: m.phone, raw: m.raw } : null;
}

export function parseGot(raw: string): Got | null {
  const m = parseObj(raw);
  if (m?.type !== 'got' || !num(m.s) || !(m.at === null || num(m.at)) || !num(m.late)) return null;
  return { type: 'got', s: m.s, at: m.at, late: m.late, ...(m.z === true ? { z: true } : {}) };
}

export function parsePhoneMsg(raw: string): (PhoneMsg & Numbered) | null {
  const o = parseObj(raw);
  const m = o && phoneMsg(o);
  return m && { ...m, ...numbered(o) };
}

function phoneMsg(m: Obj): PhoneMsg | null {
  switch (m.type) {
    case 'join': {
      if (!num(m.v) || !str(m.room) || !str(m.name) || !str(m.clientId)) return null;
      const room = m.room.trim().toUpperCase();
      if (!ROOM.test(room) || !CLIENT_ID.test(m.clientId)) return null;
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
        // Lenient: same for the two headings.
        ...(num(m.head) && m.head >= -180 && m.head <= 180 ? { head: m.head } : {}),
        ...(num(m.way) && m.way >= -180 && m.way <= 180 ? { way: m.way } : {}),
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
    case 'aim':
      return way(m.move) && way(m.turn) ? { type: 'aim', move: m.move, turn: m.turn, ...(num(m.t) ? { t: m.t } : {}) } : null;
    case 'arm':
      return { type: 'arm', ...(num(m.swing) ? { swing: Math.min(2, Math.max(0, m.swing)) } : {}) };
    case 'throw':
      if (!num(m.t) || !num(m.dps) || m.dps < 0 || m.dps > MAX_DPS || !num(m.twist)) return null;
      // Lenient: without its heading a throw goes where it was aimed.
      return { type: 'throw', t: m.t, dps: m.dps, twist: m.twist, ...(angle(m.dir) ? { dir: m.dir } : {}) };
    case 'throwTrace':
      if (!num(m.t) || !num(m.step) || !quat(m.q) || !nums(m.g) || m.g.length % 3 !== 0 || m.g.length > MAX_TRACE) return null;
      return { type: 'throwTrace', t: m.t, q: m.q, step: m.step, g: m.g };
    case 'draw':
      return num(m.t) && part(m.pull) && quat(m.q) ? { type: 'draw', t: m.t, pull: m.pull, q: m.q } : null;
    case 'loose':
      return num(m.t) && part(m.pull) ? { type: 'loose', t: m.t, pull: m.pull } : null;
    case 'blade':
      if (!num(m.t) || !quat(m.q) || Math.abs(Math.hypot(...m.q) - 1) > 0.1 || !num(m.step) || m.step < 1 || m.step > 50 || !nums(m.g)) return null;
      if (m.g.length === 0 || m.g.length % 6 !== 0 || m.g.length > 6 * MAX_BLADE || m.g.some((v) => Math.abs(v) > MAX_READING)) return null;
      return { type: 'blade', t: m.t, q: m.q, step: m.step, g: m.g };
    case 'skip':
      return { type: 'skip' };
    case 'choose':
      return str(m.what) && CHOICE.test(m.what) ? { type: 'choose', what: m.what } : null;
    case 'pad':
      return num(m.t) && num(m.x) && num(m.y) && Math.abs(m.x) < 1e6 && Math.abs(m.y) < 1e6 ? { type: 'pad', t: m.t, x: m.x, y: m.y } : null;
    case 'slide':
      return num(m.t) && num(m.x) && Math.abs(m.x) <= 1 ? { type: 'slide', t: m.t, x: m.x } : null;
    case 'felt':
      return (FELT as readonly unknown[]).includes(m.felt) ? { type: 'felt', felt: m.felt as Felt } : null;
    case 'pong':
      return num(m.id) && num(m.h0) && num(m.p) ? { type: 'pong', id: m.id, h0: m.h0, p: m.p } : null;
    case 'direct':
      return direct(m);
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

/** What a page says to the server alone. */
const alone = (m: Obj): Echo | Awake | null => (m.type === 'awake' ? { type: 'awake' } : m.type === 'echo' && num(m.t) ? { type: 'echo', t: m.t } : null);

export function parseHostMsg(raw: string): HostMsg | null {
  const m = parseObj(raw);
  if (!m) return null;
  if (m.type === 'echo' || m.type === 'awake') return alone(m);
  if (m.type === 'host') {
    return { type: 'host', ...(str(m.key) && HOST_KEY.test(m.key) ? { key: m.key } : {}), ...(m.back === true ? { back: true } : {}), ...(str(m.pass) && m.pass.length <= MAX_PASS ? { pass: m.pass } : {}) };
  }
  if (m.type === 'playing') return { type: 'playing', ...(m.on === false ? { on: false as const } : {}) };
  if (m.type === 'online') return typeof m.on === 'boolean' ? { type: 'online', on: m.on } : null;
  if (m.type === 'toScreen') {
    if (!str(m.screen) || !CLIENT_ID.test(m.screen) || raw.length > MAX_SCREEN_MSG) return null;
    return m.msg !== null && typeof m.msg === 'object' && !Array.isArray(m.msg) ? { type: 'toScreen', screen: m.screen, msg: m.msg } : null;
  }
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
