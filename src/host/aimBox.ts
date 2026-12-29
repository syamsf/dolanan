import type { AimProfile } from '../core/aim.ts';

const KEPT = 'aims';
/** So many phones are kept, the ones used last. */
const MOST = 50;
type Known = [phoneId: string, byGame: Record<string, unknown>][];

const isAim = (v: unknown): v is AimProfile => v !== null && typeof v === 'object' && (['left', 'middle', 'right'] as const).every((l) => Number.isFinite((v as AimProfile)[l]));

/** What each phone's learned aim is, kept in this browser only: the public site knows nothing of it. `store` is asked for late: just touching localStorage can throw. */
export class AimBox {
  constructor(private readonly store: () => Pick<Storage, 'getItem' | 'setItem'>) {}

  private read(): Known {
    try {
      const all: unknown = JSON.parse(this.store().getItem(KEPT) ?? '[]');
      return Array.isArray(all) ? all.filter((x): x is Known[number] => Array.isArray(x) && typeof x[0] === 'string' && x[1] !== null && typeof x[1] === 'object') : [];
    } catch {
      return [];
    }
  }

  /** False when this browser keeps nothing. */
  private write(phoneId: string, byGame: Record<string, unknown>, all: Known): boolean {
    try {
      this.store().setItem(KEPT, JSON.stringify([[phoneId, byGame], ...all.filter(([id]) => id !== phoneId)].slice(0, MOST)));
      return true;
    } catch {
      return false;
    }
  }

  load(game: string, phoneId: string): AimProfile | null {
    const all = this.read();
    const mine = all.find(([id]) => id === phoneId)?.[1];
    const aim = mine?.[game];
    if (!isAim(aim)) return null;
    this.write(phoneId, mine!, all);
    return { left: aim.left, middle: aim.middle, right: aim.right };
  }

  /** `profile`: null drops it. */
  keep(game: string, phoneId: string, profile: AimProfile | null): boolean {
    if (profile !== null && !isAim(profile)) return false;
    const all = this.read();
    const { [game]: _, ...others } = all.find(([id]) => id === phoneId)?.[1] ?? {};
    return this.write(phoneId, profile === null ? others : { ...others, [game]: profile }, all);
  }
}
