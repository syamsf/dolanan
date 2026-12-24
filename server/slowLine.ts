/** ms. Every so often nothing gets through for a while. */
const LINE = { least: 30, most: 150, gapEvery: 7000, gap: 250 } as const;

/**
 * Pretends that `send` is at the other end of a slow and uneven line: everything arrives late, some more than others,
 * but all of it and in order, as over the internet. For trying things out at home.
 */
export function slowLine(send: (data: string) => void, rand: () => number = Math.random, now: () => number = Date.now): (data: string) => void {
  const waiting: string[] = [];
  let free = 0;
  let gapAt = now() + LINE.gapEvery;
  return (data) => {
    const t = now();
    let at = t + LINE.least + rand() * (LINE.most - LINE.least);
    if (t >= gapAt) {
      gapAt = t + LINE.gapEvery * (0.5 + rand());
      at += LINE.gap;
    }
    free = Math.max(free, at);
    waiting.push(data);
    setTimeout(() => send(waiting.shift()!), free - t);
  };
}
