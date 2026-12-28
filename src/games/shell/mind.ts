import type { Rng } from '../../core/rng.ts';
import { loadedAs, type Shell, type ShellKind, type Told } from './rules.ts';

/** What one player knows of the gun. Nobody's order of shells gets in here: whoever decides from this cannot cheat. */
export interface Mind {
  told: Told;
  /** The spent ones that are remembered, as they were loaded. */
  gone: readonly ShellKind[];
  /** Those that were seen, by place, 0 the chamber, as they are now. */
  seen: ReadonlyMap<number, ShellKind>;
  /** How many are in the gun. */
  left: number;
  /** The one in the chamber was turned with the coin, as everyone saw. */
  turned: boolean;
}

const lives = (all: Iterable<ShellKind>): number => [...all].filter((k) => k === 'live').length;

/** That the chamber is live. A shell that was forgotten might, for all they know, still be in there. */
export function chance({ told, gone, seen, turned }: Mind): number {
  const chamber = seen.get(0);
  if (chamber) return chamber === 'live' ? 1 : 0;
  const all = told.live + told.blank - gone.length - seen.size;
  const live = all > 0 ? (told.live - lives(gone) - lives(seen.values())) / all : 0.5;
  return turned ? 1 - live : live;
}

/** Keeps one player's mind up to date with what they may see. */
export class Memory {
  private told: Told = { live: 0, blank: 0 };
  private gone: ShellKind[] = [];
  /** By how many shells were out when it is in the chamber. */
  private seen = new Map<number, { id: number; kind: ShellKind }>();
  private outs = 0;
  private turned = false;

  /** `keeps`: how many of the spent ones are remembered, 0..1. */
  constructor(private readonly keeps: number, private readonly rng: Rng) {}

  newLoad(told: Told): void {
    this.told = { ...told };
    this.gone = [];
    this.seen.clear();
    this.outs = 0;
    this.turned = false;
  }

  /** `place`: from 1, the chamber. */
  sees(place: number, { id, kind }: Pick<Shell, 'id' | 'kind'>): void { this.seen.set(this.outs + place - 1, { id, kind }); }

  /** The coin was used. */
  turns(): void {
    this.turned = !this.turned;
    const chamber = this.seen.get(this.outs);
    if (chamber) chamber.kind = chamber.kind === 'live' ? 'blank' : 'live';
  }

  /** It came out, and all could see it. */
  out(shell: Pick<Shell, 'kind' | 'turned'>): void {
    if (this.rng() < this.keeps) this.gone.push(loadedAs(shell));
    this.seen.delete(this.outs++);
    this.turned = false;
  }

  get mind(): Mind {
    return {
      told: this.told, gone: this.gone, turned: this.turned, left: this.told.live + this.told.blank - this.outs,
      seen: new Map([...this.seen].map(([at, { kind }]) => [at - this.outs, kind])),
    };
  }
  /** The shells they have seen that are still in the gun. */
  get ids(): ReadonlySet<number> { return new Set([...this.seen.values()].map((s) => s.id)); }
}
