import { PROTOCOL_VERSION, parseHostMsg, parseJson, parsePhoneMsg, parseScreenJoin, parseScreenMsg } from '../src/shared/protocol.ts';
import { appAtLeast } from '../src/shared/appVersion.ts';
import { recordNo, type SaveMatch } from '../src/shared/matchData.ts';
import type { AimAngles, Device, HostToPhone, OnlineState, RelayPass, ScreenJoin, ServerToHost, ServerToPhone, ServerToScreen } from '../src/shared/protocol.ts';
import type { SeenPhone, Store } from './db.ts';
import { slowLine } from './slowLine.ts';

export const MAX_PHONE_MSG = 4096;
export const MAX_CALIBRATION_BYTES = 256 * 1024;
/** A host connection may save at most once in this long. A real run saves once. */
export const SAVE_INTERVAL_MS = 5000;
/** Other screens in one room. */
export const MAX_SCREENS = 3;
/** With other screens there, a room waits this long for its host's page to come back; one with a key of its own always does. */
export const HOST_BACK_MS = 60_000;

/** Thrown by a save function when the calibration folder holds as many files as it may. */
export class CalibrationFullError extends Error {
  constructor() {
    super('calibration folder is full');
    this.name = 'CalibrationFullError';
  }
}

export interface Conn {
  id: string;
  send(data: string): void;
  close(): void;
  /** Came from the internet: it may only be a screen or a phone, in the room with this code or, on the public site, with this key. */
  guest?: string;
  /** Came from the computer that this runs on. */
  own?: boolean;
  /** On the public site: the internet address it came from, for counting only. */
  from?: string;
}

/** What there is on the public site now. */
export interface SiteCounts { rooms: number; matches: number; phones: number; screens: number; /** it waits for an update, and takes no new rooms */ draining?: true }
/** A page says once a minute that a match is on. */
const PLAYING_MS = 90_000;

/** Opens a room to the internet and says how that goes, until it is stopped. After telling `off` it is stopped too. */
export type GoOnline = (room: string, tell: (s: OnlineState) => void) => { stop(): void };

/** The public site: every room has a key of its own, which the links into it carry. */
export interface Links {
  makeKey(): string;
  /** Whether whoever says this may make a room. */
  mayHost(pass: string | undefined): boolean;
  /** So many rooms at once, and made from one address. */
  rooms: number;
  roomsEach: number;
  /** A room ends after so long with nobody there but its page, and no match on. */
  idleMs: number;
  /** Whether a room made from there may store this much more; `begins`: a match of which nothing is stored yet. */
  mayKeep?(from: string | undefined, begins: boolean, bytes: number): boolean;
  /** What the members of a room need for the relay (relayPass.ts); absent without one. */
  pass?(room: string): RelayPass;
  /** A room was made; there was no place for one. For counting. */
  made?(): void;
  busy?(): void;
}

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function makeRoomCode(rand: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < 4; i++) s += LETTERS[Math.floor(rand() * LETTERS.length)];
  return s;
}

interface Phone { conn: Conn; name: string; line?: number; app?: string; screen?: string; ready?: true }

/** Another screen; it keeps its code while it is away. */
interface Screen { id: string; code: string; conn: Conn | null; slow: boolean; guest: boolean }

interface Room {
  code: string;
  /** null while its page is being reloaded; `key` is how it is known again. */
  host: Conn | null;
  key?: string;
  /** On the public site: whoever comes in has this key. */
  link?: string;
  /** ... where the page that made it came from, and when somebody was last there or played. */
  from?: string;
  alive: number;
  /** ... and when its page last said that a match is on; null when none is. */
  playing: number | null;
  /** ... how many phones it has known, by how many connections, and the last matches it has begun to store. */
  known: number;
  lines: number;
  begun: Set<string>;
  /** Ends the room when the host does not come back. */
  ending?: ReturnType<typeof setTimeout>;
  phones: Map<string, Phone>;
  screens: Map<string, Screen>;
  /** Every phone that joined, also once it has left: only these can be named in a match record. */
  seen: Map<string, SeenPhone>;
}

