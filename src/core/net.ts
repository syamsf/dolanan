import { parseJson } from '../shared/protocol.ts';
import { PROTOCOL_VERSION, type Got, type HostMsg, type HostToPhone, type ServerToHost, type ServerToScreen } from '../shared/protocol.ts';
import type { ToScreen } from './online/messages.ts';
import { pack, unpack } from './online/wire.ts';

/** Keyboard pseudo-players have clientIds with this prefix; nothing is sent to them. */
export const KEYBOARD_PREFIX = 'kb-';

function socket(key: string | null = null): WebSocket {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws${key === null ? '' : `?key=${encodeURIComponent(key)}`}`);
  // A browser may keep a page that was left, with its line open: everyone else would go on waiting for it.
  addEventListener('pagehide', () => ws.close(), { once: true });
  return ws;
}

/** Something of this browser tab's own that outlives a reload. */
export function tabSecret(name: string): string {
  let id = sessionStorage.getItem(name);
  if (!id) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    sessionStorage.setItem(name, id);
  }
  return id;
}

/** The host's WebSocket to the relay. Messages sent before the socket opens are queued. */
export class HostNet {
  private ws: WebSocket | null = null;
  private queue: string[] = [];

  constructor(
    private readonly onMsg: (m: ServerToHost) => void,
    private readonly onClose: () => void = () => {},
  ) {}

  connect(): void {
    if (this.ws) return;
    const ws = socket();
    this.ws = ws;
    ws.addEventListener('open', () => {
      for (const raw of this.queue) ws.send(raw);
      this.queue = [];
    });
    ws.addEventListener('message', (e) => {
      const m = parseJson<ServerToHost>(String(e.data));
      if (m && typeof m === 'object') this.onMsg(m);
    });
    // The relay drops the room with the host socket, so there is no reconnect: the page reloads.
    ws.addEventListener('close', () => {
      this.queue = [];
      this.onClose();
    });
  }

  send(m: HostMsg): void {
    const raw = pack(m);
    const state = this.ws?.readyState;
    if (state === WebSocket.OPEN) this.ws!.send(raw);
    else if (state === WebSocket.CLOSING || state === WebSocket.CLOSED) return; // nothing will deliver it
    else this.queue.push(raw);
  }

  toPhone(clientId: string | '*', msg: HostToPhone): void {
    if (clientId.startsWith(KEYBOARD_PREFIX)) return;
    this.send({ type: 'toPhone', clientId, msg });
  }
}

/** ms between two tries to get back, and how long it goes on: a little longer than the room is kept (server/relay.ts). */
const AGAIN_MS = 1000;
const GIVE_UP_MS = 75_000;
/** Tries to get in at all: a wrong link does not get better. */
const FIRST_TRIES = 6;

/** Another screen's WebSocket to the relay. It comes back by itself, until the game has ended or cannot be joined. */
export class ScreenNet {
  private ws: WebSocket | null = null;
  private over = false;
  /** When it was last in; null before. */
  private wasIn: number | null = null;
  private tries = 0;

  constructor(
    /** `key`: of the link, when it came over the internet. */
    private readonly join: { room: string; id: string; slow: boolean; key: string | null },
    private readonly onMsg: (m: ServerToScreen | ToScreen) => void,
    /** Once for each try that failed; `end`: there will be no more, as it was in before (`gone`) or never was (`noEntry`). */
    private readonly onLost: (end: 'gone' | 'noEntry' | null) => void,
  ) {}

  connect(): void {
    if (this.over) return;
    const ws = socket(this.join.key);
    this.ws = ws;
    ws.addEventListener('open', () => {
      const { room, id, slow } = this.join;
      ws.send(JSON.stringify({ type: 'screen', v: PROTOCOL_VERSION, room, id, ...(slow ? { slow } : {}) }));
    });
    ws.addEventListener('message', (e) => {
      const m = unpack<ServerToScreen | ToScreen>(String(e.data));
      if (!m || typeof m !== 'object') return;
      if (this.over) return;
      this.wasIn = performance.now();
      if (m.type === 'ended' || m.type === 'error') {
        this.over = true;
        ws.close();
      }
      this.onMsg(m);
    });
    ws.addEventListener('close', () => {
      if (this.over) return;
      this.tries++;
      const end = this.wasIn === null ? (this.tries >= FIRST_TRIES ? 'noEntry' : null) : performance.now() - this.wasIn > GIVE_UP_MS ? 'gone' : null;
      this.over = end !== null;
      this.onLost(end);
      if (!this.over) setTimeout(() => this.connect(), AGAIN_MS);
    });
  }

  send(m: Got): void {
    if (!this.over && this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }
}
