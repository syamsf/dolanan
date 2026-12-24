import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from './db.ts';
import { DOOR_SIGN, openDoor } from './door.ts';
import type { GoOnline, Relay } from './relay.ts';
import { startTunnel } from './tunnel.ts';

/**
 * When the new address is looked at, ms after the tunnel stands. Not sooner: a computer that asks for it before it is known
 * everywhere goes on believing that it does not exist.
 */
export const LOOK_MS = { first: 10_000, every: 5000, last: 45_000 } as const;

/** An address of one's own is known everywhere already, and its tunnel stands. */
export const OWN_LOOK_MS = { first: 300, every: 2000, last: 12_000 } as const;
/** Where a tunnel of one's own has to lead: the door, never the game itself on 5173. */
export const OWN_PORT = 5180;

/** `ONLINE_URL` in `root`/.env: the address of a tunnel of one's own, as its origin. Null when there is none. */
export function ownAddress(root: string): string | null {
  let text: string;
  try {
    text = readFileSync(join(root, '.env'), 'utf8');
  } catch {
    return null;
  }
  const said = parseEnv(text).ONLINE_URL;
  if (!said) return null;
  const url = URL.parse(said.includes('://') ? said : `https://${said}`);
  if (url?.protocol === 'https:' && url.hostname.includes('.')) return url.origin;
  console.warn('[online] ONLINE_URL in .env is not an address such as https://play.example.com; making a new one instead');
  return null;
}

export interface OnlineOptions {
  relay: () => Relay;
  /** The built page, and the app to download. */
  dist: string;
  apk: string;
  /** The address of a tunnel of one's own that leads to `OWN_PORT`; asked each time. */
  own?: () => string | null;
  ownPort?: number;
  /** For tests: the program that makes the tunnel, how the address is looked at, and when. */
  command?: readonly string[];
  look?: (url: string) => Promise<boolean>;
  lookMs?: { first: number; every: number; last: number };
}

async function answers(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(4000) });
    return res.status === 200 && res.headers.has(DOOR_SIGN);
  } catch {
    return false;
  }
}

/** The door, the tunnel to it, and the link once it answers. The key is new each time and is not kept anywhere. */
export function onlineBy(o: OnlineOptions): GoOnline {
  const look = o.look ?? answers;
  return (room, tell) => {
    const own = o.own?.() ?? null;
    const at = o.lookMs ?? (own === null ? LOOK_MS : OWN_LOOK_MS);
    const key = randomBytes(18).toString('base64url');
    let stopped = false;
    const stops: (() => void)[] = [];
    const cleanUp = (f: () => void): void => { if (stopped) f(); else stops.push(f); };

    const wait = (url: string): void => {
      const since = Date.now();
      const again = async (): Promise<void> => {
        const ok = await look(url);
        if (stopped) return;
        if (ok) return tell({ state: 'on', url: `${url}/?room=${room}&key=${key}` });
        if (Date.now() - since + at.every > at.last) return tell({ state: 'off', why: own === null ? 'slow' : 'address' });
        timer = setTimeout(again, at.every);
      };
      let timer = setTimeout(again, at.first);
      cleanUp(() => clearTimeout(timer));
    };

    openDoor({ relay: o.relay(), dist: o.dist, apk: o.apk, room, key, ...(own === null ? {} : { port: o.ownPort ?? OWN_PORT }) }).then((door) => {
      cleanUp(door.close);
      if (stopped) return;
      if (own !== null) return wait(own);
      cleanUp(startTunnel(door.port, { up: wait, end: (why) => tell({ state: 'off', why }) }, o.command).stop);
    }).catch((err: unknown) => {
      console.warn(`[online] ${err instanceof Error ? err.message : String(err)}`);
      if (!stopped) tell({ state: 'off', why: 'failed' });
    });
    return {
      stop(): void {
        stopped = true;
        for (const f of stops.splice(0)) f();
      },
    };
  };
}
