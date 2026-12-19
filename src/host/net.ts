import { parseJson } from '../shared/protocol.ts';
import type { HostMsg, HostToPhone, ServerToHost } from '../shared/protocol.ts';

/** Keyboard pseudo-players have clientIds with this prefix; nothing is sent to them. */
export const KEYBOARD_PREFIX = 'kb-';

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
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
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
    const raw = JSON.stringify(m);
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
