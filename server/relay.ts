import { PROTOCOL_VERSION, parseHostMsg, parseJson, parsePhoneMsg } from '../src/shared/protocol.ts';
import type { HostToPhone, ServerToHost, ServerToPhone } from '../src/shared/protocol.ts';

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
}

type Member = { room: Room; role: 'host' } | { room: Room; role: 'phone'; clientId: string };

export class Relay {
  private rooms = new Map<string, Room>();
  private members = new Map<string, Member>();
  private makeCode: () => string;
  private maxPhones: number;
  private save?: (game: string, json: string) => Promise<string>;
  private now: () => number;
  /** When each host connection last started a save. */
  private lastSave = new Map<string, number>();

  constructor(opts: {
    makeCode?: () => string;
    maxPhones?: number;
    /** Writes the file; resolves to its path, rejects with CalibrationFullError when the folder is full. */
    save?: (game: string, json: string) => Promise<string>;
    /** The clock for the save interval (ms). */
    now?: () => number;
  } = {}) {
    this.save = opts.save;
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
      else if (m?.type === 'saveCalibration') this.saveCalibration(conn, m.game, m.data);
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
    if (p?.type === 'join') return this.join(conn, p.room, p.name, p.clientId);
    this.bad(conn);
  }

  onClose(conn: Conn): void {
    this.lastSave.delete(conn.id);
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
    const room: Room = { code, host: conn, phones: new Map() };
    this.rooms.set(code, room);
    this.members.set(conn.id, { room, role: 'host' });
    this.send(conn, { type: 'roomCreated', room: code } satisfies ServerToHost);
  }

  private join(conn: Conn, code: string, name: string, clientId: string): void {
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
    this.members.set(conn.id, { room, role: 'phone', clientId });
    this.send(conn, { type: 'joined', room: code });
    this.sendHost(room, { type: 'phoneJoined', clientId, name });
  }

  private saveCalibration(conn: Conn, game: string, data: unknown): void {
    const json = JSON.stringify(data);
    if (json.length > MAX_CALIBRATION_BYTES) {
      return this.send(conn, { type: 'calibrationError', reason: 'tooBig' });
    }
    if (!this.save) return this.send(conn, { type: 'calibrationError', reason: 'unavailable' });
    const now = this.now();
    const last = this.lastSave.get(conn.id);
    if (last !== undefined && now - last < SAVE_INTERVAL_MS) {
      return this.send(conn, { type: 'calibrationError', reason: 'tooSoon' });
    }
    this.lastSave.set(conn.id, now);
    this.save(game, json).then(
      (path) => this.send(conn, { type: 'calibrationSaved', path }),
      (err: unknown) => this.send(conn, { type: 'calibrationError', reason: err instanceof CalibrationFullError ? 'full' : 'writeFailed' }),
    );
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