/** Phones a room remembers. */
const MAX_SEEN = 64;
/** On the public site: matches a room may go on storing. */
const MAX_BEGUN = 8;

type Member = { room: Room; role: 'host' } | { room: Room; role: 'phone'; clientId: string } | { room: Room; role: 'screen'; id: string };

/** On the public site nobody comes in without the room's key; at home whoever is on the same network does. */
const mayCome = (conn: Conn, room: Room): boolean => (room.link !== undefined ? conn.guest === room.link : conn.guest === undefined || conn.guest === room.code);

/** A database failure is logged once in a while, not per request. */
let lastDbWarn = 0;
function dbWarn(err: unknown, strangers = false): void {
  const now = Date.now();
  if (now - lastDbWarn < 30_000) return;
  lastDbWarn = now;
  if (strangers) return console.warn(`[db] unavailable: ${(err as { code?: unknown } | null)?.code ?? 'no code'}`); // more could be something of theirs
  console.warn(`[db] unavailable: ${err instanceof Error ? err.message : String(err)} (files still save; aim uses timing)`);
}

export class Relay {
  private rooms = new Map<string, Room>();
  /** On the public site: the rooms by their keys. */
  private linked = new Map<string, Room>();
  private links?: Links;
  private draining = false;
  private members = new Map<string, Member>();
  /** The codes of other screens. */
  private screenCodes = new Map<string, { room: Room; screen: Screen }>();
  /** Connections that are made to look far away. */
  private slow = new Map<string, { in: (raw: string) => void; out: (raw: string) => void }>();
  private makeCode: () => string;
  private maxPhones: number;
  private save?: (game: string, json: string) => Promise<string>;
  private now: () => number;
  /** When each host connection last started a save. */
  private lastSave = new Map<string, number>();
  /** The database, when docker/.env configures one; requests are host-only and for a joined phone. */
  private store?: Store;
  /** Which version of the game this is, for match records. */
  private version: () => Promise<string | null>;
  /** Host connections with a match being written, and the version of the match each last wrote. */
  private savingMatch = new Set<string>();
  private matchVersion = new Map<string, { id: string; version: string | null }>();
  /** Absent in `npm run dev`, which must not be opened to the internet. */
  private goOnline?: GoOnline;
  /** The one room that is open to friends elsewhere. */
  private up: { room: Room; state: OnlineState; stop: () => void } | null = null;
  /** When each host connection last saved an aim. */
  private lastAimSave = new Map<string, number>();

  constructor(opts: {
    makeCode?: () => string;
    maxPhones?: number;
    /** Writes the file; resolves to its path, rejects with CalibrationFullError when the folder is full. */
    save?: (game: string, json: string) => Promise<string>;
    /** The clock for the save interval (ms). */
    now?: () => number;
    store?: Store;
    version?: () => Promise<string | null>;
    online?: GoOnline;
    links?: Links;
  } = {}) {
    this.links = opts.links;
    this.goOnline = opts.online;
    this.save = opts.save;
    this.store = opts.store;
    this.version = opts.version ?? (async () => null);
    this.now = opts.now ?? Date.now;
    this.makeCode = opts.makeCode ?? (() => makeRoomCode());
    this.maxPhones = opts.maxPhones ?? 4;
  }

  onConnect(_conn: Conn): void {}

  roomCount(): number { return this.rooms.size; }

  /** The code of the room with this key, on the public site. */
  roomByKey(key: string): string | null { return this.linked.get(key)?.code ?? null; }

  /** Whether this connection has become a page, a phone or a screen. */
  isMember(id: string): boolean { return this.members.has(id); }

