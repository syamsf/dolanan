/**
 * A tab left open on the title goes on running the game as it was when it was opened, also after the server was started again
 * with a newer one. Phones and server are then ahead of the page, and what is new in them is lost without a word.
 */

const KEY = 'reloadedFor';
const LONGEST_MS = 2000;

/** The program a page runs, by the address of its script; null when it names none. */
export function programOf(html: string): string | null {
  const tag = /<script\b[^>]*\btype="module"[^>]*>/.exec(html)?.[0];
  return (tag && /\bsrc="([^"]+)"/.exec(tag)?.[1]) ?? null;
}

/** Whether to reload for `served`. Only once for each: a page that stays as it was must still be of use. */
export function shouldReload(own: string | null, served: string | null, memory: Pick<Storage, 'getItem' | 'setItem'>): boolean {
  if (!own || !served || own === served || memory.getItem(KEY) === served) return false;
  memory.setItem(KEY, served);
  return true;
}

/** Runs `go`, or reloads the page when the server has a newer one. When that cannot be told, it goes on. */
export async function whenFresh(go: () => void): Promise<void> {
  let old = false;
  try {
    const page = await fetch(location.href, { cache: 'no-store', signal: AbortSignal.timeout(LONGEST_MS) });
    const own = document.querySelector('script[type="module"][src]')?.getAttribute('src') ?? null;
    old = page.ok && shouldReload(own, programOf(await page.text()), sessionStorage);
  } catch { /* no answer, or no storage */ }
  if (old) location.reload();
  else go();
}

const AGAIN = 'reloadedAt';
const ONCE_MS = 60_000;
/** Whether to load the page again now: not over and over. */
export function mayReload(now: number, memory: Pick<Storage, 'getItem' | 'setItem'>): boolean {
  if (now - Number(memory.getItem(AGAIN) ?? -ONCE_MS) < ONCE_MS) return false;
  memory.setItem(AGAIN, String(now));
  return true;
}
/** A game's code cannot be fetched though the server is there: this page is older than what is served, or the browser remembers a try that failed. The room outlives it. */
export async function loadAgain(): Promise<void> {
  try {
    const page = await fetch(location.href, { cache: 'no-store', signal: AbortSignal.timeout(LONGEST_MS) });
    if (page.ok && mayReload(Date.now(), sessionStorage)) location.reload();
  } catch { /* no answer: it is the line, so another try may do */ }
}
