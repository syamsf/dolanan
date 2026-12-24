import { recordNo, type MatchRecord, type SaveMatch } from '../shared/matchData.ts';

/** With no answer for this long the save counts as failed. */
const ANSWER_MS = 10_000;
/** A failed save is tried again after this long, this many times before it is given up until there is more to save. */
const RETRY_MS = 5000;
const RETRIES = 6;

/** A random UUID. crypto.randomUUID is missing on a page opened by LAN address, which is not a secure context. */
export function matchId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  return [...b].map((v, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + v.toString(16).padStart(2, '0')).join('');
}

/**
 * Sends one match to the server, a point (or a throw) at a time, the next only once the last is stored. A point that
 * could not be stored is kept and sent again.
 */
export class MatchSaver {
  private readonly queue: MatchRecord[] = [];
  /** The head changed since it was last sent. */
  private changed = false;
  /** The message under way, with the number of the queue's first point when it carries that. */
  private sent: { no: number | null } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private failures = 0;

  constructor(
    readonly id: string,
    private readonly match: () => Pick<SaveMatch, 'age' | 'head'>,
    private readonly send: (m: SaveMatch) => void,
    /** Called whenever `failed` may have changed. */
    private readonly onChange: () => void = () => {},
  ) {}

  /** The last try did not work: something is not stored. */
  get failed(): boolean {
    return this.failures > 0;
  }

  /** Save a finished point, or with none, the match as it now stands. */
  save(record?: MatchRecord): void {
    if (record) this.queue.push(record);
    this.changed = true;
    this.failures = Math.min(this.failures, 1); // something new to save: worth trying again
    this.next();
  }

  /** The server's answer for point `no`. One for a message given up on earlier is ignored, unless it is for the same point. */
  reply(ok: boolean, no: number | null): void {
    if (!this.sent || this.sent.no !== no) return;
    this.sent = null;
    this.clear();
    if (ok) {
      if (no !== null) this.queue.shift();
      this.failures = 0;
      this.onChange();
      this.next();
      return;
    }
    this.changed = true;
    this.failures++;
    this.onChange();
    if (this.failures <= RETRIES) this.timer = setTimeout(() => { this.timer = null; this.next(); }, RETRY_MS);
  }

  private next(): void {
    if (this.sent || (this.queue.length === 0 && !this.changed)) return;
    this.clear();
    const record = this.queue[0];
    const no = recordNo(record);
    this.sent = { no };
    this.changed = false;
    this.timer = setTimeout(() => { this.timer = null; this.reply(false, no); }, ANSWER_MS);
    this.send({ id: this.id, ...this.match(), ...(record ? { record } : {}) });
  }

  private clear(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