  counts(): SiteCounts {
    const rooms = [...this.linked.values()];
    const now = this.now();
    return {
      rooms: rooms.length, matches: rooms.filter((r) => r.playing !== null && now - r.playing < PLAYING_MS).length,
      phones: rooms.reduce((n, r) => n + r.phones.size, 0), screens: rooms.reduce((n, r) => n + [...r.screens.values()].filter((s) => s.conn).length, 0),
      ...(this.draining ? { draining: true } : {}),
    };
  }

  /** Now and then: a new password for the relay, before the last one ends. */
  passes(): void {
    for (const room of this.linked.values()) {
      if (room.host) this.sendPass(room.host, room);
      for (const s of room.screens.values()) if (s.conn) this.sendPass(s.conn, room);
      for (const p of room.phones.values()) this.sendPhonePass(room, p);
    }
  }

  private sendPass(conn: Conn, room: Room): void {
    const pass = this.links?.pass?.(room.code);
    if (pass) this.send(conn, pass);
  }

  private sendPhonePass(room: Room, p: Phone): void {
    if (appAtLeast(p.app, 1, 24)) this.sendPass(p.conn, room); // an older one could do nothing with it
  }

  /** A newer version of the site is to start: no new rooms from now on, and no new match in those there are. */
  drain(): void {
    this.draining = true;
    for (const room of this.linked.values()) this.sendHost(room, { type: 'updating' });
  }

  /** ... and now it does. */
  finish(): void {
    this.draining = true;
    for (const room of [...this.linked.values()]) {
      if (room.host) {
        this.members.delete(room.host.id);
        this.refuse(room.host, 'updating');
      }
      this.end(room);
    }
  }

  private isFull(l: Links, from: string | undefined): boolean {
    return this.rooms.size >= l.rooms || [...this.rooms.values()].filter((r) => r.from === from).length >= l.roomsEach;
  }

  /** Now and then, on the public site: ends the rooms that were left standing open. */
  sweep(): void {
    if (!this.links) return;
    const now = this.now();
    for (const room of [...this.linked.values()]) {
      if (room.phones.size > 0 || [...room.screens.values()].some((s) => s.conn)) room.alive = now;
      if (!room.host || now - room.alive <= this.links.idleMs) continue;
      this.members.delete(room.host.id);
      this.refuse(room.host, 'idle');
      this.end(room);
    }
  }

  /** Tells everyone who looks at a match on the public site that their line is still there: a browser says nothing of one that has died. */
  beat(): void {
    for (const room of this.linked.values()) {
      this.sendHost(room, { type: 'beat' });
      for (const s of room.screens.values()) if (s.conn) this.send(s.conn, { type: 'beat' });
    }
  }

  onMessage(conn: Conn, raw: string): void {
    const line = this.slow.get(conn.id);
    if (line) line.in(raw);
    else this.handle(conn, raw);
  }

  private slowDown(conn: Conn): void {
    if (this.slow.has(conn.id)) return;
    this.slow.set(conn.id, {
      in: slowLine((raw) => { if (this.members.has(conn.id)) this.handle(conn, raw); }),
      out: slowLine((raw) => conn.send(raw)),
    });
  }

  /** Whatever anyone on the network sends, the server goes on for the others. */
  private handle(conn: Conn, raw: string): void {
    try {
      this.take(conn, raw);
    } catch { // such as one nested too deep to be written out again
      this.bad(conn);
    }
  }

