import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { SiteCounts } from './relay.ts';
import type { SiteHandle } from './site.ts';

/** What only the server that the public site runs on may ask of it: `node site.js ask <word>` (site-main.ts). */

/** Where that is asked, on the computer itself only. */
export const OPS_PORT = 5181;
const WORDS = { health: 'GET', counts: 'GET', drain: 'POST', finish: 'POST' } as const;
export type OpsWord = keyof typeof WORDS;
export const isOpsWord = (s: string | undefined): s is OpsWord => s !== undefined && Object.hasOwn(WORDS, s);

/** Asks the running site. `ok` is false when it is not well, or not there. */
export async function ask(word: OpsWord, port: number): Promise<{ ok: boolean; text: string }> {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/${word}`, { method: WORDS[word], signal: AbortSignal.timeout(5000) });
    return { ok: r.ok, text: await r.text() };
  } catch {
    return { ok: false, text: 'the site does not answer' };
  }
}

export async function openOps({ port, site }: { port: number; site: SiteHandle }): Promise<{ port: number; close(): void }> {
  /** Whether a visitor would get the page. The database does not count: the game goes on without it. */
  const well = (): Promise<boolean> => fetch(`http://127.0.0.1:${site.port}/`, { method: 'HEAD', signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false);
  const server = createServer(async (req, res) => {
    const say = (status: number, text: string): void => { res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(text); };
    const word = (req.url ?? '').slice(1);
    // A page in a browser on this computer could ask too, under a name of its own.
    if (!isOpsWord(word) || req.method !== WORDS[word] || !(req.headers.host ?? '').startsWith('127.0.0.1:')) return say(404, 'Not found');
    if (word === 'health') return (await well()) ? say(200, 'ok') : say(503, 'the page cannot be had');
    if (word === 'counts') return say(200, JSON.stringify(site.counts()));
    site[word]();
    say(200, 'ok');
  });
  await new Promise<void>((done, fail) => { server.once('error', fail).listen(port, '127.0.0.1', done); });
  return { port: (server.address() as AddressInfo).port, close: () => { server.close(); server.closeAllConnections(); } };
}

export type Refusal = 'busy' | 'full' | 'flood';

/** What has gone on since the last line of the log. Numbers only. */
export class Tallies {
  private most = 0;
  private sent: Record<Refusal, number> = { busy: 0, full: 0, flood: 0 };
  private matches = 0;

  saw(now: SiteCounts): void { this.most = Math.max(this.most, now.rooms); }
  /** `busy`: no place for another room; `full`: none for another connection; `flood`: cut off for sending too much. */
  refused(why: Refusal): void { this.sent[why]++; }
  kept(): void { this.matches++; }

  line(now: SiteCounts): string {
    this.saw(now);
    const { busy, full, flood } = this.sent;
    const text = `[site] rooms ${now.rooms} (most ${this.most}), matches ${now.matches}, phones ${now.phones}, screens ${now.screens}; refused: busy ${busy}, full ${full}, flood ${flood}; kept ${this.matches} matches`;
    this.most = now.rooms;
    this.sent = { busy: 0, full: 0, flood: 0 };
    this.matches = 0;
    return text;
  }
}
