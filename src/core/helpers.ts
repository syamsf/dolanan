import type { HostToPhone, LineWay, ServerToHost } from '../shared/protocol.ts';
import { aimText } from './aim.ts';
import type { CalibrationRun } from './calibration.ts';
import { FULL_VIEW, sideOf, type View } from './follow.ts';
import { TEAM_NAME, type Game, type GameConfig, type GameRules } from './game.ts';
import type { PhoneWhy } from './phoneLines.ts';
import type { Lang, Say, Tongue, Words } from './lang.ts';
import type { Lobby, LobbyPlayer, Mode, Special } from './lobby.ts';
import { itemKeysOf } from './keyboard.ts';
import { KEYBOARD_PREFIX } from './net.ts';
import type { Hands } from './tips.ts';
import type { CalibrationModel } from './ui.ts';
import { say } from './words.ts';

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

/** The same for a friend who comes over the internet: by the address of the page they have open, with the key that was in their link. */
export const onlineJoinUrl = (origin: string, key: string, room: string): string => `${origin}/join?room=${room}&key=${encodeURIComponent(key)}`;

/** What another screen opens to show the match in `room`, from the phones' `joinUrl`. */
export const screenUrl = (join: string): string => join.replace('/join?', '/?');

export type LatencyColor = 'green' | 'yellow' | 'red' | 'none';

/** Latency dot for a phone's round-trip time in ms (null: no sample yet). */
export function latencyColor(rttMs: number | null): LatencyColor {
  if (rttMs === null) return 'none';
  return rttMs < 60 ? 'green' : rttMs < 150 ? 'yellow' : 'red';
}

/** A number with the line that it comes by, when that is not the game's server. */
export const withWay = (text: string, way: LineWay | undefined, t: Tongue): string => (way === undefined ? text : `${text} ${t.say(way)}`);

/** Whether the sport's other way to play it can be chosen now, and whether it is. */
export function specialNow({ mode, special }: Pick<Lobby, 'mode' | 'special'>, way: Game['special']): { offered: boolean; on: boolean; chosen: Special } {
  const ways = waysOf(mode, way);
  const chosen = ways.some(([w]) => w === special) ? special : false;
  return { offered: ways.length > 0, on: chosen !== false, chosen };
}
/** What there is to choose, and what each is called. */
export function waysOf(mode: Mode, way: Game['special']): [Special, string][] {
  if (!way) return [];
  if (mode === 'friends' && way.friends) return [[false, way.off], ['friends', way.friends]];
  return way.solo && mode !== 'solo' ? [] : [[false, way.off], ...(way.on ? [[true, way.on] as [Special, string]] : []), ...(way.foes ?? []).map((f): [Special, string] => [`foe-${f.id}`, f.name]), ...(way.more ? [['more', way.more] as [Special, string]] : []), ...(way.plus ? [['items', way.plus] as [Special, string]] : [])];
}
/** Which opponent was chosen, if one was. */
const foeOf = (s: Special): string | null => (typeof s === 'string' && s.startsWith('foe-') ? s.slice(4) : null);
/** What to know of what was chosen: of an opponent, or of the run. */
export function lineOf(chosen: Special, way: Game['special'], lang: Lang): string | null {
  const line = chosen === 'more' ? way?.runLine : way?.foes?.find((f) => f.id === foeOf(chosen))?.line;
  return line?.[lang === 'id' ? 1 : 0] ?? null;
}
/** Whether what was chosen is played with items. */
export const withItems = (chosen: Special, way: Game['special']): boolean => chosen === 'items' || (chosen === true && way?.items === true);

/** Whether the computer has the places where nobody is; `special`: it is played the other way. */
export const isFull = (fills: Game['full'], special: boolean): boolean => fills === true || (fills === 'usual' && !special);

