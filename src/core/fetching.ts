/** After a sport could not be fetched. */
const RETRY_MS = 3000;

/**
 * Gets a sport ready, trying again and again for as long as it is `wanted`. `failed`: it could not be fetched this time.
 * False when it is not wanted any more.
 */
export async function untilFetched(g: { name: string; load?: () => Promise<void> }, wanted: () => boolean, failed: () => void, waitMs = RETRY_MS): Promise<boolean> {
  while (wanted()) {
    try {
      await g.load?.();
      break;
    } catch (err) {
      console.error(`${g.name} could not be loaded`, err);
      if (!wanted()) break;
      failed();
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  return wanted();
}
