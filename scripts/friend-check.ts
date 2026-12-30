import { WebSocket } from 'ws';
import { siteSettings } from '../server/settings.ts';
import { openSite } from '../server/site.ts';
import { openPage, type Page } from './browser.ts';
import { PHONE } from './pretendPhone.ts';
import { ONLY_RELAY, onlyRelay, relayAt, WAY } from './tryRelay.ts';

/**
 * The direct line to a friend's screen for real: a match in one browser, shown in a second one whose line by the server is slow and uneven (`line=slow`), without the
 * direct line and with it; and the friend's phone in the same way. With RELAY (tryRelay.ts) the same by the relay. After `npm run build`: `node --experimental-transform-types --no-warnings scripts/friend-check.ts [--gpu]`.
 * `--gpu`: the second screen is drawn by the graphics card; look at its memory first.
 */
const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
async function until(what: string, ok: () => Promise<unknown> | unknown, ms = 20_000): Promise<void> {
  for (const end = Date.now() + ms; !(await ok()); await sleep(80)) if (Date.now() > end) throw new Error(`waited for ${what}`);
}
const gpu = process.argv.includes('--gpu');
const PASS = 'friend-check-secret';
const site = await openSite({ dist: 'dist', apk: '/nonexistent.apk', port: 0, settings: { ...siteSettings({ SITE_OPEN: 'yes', SITE_ADDRESS_HEADER: 'none', SITE_ROOMS_EACH: '20', SITE_CONNECTIONS_EACH: '200', SITE_STUN: '34780' }, PASS), relay: relayAt } });
const at = `http://127.0.0.1:${site.port}/`;
let bad = 0;
const check = (what: string, ok: boolean, more: unknown = ''): void => { console.log(`${ok ? 'ok   ' : 'WRONG'}  ${what} ${more}`); if (!ok) bad++; };
const press = (p: Page, l: string): Promise<boolean> => p.run(`(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.querySelector('.tile-name') ?? x).textContent === ${JSON.stringify(l)} && !x.disabled && x.checkVisibility()); b?.click(); return !!b; })()`);
const front = async (p: Page): Promise<void> => { await until('the title', () => p.run("!!document.querySelector('.front-go')")); };
const label = (p: Page): Promise<string> => p.run("document.querySelector('.fps')?.innerText ?? ''");
const socks: WebSocket[] = [];
const host = await openPage(`${at}#try=${PASS}`, { width: 200, height: 200 });
let friend: Page | null = null;
let phone: Page | null = null;
const chip = (name: string): Promise<string> => host.run(`[...document.querySelectorAll('.chips > *')].map((x) => x.innerText.replace(/\\s+/g, ' ')).find((x) => x.startsWith('${name}')) ?? ''`);
try {
  await front(host);
  if (onlyRelay) await host.run(ONLY_RELAY);
  await host.run("document.querySelector('.front-go').click()");
  await until('the room', () => host.run("!!document.querySelector('.bar-link')?.value"));
  const u = new URL(await host.run<string>("document.querySelector('.bar-link').value"));
  const [room, key] = [u.searchParams.get('room'), u.searchParams.get('key')];
  for (const name of ['Ann', 'Budi']) {
    const w = new WebSocket(`ws://127.0.0.1:${site.port}/ws?key=${key}`);
    socks.push(w);
    w.on('error', () => {});
    w.on('open', () => w.send(JSON.stringify({ type: 'join', v: 4, room, name, clientId: `p-${name}`, device: { model: 'P', android: '16', app: '1.19' } })));
    w.on('message', (d) => { const m = JSON.parse(d.toString()); if (m.type === 'joined') w.send('{"type":"ready"}'); if (m.type === 'ping') w.send(JSON.stringify({ type: 'pong', id: m.id, h0: m.h0, p: performance.now() })); });
  }
  friend = await openPage(`${at}${u.search}&line=slow`, { width: 480, height: 357, gpu });
  await front(friend);
  // How late it shows the match, as it tells the page of the match; and off at first.
  await friend.run("(() => { localStorage.setItem('friendDirect', 'off'); const send = WebSocket.prototype.send; window.late = []; WebSocket.prototype.send = function (d) { try { const m = JSON.parse(d); if (m.type === 'got') late.push(m.late); } catch {} return send.call(this, d); }; })()");
  await friend.run('location.reload()');
  await sleep(1500);
  await front(friend);
  await friend.run("(() => { const send = WebSocket.prototype.send; window.late = []; WebSocket.prototype.send = function (d) { try { const m = JSON.parse(d); if (m.type === 'got') late.push(m.late); } catch {} return send.call(this, d); }; window.small = 0; const RTC = RTCPeerConnection; window.RTCPeerConnection = class extends RTC { constructor(...a) { super(...a); this.addEventListener('datachannel', ({ channel }) => channel.addEventListener('message', (e) => { if (e.data instanceof ArrayBuffer) window.small++; })); } }; document.querySelector('.front-go').click(); })()");
  if (onlyRelay) await friend.run(ONLY_RELAY);
  await until('its lobby', () => friend!.run("!!document.querySelector('.direct-line')"));
  if (process.env.OUT) await friend.shot(`${process.env.OUT}/friend-lobby2.png`);
  // The friend's own phone, by the code on their screen: its way by the server is as slow.
  await until('its code', async () => /^[A-Z]{4}$/.test(await friend!.run("document.querySelector('.room-code').textContent")));
  const code = await friend.run<string>("document.querySelector('.room-code').textContent");
  phone = await openPage(`${at}kept`, { width: 200, height: 200, flags: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  await until('its page', () => phone!.run("document.readyState === 'complete'"));
  await phone.run(PHONE(key!, code, 'Cici', onlyRelay));
  await friend.run("(window.on = document.querySelectorAll('.direct-line button')[1], 0)"); // the lobby is not on the page in a match

  await until('Last Shell', () => press(host, 'Last Shell'));
  await until('friends', async () => { await press(host, 'Play it'); return press(host, 'Friends'); });
  await until('start', () => press(host, 'Start match'));
  await until('the match', async () => { await press(host, 'Play anyway'); await press(host, 'Go'); return host.run("!document.querySelector('.hud').hidden"); }, 40_000);
  await until('the match at the other screen', () => friend!.run("!document.querySelector('.hud').hidden"), 40_000);
  const lateNow = async (sec: number): Promise<number> => { await friend!.run('late.length = 0'); await sleep(sec * 1000); return friend!.run('Math.round([...late].sort((a, b) => a - b)[late.length >> 1])'); };
  await sleep(6000);
  const without = await lateNow(5);
  const before = await chip('Cici');
  check('the friend\u2019s phone by the server only', before !== '' && !WAY.test(before), before);
  check('by the server only', !WAY.test(await label(friend)), `${without} ms late; host ${await label(host)}, friend ${await label(friend)}`);

  await friend.run('(on.click(), 0)');
  await until('the direct line', async () => WAY.test(await label(friend!)), 15_000);
  await sleep(11_000); // what came late before is remembered for 10 s, and the picture catches up slowly
  const withIt = await lateNow(5);
  // The page of the match is drawn by the processor here: with 8 pictures a second no line could do better than about 270 ms, with 30 or more it is 100.
  check('with the direct line it is sooner', withIt < without - 20, `${withIt} ms late; friend ${await label(friend)}`);
  await until('the line of the friend\u2019s phone', async () => WAY.test(await chip('Cici')), 15_000);
  await sleep(2500);
  const now = await chip('Cici');
  const ms = (x: string): number => Number(/(\d+) ms/.exec(x)?.[1] ?? 0);
  check('the friend\u2019s phone comes by their screen', ms(now) < ms(before) - 50, now);
  const small = await friend.run<number>('window.small');
  check('the moments come small on the direct line', small > 50, `${small} of them`);
  check('no errors', ![...host.said, ...friend.said].some((s) => s.startsWith('ERROR')), [...host.said, ...friend.said].filter((s) => s.startsWith('ERROR'))[0] ?? '');
  if (process.env.OUT) await friend.shot(`${process.env.OUT}/friend-direct.png`);
} catch (e) {
  check((e as Error).message, false, [...host.said.slice(-2), ...(friend?.said.slice(-2) ?? [])].join(' | '));
} finally {
  for (const s of socks) s.close();
  host.close();
  friend?.close();
  phone?.close();
  await site.close();
}
setTimeout(() => process.exit(bad ? 1 : 0), 600);