  private take(conn: Conn, raw: string): void {
    if (conn.guest !== undefined && conn.guest !== this.up?.room.code && !this.linked.has(conn.guest)) return; // the door is closing, or the room has ended
    const member = this.members.get(conn.id);
    if (member?.role !== 'host' && raw.length > MAX_PHONE_MSG) return this.bad(conn);
    if (member?.role === 'host') {
      const m = parseHostMsg(raw);
      // only saveCalibration needs a large frame; what goes to a phone keeps the phone cap
      if (m?.type === 'toPhone' && raw.length > MAX_PHONE_MSG) this.bad(conn);
      else if (m?.type === 'toPhone') this.toPhone(member.room, m.clientId, m.msg);
      else if (m?.type === 'awake') return;
      else if (m?.type === 'echo') this.send(conn, m);
      else if (m?.type === 'toScreen') this.toScreen(member.room, m.screen, m.msg);
      else if (m?.type === 'online') this.online(conn, member.room, m.on);
      else if (m?.type === 'playing') member.room.playing = m.on === false ? null : (member.room.alive = this.now());
      else if (m?.type === 'saveCalibration') this.saveCalibration(conn, member.room, m.game, m.data, m.phoneId);
      else if (m?.type === 'loadAim') void this.loadAim(conn, member.room, m.game, m.phoneId);
      else if (m?.type === 'saveAim') void this.saveAim(conn, member.room, m.game, m.phoneId, m.profile);
      else if (m?.type === 'saveMatch') void this.saveMatch(conn, member.room, m, raw.length);
      else this.bad(conn);
      return;
    }
    if (member?.role === 'phone') {
      const m = parsePhoneMsg(raw);
      if (!m || m.type === 'join') return this.bad(conn);
      const phone = member.room.phones.get(member.clientId);
      if (m.type === 'ready' && phone) phone.ready = true;
      this.sendHost(member.room, { type: 'fromPhone', clientId: member.clientId, msg: m });
      return;
    }
    if (member?.role === 'screen') {
      const m = parseScreenMsg(raw);
      // An error would end its game: a line that it can do without is no reason for that.
      if (!m) return ['direct', 'phoneLine'].includes(String(parseJson<{ type?: unknown } | null>(raw)?.type)) ? undefined : this.bad(conn);
      if (m.type === 'awake') return;
      if (m.type === 'echo') return this.send(conn, m);
      return this.sendHost(member.room, { type: 'fromScreen', screen: member.id, msg: m });
    }
    // not yet assigned a role
    const h = parseHostMsg(raw);
    if (h?.type === 'host' && conn.guest === undefined) {
      if (this.takeBack(conn, h.key, h.back)) return;
      if (this.links && h.back) return this.refuse(conn, 'gone');
      if (this.draining) return this.refuse(conn, 'updating'); // to everyone: a look from outside has to find a site that stays like this
      if (this.links && !this.links.mayHost(h.pass)) return this.refuse(conn, 'closed');
      if (this.links && this.isFull(this.links, conn.from)) {
        this.links.busy?.();
        return this.refuse(conn, 'busy');
      }
      return this.createRoom(conn, h.key);
    }
    const obj = parseJson<{ type?: unknown; v?: unknown } | null>(raw);
    if ((obj?.type === 'join' || obj?.type === 'screen') && obj.v !== PROTOCOL_VERSION) {
      return this.send(conn, { type: 'error', reason: 'outdated', v: PROTOCOL_VERSION });
    }
    const s = parseScreenJoin(raw);
    if (s) return this.joinScreen(conn, s);
    const p = parsePhoneMsg(raw);
    if (p?.type === 'join') return this.join(conn, p.room, p.name, p.clientId, p.device);
    this.bad(conn);
  }

  onClose(conn: Conn): void {
    this.slow.delete(conn.id);
    this.lastSave.delete(conn.id);
    this.lastAimSave.delete(conn.id);
    this.matchVersion.delete(conn.id);
    const member = this.members.get(conn.id);
    if (!member) return;
    this.members.delete(conn.id);
    const { room } = member;
    if (member.role === 'host') {
      room.host = null;
      if (room.key === undefined || (room.link === undefined && room.screens.size === 0 && this.up?.room !== room)) return this.end(room);
      room.ending = setTimeout(() => this.end(room), HOST_BACK_MS);
      room.ending.unref?.();
    } else if (member.role === 'screen') {
      const screen = room.screens.get(member.id);
      if (screen?.conn !== conn) return;
      screen.conn = null;
      this.sendHost(room, { type: 'screenLeft', screen: screen.id });
    } else if (room.phones.get(member.clientId)?.conn === conn) {
      // forget the phone (the host keeps its own rejoin memory); a rejoin is a normal join
      room.phones.delete(member.clientId);
      this.sendHost(room, { type: 'phoneLeft', clientId: member.clientId });
    }
  }

