import type { Game } from '../core/game.ts';
import { ClockSync } from '../core/clock.ts';
import { again, untilFetched } from '../core/fetching.ts';
import { FULL_VIEW } from '../core/follow.ts';
import { ScreenNet, screenSecret } from '../core/net.ts';
import type { About, ToScreen } from '../core/online/messages.ts';
import { KeepAwake, WORD_MS } from '../core/keepAwake.ts';
import { OwnLine } from '../core/ownLine.ts';
import { Playback } from '../core/online/playback.ts';
import { loadScreenDelay, saveScreenDelay, screenDelayMs } from '../core/screenDelay.ts';
import { loadSwitch, saveSwitch } from '../core/switches.ts';
import { endingView, friendView, messageView, resultsView, seatView } from '../core/ui.ts';
import { titleView } from '../core/title.ts';
import { tongue, type Say } from '../core/lang.ts';
import { say, type Word } from '../core/words.ts';
import { GAME_NAMES, GAMES } from '../games/index.ts';
import type { Direct, PhoneSay, RelayPass, ServerToScreen } from '../shared/protocol.ts';
import { attract, Display, show } from './display.ts';
import { loadFont } from './font.ts';
import { loadAgain, whenFresh } from './fresh.ts';
import { FriendPause } from './friendPause.ts';
import { FriendLine, type Near } from './friendLine.ts';
import { JoinCode } from './joinCode.ts';
import { PhonePipes } from './phonePipes.ts';
import { answerRtc, openRtc } from './rtc.ts';
import { helperUrl, onPhone, whereIs } from './where.ts';

again.load = loadAgain;

/** One more screen for a match that runs on another computer: it shows what it is sent, from its own people's side. */

const params = new URLSearchParams(location.search);
document.body.classList.add('friend');
const MAX_DT = 0.05;
/** How often the host is told what has arrived here, ms. */
const GOT_MS = 200;
/** How often it is looked how long its own way takes, ms. */
const ECHO_MS = 1000;
const words = tongue();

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
let showStats = loadSwitch(() => localStorage, 'showStats');
let direct = loadSwitch(() => localStorage, 'friendDirect');
/** The newest moment that came by each way: each is confirmed by itself. */
let newest: Record<'server' | 'direct', number | null> = { server: null, direct: null };
const key = params.get('key');
const code = new JoinCode(() => { lobby(); seats(); }, key);
const seat = seatView(words);
display.hud.root.append(seat.root);

const lobbyUi = friendView((ms) => {
  screenDelay = screenDelayMs(ms);
  saveScreenDelay(() => localStorage, screenDelay);
  lobby();
}, (on) => {
  showStats = on;
  saveSwitch(() => localStorage, 'showStats', on);
  lobby();
}, (on) => {
  direct = on;
  saveSwitch(() => localStorage, 'friendDirect', on);
  line.turn(on);
  lobby();
});

/** The time on the laptop, ms; null until it is known, a moment after the line is there: nothing can be shown at its time before. */
const hostNow = (now: number): number | null => {
  const off = clock.offset();
  return off === null ? null : now + off;
};

const room = params.get('room') ?? '';
/** Which screen this is. */
let self = '';
const net = new ScreenNet({ room, id: () => self, slow: params.get('line') === 'slow', key }, onMessage, (end) => {
  lost = true;
  ownLine.clear();
  if (end) stop(end);
  else lobby();
});

const where = whereIs(document.documentElement.dataset);
/** The newest password for the relay. */
let relay: RelayPass | null = null;
/** This computer's own way to the server, which answers an echo if it `echoes`. */
const ownLine = new OwnLine();
const awake = new KeepAwake(ownLine);
let waking: ReturnType<typeof setInterval> | undefined;
let echoes = false;
let unsteady = false;
/** The direct line to the page of the match, which offers it. */
const line = new FriendLine({ answer: (offer, on) => answerRtc(offer, on, { helper: helperUrl(where, location.hostname), relay }), say: (m) => net.send(m), heard: (m) => { if (m.type === 'phoneSay') pipes.said(m); else near(m, performance.now(), 'direct'); }, gone: () => pipes.close() }, direct);
/** From the phones in front of this screen to the page of the match, over that line. */
const pipes = new PhonePipes({ open: (on) => openRtc(on, { relay }), relay: () => relay?.ip ?? null, tell: (m) => net.send(m), say: (m) => line.send(m) });
const onlyTells = where.site && onPhone(navigator.userAgent); // opened on a phone, it only says where to play
show(titleView(() => {
  display.sfx.unlock();
  message(say('joining'));
  void whenFresh(async () => {
    self = await screenSecret(room); // now, and not when the page was loaded: the tab before may have been closed since
    net.connect();
    setInterval(tell, GOT_MS);
    setInterval(ownWay, ECHO_MS);
  });
}, { kept: where.site, phone: onlyTells }));

function message(what: Say): void {
  panel = 'message';
  show(messageView(words.say(what, GAME_NAMES)));
}

function lobby(): void {
  // The address with the key is too long to type: the picture is enough.
  if (panel === 'lobby') lobbyUi.update({ room: code.room, url: key !== null && code.qr ? null : code.url, qr: code.qr, players: about?.players ?? [], sport: GAMES.find((g) => g.id === about?.game) ?? null, mode: about?.mode ?? null, screenDelay, showStats, unsteady, direct: where.site ? direct : null, lost });
}

