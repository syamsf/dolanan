const KEPT = 'games-known';

/** The games that were started in this browser before: how to hold the phone in them need not be shown again by itself. */
export class Known {
  private readonly all = new Set<string>();

  constructor(private readonly store: () => Pick<Storage, 'getItem' | 'setItem'>) {
    try {
      const kept: unknown = JSON.parse(store().getItem(KEPT) ?? '[]');
      if (Array.isArray(kept)) for (const id of kept) if (typeof id === 'string') this.all.add(id);
    } catch { /* then none is known */ }
  }

  has(id: string): boolean {
    return this.all.has(id);
  }

  add(id: string): void {
    this.all.add(id);
    try {
      this.store().setItem(KEPT, JSON.stringify([...this.all]));
    } catch { /* then only for this visit */ }
  }
}
