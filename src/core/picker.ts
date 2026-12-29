import { untilFetched } from './fetching.ts';
import type { Say } from './lang.ts';
import { say } from './words.ts';

interface Loadable { id: string; name: string; load?: () => Promise<void> }

/** The way until the page builds only what is started (docs/superpowers/plans/2026-12-29-title-and-selector.md, task 7). */
export class OldPicker<G extends Loadable> {
  /** The one being loaded. */
  loading: G | null = null;
  /** What to tell the players about it: that it is loading, or that it could not be. */
  note: Say | null = null;

  /** `use`: play this one from now on. `changed`: `loading` or `note` is another. */
  constructor(private readonly use: (g: G) => void, private readonly changed: () => void) {}

  pick(g: G): void {
    this.note = null;
    if (!g.load) {
      this.loading = null;
      this.use(g);
      return;
    }
    this.loading = g;
    this.note = say('getting', { game: g.name });
    void g.load().then(() => this.done(g, null), (err: unknown) => {
      console.error(`${g.name} could not be loaded`, err);
      this.done(g, say('notLoaded', { game: g.name }));
    });
    this.changed();
  }

  /** None of them after all: the one from before stays. */
  drop(): void {
    this.loading = this.note = null;
    this.changed();
  }

  private done(g: G, failed: Say | null): void {
    if (this.loading !== g) return; // another was picked meanwhile
    this.loading = null;
    this.note = failed;
    if (failed === null) this.use(g);
    else this.changed();
  }
}

/** So long nobody clicks on until the files of a game are fetched, ms, and so long after a failure until the next try. */
const SETTLE_MS = 600;
const RETRY_MS = 3000;

/** Which game is chosen. It is at once; its files, which may be many, are fetched when nobody clicks on. */
export class GamePicker<G extends Loadable> {
  /** What to tell the players about it: that it is on its way, or that it is tried again. Null when it is there. */
  note: Say | null;
  private readonly here = new Set<string>();
  private pause: ReturnType<typeof setTimeout> | undefined;
  /** Another number for each pick: what an earlier one brings is of no use any more. */
  private no = 0;
  private fetching = false;
  private waiting: ((there: boolean) => void)[] = [];

  /** `changed`: `chosen` or `note` is another. */
  constructor(public chosen: G, private readonly changed: () => void, private readonly times: { settle?: number; retry?: number } = {}) {
    this.note = this.about();
  }

  pick(g: G): void {
    if (g.id === this.chosen.id) return;
    this.chosen = g;
    this.no++;
    this.fetching = false;
    clearTimeout(this.pause);
    this.letGo();
    this.note = this.about();
    if (this.note) this.pause = setTimeout(() => this.fetch(), this.times.settle ?? SETTLE_MS);
    this.changed();
  }

  /** Without the pause. True once it is there; false as soon as another is picked, or nobody waits any more. */
  whenHere(): Promise<boolean> {
    if (this.isHere()) return Promise.resolve(true);
    this.fetch();
    return new Promise((r) => { this.waiting.push(r); });
  }

  /** Whoever waits need not any more. It is fetched all the same. */
  letGo(): void {
    this.answer(false);
  }

  private isHere(): boolean {
    return !this.chosen.load || this.here.has(this.chosen.id);
  }

  private about(): Say | null {
    return this.isHere() ? null : say('getting', { game: this.chosen.name });
  }

  private answer(there: boolean): void {
    for (const f of this.waiting.splice(0)) f(there);
  }

  private fetch(): void {
    clearTimeout(this.pause);
    if (this.fetching) return;
    this.fetching = true;
    const [mine, g] = [this.no, this.chosen];
    const failed = (): void => {
      this.note = say('retrying', { game: g.name });
      this.changed();
    };
    void untilFetched(g, () => mine === this.no, failed, this.times.retry ?? RETRY_MS).then((there) => {
      if (!there) return;
      this.here.add(g.id);
      this.note = null;
      this.changed();
      this.answer(true);
    });
  }
}
