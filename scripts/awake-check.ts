import { execFileSync, spawn } from 'node:child_process';
import { connect } from 'node:net';
import { lookup } from 'node:dns/promises';
import { openPage } from './browser.ts';

/**
 * Can a page keep the Wi-Fi of its computer awake? The page of a match on the public site says a small word every so many ms (to a phone that is not there: any version of the
 * server takes that and drops it), and beside it is measured how long the way to that server takes. Worth something with the Wi-Fi's power saving on, and once more with it off.
 * `node --experimental-transform-types --no-warnings scripts/awake-check.ts [name]`. About a minute and a half.
 */
const name = process.argv[2] ?? 'dolanan.syams.id';
/** `every`: ms between two words of the page; `answered`: the server says something back each time, as to one that it does not know. `router`: instead the router is pinged by a program, which is known to help. */
interface Way { name: string; every: number; answered?: true; router?: true }
const EVERY: readonly Way[] = [
  { name: 'nothing said', every: 0 }, { name: 'router pinged, 20 ms', every: 0, router: true },
  { name: 'words, 25 ms', every: 25 }, { name: 'answered, 50 ms', every: 50, answered: true }, { name: 'answered, 20 ms', every: 20, answered: true },
];
const ROUNDS = 3;
const SECONDS = 7;
const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
const at = (await lookup(name, 4)).address;
const trip = (): Promise<number | null> => new Promise((done) => {
  const began = performance.now();
  const s = connect({ host: at, port: 443, timeout: 3000 }, () => { done(performance.now() - began); s.destroy(); });
  s.on('error', () => done(null)).on('timeout', () => { s.destroy(); done(null); });
});
const card = execFileSync('sh', ['-c', "iw dev | awk '$1==\"Interface\"{print $2; exit}'"], { encoding: 'utf8' }).trim();
const saving = execFileSync('iw', ['dev', card, 'get', 'power_save'], { encoding: 'utf8' }).trim();
const page = await openPage(`https://${name}/`, { width: 200, height: 200 });
try {
  for (let i = 0; i < 100 && !(await page.run("!!document.querySelector('.front-go')")); i++) await sleep(100);
  await page.run("(() => { const S = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { window.line = this; return S.call(this, d); }; document.querySelector('.front-go').click(); })()");
  for (let i = 0; i < 100 && !(await page.run('window.line?.readyState === 1')); i++) await sleep(100);
  // By a worker, so that a page that draws with the processor is as even as one with a graphics card.
  await page.run(`(() => { const w = new Worker(URL.createObjectURL(new Blob(['let t; onmessage = (e) => { clearInterval(t); if (e.data) t = setInterval(() => postMessage(0), e.data); }'])));
    window.said = 0; w.onmessage = () => { said++; line.send(answered ? '{"type":"x"}' : '{"type":"toPhone","clientId":"nobody","msg":{"type":"ping","id":1,"h0":1}}'); }; window.every = (ms, a) => { window.answered = a; w.postMessage(ms); }; })()`);
  const router = execFileSync('sh', ['-c', "ip route show default | awk '{print $3; exit}'"], { encoding: 'utf8' }).trim();
  const all = new Map<Way, number[]>(EVERY.map((e) => [e, []]));
  const said = new Map<Way, number>();
  for (let r = 0; r < ROUNDS; r++) {
    for (const e of EVERY) {
      await page.run(`(said = 0, every(${e.every}, ${e.answered === true}), 0)`);
      const ping = e.router ? spawn('ping', ['-i', '0.02', '-q', router], { stdio: 'ignore' }) : null;
      await sleep(400);
      for (const end = Date.now() + SECONDS * 1000; Date.now() < end; await sleep(230)) { const ms = await trip(); if (ms !== null) all.get(e)!.push(ms); }
      ping?.kill();
      said.set(e, (said.get(e) ?? 0) + await page.run<number>('said'));
    }
  }
  console.log(`${card}: ${saving}`);
  for (const e of EVERY) {
    const v = all.get(e)!.sort((a, b) => a - b);
    const q = (p: number): string => (v[Math.min(v.length - 1, Math.floor(v.length * p))] ?? NaN).toFixed(0).padStart(4);
    console.log(`${e.name.padEnd(22)}usually ${q(0.5)} ms, worst tenth ${q(0.9)}, worst ${q(1)}   (${v.length} times; ${((said.get(e) ?? 0) / ROUNDS / SECONDS).toFixed(0)} words a second)`);
  }
} finally {
  page.close();
}
setTimeout(() => process.exit(0), 400);