/** `way`: Game.special. */
export function gameConfigFrom(lobby: Lobby, seed: number, screenDelayMs: number, way?: Game['special'], fills?: Game['full']): GameConfig {
  const { on } = specialNow(lobby, way);
  const full = isFull(fills, on);
  const controllers: Record<number, 'human' | 'ai'> = {};
  const pair = lobby.mode === 'solo2';
  const friends = lobby.mode === 'friends';
  for (const s of full ? [0, 1, 2, 3] : lobby.activeSlots()) controllers[s] = lobby.slotController(pair && s === 1 ? 0 : s);
  return {
    mode: lobby.mode === 'doubles' || pair || friends || full ? 'doubles' : 'singles',
    ...(pair ? { pair } : {}),
    ...(friends && !full ? { slots: lobby.activeSlots() } : {}),
    length: on ? way?.length ?? lobby.length : lobby.length,
    ...(!on ? {} : lobby.special === 'more' ? { challenge: true } : lobby.special === 'items' ? { items: true } : foeOf(lobby.special) ? { foe: foeOf(lobby.special)! } : { special: true }),
    controllers,
    difficulty: lobby.difficulty,
    seed,
    screenDelay: screenDelayMs / 1000,
  };
}

/** One picture from behind each side that people at this screen play on, and in a sport that is seen `whole` one for all, or from the place of the only one there; `controllers` as the match starts with, `here`: who sits here, `whole`: Game.whole. */
export function viewsFor(mode: Mode, controllers: GameConfig['controllers'], here: (slot: number) => boolean = () => true, whole = false): readonly View[] {
  if (mode === 'friends') {
    const own = whole ? Object.entries(controllers).filter(([slot, c]) => c === 'human' && here(Number(slot))).map(([slot]) => Number(slot)) : [];
    return own.length === 1 ? [{ side: sideOf(own[0]!), camera: 'solo', slot: own[0]! }] : FULL_VIEW;
  }
  const sides = ([0, 1] as const).filter((side) => Object.entries(controllers).some(([slot, c]) => c === 'human' && sideOf(Number(slot)) === side && here(Number(slot))));
  if (sides.length === 2) return whole ? FULL_VIEW : sides.map((side) => ({ side, camera: 'half' }));
  if (sides.length === 0) return FULL_VIEW;
  return [{ side: sides[0]!, camera: mode === 'solo' || mode === 'versus' ? 'solo' : 'broadcast' }];
}

/** Which players at the keyboard play: 0 is "Keys: Space", 2 "Keys: Enter". One may be there and only watch. */
export const keyboardsOf = (lobby: Lobby): number[] => lobby.players().filter((p) => p.slot >= 0 && p.clientId.startsWith(KEYBOARD_PREFIX)).map((p) => Number(p.clientId.slice(KEYBOARD_PREFIX.length)));

/** Who plays, for a game at a table: it says their names, and knows who has no phone to look at. */
export function peopleOf(lobby: Lobby): Required<Pick<GameConfig, 'names' | 'keys'>> {
  const all = lobby.players().filter((p) => p.slot >= 0);
  return { names: Object.fromEntries(all.map((p) => [p.slot, p.name])), keys: all.filter((p) => p.clientId.startsWith(KEYBOARD_PREFIX)).map((p) => p.slot).sort() };
}

/** Whether one of `humans` plays against `slot`, in a sport of two teams. */
export const personAcross = (slot: number, humans: readonly number[]): boolean => humans.some((s) => sideOf(s) !== sideOf(slot));

/** The two names on the scoreboard: the player and AI in both solo modes, both players in versus, the teams in doubles. */
export function teamNames(lobby: Lobby): [string, string] {
  if (lobby.mode === 'doubles') return [TEAM_NAME[0], TEAM_NAME[1]];
  const nameOf = (slot: number): string => lobby.players().find((p) => p.slot === slot)?.name ?? 'AI';
  return [nameOf(0), nameOf(2)];
}

export interface SlotCard {
  slot: number;
  team: 0 | 1;
  /** Their name, or what the place is. */
  label: string | Say;
  kind: 'human' | 'ai' | 'empty' | 'off';
  connected: boolean;
  ready: boolean;
  latency: LatencyColor;
  /** They are not in front of this screen. */
  elsewhere?: Say;
  /** Why their phone is slow. */
  why?: PhoneWhy;
}

/** Who plays, but cannot see the match at the screen where they sat, or has no phone there: wherever they scan a code now, they have their seat back. */
export const seatsWaiting = (players: readonly LobbyPlayer[], inMatch: (slot: number) => boolean): string[] =>
  players.filter((p) => p.slot >= 0 && inMatch(p.slot) && p.screen !== undefined && (p.dark === true || !p.connected)).map((p) => p.name);

