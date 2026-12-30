import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const storage = (): Pick<Storage, 'getItem' | 'setItem'> => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
};
/** The locks of a browser: a tab keeps its own until it closes. */
class Locks {
  private readonly held = new Map<string, object>();
  private queue: { name: string; tab: object; go(): void }[] = [];
  of(tab: object) {
    return { request: async (name: string, a: { ifAvailable?: boolean } | ((l: object | null) => unknown), b?: (l: object | null) => unknown) => {
      const [now, go] = typeof a === 'function' ? [false, a] : [a.ifAvailable === true, b!];
      if (!this.held.has(name)) { this.held.set(name, tab); return go({}); }
      if (now) return go(null);
      this.queue.push({ name, tab, go: () => void go({}) });
    } };
  }
  closed(tab: object): void {
    for (const [name, t] of this.held) if (t === tab) this.held.delete(name);
    for (const q of this.queue) if (!this.held.has(q.name)) { this.held.set(q.name, q.tab); q.go(); }
    this.queue = this.queue.filter((q) => this.held.get(q.name) !== q.tab);
  }
}

let shared: ReturnType<typeof storage>;
let locks: Locks | null;
beforeEach(() => { shared = storage(); locks = new Locks(); });
afterEach(() => { vi.unstubAllGlobals(); });

/** A page of the friend's in a tab; `own`: what the tab has kept, when it is loaded anew. */
async function page(room: string, own = storage(), tab: object = {}) {
  vi.resetModules();
  vi.stubGlobal('sessionStorage', own);
  vi.stubGlobal('localStorage', shared);
  vi.stubGlobal('navigator', locks ? { locks: locks.of(tab) } : {});
  const { screenSecret } = await import('../../src/core/net.ts');
  return { id: await screenSecret(room), own, tab };
}

it('a new tab goes on as the screen that was closed', async () => {
  const a = await page('ABCD');
  locks!.closed(a.tab);
  expect((await page('ABCD')).id).toBe(a.id);
});

it('a tab beside one that is still open is a screen of its own', async () => {
  const a = await page('ABCD');
  expect((await page('ABCD')).id).not.toBe(a.id);
});

it('in another room it is another screen', async () => {
  const a = await page('ABCD');
  locks!.closed(a.tab);
  expect((await page('EFGH')).id).not.toBe(a.id);
});

it('a page that is loaded anew stays what it was, and keeps others out', async () => {
  const a = await page('ABCD');
  const again = await page('ABCD', a.own); // before the browser has noticed that the old page went
  expect(again.id).toBe(a.id);
  locks!.closed(a.tab);
  expect((await page('ABCD')).id).not.toBe(a.id);
});

it('asked twice, it says the same', async () => {
  const own = storage();
  const tab = {};
  const a = await page('ABCD', own, tab);
  expect((await page('ABCD', own, tab)).id).toBe(a.id);
});

it('where a browser has no locks, as at home without https, every tab is a screen of its own', async () => {
  locks = null;
  const a = await page('ABCD');
  expect(a.id).toMatch(/^[0-9a-f]{32}$/);
  expect((await page('ABCD')).id).not.toBe(a.id);
  expect((await page('ABCD', a.own)).id).toBe(a.id);
});

it('a browser that forbids to keep anything still gets one', async () => {
  const no = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
  shared = no;
  expect((await page('ABCD', no)).id).toMatch(/^[0-9a-f]{32}$/);
});
