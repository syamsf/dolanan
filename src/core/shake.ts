/** The most the camera moves each way, m, and how fast a shake dies down (1 / its length in s). */
const REACH = 0.09;
const DECAY = 3.2;

/** A short camera shake. A new hit starts it over, so hits close together never add up. */
export class Shake {
  private left = 0;
  private t = 0;

  hit(): void {
    this.left = 1;
  }

  stop(): void {
    this.left = 0;
  }

  /** How far the camera is off its place now, m. */
  step(dt: number): { x: number; y: number } {
    this.left = Math.max(0, this.left - dt * DECAY);
    if (this.left === 0) return { x: 0, y: 0 };
    this.t += dt;
    const s = this.left * this.left * REACH;
    return { x: Math.sin(this.t * 61) * s, y: Math.sin(this.t * 73) * s };
  }
}
