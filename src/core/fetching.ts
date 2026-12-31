/** A game's own code could not be fetched. Many a browser remembers that, and then no other try helps until the page is loaded again. */
export class NoCode extends Error {}
/** What helps then, set by the page: loads it again if that is of use. */
export const again: { load: (() => Promise<void>) | null } = { load: null };
/** So many tries first: it may only have been the line. */
const TRIES = 2;

/** After a sport could not be fetched. */
const RETRY_MS = 3000;

/**
 * Gets a sport ready, trying again and again for as long as it is `wanted`. `failed`: it could not be fetched this time.
 * False when it is not wanted any more.
 */
export async function untilFetched(g: { name: string; load?: () => Promise<void> }, wanted: () => boolean, failed: () => void, waitMs = RETRY_MS): Promise<boolean> {
  let without = 0;
  while (wanted()) {
    try {
      await g.load?.();
      break;
    } catch (err) {
      console.error(`${g.name} could not be loaded`, err);
      if (!wanted()) break;
      failed();
      if (err instanceof NoCode && ++without >= TRIES) await again.load?.();
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  return wanted();
}
