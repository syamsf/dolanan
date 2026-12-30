import QRCode from 'qrcode';
import '../../src/host/style.css';
import '../../src/host/title.css';
import '../../src/host/selector.css';
import type { Game } from '../../src/core/game.ts';
import { itemsCard, pagesOf } from '../../src/core/itemsCard.ts';
import { Tongue } from '../../src/core/lang.ts';
import type { Mode } from '../../src/core/lobby.ts';
import type { Slow } from '../../src/core/slowCard.ts';
import { readyView, selectorView } from '../../src/core/selector.ts';
import { GAMES } from '../../src/games/index.ts';
import { pictureOf } from '../../src/host/pictures.ts';
import { lobbyOf, model } from '../core/selectorModel.ts';

/**
 * The selector by itself, for scripts/wall-check.ts. ?games=32: with so many, of which all but ours are pretend and have no picture. ?game=shell: the chosen one. ?lang=id.
 * ?people=4, ?long: with names of 20 characters. ?bench: two more. ?mode=versus. ?site: as on the public site. ?special: played the sport's other way; ?special=items: with items, where that is one more. ?note: the game cannot be loaded. ?setup: one is still setting up their phone. ?more: with that open. ?slow=card or match: on a slow computer; ?help: with the help for it open, and with ?go as before a match. ?guide=basics, items or great: the guide to the items open there; ?items=24: with so many of them, most pretend. ?ready, ?ready=guide: between Start and the match.
 */
const q = new URLSearchParams(location.search);
const names = q.has('long') ? ['Maximiliane von Hohe', 'Bartholomeus Suryadi', 'Wilhelmina Kusumanin', 'Christopher Adiningr', 'Evangeline Prasetyow', 'Fitzgerald Wicaksono'] : ['Ann', 'Budi', 'Citra', 'Dewi', 'Eko', 'Fitri'];
const pretend = (i: number): Game => {
  const kind = (['sports', 'traditional', 'table'] as const)[i % 3]!;
  const name = ['Table tennis', 'Balap karung', 'Dominoes', 'Penalty kicks', 'Panjat pinang', 'Chess'][i % 6]! + (i < 6 ? '' : ` ${1 + Math.floor(i / 6)}`);
  return { ...GAMES[2]!, id: `pretend-${i}`, name, kind, line: 'A game that is not there.', indonesian: { name, line: 'Permainan yang tidak ada.' } };
};
const games = [...GAMES, ...Array.from({ length: Math.max(0, Number(q.get('games') ?? 6) - GAMES.length) }, (_, i) => pretend(i))];
let [standStill, showStats, friendDirect] = [false, true, true];
const slow: Slow | null = q.get('slow') === 'card' ? { why: 'card', ask: q.has('go') } : q.get('slow') === 'match' ? { why: 'match', fps: 14, ask: false } : null;
let game = games.find((g) => g.id === q.get('game')) ?? games[0]!;
const lobby = lobbyOf(...names.slice(0, Number(q.get('people') ?? 2) + (q.has('bench') ? 2 : 0)));
if (q.has('mode')) lobby.setMode(q.get('mode') as Mode);
if (q.has('setup')) lobby.setReady(names[0]!, false);
const tongue = new Tongue(q.get('lang') === 'id' ? 'id' : 'en');
const qr = await QRCode.toDataURL('https://play.example.com/join?room=KTRN&key=a-key-that-is-long-enough', { margin: 1, width: 480 });
const url = 'http://192.168.100.122:5173/join?room=KTRN';
const link = 'https://play.example.com/?room=KTRN&key=a-key-that-is-long-enough';
const now = () => model(game, lobby, {
  games, standStill, showStats, friendDirect, slow, room: 'KTRN', qr, url, lately: ['bowling', 'tennis', 'shell'], screenUrl: url.replace('/join', '/'), settingUp: q.has('setup'), untimed: game.each === true || game.sword === true,
  ...(q.has('special') && game.special ? { special: { chosen: q.get('special') === 'items' ? 'items' as const : true } } : {}), // the lobby begins each game the usual way
  ...(q.has('note') ? { note: { key: 'retrying', parts: { game: game.name } } } : {}),
  ...(game.colors ? { colors: game.colors } : {}), ...(q.has('site') ? { url: link, link, kept: true } : {}), ...(game.table ? { open: true } : {}),
});
const change = (f: () => void) => (): void => { f(); ui.update(now()); };
const none = (): void => {};
const ui = selectorView({
  onGame: (id) => change(() => { game = games.find((g) => g.id === id)!; })(), onMode: (m) => change(() => lobby.setMode(m))(), onDifficulty: (d) => change(() => { lobby.difficulty = d; })(),
  onLength: none, onSpecial: none, onScreenDelay: none, onStandStill: (on) => change(() => { standStill = on; })(), onShowStats: (on) => change(() => { showStats = on; })(), onFriendDirect: (on) => change(() => { friendDirect = on; })(), onKeepAwake: (on) => change(() => { friendDirect = on; })(), onSlowTold: none, onMeasure: none, onStart: none, onOnline: none, onCalibrate: none,
}, pictureOf, tongue);
const screen = document.getElementById('screen')!;
if (q.has('ready')) {
  const ready = readyView({ game, picture: pictureOf(game.id, 'panel'), guide: q.get('ready') === 'guide', onGo: none, onBack: none }, tongue);
  ready.note({ key: 'getting', parts: { game: game.name } });
  screen.replaceChildren(ready.root);
} else {
  ui.update(now());
  screen.replaceChildren(ui.root);
  ui.shown();
  if (q.has('go')) document.querySelector<HTMLElement>('.start')!.click();
  else if (q.has('help')) document.querySelector<HTMLElement>('.slow-fix')!.click();
  if (q.has('guide')) {
    document.querySelector<HTMLElement>('.items-how')!.click();
    document.querySelectorAll<HTMLElement>('.guide-tab')[['basics', 'items', 'great'].indexOf(q.get('guide')!)]!.click();
  }
  if (q.has('items')) { // in place of the real one, which has only ours
    const pages = pagesOf(tongue);
    const all = [...pages, ...Array.from({ length: Number(q.get('items')) - pages.length }, (_, i) => ({ ...pages[i % 4]!, id: ['fire', 'wind', 'twin', 'glue'][i % 4]!, name: ['Bumerang', 'Lightning', 'Banana', 'Gravitasi', 'Umbrella'][i % 5]! }))].map((p, i) => ({ ...p, id: i < 4 ? p.id : `${p.id} item-no-${i}` }));
    document.querySelector('.items-over')!.replaceWith(itemsCard(tongue, { at: { tab: 'items', item: all[Number(q.get('at') ?? 0)]!.id }, picture: () => null, again: none, closed: none }, all).root);
    document.querySelector<HTMLElement>('.items-over')!.hidden = false;
  }
  if (q.has('more')) document.querySelector<HTMLElement>('.more-btn')!.click();
}
document.documentElement.dataset.ready = 'yes';
