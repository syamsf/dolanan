import { PROTOCOL_VERSION, type Awake, type Direct, type Echo, type PhoneLine, type Got, type HostMsg, type HostToPhone, type Numbered, type ServerToHost, type ServerToScreen } from '../shared/protocol.ts';
import { HostLine, Quiet, type LineEnd } from './hostLine.ts';
import type { ToScreen } from './online/messages.ts';
import { unpack } from './online/wire.ts';

/** Keyboard pseudo-players have clientIds with this prefix; nothing is sent to them. */
export const KEYBOARD_PREFIX = 'kb-';

function socket(key: string | null = null): WebSocket {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws${key === null ? '' : `?key=${encodeURIComponent(key)}`}`);
  // A browser may keep a page that was left, with its line open: everyone else would go on waiting for it.
  addEventListener('pagehide', () => ws.close(), { once: true });
  return ws;
}

const secrets = new Map<string, string>();
/** Something of this browser tab's own that outlives a reload, or at least a lost line where a browser forbids to keep anything. */
export function tabSecret(name: string): string {
  let id = secrets.get(name) ?? null;
  try { id ??= sessionStorage.getItem(name); } catch { /* forbidden */ }
  if (!id) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    try { sessionStorage.setItem(name, id); } catch { /* then for as long as the page is there */ }
  }
  secrets.set(name, id);
  return id;
}

const SCREEN = 'screen';
/** The room this browser was last a screen of, and as which one. */
const LAST = 'lastScreen';

/** Keeps `id` for this tab until it closes; false when another tab has it (or, unless `now`, once that has gone). */
function hold(id: string, now: boolean): Promise<boolean> {
  return new Promise((told) => {
    void navigator.locks.request(`screen-${id}`, { ifAvailable: now }, (lock) => {
      told(lock !== null);
      return lock ? new Promise<void>(() => {}) : undefined;
    }).catch(() => told(false));
  });
}

/**
 * Which screen of `room` this page is. A tab that is opened after the one before was closed goes on as that one: the phones in front of it
 * belong to it, and have their seats back. Only where the browser can say whether that tab is still open (`locks`, not without https).
 */
export async function screenSecret(room: string): Promise<string> {
  let own: string | null = secrets.get(SCREEN) ?? null;
  try { own ??= sessionStorage.getItem(SCREEN); } catch { /* forbidden */ }
  const locks = 'locks' in navigator;
  let held = false;
  if (!own && locks) {
    let last: string[] = [];
    try { last = (localStorage.getItem(LAST) ?? '').split(' '); } catch { /* forbidden */ }
    if (last[0] === room && last[1] && await hold(last[1], true)) {
      held = true;
      secrets.set(SCREEN, last[1]);
      try { sessionStorage.setItem(SCREEN, last[1]); } catch { /* then for as long as the page is there */ }
    }
  }
  const id = tabSecret(SCREEN);
  if (locks && !held) void hold(id, false); // a page that was loaded anew may have to wait for itself
  try { localStorage.setItem(LAST, `${room} ${id}`); } catch { /* forbidden */ }
  return id;
}

/** How often the lines are looked at, ms. */
const LOOK_MS = 500;

/** The host's WebSocket to the relay (see HostLine). */
export class HostNet {
  private readonly line: HostLine;

  constructor(o: { site: boolean; hello(back: boolean): HostMsg; onMsg(m: ServerToHost): void; onLost(): void; onEnd(why: LineEnd): void }) {
    this.line = new HostLine({ ...o, open: () => socket(), now: () => performance.now() });
  }

  connect(): void {
    this.line.connect();
    setInterval(() => this.line.tick(), LOOK_MS);
  }

  send(m: HostMsg): void {
    this.line.send(m);
  }

  toPhone(clientId: string | '*', msg: HostToPhone & Numbered): void {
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
    private readonly join: { room: string; id(): string; slow: boolean; key: string | null },
    private readonly onMsg: (m: ServerToScreen | ToScreen | Direct) => void,
    /** Once for each try that failed; `end`: there will be no more, as it was in before (`gone`) or never was (`noEntry`). */
    private readonly onLost: (end: 'gone' | 'noEntry' | null) => void,
  ) {}

  connect(): void {
    if (this.over) return;
    const ws = socket(this.join.key);
    this.ws = ws;
    ws.addEventListener('open', () => {
      const { room, slow } = this.join;
      const id = this.join.id();
      ws.send(JSON.stringify({ type: 'screen', v: PROTOCOL_VERSION, room, id, ...(slow ? { slow } : {}) }));
    });
    /** The line has said that it beats, as on the public site: it is dead when it stops. */
    let beats = false;
    const quiet = new Quiet(performance.now());
    const look = setInterval(() => { if (quiet.over(performance.now()) && beats) lost(); }, LOOK_MS);
    ws.addEventListener('message', (e) => {
      if (ws !== this.ws) return;
      quiet.heard(performance.now());
      const m = unpack<ServerToScreen | ToScreen | Direct>(String(e.data));
      if (!m || typeof m !== 'object') return;
      if (this.over) return;
      this.wasIn = performance.now();
      if (m.type === 'beat') return void (beats = true);
      if (m.type === 'ended' || m.type === 'error') {
        this.over = true;
        clearInterval(look);
        ws.close();
      }
      this.onMsg(m);
    });
    const lost = (): void => {
      clearInterval(look);
      if (this.over || ws !== this.ws) return;
      this.ws = null;
      ws.close();
      this.tries++;
      const end = this.wasIn === null ? (this.tries >= FIRST_TRIES ? 'noEntry' : null) : performance.now() - this.wasIn > GIVE_UP_MS ? 'gone' : null;
      this.over = end !== null;
      this.onLost(end);
      if (!this.over) setTimeout(() => this.connect(), AGAIN_MS);
    };
    ws.addEventListener('close', lost);
  }

  send(m: Got | Direct | PhoneLine | Echo | Awake): void {
    if (!this.over && this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }
}
