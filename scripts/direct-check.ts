import { WebSocket } from 'ws';
import { siteSettings } from '../server/settings.ts';
import { openSite } from '../server/site.ts';
import { openPage, type Page } from './browser.ts';
import { PHONE } from './pretendPhone.ts';
import { ONLY_RELAY, onlyRelay, relayAt, WAY } from './tryRelay.ts';

/**
 * The direct line for real: the page of a match in one browser, and in another one a pretend phone that joins by the server and answers the offer, as the app does.
 * With RELAY (tryRelay.ts) the same by the relay. After `npm run build`: `node --experimental-transform-types --no-warnings scripts/direct-check.ts`. It fails when the line does not come up, when something counts twice
 * or not at all, or when cutting the line stops anything.
 */
const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
async function until(what: string, ok: () => Promise<unknown> | unknown, ms = 20_000): Promise<void> {
  for (const end = Date.now() + ms; !(await ok()); await sleep(80)) if (Date.now() > end) throw new Error(`waited for ${what}`);
}
const PASS = 'direct-check-secret';
const site = await openSite({ dist: 'dist', apk: '/nonexistent.apk', port: 0, settings: { ...siteSettings({ SITE_OPEN: 'yes', SITE_ADDRESS_HEADER: 'none', SITE_ROOMS_EACH: '20', SITE_CONNECTIONS_EACH: '200' }, PASS), relay: relayAt } });
const at = `http://127.0.0.1:${site.port}/`;

let phone: Page | null = null;
const host = await openPage(`${at}#try=${PASS}`, { width: 480, height: 357 });
let bad = 0;
const check = (what: string, ok: boolean, more: unknown = ''): void => { console.log(`${ok ? 'ok   ' : 'WRONG'}  ${what} ${more}`); if (!ok) bad++; };
const press = (l: string): Promise<boolean> => host.run(`(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.querySelector('.tile-name') ?? x).textContent === ${JSON.stringify(l)} && !x.disabled && x.checkVisibility()); b?.click(); return !!b; })()`);
const label = (): Promise<string> => host.run("[...document.querySelectorAll('.chips > *')].map((x) => x.innerText.replace(/\\s+/g, ' ')).join(', ')");
try {
  await until('the title', () => host.run("!!document.querySelector('.front-go')"));
  await host.run("document.querySelector('.front-go').click()");
  if (onlyRelay) await host.run(ONLY_RELAY);
  await until('the room', () => host.run("!!document.querySelector('.bar-link')?.value"));
  const u = new URL(await host.run<string>("document.querySelector('.bar-link').value"));
  phone = await openPage(`${at}kept`, { width: 320, height: 240, flags: ['--disable-features=WebRtcHideLocalIpsWithMdns'] }); // an app says its address
  await until('its page', () => phone!.run("document.readyState === 'complete'"));
  await phone.run(PHONE(u.searchParams.get('key')!, u.searchParams.get('room')!, 'Ann', onlyRelay));
  const began = Date.now();
  await until('the direct line', () => phone!.run('p.direct'));
  check('the direct line comes up', true, `after ${Date.now() - began} ms`);

  await until('tennis', () => press('Tennis'));
  await until('versus', () => press('Versus'));
  const team = (): Promise<string> => host.run("/colour-(\\d)/.exec(document.querySelector('.seat-human')?.className ?? '')?.[1] ?? 'none'");
  await phone.run('p.pick(0, 90)');
  await until('the orange side', async () => await team() === '0');
  await phone.run('(p.pick(1, 1500), p.pick(0, 90), 0)');
  await sleep(2600);
  check('what came by both ways counts once', await team() === '0', '(a late copy would have moved them to blue)');
  await phone.run('p.dead = true');
  await phone.run('p.pick(1, 90)');
  await until('the blue side', async () => await team() === '2', 4000);
  check('what the direct line lost counts by the server', true);
  await phone.run('p.dead = false');

  await until('bowling', () => press('Bowling'));
  await until('solo', () => press('Solo'));
  await until('start', () => press('Start match'));
  await until('the match', async () => await press('Play anyway') || await press('Go') || await host.run("!document.querySelector('.hud').hidden"), 40_000);
  await until('the match', async () => { await press('Go'); return host.run("!document.querySelector('.hud').hidden"); }, 40_000);
  await until('the label', async () => WAY.test(await label()), 10_000);
  check('the label says so', true, await label());

  await phone.run('p.dead = true');
  await until('the server to take over', async () => !WAY.test(await label()), 8000);
  check('without the line the label is that of the server again', /Ann \d+ ms/.test(await label()), await label());
  check('no errors on the page', !host.said.some((s) => s.startsWith('ERROR')), host.said.filter((s) => s.startsWith('ERROR'))[0] ?? '');
} catch (e) {
  check((e as Error).message, false, `${await label().catch(() => '')} ${host.said.slice(-3).join(' | ')} ${phone?.said.slice(-3).join(' | ') ?? ''}`);
} finally {
  host.close();
  phone?.close();
  await site.close();
}
setTimeout(() => process.exit(bad ? 1 : 0), 600);
