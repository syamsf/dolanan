import type { Game } from '../core/game.ts';
import { ClockSync } from '../core/clock.ts';
import { untilFetched } from '../core/fetching.ts';
import { FULL_VIEW } from '../core/follow.ts';
import { ScreenNet, tabSecret } from '../core/net.ts';
import type { About, ToScreen } from '../core/online/messages.ts';
import { Playback } from '../core/online/playback.ts';
import { loadScreenDelay, saveScreenDelay, screenDelayMs } from '../core/screenDelay.ts';
import { endingView, friendView, messageView, resultsView, titleView } from '../core/ui.ts';
import type { GuideStep } from '../core/guide/clips.ts';
import { GAMES } from '../games/index.ts';
import type { ServerToScreen } from '../shared/protocol.ts';
import { attract, Display, show } from './display.ts';
import { loadFont } from './font.ts';
import { whenFresh } from './fresh.ts';
import { JoinCode } from './joinCode.ts';

/** One more screen for a match that runs on another computer: it shows what it is sent, from its own people's side. */

const params = new URLSearchParams(location.search);
document.body.classList.add('friend');
const MAX_DT = 0.05;
/** How often the host is told what has arrived here, ms. */
const GOT_MS = 200;
const ERRORS = {
  noRoom: 'This game is not running. Ask for a new link.', full: 'There are already three other screens in this game.',
  outdated: 'This page is not the same version as the game. Reload it.', badMessage: 'Something went wrong. Reload the page.',
  replaced: 'This screen was opened again in another tab. Go on there, or reload this page.',
} as const;
const ENDS = {
  noEntry: 'This link is not complete, or the game has ended. Ask for a new link.',
  gone: 'The game has probably ended. Ask for a new link.',
} as const;

let game: Game = GAMES[0]!;
await loadFont(); // the scenes draw words with it, once, when they are built
const display = new Display();
/** The court of `game` is there; until the first one is, there is only the sky. */
let open = false;

const playback = new Playback();
let clock = new ClockSync();
/** Played here behind the title and the lobby, for the look only. */
let behind = attract(game);
let about: About | null = null;
/** The match on screen, by its number; null while there is none. */
let playing: number | null = null;
/** The sport being fetched. */
let loading: string | null = null;
/** Which fetch it is: what an earlier one brings is of no use any more. */
let fetching = 0;
let panel: 'title' | 'lobby' | 'results' | 'message' | null = 'title';
let lost = false;
let screenDelay = loadScreenDelay(() => localStorage);
const key = params.get('key');
const code = new JoinCode(lobby, key);

const NO_GUIDE: readonly GuideStep[] = [];
const lobbyUi = friendView((ms) => {
  screenDelay = screenDelayMs(ms);
  saveScreenDelay(() => localStorage, screenDelay);
  lobby();
});

/** The time on the laptop, ms; null until it is known, a moment after the line is there: nothing can be shown at its time before. */
const hostNow = (now: number): number | null => {
  const off = clock.offset();
  return off === null ? null : now + off;
};

const net = new ScreenNet({ room: params.get('room') ?? '', id: tabSecret('screen'), slow: params.get('line') === 'slow', key }, onMessage, (end) => {
  lost = true;
  if (end) stop(ENDS[end]);
  else lobby();
});

show(titleView(() => {
  display.sfx.unlock();
  message('Joining\u2026');
  void whenFresh(() => {
    net.connect();
    setInterval(tell, GOT_MS);
  });
}));

function message(text: string): void {
  panel = 'message';
  show(messageView(text));
}

function lobby(): void {
  // The address with the key is too long to type: the picture is enough.
  if (panel === 'lobby') lobbyUi.update({ room: code.room, url: key !== null && code.qr ? null : code.url, qr: code.qr, players: about?.players ?? [], line: about?.line ?? '', guide: GAMES.find((g) => g.id === about?.game)?.guide ?? NO_GUIDE, screenDelay, lost });
}

function tell(): void {
  net.send({ type: 'got', s: performance.now(), at: playback.newest, late: playback.past + screenDelay });
}