  /** The game is over for everyone in it. */
  private end(room: Room): void {
    clearTimeout(room.ending);
    this.rooms.delete(room.code);
    if (room.link !== undefined) this.linked.delete(room.link);
    for (const p of room.phones.values()) {
      this.members.delete(p.conn.id);
      this.send(p.conn, { type: 'error', reason: 'hostLeft' });
      if (room.link !== undefined) p.conn.close();
    }
    room.phones.clear();
    for (const s of room.screens.values()) {
      this.screenCodes.delete(s.code);
      if (!s.conn) continue;
      this.members.delete(s.conn.id);
      this.send(s.conn, { type: 'ended' });
      if (room.link !== undefined) s.conn.close();
    }
    room.screens.clear();
    if (this.up?.room === room) this.offline(room, { state: 'off' });
  }

  private online(conn: Conn, room: Room, on: boolean): void {
    if (this.links) return; // everything is online there
    if (!on) return this.offline(room, { state: 'off' });
    if (this.up?.room === room) return this.sendHost(room, { type: 'online', ...this.up.state });
    // Whoever is on the same Wi-Fi can open the game's page, but not this computer to the internet.
    if (!this.goOnline || !conn.own) return this.sendHost(room, { type: 'online', state: 'off', why: this.goOnline ? 'elsewhere' : 'dev' });
    if (this.up) this.offline(this.up.room, { state: 'off', why: 'ended' });
    const up: NonNullable<typeof this.up> = { room, state: { state: 'starting' }, stop: () => {} };
    this.up = up;
    this.sendHost(room, { type: 'online', ...up.state });
    const going = this.goOnline(room.code, (s) => {
      if (this.up !== up) return;
      if (s.state === 'off') return this.offline(room, s);
      up.state = s;
      this.sendHost(room, { type: 'online', ...s });
    });
    if (this.up === up) up.stop = going.stop;
    else going.stop();
  }

  /** Friends elsewhere are told that it is over; everyone at home goes on. */
  private offline(room: Room, s: OnlineState): void {
    const up = this.up?.room === room ? this.up : null;
    if (up) this.up = null;
    for (const [clientId, p] of room.phones) {
      if (p.conn.guest === undefined) continue;
      this.members.delete(p.conn.id);
      room.phones.delete(clientId);
      this.send(p.conn, { type: 'error', reason: 'hostLeft' });
      this.sendHost(room, { type: 'phoneLeft', clientId });
    }
    for (const screen of room.screens.values()) {
      if (!screen.guest) continue;
      room.screens.delete(screen.id);
      this.screenCodes.delete(screen.code);
      if (!screen.conn) continue;
      this.members.delete(screen.conn.id);
      this.send(screen.conn, { type: 'ended' });
      this.sendHost(room, { type: 'screenLeft', screen: screen.id });
    }
    up?.stop();
    this.sendHost(room, { type: 'online', ...s });
  }

  /** The server stops. */
  close(): void {
    this.up?.stop();
    this.up = null;
  }

  private newCode(): string {
    let code = this.makeCode();
    while (this.rooms.has(code) || this.screenCodes.has(code)) code = this.makeCode();
    return code;
  }

