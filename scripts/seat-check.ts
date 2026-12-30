import { WebSocket } from 'ws';
import { siteSettings } from '../server/settings.ts';
import { openSite } from '../server/site.ts';
import { openPage, type Page } from './browser.ts';

/**
 * A friend's page goes in the middle of a match and is opened again: do they get their seat back? For real, in browsers. Three matches beside each other, about a minute.
 * After `npm run build`: `node --experimental-transform-types --no-warnings scripts/seat-check.ts [reload|tab|other]`.
 */
const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
async function until(what: string, ok: () => Promise<unknown> | unknown, ms = 20_000): Promise<void> {
  for (const end = Date.now() + ms; !(await ok()); await sleep(80)) if (Date.now() > end) throw new Error(`waited for ${what}`);
}
const comes = (ok: () => Promise<unknown>, ms: number): Promise<boolean> => until('', ok, ms).then(() => true, () => false);
const PASS = 'seat-check-secret';
const site = await openSite({ dist: 'dist', apk: '/nonexistent.apk', port: 0, settings: siteSettings({ SITE_OPEN: 'yes', SITE_ADDRESS_HEADER: 'none', SITE_ROOMS_EACH: '20', SITE_CONNECTIONS_EACH: '200' }, PASS) });
const at = `http://127.0.0.1:${site.port}/`;
let bad = 0;
const check = (what: string, ok: boolean, more: unknown = ''): void => { console.log(`${(performance.now() / 1000).toFixed(0).padStart(3)} s  ${ok ? 'ok   ' : 'WRONG'}  ${what} ${more}`); if (!ok) bad++; };
const press = (p: Page, l: string): Promise<boolean> => p.run(`(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.querySelector('.tile-name') ?? x).textContent === ${JSON.stringify(l)} && !x.disabled && x.checkVisibility()); b?.click(); return !!b; })()`);
/** At the title. Without `drawn` nothing is painted from here on: the processor does that so slowly that the match's own clock would crawl. */
const front = async (p: Page, drawn = false): Promise<void> => {
  await until('the title', () => p.run("!!document.querySelector('.front-go')"));
  if (!drawn) await p.run("(() => { for (const n of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) WebGL2RenderingContext.prototype[n] = () => {}; })()");
};
/** Remembers what the page is told about the match, and goes in. */
const enter = async (p: Page, drawn = false): Promise<void> => {
  await front(p, drawn);
  await p.run("(() => { const W = WebSocket; window.WebSocket = class extends W { constructor(...a) { super(...a); this.addEventListener('message', (e) => { try { const m = JSON.parse(e.data); if (m.type === 'about') window.about = m.about; if (m.type === 'screenJoined') window.code = m.room; } catch {} }); } }; document.querySelector('.front-go').click(); })()");
  await until('its code', () => p.run("/^[A-Z]{4}$/.test(window.code ?? '') && !!window.about"));
};
/** Someone in front of it plays. */
const seated = (p: Page): Promise<boolean> => p.run('(window.about?.here ?? []).length > 0');
const shows = (p: Page): Promise<boolean> => p.run("[...document.querySelectorAll('img')].some((x) => x.src.startsWith('data:image') && x.checkVisibility())");
const shot = async (p: Page, name: string): Promise<void> => { if (process.env.OUT) await p.shot(`${process.env.OUT}/${name}.png`); };
const socks: WebSocket[] = [];
function phone(key: string, room: string, name: string): void {
  const w = new WebSocket(`ws://127.0.0.1:${site.port}/ws?key=${key}`);
  socks.push(w);
  w.on('error', () => {});
  w.on('open', () => w.send(JSON.stringify({ type: 'join', v: 4, room, name, clientId: `p-${name}`, device: { model: 'P', android: '16', app: '1.19' } })));
  w.on('message', (d) => { const m = JSON.parse(d.toString()); if (m.type === 'joined') w.send('{"type":"ready"}'); if (m.type === 'ping') w.send(JSON.stringify({ type: 'pong', id: m.id, h0: m.h0, p: performance.now() })); });
}