const whyPart = (why: PhoneWhy | null | undefined): { why?: PhoneWhy } => (why ? { why } : {});

/** The four lobby slot cards: the player's name, AI, Empty, or off (not used in this mode). */
export function slotCards(lobby: Lobby, rttOf: (clientId: string) => number | null, whyOf?: (clientId: string) => PhoneWhy | null, full = false): SlotCard[] {
  const active = lobby.activeSlots();
  return [0, 1, 2, 3].map((slot) => {
    const team = slot < 2 ? 0 : 1;
    const p = lobby.players().find((q) => q.slot === (lobby.mode === 'solo2' && slot === 1 ? 0 : slot)); // one phone plays both
    if (p) return { slot, team, label: p.name, kind: 'human', connected: p.connected, ready: p.ready, latency: latencyColor(rttOf(p.clientId)), ...(p.screen !== undefined ? { elsewhere: say(p.dark ? 'screenGone' : 'atOther') } : whyPart(whyOf?.(p.clientId))) };
    const on = full || lobby.mode === 'friends' || active.includes(slot);
    const ai = on && ((full && lobby.mode === 'solo') || lobby.mode === 'doubles' || (lobby.mode === 'solo' && slot === 2) || (lobby.mode === 'solo2' && slot >= 2));
    const kind = !on ? 'off' : ai ? 'ai' : 'empty';
    return { slot, team, label: kind === 'off' ? '\u2014' : ai ? 'AI' : say('empty'), kind, connected: true, ready: true, latency: 'none' };
  });
}

/** The `state` a phone gets on the lobby screen (slot null: benched). `each`: the sport has no teams. */
export function lobbyState(slot: number | null, each = false): Extract<HostToPhone, { type: 'state' }> {
  return {
    type: 'state', screen: 'lobby', slot, team: slot === null || each ? null : slot < 2 ? 0 : 1,
    score: '', prompt: null, banner: slot === null ? 'On the bench' : null,
    debug: false,
  };
}

/** What a phone shows while the screen delay is measured. Its swings only count as in a match. */
export function measuringState(slot: number | null): Extract<HostToPhone, { type: 'state' }> {
  return {
    type: 'state', screen: 'match', slot, team: slot === null ? null : slot < 2 ? 0 : 1,
    score: '', prompt: null, banner: 'Swing in time with the ring', debug: false,
  };
}

/** The first app with what a sport needs on the phone: the buttons and the throw, the bow, the sword, the things on a table, the stall of a run, the other one's name at a table, more than one other there, a stall for all of them, the button for items, and what the phone says in the games of quick moves. */
const NEEDS_APP = { throws: [1, 4], bow: [1, 6], sword: [1, 8], table: [1, 11], run: [1, 16], pair: [1, 17], several: [1, 18], market: [1, 19], items: [1, 21], turnItems: [1, 23], moves: [1, 26] } as const;

function hasApp(p: LobbyPlayer, least: readonly [number, number]): boolean {
  if (p.clientId.startsWith(KEYBOARD_PREFIX)) return true;
  const [major = 0, minor = 0] = (p.app ?? '').split('.').map((n) => Number.parseInt(n, 10) || 0);
  return major > least[0] || (major === least[0] && minor >= least[1]);
}

/** Whether this player can say when their items are used. */
export const hasItemButton = (p: LobbyPlayer): boolean => hasApp(p, NEEDS_APP.items);

/** How those of `team` at one screen use their items, at the host's if it has no name. A side holds them together, and one of them with a button decides for all. */
export function handsOf(lobby: Lobby, team: 0 | 1, screen?: string): Hands {
  const side = lobby.players().filter((p) => p.slot >= 0 && sideOf(p.slot) === team);
  const here = side.filter((p) => p.screen === screen);
  const isKey = (p: LobbyPlayer): boolean => p.clientId.startsWith(KEYBOARD_PREFIX);
  if (here.some((p) => !isKey(p) && hasItemButton(p))) return { by: 'phone' };
  const key = here.find(isKey);
  if (key) return { by: 'keys', ...itemKeysOf(Number(key.clientId.slice(KEYBOARD_PREFIX.length))) };
  return { by: side.some(hasItemButton) ? 'partner' : 'itself' };
}