  private createRoom(conn: Conn, key?: string): void {
    const code = this.newCode();
    const link = this.links?.makeKey();
    const room: Room = { code, host: conn, phones: new Map(), screens: new Map(), seen: new Map(), alive: this.now(), playing: null, known: 0, lines: 0, begun: new Set(), ...(key !== undefined ? { key } : {}), ...(link !== undefined ? { link, from: conn.from } : {}) };
    this.rooms.set(code, room);
    if (link !== undefined) this.linked.set(link, room);
    this.links?.made?.();
    this.members.set(conn.id, { room, role: 'host' });
    this.send(conn, { type: 'roomCreated', room: code, ...(link !== undefined ? { key: link, echoes: true as const } : {}) } satisfies ServerToHost);
    this.sendPass(conn, room);
  }

  private refuse(conn: Conn, why: Extract<ServerToHost, { type: 'refused' }>['why']): void {
    this.send(conn, { type: 'refused', why });
    conn.close();
  }

  /** The host's page was reloaded, or its line was gone: its room, and everyone in it, is told to it as if they had just come. */
  private takeBack(conn: Conn, key?: string, back = false): boolean {
    const room = key === undefined ? undefined : [...this.rooms.values()].find((r) => r.key === key);
    if (!room) return false;
    clearTimeout(room.ending);
    if (room.host) { // the old page has not been missed yet
      this.members.delete(room.host.id);
      if (room.link !== undefined) this.refuse(room.host, 'replaced'); // else that page would take it back again
      else room.host.close();
    }
    room.host = conn;
    if (!back) room.playing = null; // the page was loaded anew
    this.members.set(conn.id, { room, role: 'host' });
    this.send(conn, { type: 'roomCreated', room: room.code, ...(room.link !== undefined ? { key: room.link, here: [...room.phones.keys()], echoes: true as const } : {}) } satisfies ServerToHost);
    this.sendPass(conn, room); // before its phones are told of: a line to one may begin at once
    if (this.draining) this.send(conn, { type: 'updating' });
    for (const s of room.screens.values()) {
      if (s.conn) this.send(s.conn, { type: 'screenJoined', room: s.code, ...(room.link !== undefined ? { echoes: true as const } : {}) });
      this.sendHost(room, { type: 'screenJoined', screen: s.id, room: s.code });
      if (!s.conn) this.sendHost(room, { type: 'screenLeft', screen: s.id }); // its phones may still be there
    }
    for (const [clientId, p] of room.phones) this.tellPhone(room, clientId, p);
    if (this.up?.room === room) this.sendHost(room, { type: 'online', ...this.up.state });
    return true;
  }

  private joinScreen(conn: Conn, m: ScreenJoin): void {
    const room = this.rooms.get(m.room);
    if (!room || !mayCome(conn, room)) return this.noRoom(conn);
    let screen = room.screens.get(m.id);
    if (!screen) {
      if (room.screens.size >= MAX_SCREENS) {
        const gone = [...room.screens.values()].find((s) => !s.conn);
        if (!gone) return this.send(conn, { type: 'error', reason: 'full' });
        room.screens.delete(gone.id);
        this.screenCodes.delete(gone.code);
      }
      screen = { id: m.id, code: this.newCode(), conn: null, slow: false, guest: false };
      room.screens.set(m.id, screen);
      this.screenCodes.set(screen.code, { room, screen });
    }
    if (screen.conn) {
      this.members.delete(screen.conn.id);
      screen.conn.send(JSON.stringify({ type: 'error', reason: 'replaced' } satisfies ServerToScreen)); // at once, also on a slow line
      screen.conn.close();
    }
    screen.conn = conn;
    screen.slow = m.slow === true;
    screen.guest = conn.guest !== undefined;
    this.members.set(conn.id, { room, role: 'screen', id: m.id });
    if (screen.slow) this.slowDown(conn);
    this.send(conn, { type: 'screenJoined', room: screen.code, ...(room.link !== undefined ? { echoes: true as const } : {}) });
    this.sendPass(conn, room);
    this.sendHost(room, { type: 'screenJoined', screen: screen.id, room: screen.code });
  }

