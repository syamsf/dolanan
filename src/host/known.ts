/** The games that were started in this browser before: how to hold the phone in them, or how they are played, need not be shown again by itself. */
export class Known {
  private readonly all = new Set<string>();

  /** `kept`: the name it is kept by. */
  constructor(private readonly store: () => Pick<Storage, 'getItem' | 'setItem'>, private readonly kept = 'games-known') {
    try {
      const all: unknown = JSON.parse(store().getItem(kept) ?? '[]');
      if (Array.isArray(all)) for (const id of all) if (typeof id === 'string') this.all.add(id);
    } catch { /* then none is known */ }
  }

  has(id: string): boolean {
    return this.all.has(id);
  }

  add(id: string): void {
    this.all.add(id);
    try {
      this.store().setItem(this.kept, JSON.stringify([...this.all]));
    } catch { /* then only for this visit */ }
  }
}