function onMessage(m: ServerToScreen | ToScreen): void {
  const now = performance.now();
  const at = hostNow(now);
  switch (m.type) {
    case 'screenJoined': // also after the laptop's page was reloaded: its clock begins anew
      lost = false;
      clock = new ClockSync();
      playback.clear();
      about = null;
      playing = null;
      code.set(m.room);
      tell();
      break;
    case 'clock':
      clock.addSample(m.s, m.h, now);
      break;
    case 'about':
      about = m.about;
      void follow();
      break;
    case 'moment':
      if (at !== null) playback.moment(m.at, m.view, at);
      break;
    case 'events':
      if (at !== null) playback.events(m.at, m.events);
      break;
    case 'ended':
      stop('The game has ended.');
      break;
    case 'error':
      stop(ERRORS[m.reason]);
      break;
  }
}

function stop(why: string): void {
  about = null;
  playing = null;
  display.end();
  message(why);
}

/** Gets a sport ready, for as long as it is the wanted one. False when it no longer is. */
async function fetched(next: Game): Promise<boolean> {
  const mine = ++fetching;
  const wanted = (): boolean => mine === fetching && about?.game === next.id;
  loading = next.id;
  const still = await untilFetched(next, wanted, () => message(`${next.name} could not be loaded.\nTrying again\u2026`));
  if (mine === fetching) loading = null;
  return still;
}

/** From now on this sport is on screen. */
function use(next: Game): void {
  game = next;
  open = true;
  display.setGame(game);
  behind.dispose();
  behind = attract(game);
}

/** Show what the match is about now: the sport, the lobby, the match or the results. */
async function follow(): Promise<void> {
  if (!about) return;
  if (open && about.game === game.id) { // perhaps back to it while another was being fetched
    fetching++;
    loading = null;
  } else {
    const next = GAMES.find((g) => g.id === about!.game);
    if (!next || loading === next.id || !(await fetched(next)) || !about) return;
    use(next);
  }
  if (about.stage === 'lobby') {
    if (playing !== null || panel !== 'lobby') {
      playing = null;
      display.end();
      panel = 'lobby';
      show(lobbyUi.root);
    }
    lobby();
    return;
  }
  if (playing !== about.match) {
    playback.clear(); // of the match before
    playing = about.match;
    display.begin(about.views);
  }
  display.showViews(about.views);
  if (about.stage === 'match') {
    if (panel !== null) show(null);
    panel = null;
  }
}

/** The end is shown when it has been seen here. */
function results(a: About): void {
  if (panel === 'results') return;
  panel = 'results';
  display.over();
  show((game.words && a.ending ? endingView(game.words, a.ending, null) : resultsView(a.title, a.result, null, game.colors)).root);
}

const NOTHING = { view: null, events: [], stalled: true } as const;
let last = performance.now();
function frame(t: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(Math.max((t - last) / 1000, 0), MAX_DT);
  last = t;
  if (!open) return;
  const a = about;
  const at = hostNow(t);
  const { view, events, stalled } = at === null ? NOTHING : playback.frame(at, (p, q, k, newest) => game.blend(p, q, k, newest, a?.here));
  if (playing === null || !a || loading !== null || !view) {
    display.quietly(behind.step(dt));
    display.draw(behind.view, dt, null);
    if (behind.view.winner !== null) {
      behind.dispose();
      behind = attract(game);
    }
    return;
  }
  const here = (slot: number): boolean => a.here.includes(slot);
  display.draw(view, dt, a.stage === 'match' ? here : null);
  display.happened(events, view, a.solo);
  const waiting = lost ? 'Lost the connection\u2026\nTrying again' : a.waiting ?? (stalled && a.stage === 'match' ? 'Waiting for the host\u2026' : null);
  display.around(view, { names: new Map(a.names), teams: a.teams, here, chips: a.chips, waiting });
  if (a.stage === 'results' && view.winner !== null) results(a);
}

display.showViews(FULL_VIEW);
// Something to see behind the title, unless the laptop has said by then what it plays.
void untilFetched(game, () => !open && about === null, () => {}).then((still) => {
  if (still) use(game);
});
requestAnimationFrame(frame);