  private toScreen(room: Room, id: string, msg: object): void {
    const conn = room.screens.get(id)?.conn;
    if (conn) this.write(conn, msg);
  }

  private join(conn: Conn, code: string, name: string, clientId: string, device?: Device): void {
    const at = this.screenCodes.get(code);
    const room = at?.room ?? this.rooms.get(code);
    if (!room || !mayCome(conn, room)) return this.noRoom(conn);
    const existing = room.phones.get(clientId);
    if (!existing && room.phones.size >= this.maxPhones) {
      return this.send(conn, { type: 'error', reason: 'full' });
    }
    if (existing && existing.conn !== conn) {
      this.members.delete(existing.conn.id);
      existing.conn.close();
    }
    const phone: Phone = { conn, name, ...(room.link !== undefined ? { line: ++room.lines } : {}), ...(device ? { app: device.app } : {}), ...(at ? { screen: at.screen.id } : {}) };
    room.phones.set(clientId, phone);
    const no = room.link === undefined ? undefined : room.seen.get(clientId)?.no ?? ++room.known;
    room.seen.delete(clientId); // to the end: the oldest go first
    room.seen.set(clientId, { name, ...(device ? { device } : {}), ...(no !== undefined ? { no } : {}) });
    if (room.seen.size > MAX_SEEN) room.seen.delete(room.seen.keys().next().value!);
    this.members.set(conn.id, { room, role: 'phone', clientId });
    if (at?.screen.slow) this.slowDown(conn);
    this.send(conn, { type: 'joined', room: code });
    this.sendPhonePass(room, phone);
    this.tellPhone(room, clientId, phone);
  }

  private tellPhone(room: Room, clientId: string, { name, line, app, screen, ready }: Phone): void {
    const no = room.seen.get(clientId)?.no;
    this.sendHost(room, { type: 'phoneJoined', clientId, name, ...(no !== undefined ? { no } : {}), ...(line !== undefined ? { line } : {}), ...(app !== undefined ? { app } : {}), ...(screen !== undefined ? { screen } : {}), ...(ready ? { ready } : {}) });
  }

  /** Writes the run's file and, with a database, a row linked to the calibrated phone when it is in the room. */
  private saveCalibration(conn: Conn, room: Room, game: string, data: unknown, phoneId?: string): void {
    const json = JSON.stringify(data);
    if (json.length > MAX_CALIBRATION_BYTES) {
      return this.send(conn, { type: 'calibrationError', reason: 'tooBig' });
    }
    if (!this.save && !this.store) return this.send(conn, { type: 'calibrationError', reason: 'unavailable' });
    const now = this.now();
    const last = this.lastSave.get(conn.id);
    if (last !== undefined && now - last < SAVE_INTERVAL_MS) {
      return this.send(conn, { type: 'calibrationError', reason: 'tooSoon' });
    }
    this.lastSave.set(conn.id, now);
    // Also one that has left: a game's throws are sent after it, one phone after the other.
    const phone = phoneId === undefined ? undefined : (room.phones.get(phoneId) ?? room.seen.get(phoneId));
    const named = (data as { phone?: unknown }).phone;
    const name = phone?.name ?? (typeof named === 'string' ? named.slice(0, 32) : '');
    void (async () => {
      let path: string | null = null;
      let reason: 'unavailable' | 'writeFailed' | 'full' = 'unavailable';
      if (this.save) {
        try { path = await this.save(game, json); } catch (err) { reason = err instanceof CalibrationFullError ? 'full' : 'writeFailed'; }
      }
      let stored: boolean | undefined;
      if (this.store) {
        try {
          stored = await this.store.saveRun({ game, phoneId: phone ? phoneId! : null, name, file: path, data: json });
        } catch (err) {
          stored = false;
          dbWarn(err);
        }
      }
      const db = stored === undefined ? {} : { stored };
      this.send(conn, path !== null ? { type: 'calibrationSaved', path, ...db } : { type: 'calibrationError', reason, ...db });
    })();
  }

