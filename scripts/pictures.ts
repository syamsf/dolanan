import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { siteSettings } from '../server/settings.ts';
import { openSite } from '../server/site.ts';
import { GAMES } from '../src/games/index.ts';
import { openPage } from './browser.ts';

/**
 * The pictures of a game for the wall, taken from the game itself, after `npm run build`:
 *   npm run pictures -- <game> [--gpu]                                       8 pictures of it playing by itself, into .pictures/<game>/
 *   npm run pictures -- <game> <picture> <x> <y> <zoom> [<x> <y> <zoom>]     cuts tile.jpg, and with three more numbers panel.jpg, out of one and puts them beside the game
 * `x`, `y`: the middle of what is cut out, 0 to 1. `zoom`: 1 is all of it. `--gpu`: drawn by the graphics card, much quicker.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2).filter((a) => a !== '--gpu');
const gpu = process.argv.includes('--gpu');
const [id = '', file, ...numbers] = args;
const game = GAMES.find((g) => g.id === id);
const at = numbers.map(Number);
if (!game || (file !== undefined && ((at.length !== 3 && at.length !== 6) || at.some((n) => !(n >= 0))))) {
  console.error(`npm run pictures -- <${GAMES.map((g) => g.id).join('|')}> [<picture> <x> <y> <zoom> [<x> <y> <zoom>]]`);
  process.exit(1);
}
const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });

async function take(): Promise<void> {
  if (gpu && Number(execFileSync('nvidia-smi', ['--query-gpu=memory.free', '--format=csv,noheader,nounits'], { encoding: 'utf8' })) < 1500) throw new Error('the graphics card has too little memory left');
  const none = mkdtempSync(join(tmpdir(), 'dolanan-pictures-'));
  const site = await openSite({ dist: join(root, 'dist'), apk: join(none, 'none.apk'), port: 0, settings: siteSettings({}, 'a-pass-for-pictures') });
  const page = await openPage(`http://127.0.0.1:${site.port}/?demo=${id}`, { width: 2560, height: 1527, gpu });
  const folder = join(root, '.pictures', id);
  mkdirSync(folder, { recursive: true });
  try {
    await sleep(gpu ? 6500 : 20_000);
    await page.run("document.head.append(Object.assign(document.createElement('style'), { textContent: '#hud, #screen { visibility: hidden !important; }' }))");
    for (let i = 1; i <= 8; i++) {
      await page.shot(join(folder, `${i}.png`));
      await sleep(1500);
    }
    console.log(`${folder}: 1.png to 8.png`);
  } finally {
    page.close();
    site.close();
    rmSync(none, { recursive: true });
  }
}

/** What is cut out is drawn anew at its size, and as good as it may be within `most` bytes. */
async function cut(): Promise<void> {
  const page = await openPage('about:blank');
  try {
    await page.run(`(async () => { window.img = new Image(); img.src = 'data:image/png;base64,${readFileSync(file!).toString('base64')}'; await img.decode(); })()`);
    for (const [name, [w, h], most, [x, y, zoom]] of [['tile', [640, 480], 60_000, at.slice(0, 3)], ['panel', [1120, 630], 150_000, at.slice(3)]] as const) {
      if (x === undefined) continue;
      const jpg = await page.run<string>(`(() => {
        const [w, h, x, y, zoom] = ${JSON.stringify([w, h, x, y, zoom])};
        const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
        const cw = Math.min(img.width, img.height * w / h) / zoom, ch = cw * h / w;
        const put = (v, room) => Math.min(Math.max(v, 0), room);
        const g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, put(x * img.width - cw / 2, img.width - cw), put(y * img.height - ch / 2, img.height - ch), cw, ch, 0, 0, w, h);
        for (let q = 0.88; ; q -= 0.04) { const s = c.toDataURL('image/jpeg', q).split(',')[1]; if (s.length * 0.75 <= ${most} || q < 0.3) return s; }
      })()`);
      const to = join(root, 'src', 'games', id, `${name}.jpg`);
      writeFileSync(to, Buffer.from(jpg, 'base64'));
      console.log(`${to}: ${Math.round(jpg.length * 0.75 / 1000)} kB`);
    }
  } finally {
    page.close();
  }
}

await (file === undefined ? take() : cut());
await sleep(500);
process.exit(0);
