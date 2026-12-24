import { PROTOCOL_VERSION, parseHostMsg, parseJson, parsePhoneMsg } from '../src/shared/protocol.ts';
import { recordNo, type SaveMatch } from '../src/shared/matchData.ts';
import type { AimAngles, Device, HostToPhone, ServerToHost, ServerToPhone } from '../src/shared/protocol.ts';
import type { SeenPhone, Store } from './db.ts';

export const MAX_PHONE_MSG = 4096;
export const MAX_CALIBRATION_BYTES = 256 * 1024;
/** A host connection may save at most once in this long. A real run saves once. */
export const SAVE_INTERVAL_MS = 5000;

/** Thrown by a save function when the calibration folder holds as many files as it may. */
export class CalibrationFullError extends Error {
  constructor() {
    super('calibration folder is full');
    this.name = 'CalibrationFullError';
  }
}

export interface Conn { id: string; send(data: string): void; close(): void }

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function makeRoomCode(rand: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < 4; i++) s += LETTERS[Math.floor(rand() * LETTERS.length)];
  return s;
}

interface Room {
  code: string;
  host: Conn;
  phones: Map<string, { conn: Conn; name: string }>;
  /** Every phone that joined, also once it has left: only these can be named in a match record. */
  seen: Map<string, SeenPhone>;
}

/** Phones a room remembers. */
const MAX_SEEN = 64;

type Member = { room: Room; role: 'host' } | { room: Room; role: 'phone'; clientId: string };

/** A database failure is logged once in a while, not per request. */
let lastDbWarn = 0;
function dbWarn(err: unknown): void {
  const now = Date.now();
  if (now - lastDbWarn < 30_000) return;
  lastDbWarn = now;
  console.warn(`[db] unavailable: ${err instanceof Error ? err.message : String(err)} (files still save; aim uses timing)`);
}

export class Relay {
  private rooms = new Map<string, Room>();
  private members = new Map<string, Member>();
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
  } = {}) {
    this.save = opts.save;
    this.store = opts.store;
    this.version = opts.version ?? (async () => null);
    this.now = opts.now ?? Date.now;
    this.makeCode = opts.makeCode ?? (() => makeRoomCode());
    this.maxPhones = opts.maxPhones ?? 4;
  }

  onConnect(_conn: Conn): void {}

  roomCount(): number { return this.rooms.size; }

  onMessage(conn: Conn, raw: string): void {
    const member = this.members.get(conn.id);
    if (member?.role !== 'host' && raw.length > MAX_PHONE_MSG) return this.bad(conn);
    if (member?.role === 'host') {
      const m = parseHostMsg(raw);
      // only saveCalibration needs a large frame; what goes to a phone keeps the phone cap
      if (m?.type === 'toPhone' && raw.length > MAX_PHONE_MSG) this.bad(conn);
      else if (m?.type === 'toPhone') this.toPhone(member.room, m.clientId, m.msg);
      else if (m?.type === 'saveCalibration') this.saveCalibration(conn, member.room, m.game, m.data, m.phoneId);
      else if (m?.type === 'loadAim') void this.loadAim(conn, member.room, m.game, m.phoneId);
      else if (m?.type === 'saveAim') void this.saveAim(conn, member.room, m.game, m.phoneId, m.profile);
      else if (m?.type === 'saveMatch') void this.saveMatch(conn, member.room, m);
      else this.bad(conn);
      return;
    }
    if (member?.role === 'phone') {
      const m = parsePhoneMsg(raw);
      if (!m || m.type === 'join') return this.bad(conn);
      this.sendHost(member.room, { type: 'fromPhone', clientId: member.clientId, msg: m });
      return;
    }
    // not yet assigned a role
    const h = parseHostMsg(raw);
    if (h?.type === 'host') return this.createRoom(conn);
    const obj = parseJson<unknown>(raw);
    if (
      obj !== null && typeof obj === 'object' && !Array.isArray(obj) &&
      (obj as { type?: unknown }).type === 'join' && (obj as { v?: unknown }).v !== PROTOCOL_VERSION
    ) {
      return this.send(conn, { type: 'error', reason: 'outdated', v: PROTOCOL_VERSION });
    }
    const p = parsePhoneMsg(raw);
    if (p?.type === 'join') return this.join(conn, p.room, p.name, p.clientId, p.device);
    this.bad(conn);
  }

  onClose(conn: Conn): void {
    this.lastSave.delete(conn.id);
    this.lastAimSave.delete(conn.id);
    this.matchVersion.delete(conn.id);
    const member = this.members.get(conn.id);
    if (!member) return;
    this.members.delete(conn.id);
    const { room } = member;
    if (member.role === 'host') {
      this.rooms.delete(room.code);
      for (const [clientId, p] of room.phones) {
        this.members.delete(p.conn.id);
        this.send(p.conn, { type: 'error', reason: 'hostLeft' });
        room.phones.delete(clientId);
      }
    } else if (room.phones.get(member.clientId)?.conn === conn) {
      // forget the phone (the host keeps its own rejoin memory); a rejoin is a normal join
      room.phones.delete(member.clientId);
      this.sendHost(room, { type: 'phoneLeft', clientId: member.clientId });
    }
  }

  private createRoom(conn: Conn): void {
    let code = this.makeCode();
    while (this.rooms.has(code)) code = this.makeCode();
    const room: Room = { code, host: conn, phones: new Map(), seen: new Map() };
    this.rooms.set(code, room);
    this.members.set(conn.id, { room, role: 'host' });
    this.send(conn, { type: 'roomCreated', room: code } satisfies ServerToHost);
  }

  private join(conn: Conn, code: string, name: string, clientId: string, device?: Device): void {
    const room = this.rooms.get(code);
    if (!room) return this.send(conn, { type: 'error', reason: 'noRoom' });
    const existing = room.phones.get(clientId);
    if (!existing && room.phones.size >= this.maxPhones) {
      return this.send(conn, { type: 'error', reason: 'full' });
    }
    if (existing && existing.conn !== conn) {
      this.members.delete(existing.conn.id);
      existing.conn.close();
    }
    room.phones.set(clientId, { conn, name });
    room.seen.delete(clientId); // to the end: the oldest go first
    room.seen.set(clientId, { name, ...(device ? { device } : {}) });
    if (room.seen.size > MAX_SEEN) room.seen.delete(room.seen.keys().next().value!);
    this.members.set(conn.id, { room, role: 'phone', clientId });
    this.send(conn, { type: 'joined', room: code });
    this.sendHost(room, { type: 'phoneJoined', clientId, name, ...(device ? { app: device.app } : {}) });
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

  /** Writes a match as it stands. One at a time for each host; the host sends again what was not saved. */
  private async saveMatch(conn: Conn, room: Room, m: SaveMatch): Promise<void> {
    let ok = false;
    if (this.store && !this.savingMatch.has(conn.id)) {
      this.savingMatch.add(conn.id);
      try {
        let known = this.matchVersion.get(conn.id);
        if (known?.id !== m.id) this.matchVersion.set(conn.id, known = { id: m.id, version: await this.version() });
        await this.store.saveMatch(m, room.seen, known.version);
        ok = true;
      } catch (err) {
        dbWarn(err);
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
    this.send(room.host, msg);
  }

  private bad(conn: Conn): void {
    this.send(conn, { type: 'error', reason: 'badMessage' });
  }

  private send(conn: Conn, msg: ServerToHost | ServerToPhone): void {
    conn.send(JSON.stringify(msg));
  }
}