interface Match { link: string; key: string; friend: Page; open(p: Page): void; taken(): Promise<void> }
/** A match between Ann at the first screen and Cici at a friend's; then `go`. */
async function match(name: string, go: (m: Match) => Promise<void>): Promise<void> {
  const pages: Page[] = [];
  try {
    const host = await openPage(`${at}#try=${PASS}`, { width: 200, height: 200 });
    pages.push(host);
    await front(host);
    await host.run("document.querySelector('.front-go').click()");
    await until('the room', () => host.run("!!document.querySelector('.bar-link')?.value"));
    const u = new URL(await host.run<string>("document.querySelector('.bar-link').value"));
    const [room, key] = [u.searchParams.get('room')!, u.searchParams.get('key')!];
    phone(key, room, 'Ann');
    const link = `${at}${u.search}`;
    const friend = await openPage(link, { width: 240, height: 180 });
    pages.push(friend);
    await enter(friend);
    phone(key, await friend.run('window.code'), 'Cici');
    await until('Badminton', () => press(host, 'Badminton'));
    await until('one against one', async () => { await press(host, 'Play it'); return press(host, 'Versus'); });
    await until('start', () => press(host, 'Start match'));
    await until('the match', async () => { await press(host, 'Play anyway'); await press(host, 'Go'); return host.run("!document.querySelector('.hud').hidden"); }, 40_000);
    await until('their seat', () => seated(friend), 40_000);
    // Its clock is slow when the processor draws, so what it says is waited for.
    const waits = (): Promise<boolean> => host.run("[...document.querySelectorAll('.hud .wait')].some((x) => x.checkVisibility() && x.textContent.includes('Cici'))");
    const taken = async (): Promise<void> => {
      await until('the match to wait for them', waits, 15_000);
      await until('the computer to take over', async () => !(await waits()), 40_000);
    };
    await go({ link, key, friend, open: (p) => { pages.push(p); }, taken });
    const wrong = pages.flatMap((p) => p.said).filter((s) => s.startsWith('ERROR'));
    check(`${name}: no errors`, wrong.length === 0, wrong[0]);
  } catch (e) {
    check(`${name}: ${(e as Error).message}`, false, pages.map((p) => p.said.slice(-2)).join(' | '));
  } finally {
    for (const p of pages) p.close();
  }
}
const all: Record<string, () => Promise<void>> = {
  reload: () => match('reload', async ({ friend }) => {
    await friend.run('location.reload()');
    await sleep(1000);
    await enter(friend);
    check('the page was loaded anew at once: they play on', await comes(() => seated(friend), 15_000));
  }),
  tab: () => match('tab', async ({ friend, link, taken }) => {
    const blank = await friend.tab('about:blank');
    await friend.leave();
    await taken();
    const again = await blank.tab(link);
    await enter(again, !!process.env.OUT);
    check('the link was opened in a new tab, after the computer took over: they get their seat back', await comes(() => seated(again), 25_000));
    await shot(again, 'tab');
    const second = await blank.tab(link);
    await enter(second);
    await sleep(2000);
    check('one more tab beside it is a screen of its own', (await seated(again)) && !(await seated(second)));
  }),
  other: () => match('other', async ({ friend, link, key, open, taken }) => {
    friend.close();
    await taken();
    const other = await openPage(link, { width: 960, height: 600 });
    open(other);
    await enter(other, !!process.env.OUT);
    check('in another browser there is a code to scan', await comes(() => shows(other), 6000));
    await shot(other, 'other');
    phone(key, await other.run('window.code'), 'Cici');
    check('once that is done, they have their seat back', await comes(() => seated(other), 25_000));
    check('and the code is gone', await comes(async () => !(await shows(other)), 3000));
  }),
};
const asked = process.argv.slice(2);
await Promise.all(Object.entries(all).filter(([n]) => asked.length === 0 || asked.includes(n)).map(([, f]) => f()));
for (const s of socks) s.close();
await site.close();
setTimeout(() => process.exit(bad ? 1 : 0), 600);
