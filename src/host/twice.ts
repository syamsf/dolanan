/** A key that asks first: the second press within `ms` does it. */
export class Twice {
  private asked: number | null = null;
  constructor(private readonly ms: number) {}

  /** Pressed at `now`. True when it is to be done. */
  press(now: number): boolean {
    const sure = this.asking(now);
    this.asked = sure ? null : now;
    return sure;
  }

  asking(now: number): boolean {
    return this.asked !== null && now - this.asked < this.ms;
  }

  forget(): void {
    this.asked = null;
  }
}
