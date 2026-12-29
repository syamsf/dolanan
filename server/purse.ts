/** What may be spent: so much a second, and what was not spent before, up to a point. */
export interface Budget { perSecond: number; saved: number }

/** So many are looked through for those of which nothing has to be known any more. */
const MANY = 1000;

/** A budget for each internet address, in memory only. */
export class Purses {
  private readonly all = new Map<string, { left: number; at: number }>();
  private many = MANY;

  constructor(private readonly o: Budget, private readonly now: () => number = Date.now) {}

  get size(): number { return this.all.size; }

  private left(p: { left: number; at: number } | undefined, now: number): number {
    return p ? Math.min(this.o.saved, p.left + ((now - p.at) / 1000) * this.o.perSecond) : this.o.saved;
  }

  /** False when there is not enough left; that costs nothing. */
  spend(address: string, n: number): boolean {
    const now = this.now();
    const left = this.left(this.all.get(address), now) - n;
    if (left < 0) return false;
    this.all.set(address, { left, at: now });
    if (this.all.size > this.many) {
      for (const [a, p] of this.all) if (this.left(p, now) >= this.o.saved) this.all.delete(a);
      this.many = Math.max(MANY, 2 * this.all.size); // not again at each one, while there really are many
    }
    return true;
  }
}
