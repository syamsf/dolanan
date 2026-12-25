/** A person who is not yet where they should be, and walks there, m. */
export class Walk {
  x = 0;
  z = 0;
  private speed = 0;

  get far(): number { return Math.hypot(this.x, this.z); }

  /** They are this far from it. */
  put(x: number, z: number): void {
    [this.x, this.z] = [x, z];
    this.speed = 0;
  }

  /** `most`: how fast, m/s. They set off and stop softly. */
  step(dt: number, most: number): void {
    const { far } = this;
    this.speed = Math.min(this.speed + 7 * dt, most, 5.5 * far + 0.02);
    const k = far > 0 ? Math.max(0, 1 - (this.speed * dt) / far) : 0;
    this.x *= k;
    this.z *= k;
  }

  /** Away it goes, all of it, `k` of what is left. */
  less(k: number): void {
    this.x *= 1 - k;
    this.z *= 1 - k;
  }
}