/** The same of the player in `slot`, where everyone holds their own. */
export function handsAt(lobby: Lobby, slot: number): Hands {
  const p = lobby.players().find((q) => q.slot === slot);
  return p?.clientId.startsWith(KEYBOARD_PREFIX) ? { by: 'keys', ...itemKeysOf(Number(p.clientId.slice(KEYBOARD_PREFIX.length))) } : { by: 'phone' };
}

/** Whether the match may begin. */
export function mayStart(lobby: Lobby, game: Partial<Pick<GameRules, 'name' | 'each' | 'two' | 'throws' | 'bow' | 'sword' | 'moves' | 'table' | 'special'>>): { ok: boolean; reason?: Say } {
  const may = lobby.canStart();
  const several = lobby.players().filter((p) => p.connected).length > 1;
  const other = game.each ? 'friends' : game.two ? 'versus' : null;
  if (!may.ok) return other && several && lobby.mode === 'solo' ? { ok: false, reason: say('soloPick', { mode: other }) } : may;
  const run = lobby.special === 'more' && specialNow(lobby, game.special).on;
  const sport = game.table ? NEEDS_APP[run ? 'run' : lobby.mode !== 'friends' ? 'table' : specialNow(lobby, game.special).on ? 'market' : lobby.activeSlots().length > 2 ? 'several' : 'pair'] : game.moves ? NEEDS_APP.moves : game.sword ? NEEDS_APP.sword : game.bow ? NEEDS_APP.bow : game.throws ? NEEDS_APP.throws : null;
  const least = withItems(specialNow(lobby, game.special).chosen, game.special) && game.each ? NEEDS_APP.turnItems : sport;
  const old = least && lobby.players().find((p) => p.slot >= 0 && !hasApp(p, least));
  return old ? { ok: false, reason: say('oldApp', { name: old.name, app: least.join('.') }) } : may;
}

/** Whom a calibration would be with: the first in front of this screen, by seat and then as they came, and a player at the keyboard only when nobody has a phone. Nobody moves for it. */
export function mayCalibrate(lobby: Lobby): { ok: true; who: LobbyPlayer } | { ok: false; reason: Say } {
  const there = lobby.players().filter((p) => p.connected);
  if (there.length === 0) return { ok: false, reason: say('noOne') };
  const place = (p: LobbyPlayer): number => (p.clientId.startsWith(KEYBOARD_PREFIX) ? 100 : 0) + (p.slot < 0 ? 10 : p.slot);
  const who = there.filter((p) => p.screen === undefined).sort((a, b) => place(a) - place(b))[0];
  if (!who) return { ok: false, reason: say('calibrateHere') };
  return who.ready ? { ok: true, who } : { ok: false, reason: say('notReady', { name: who.name }) };
}

/** The lobby mode after switching games. Teams become friends when `each` plays for themselves, and the other way round; one against one is left when only `two` can play. Solo 2v2 falls back to Solo in a game without it. */
export function modeForGame(mode: Mode, hasPair: boolean, each = false, two = false): Mode {
  if (each) return mode === 'versus' || mode === 'doubles' || mode === 'friends' ? 'friends' : 'solo';
  if (two) return mode === 'versus' || mode === 'doubles' || mode === 'friends' ? 'versus' : 'solo';
  if (mode === 'friends') return 'doubles';
  return mode === 'solo2' && !hasPair ? 'solo' : mode;
}

/** How many can play it at once. */
export const seatsOf = (g: Pick<Game, 'two'>): 2 | 4 => (g.two ? 2 : 4);

/** What the lobby says about a sport, by language. */
export type Sport = Pick<Game, 'id' | 'name' | 'line' | 'keys' | 'guide' | 'howTo' | 'special' | 'indonesian'>;

/** ... in this one. What it has no Indonesian for stays English. */
export function sayOf(g: Sport, lang: Lang): { name: string; line: string; keys?: string; guide: readonly string[]; special?: NonNullable<Game['special']> } {
  const { name, line, keys, guide } = { ...g, guide: g.guide?.map((s) => s.text) ?? [], ...(lang === 'id' ? g.indonesian : {}) };
  const special = g.special && { ...g.special, ...(lang === 'id' ? g.indonesian.special : {}) };
  return { name, line, guide, ...(keys === undefined ? {} : { keys }), ...(special ? { special } : {}) };
}

