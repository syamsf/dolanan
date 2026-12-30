import { createServer, request } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { siteSettings } from '../server/settings.ts';
import { openSite } from '../server/site.ts';
import { openPage, type Page } from './browser.ts';
import { PHONE } from './pretendPhone.ts';

/**
 * Does the page say what is wrong with a line? Its way to the server is made to wobble, as by a Wi-Fi that dozes, and later is not any more; and a phone has an old app. It is drawn
 * by the graphics card, as a page that is busy drawing says nothing of its line: look at the card's memory first. After `npm run build`:
 * `node --experimental-transform-types --no-warnings scripts/line-check.ts`. `OUT`: a folder for pictures.
 */
const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
async function until(what: string, ok: () => Promise<unknown> | unknown, ms = 20_000): Promise<void> {
  for (const end = Date.now() + ms; !(await ok()); await sleep(100)) if (Date.now() > end) throw new Error(`waited for ${what}`);
}
let bad = 0;
const check = (what: string, ok: boolean, more: unknown = ''): void => { console.log(`${ok ? 'ok   ' : 'WRONG'}  ${what} ${more}`); if (!ok) bad++; };
const PASS = 'line-check-secret';
const site = await openSite({ dist: 'dist', apk: '/no.apk', port: 0, settings: siteSettings({ SITE_OPEN: 'yes', SITE_ADDRESS_HEADER: 'none' }, PASS) });

/** Stands before the site: 15 ms each way, and now and then `more`. In order, as TCP is. Or it dozes: what comes after a while without anything waits. */
let more = 90;
const dozes = process.argv.includes('--doze');
const front = createServer((q, r) => { q.pipe(request({ port: site.port, path: q.url, method: q.method, headers: q.headers }, (a) => { r.writeHead(a.statusCode!, a.headers); a.pipe(r); })); });
new WebSocketServer({ server: front }).on('connection', (c, q) => {
  const up = new WebSocket(`ws://127.0.0.1:${site.port}${q.url}`);
  let last = 0;
  const slept = (): number => { const idle = performance.now() - last; last = performance.now(); return idle > 60 ? 40 + Math.random() * 60 : 0; };
  const lane = (to: WebSocket): ((d: unknown) => void) => { let free = 0; return (d) => { const at = Math.max(free, performance.now() + 15 + (dozes ? slept() : Math.floor(Date.now() / 1000) % 4 === 0 ? more / 2 : 0)); free = at; setTimeout(() => { if (to.readyState === 1) to.send(String(d)); }, at - performance.now()); }; };
  const [out, back] = [lane(up), lane(c)];
  const wait: unknown[] = [];
  up.on('open', () => wait.splice(0).forEach(out)).on('message', back).on('close', () => c.close()).on('error', () => {});
  c.on('message', (d) => (up.readyState === 1 ? out(d) : wait.push(d))).on('close', () => up.close());
});
await new Promise<void>((r) => { front.listen(0, '127.0.0.1', r); });
const at = `http://127.0.0.1:${(front.address() as { port: number }).port}/`;
const host = await openPage(`${at}#try=${PASS}`, { width: 1280, height: 720, gpu: true });
let phone: Page | null = null;
const text = (q: string): Promise<string> => host.run(`[...document.querySelectorAll(${JSON.stringify(q)})].filter((x) => x.checkVisibility()).map((x) => x.innerText.replace(/\\s+/g, ' ')).join(' | ')`);
const press = (l: string): Promise<boolean> => host.run(`(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.querySelector('.tile-name') ?? x).textContent === ${JSON.stringify(l)} && !x.disabled && x.checkVisibility()); b?.click(); return !!b; })()`);
const shot = async (name: string): Promise<void> => { if (process.env.OUT) await host.shot(`${process.env.OUT}/${name}.png`); };
try {
  await until('the title', () => host.run("!!document.querySelector('.front-go')"));
  await host.run("document.querySelector('.front-go').click()");
  await until('the room', () => host.run("!!document.querySelector('.bar-link')?.value"));
  const u = new URL(await host.run<string>("document.querySelector('.bar-link').value"));
  phone = await openPage(`${at}kept`, { width: 200, height: 200 });
  await until('its page', () => phone!.run("document.readyState === 'complete'"));
  await phone.run(PHONE(u.searchParams.get('key')!, u.searchParams.get('room')!).replace("app: '1.24'", "app: '1.19'"));
  if (dozes) {
    await host.run("(() => { const send = WebSocket.prototype.send; window.woke = 0; WebSocket.prototype.send = function (d) { if (d === '{\"type\":\"awake\"}') woke++; return send.call(this, d); }; })()");
    await until('the words that wake it', () => host.run('window.woke > 50'), 45_000);
    check('a line that dozes is kept awake', true);
    await sleep(35_000);
    const n = await host.run<number>('window.woke');
    await sleep(2000);
    check('that helps, so it goes on, and nobody is warned', await host.run<number>('window.woke') > n + 50 && !/unsteady/.test(await text('.slow-note')), await text('.slow-note'));
    throw new Error('done');
  }
  await until('the word on the old app', async () => /Old app/.test(await text('.seat-human')), 15_000);
  check('the seat says that the app is old', true, await text('.seat-human'));
  await until('the notice', async () => /unsteady/.test(await text('.slow-note')), 100_000);
  check('the lobby says that the connection is unsteady', true, await text('.slow-note'));
  await shot('line-lobby');
  await press('What helps');
  check('and what helps', /closer to the router/.test(await text('.slow-over')), (await text('.slow-over')).slice(0, 170));
  await sleep(300);
  await shot('line-card');
  await press('Close');
  await until('bowling', () => press('Bowling'));
  await until('solo', () => press('Solo'));
  await until('start', () => press('Start match'));
  await until('the match', async () => { await press('Play anyway'); await press('Go'); return host.run("!document.querySelector('.hud').hidden"); }, 40_000);
  await until('the label', async () => /fps \u00b7 \d+ ms/.test(await text('.chips')), 15_000);
  check('the labels say both', /Old app/.test(await text('.chips')), await text('.chips'));
  await shot('line-match');
  more = 0;
  await until('its end', async () => host.run("!!document.querySelector('.fps .dot-green')"), 50_000);
  check('and it is over once the line is steady', true, await text('.chips'));
  check('no errors', !host.said.some((s) => s.startsWith('ERROR')), host.said.filter((s) => s.startsWith('ERROR'))[0] ?? '');
} catch (e) {
  if ((e as Error).message !== 'done')
  check((e as Error).message, false, `${await text('.chips, .slow-note').catch(() => '')} ${host.said.slice(-2).join(' | ')}`);
} finally {
  host.close();
  phone?.close();
  front.close();
  site.close();
}
setTimeout(() => process.exit(bad ? 1 : 0), 600);