  /** A joined phone's aim for the host; null without a database, and null marked failed when the database fails. */
  private async loadAim(conn: Conn, room: Room, game: string, phoneId: string): Promise<void> {
    if (!room.phones.has(phoneId)) return;
    let profile: AimAngles | null = null;
    let failed = false;
    if (this.store) {
      try { profile = await this.store.loadAim(game, phoneId); } catch (err) { failed = true; dbWarn(err); }
    }
    this.send(conn, { type: 'aim', game, phoneId, profile, ...(failed ? { failed: true as const } : {}) });
  }

  /** Saves (or drops) a joined phone's aim under the name it joined with, at most once per SAVE_INTERVAL_MS. */
  private async saveAim(conn: Conn, room: Room, game: string, phoneId: string, profile: AimAngles | null): Promise<void> {
    const phone = room.phones.get(phoneId);
    if (!phone) return;
    const now = this.now();
    const last = this.lastAimSave.get(conn.id);
    let ok = false;
    if (this.store && (last === undefined || now - last >= SAVE_INTERVAL_MS)) {
      this.lastAimSave.set(conn.id, now);
      try { ok = await this.store.saveAim(game, phoneId, phone.name, profile); } catch (err) { dbWarn(err); }
    }
    this.send(conn, { type: 'aimSaved', game, phoneId, ok });
  }

  /** Whether a room may store this now. At home always. */
  private mayKeep(room: Room, id: string, bytes: number): boolean {
    if (room.link === undefined || !this.links?.mayKeep) return true;
    const begins = !room.begun.has(id);
    if (!this.links.mayKeep(room.from, begins, bytes)) return false;
    room.begun.add(id);
    if (room.begun.size > MAX_BEGUN) room.begun.delete(room.begun.values().next().value!);
    return true;
  }

  /** Writes a match as it stands. One at a time for each host; the host sends again what was not saved. */
  private async saveMatch(conn: Conn, room: Room, m: SaveMatch, bytes: number): Promise<void> {
    let ok = false;
    if (this.store && !this.savingMatch.has(conn.id) && this.mayKeep(room, m.id, bytes)) {
      this.savingMatch.add(conn.id);
      try {
        let known = this.matchVersion.get(conn.id);
        if (known?.id !== m.id) this.matchVersion.set(conn.id, known = { id: m.id, version: await this.version() });
        await this.store.saveMatch(m, room.seen, known.version);
        ok = true;
      } catch (err) {
        dbWarn(err, this.links !== undefined);
      } finally {
        this.savingMatch.delete(conn.id);
      }
    }
    this.send(conn, { type: 'matchSaved', id: m.id, no: recordNo(m.record), ok });
  }

  private toPhone(room: Room, clientId: string, msg: HostToPhone): void {
    if (clientId === '*') {
      for (const p of room.phones.values()) this.send(p.conn, msg);
    } else {
      const p = room.phones.get(clientId);
      if (p) this.send(p.conn, msg);
    }
  }

  private sendHost(room: Room, msg: ServerToHost): void {
    if (room.host) this.send(room.host, msg);
  }

  private noRoom(conn: Conn): void {
    this.send(conn, { type: 'error', reason: 'noRoom' });
    if (conn.guest !== undefined || this.links) conn.close(); // no trying one code after the other
  }

  private bad(conn: Conn): void {
    this.send(conn, { type: 'error', reason: 'badMessage' });
    if (this.links && !this.members.has(conn.id)) conn.close(); // a stranger who does not even say who it is
  }

  private send(conn: Conn, msg: ServerToHost | ServerToPhone | ServerToScreen): void {
    this.write(conn, msg);
  }

  private write(conn: Conn, msg: object): void {
    const raw = JSON.stringify(msg);
    const line = this.slow.get(conn.id);
    if (line) line.out(raw);
    else conn.send(raw);
  }
}