/** The names of these sports as words, by the English one, for sentences with a `game` in them. */
export const namesOf = (games: readonly Pick<Sport, 'name' | 'indonesian'>[]): Words => Object.fromEntries(games.map((g) => [g.name, [g.name, g.indonesian.name] as const]));

/** What the calibration panel shows for `run` (`total`: the game's step count; `saved`: the save result text). */
export function calibrationModel(run: CalibrationRun, total: number, game: string, saved: string | null): CalibrationModel {
  const step = run.step;
  const last = run.last;
  return {
    game,
    stepNo: Math.min(run.stepIndex + 1, total),
    total,
    text: step?.text ?? 'Saving\u2026',
    done: step ? run.doneInStep : 0,
    count: step?.count ?? 0,
    last: last && {
      power: last.power, side: last.side,
      ...(last.tip !== undefined ? { tip: last.tip } : {}),
      ...(last.aim !== undefined ? { aim: last.aim } : {}),
      label: last.read, ok: last.ok,
    },
    paused: run.paused,
    ready: run.ready(),
    aim: run.phase === 'done' ? aimText(run.aim(), run.triedAim) : null,
    summary: run.phase === 'done' ? run.summary().map(({ text, ok, total: n, graded, skipped }) => ({ text, ok, total: n, graded, skipped })) : null,
    saved,
    demo: step?.demo ?? null,
  };
}

const signedDeg = (v: number): string => {
  const r = Math.round(v);
  return `${r >= 0 ? '+' : '-'}${Math.abs(r)}\u00b0`;
};

/** The panel's "last swing" and "game read" lines. */
export function swingReadout(last: NonNullable<CalibrationModel['last']>): { swing: string; read: string } {
  const parts: string[] = [];
  if (last.tip !== undefined) parts.push(`tip ${signedDeg(last.tip)}`);
  parts.push(`power ${last.power.toFixed(2)}`, last.side);
  if (last.aim !== undefined) parts.push(`aim ${signedDeg(last.aim)}`);
  const read = last.ok === null ? 'recorded' : `${last.label} ${last.ok ? '\u2713' : '\u2717'}`;
  return { swing: parts.join('  '), read };
}

/** A summary row's count: "N recorded" when none of its swings had anything to check, else "ok ✓ / total". */
export function summaryRowText(r: { ok: number; total: number; graded: number; skipped: boolean }): string {
  const count = r.total > 0 && r.graded === 0 ? `${r.total} recorded` : `${r.ok} \u2713 / ${r.total}`;
  return r.skipped ? `${count} \u00b7 skipped` : count;
}

const SAVE_ERROR_TEXT = {
  tooBig: 'Not saved: the file is over 256 KB',
  unavailable: 'Not saved: saving needs the dev server (npm run dev)',
  writeFailed: 'Not saved: the file could not be written',
  tooSoon: 'Not saved: another save was made less than 5 s ago',
  full: 'Not saved: the calibration folder is full (200 files)',
} as const satisfies Record<Extract<ServerToHost, { type: 'calibrationError' }>['reason'], string>;

/** The relay's answer to saveCalibration, as the summary shows it. */
export function calibrationSavedText(m: Extract<ServerToHost, { type: 'calibrationSaved' | 'calibrationError' }>): string {
  if (m.type === 'calibrationError') return m.stored ? `${SAVE_ERROR_TEXT[m.reason]}; kept in the database` : SAVE_ERROR_TEXT[m.reason];
  if (m.stored === undefined) return `Saved to ${m.path}`;
  return m.stored ? `Saved to ${m.path} and the database` : `Saved to ${m.path} (database unavailable)`;
}

/** The relay's answer to saveAim, as the summary shows it: nothing when it was kept. */
export function aimSavedText(ok: boolean): string | null {
  return ok ? null : 'Aim not saved: database unavailable';
}

/** Whether something at `p` that reaches `near` around it is behind a box on the page, all in px. A box that isn't shown has no size. */
export function isBehind(p: { x: number; y: number }, box: { left: number; right: number; top: number; bottom: number }, near: number): boolean {
  if (box.right <= box.left) return false;
  return p.x > box.left - near && p.x < box.right + near && p.y > box.top - near && p.y < box.bottom + near;
}
