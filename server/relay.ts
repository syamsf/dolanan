import { PROTOCOL_VERSION, parseHostMsg, parseJson, parsePhoneMsg } from '../src/shared/protocol.ts';
import type { HostToPhone, ServerToHost, ServerToPhone } from '../src/shared/protocol.ts';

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

  constructor(opts: { makeCode?: () => string; maxPhones?: number } = {}) {
    this.makeCode = opts.makeCode ?? (() => makeRoomCode());
    this.maxPhones = opts.maxPhones ?? 4;
  }

  onConnect(_conn: Conn): void {}

  roomCount(): number { return this.rooms.size; }

  onMessage(conn: Conn, raw: string): void {
    const member = this.members.get(conn.id);
    if (member?.role === 'host') {
      const m = parseHostMsg(raw);
      if (!m || m.type !== 'toPhone') return this.bad(conn);
      this.toPhone(member.room, m.clientId, m.msg);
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
