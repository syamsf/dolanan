import type { Say } from './lang.ts';
import { say } from './words.ts';

interface Loadable { id: string; name: string; load?: () => Promise<void> }

/** Picking a sport in the lobby: one that has to load first takes over only once it has. */
export class GamePicker<G extends Loadable> {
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
