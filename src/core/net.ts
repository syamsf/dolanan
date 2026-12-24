import { parseJson } from '../shared/protocol.ts';
import { PROTOCOL_VERSION, type Got, type HostMsg, type HostToPhone, type ServerToHost, type ServerToScreen } from '../shared/protocol.ts';
import type { ToScreen } from './online/messages.ts';
import { pack, unpack } from './online/wire.ts';

/** Keyboard pseudo-players have clientIds with this prefix; nothing is sent to them. */
export const KEYBOARD_PREFIX = 'kb-';

function socket(): WebSocket {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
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

/** ms between two tries to get back. */
const AGAIN_MS = 1000;

/** Another screen's WebSocket to the relay. It comes back by itself, until the game has ended or cannot be joined. */
export class ScreenNet {
  private ws: WebSocket | null = null;
  private over = false;

  constructor(
    private readonly join: { room: string; id: string; slow: boolean },
    private readonly onMsg: (m: ServerToScreen | ToScreen) => void,
    private readonly onLost: () => void,
  ) {}

  connect(): void {
    if (this.over) return;
    const ws = socket();
    this.ws = ws;
    ws.addEventListener('open', () => {
      const { room, id, slow } = this.join;
      ws.send(JSON.stringify({ type: 'screen', v: PROTOCOL_VERSION, room, id, ...(slow ? { slow } : {}) }));
    });
    ws.addEventListener('message', (e) => {
      const m = unpack<ServerToScreen | ToScreen>(String(e.data));
      if (!m || typeof m !== 'object') return;
      if (this.over) return;
      if (m.type === 'ended' || m.type === 'error') {
        this.over = true;
        ws.close();
      }
      this.onMsg(m);
    });
    ws.addEventListener('close', () => {
      if (this.over) return;
      this.onLost();
      setTimeout(() => this.connect(), AGAIN_MS);
    });
  }

  send(m: Got): void {
    if (!this.over && this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }
}
