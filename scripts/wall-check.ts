import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { peoplePlugin } from '../server/people.ts';
import { openPage, type Page } from './browser.ts';

/**
 * Looks at the selector in a real browser, with few games and many, in windows of all sizes, in both languages (tests/pages/wall.ts):
 * `npm run wall:check [-- <folder for pictures> [part of a name]]`. It fails when something is cut off, covered, too small to read, or out of the window.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [folder, only = ''] = process.argv.slice(2);
if (folder) mkdirSync(folder, { recursive: true });

const SIZES = [[1280, 720], [1600, 900], [1920, 1080], [3840, 2160], [900, 700]] as const;
const WAYS = [
  'games=6&people=0&site', 'games=6&people=2&game=bowling&mode=friends', 'games=6&people=2&game=badminton&mode=versus&bench&long&site', 'games=6&people=4&game=badminton&mode=doubles&long&bench', 'games=6&people=2&game=badminton&mode=versus&special&site',
  'games=6&people=4&game=archery&mode=friends&long&site', 'games=6&people=1&game=shell&site', 'games=6&people=1&game=sword&setup', 'games=32&people=2&game=pretend-20&mode=friends&site', 'games=32&people=4&game=tennis&mode=doubles',
  'games=12&people=1&game=pretend-5', 'more&people=2&mode=versus&site&long', 'more&people=2&mode=versus&site&game=badminton', 'more&people=0&game=shell', 'slow=card&people=2&game=bowling&mode=friends', 'slow=match&games=32&people=2&game=pretend-20&mode=friends&site', 'slow=card&go&people=2&game=bowling&mode=friends&site', 'slow=match&help&people=2', 'games=6&people=2&game=badminton&mode=doubles&special&note&site', 'game=badminton&special&people=1&guide=basics', 'game=badminton&special&people=1&guide=items', 'game=badminton&special&people=1&guide=great', 'game=badminton&special&people=1&guide=items&items=12&at=5', 'game=badminton&special&people=1&guide=items&items=24', 'game=badminton&special&people=1&guide=items&items=40&at=9', 'game=bowling&special=items&people=1&guide=basics', 'game=bowling&special=items&people=1&guide=items', 'game=bowling&special=items&people=1&guide=great', 'games=6&people=4&game=bowling&mode=friends&special=items&long&bench&note&site', 'game=archery&special&people=1&guide=basics', 'game=archery&special&people=1&guide=items', 'game=archery&special&people=1&guide=great', 'games=6&people=4&game=archery&mode=friends&special&long&bench&note&site', 'ready&game=bowling', 'ready=guide&game=tennis', 'ready=guide&game=sword',
];

/** In the page: everything that is wrong with it. */
const FAULTS = `(() => {
  const out = [], W = innerWidth, H = innerHeight, narrow = W < 1000;
  const shown = (e) => e.checkVisibility() && e.getClientRects().length > 0;
  const name = (e) => (e.className || e.localName) + ' "' + (e.textContent || '').trim().slice(0, 40) + '"';
  const top = document.querySelector('.more-over:not([hidden]) .more-card, .ready') ?? document.querySelector('.selector');
  if (document.documentElement.scrollWidth > W + 1) out.push('the page is wider than the window');
  for (const e of top.querySelectorAll('*')) {
    if (!shown(e) || e.closest('svg')) continue;
    const s = getComputedStyle(e), r = e.getBoundingClientRect(), text = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
    if (text && parseFloat(s.fontSize) < 13.99) out.push('small, ' + s.fontSize + ': ' + name(e));
    // What ends in an ellipsis does so on purpose, if it is somebody's name.
    if (text && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && s.display !== 'inline' && !/seat-|bench/.test(e.className)) out.push('cut off: ' + name(e));
    if (/^(BUTTON|A|INPUT)$/.test(e.tagName)) {
      const wall = e.closest('.wall, .item-grid')?.getBoundingClientRect();
      const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
      if (wall && (y > wall.bottom || y < wall.top) || (narrow && (y > H || y < 0))) continue; // one scrolls to it
      const at = document.elementFromPoint(x, y);
      if (!at || !(e.contains(at) || at.contains(e))) out.push('covered or outside: ' + name(e) + (at ? ' by ' + name(at) : ''));
      if (r.left < -1 || r.right > W + 1 || (!narrow && (r.top < -1 || r.bottom > H + 1) && !wall)) out.push('sticks out: ' + name(e));
    }
  }
  const box = (sel) => { const e = top.querySelector(sel); return e && shown(e) ? e.getBoundingClientRect() : null; };
  const kids = [...(top.querySelector('.joinbar')?.children ?? []), ...(top.querySelector('.bar-end')?.children ?? []), ...(top.querySelector('.seats')?.children ?? [])].filter(shown);
  for (const a of kids) for (const b of kids) {
    if (a === b || a.contains(b) || b.contains(a)) continue;
    const [p, q] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
    if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1) out.push('on top of each other: ' + name(a) + ' and ' + name(b));
  }
  for (const s of top.querySelectorAll('.seat-name')) if (s.clientWidth < 40) out.push('no room for a name: ' + s.clientWidth + ' px');
  const [side, note] = [box('.wall-side'), box('.slow-note')];
  if (side && note && note.right > side.right + 1) out.push('the word on a slow computer sticks out by ' + Math.round(note.right - side.right));
  const [tile, wall] = [box('.tile[aria-pressed=true]'), box('.wall')];
  if (tile && wall && !narrow && (tile.top < wall.top - 1 || tile.bottom > wall.bottom + 1)) out.push('the chosen tile is out of sight');
  const pic = box('.choice-pic'), choice = box('.choice');
  if (pic && pic.height < (/[?&]note/.test(location.search) ? 110 : 150) * Math.min(W / 1600, H / 900) - 1) out.push('no room for the picture: ' + pic.height);
  const body = box('.guide-body'), held = top.querySelector('.guide-body')?.firstElementChild;
  if (body && !narrow && held.scrollHeight > body.height + 7 * Math.min(W / 1600, H / 900)) // the grid has its room for the marks of the focus outside of it
     out.push('the guide is cut off by ' + Math.round(held.scrollHeight - body.height));
  const about = top.querySelector('.item-about');
  if (about && !narrow && about.scrollHeight > about.clientHeight + 1) out.push('what an item does is cut off by ' + (about.scrollHeight - about.clientHeight));
  if (/[?&]special/.test(location.search) && ![...document.querySelectorAll('.items-how')].some(shown)) out.push('the button of the guide is not there');
  if (choice && !narrow && document.querySelector('.choice').scrollHeight > choice.height + 1) out.push('the settings are cut off');
  return [...new Set(out)];
})()`;

