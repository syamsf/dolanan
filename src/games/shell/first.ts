import type { Part } from './moves.ts';
import type { PhaseName, ShellView } from './match.ts';
import { ITEMS, type ItemKind } from './rules.ts';

export const SEEN_KEY = 'dolanan-shell-seen';
/** Where it is kept what a player has met. Both may throw: storage can be blocked. */
export interface Kept { get(): string | null; set(s: string): void }
const browser: Kept = { get: () => localStorage.getItem(SEEN_KEY), set: (s) => localStorage.setItem(SEEN_KEY, s) };

/** While these last nobody has anything to do but to read. */
const LOADING: ReadonlySet<PhaseName> = new Set<PhaseName>(['deal', 'drop', 'gather', 'shake', 'put', 'fill']);
/** More lines than this nobody reads before the turn begins. */
const MOST = 4;

const kinds = (x: unknown): Set<ItemKind> => new Set(ITEMS.filter((k) => Array.isArray(x) && x.includes(k)));

/** The rounds teach: what a thing does is said when the player first gets one, and how it is moved is shown when they first pick it up. */
export class FirstTimes {
  private met = new Set<ItemKind>();
  private used = new Set<ItemKind>();
  /** To be explained now. */
  lines: readonly ItemKind[] = [];
  /** The movement to be shown now. */
  clip: Part | null = null;
  private t = Infinity;
  private loading = false;
  /** The thing whose movement is being shown: put back and taken again, it is shown again. */
  private shown: number | null = null;

  constructor(private readonly kept: Kept = browser) {}

  /** `phone`: the player moves a phone. */
  update(v: ShellView, phone: boolean): void {
    if (v.t < this.t) this.load(); // another match
    this.t = v.t;
    const { items, slot } = v.seats[0]!;
    const loading = v.human && LOADING.has(v.phase.name);
    if (!loading) this.lines = [];
    else if (!this.loading) {
      this.lines = [...new Set(items.map((x) => x.kind))].filter((k) => !this.met.has(k)).slice(0, MOST);
      if (this.lines.length > 0) this.save(this.met, this.lines);
    }
    this.loading = loading;

    const { move } = v;
    const id = move?.by === slot && v.human && phone && !move.touch ? move.id : null;
    this.clip = null;
    if (!move || id === null) return;
    const kind = move.job as ItemKind;
    if (!this.used.has(kind)) {
      this.shown = id;
      this.save(this.used, [kind]);
    }
    if (this.shown === id) this.clip = move.part;
  }

  private load(): void {
    let is: unknown = null;
    try {
      is = JSON.parse(this.kept.get() ?? 'null');
    } catch {
      // Blocked, or not ours: everything is new.
    }
    const { met, used } = (is ?? {}) as { met?: unknown; used?: unknown };
    this.met = kinds(met);
    this.used = kinds(used);
    this.lines = [];
    this.loading = false;
    this.shown = null;
  }

  private save(all: Set<ItemKind>, more: readonly ItemKind[]): void {
    for (const k of more) all.add(k);
    try {
      this.kept.set(JSON.stringify({ met: [...this.met], used: [...this.used] }));
    } catch {
      // Blocked or full: it still holds for this match.
    }
  }
}
