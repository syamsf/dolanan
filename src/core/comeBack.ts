/** After the line of the page was lost in a match: some seconds to get ready before it goes on. Times in ms. */
export class ComeBack {
  private until = -Infinity;
  constructor(private readonly sec = 3) {}

  begin(now: number): void { this.until = now + this.sec * 1000; }

  /** Whole seconds still to wait; 0 when it goes on. */
  left(now: number): number { return Math.max(0, Math.ceil((this.until - now) / 1000)); }
}