const built = mkdtempSync(join(tmpdir(), 'dolanan-wall-'));
await build({ root, configFile: false, publicDir: join(root, 'public'), plugins: [peoplePlugin()], logLevel: 'error', build: { outDir: built, target: 'esnext', chunkSizeWarningLimit: 9999, rollupOptions: { input: join(root, 'tests', 'pages', 'wall.html') } } });
const site = await preview({ root, configFile: false, build: { outDir: built }, preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
const at = `http://127.0.0.1:${(site.httpServer.address() as { port: number }).port}/tests/pages/wall.html`;

let [bad, looked] = [0, 0];
async function look(page: Page, query: string, name: string): Promise<void> {
  looked++;
  const before = page.said.length;
  await page.run(`location.assign(${JSON.stringify(`${at}?${query}`)})`);
  for (let i = 0; ; i++) {
    await new Promise((r) => { setTimeout(r, 50); });
    if (await page.run(`location.search === ${JSON.stringify(`?${query}`)} && document.documentElement.dataset.ready === 'yes'`).catch(() => false)) break;
    if (i > 200) throw new Error(`${name}: the page does not come up: ${page.said.slice(before).join(' | ')}`);
  }
  await page.run('Promise.all([document.fonts.ready, ...[...document.images].filter((i) => !i.complete && i.loading !== "lazy").map((i) => new Promise((r) => { i.onload = i.onerror = r; }))]).then(() => new Promise((r) => setTimeout(r, 150)))');
  const faults = [...await page.run<string[]>(FAULTS), ...page.said.slice(before).filter((x) => x.startsWith('ERROR'))];
  if (faults.length > 0) { bad++; console.log(`${name}\n  ${faults.slice(0, 8).join('\n  ')}`); }
  if (folder) await page.shot(join(folder, `${name}.png`));
}
// One browser for each size and half of the ways; each goes from page to page.
try {
  await Promise.all(SIZES.flatMap(([w, h]) => [0, 1].map(async (half) => {
    const mine = WAYS.flatMap((way, i) => ['en', 'id'].filter((lang) => i % 2 === half && (w < 1900 || (lang === 'id') === (i % 4 < 2))).map((lang) => [`${way}&lang=${lang}`, `${w}-${way.replaceAll(/[=&]/g, '-')}-${lang}`] as const)).filter(([, name]) => name.includes(only));
    if (mine.length === 0) return;
    const page = await openPage('about:blank', { width: w, height: h + 87 });
    try {
      for (const [query, name] of mine) await look(page, query, name);
    } finally {
      page.close();
    }
  })));
} finally {
  await site.close();
  rmSync(built, { recursive: true, force: true });
}
console.log(`${looked} pages, ${bad} with something wrong`);
setTimeout(() => process.exit(bad ? 1 : 0), 500);
