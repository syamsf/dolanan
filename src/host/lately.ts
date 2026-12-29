const KEPT = 'lately';
const MOST = 10;

/** The games that were played in this browser, the last one first. Where it keeps nothing, those of this visit. */
export class Lately {
  private all: string[] = [];

  constructor(private readonly store: () => Pick<Storage, 'getItem' | 'setItem'>) {
    try {
      const kept: unknown = JSON.parse(store().getItem(KEPT) ?? '[]');
      if (Array.isArray(kept)) this.all = [...new Set(kept.filter((x): x is string => typeof x === 'string'))].slice(0, MOST);
    } catch { /* then nothing is known */ }
  }

  get ids(): readonly string[] {
    return this.all;
  }

  played(id: string): void {
    this.all = [id, ...this.all.filter((x) => x !== id)].slice(0, MOST);
    try {
      this.store().setItem(KEPT, JSON.stringify(this.all));
    } catch { /* then only for this visit */ }
  }
}