function seats(): void {
  seat.update({ qr: code.qr, names: about?.stage === 'match' ? about.seats ?? [] : [] });
}

function ownWay(): void {
  const now = performance.now();
  if (loading !== null || !open) ownLine.distract(now + 1000); // its files come over the same line
  if (echoes && !lost && document.visibilityState === 'visible') net.send({ type: 'echo', t: now });
  const wake = awake.tick(echoes && loadSwitch(() => localStorage, 'keepAwake')) && !lost && document.visibilityState === 'visible';
  if (!wake) waking = void clearInterval(waking);
  else waking ??= setInterval(() => net.send({ type: 'awake' }), WORD_MS);
  const was = unsteady;
  unsteady = ownLine.unsteady(now);
  if (was !== unsteady) lobby();
}

function tell(): void {
  const got = { type: 'got', s: performance.now(), late: playback.past + screenDelay } as const;
  net.send({ ...got, at: newest.server });
  line.send({ ...got, at: newest.direct });
}

/** What comes by both ways. */
function near(m: Exclude<Near, PhoneSay>, now: number, way: 'server' | 'direct'): void {
  if (m.type === 'clock') return clock.addSample(m.s, m.h, now);
  if (m.type === 'moment') newest[way] = Math.max(newest[way] ?? -Infinity, m.at);
  const at = hostNow(now);
  if (at === null) return;
  if (m.type === 'moment') playback.moment(m.at, m.view, at);
  else playback.events(m.at, m.events);
}

function onMessage(m: ServerToScreen | ToScreen | Direct): void {
  switch (m.type) { // a `beat` ends in ScreenNet
    case 'screenJoined': // also after the laptop's page was reloaded: its clock begins anew
      lost = false;
      echoes = m.echoes === true;
      clock = new ClockSync();
      playback.clear();
      line.anew(); // of the page as it was before
      newest = { server: null, direct: null };
      about = null;
      seats();
      playing = null;
      code.set(m.room);
      tell();
      break;
    case 'clock': case 'moment': case 'events':
      near(m, performance.now(), 'server');
      break;
    case 'relay':
      relay = m;
      break;
    case 'echo':
      ownLine.answered(m.t, performance.now());
      break;
    case 'direct':
      line.offered(m);
      break;
    case 'phoneLine':
      if (direct) pipes.told(m);
      break;
    case 'about':
      about = m.about;
      seats();
      void follow();
      break;
    case 'ended':
      stop('ended');
      break;
    case 'error':
      stop(m.reason);
      break;
  }
}

function stop(why: Word): void {
  line.close();
  about = null;
  seats();
  playing = null;
  display.end();
  message(say(why));
}

/** Gets a sport ready, for as long as it is the wanted one. False when it no longer is. */
async function fetched(next: Game): Promise<boolean> {
  const mine = ++fetching;
  const wanted = (): boolean => mine === fetching && about?.game === next.id;
  loading = next.id;
  const still = await untilFetched(next, wanted, () => { if (about?.stage !== 'lobby') message(say('retrying', { game: next.name })); });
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

/** The sport that the host has chosen, once they have stopped going past others. */
const pause = new FriendPause((id) => { void ready(id); });
async function ready(id: string): Promise<void> {
  const next = GAMES.find((g) => g.id === id);
  if (!next || loading === id || !(await fetched(next))) return;
  use(next);
  void follow(); // the match may have begun meanwhile
}

/** Show what the match is about now: the lobby, the match or the results. */
async function follow(): Promise<void> {
  if (!about) return;
  const here = open && about.game === game.id;
  if (here) { // perhaps back to it while another was being fetched
    pause.drop();
    fetching++;
    loading = null;
  }
  if (about.stage === 'lobby') { // which names the sport at once; behind it stands the one from before
    if (!here) pause.told(about.game);
    if (playing !== null || panel !== 'lobby') {
      playing = null;
      display.end();
      panel = 'lobby';
      show(lobbyUi.root);
    }
    lobby();
    return;
  }
  if (!here) {
    pause.drop();
    return ready(about.game);
  }
  if (playing !== about.match) {
    playback.clear(); // of the match before
    playing = about.match;
    display.begin(about.views);
  }
  display.showViews(about.views);
  if (about.stage === 'match') {
    if (where.site) line.want();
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
  ownLine.frame(t);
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
  const waiting = lost ? say('lost') : a.waiting ?? (stalled && a.stage === 'match' ? say('hostWaits') : null);
  display.around(view, { names: new Map(a.names), teams: a.teams, here, ...(a.hands ? { hands: (team) => a.hands![team] } : {}), ...(a.ownHands ? { ownHands: (slot) => a.ownHands!.find(([s]) => s === slot)?.[1] ?? { by: 'phone' } } : {}), chips: a.chips, stats: showStats, way: line.way(t) ?? undefined, own: ownLine.ms === null ? undefined : { ms: Math.round(ownLine.ms), unsteady }, waiting: waiting && words.say(waiting) });
  if (a.stage === 'results' && view.winner !== null) results(a);
}

display.showViews(FULL_VIEW);
// Something to see behind the title, unless the laptop has said by then what it plays.
if (!onlyTells) void untilFetched(game, () => !open && about === null, () => {}).then((still) => {
  if (still) use(game);
});
requestAnimationFrame(frame);
