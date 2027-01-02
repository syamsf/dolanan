import { loadFont } from './font.ts';
import { CHALLENGE, recordNo, SPECIAL, WITH_FOE, WITH_ITEMS, type SaveMatch } from '../shared/matchData.ts';
import type { HostMsg, HostToPhone, LineWay, OnlineState, RelayPass, Numbered, PhoneMsg, ServerToHost } from '../shared/protocol.ts';
import { TEAM_NAME, type Game, type GameConfig, type GameEvent, type GameView, type PlayerInput, type StrikeFacts } from '../core/game.ts';
import { FULL_VIEW, type View } from '../core/follow.ts';
import { PhoneClocks } from '../core/clocks.ts';
import { AimCache, aimToSave } from '../core/aim.ts';
import { BowHand, LEAST_PULL } from '../core/bowHand.ts';
import { CAL_READY_MS, CalibrationRun, CalibrationSave, calKeyboardSwing, calPhoneState } from '../core/calibration.ts';
import {
  aimSavedText, calibrationModel, calibrationSavedText, handsAt, handsOf, hasItemButton, latencyColor, lobbyState, gameConfigFrom, isFull, mayCalibrate, mayStart, measuringState, keyboardsOf, modeForGame, peopleOf, personAcross, screenUrl, seatsWaiting, slotCards, specialNow, teamNames, viewsFor,
} from '../core/helpers.ts';
import { titleView } from '../core/title.ts';
import { tongue, type Say } from '../core/lang.ts';
import { say, WORDS, type Word } from '../core/words.ts';
import { GAMES } from '../games/index.ts';
import { loadAgain, whenFresh } from './fresh.ts';
import { calSwing, phoneInput } from './phoneInput.ts';
import { MatchSaver, matchId } from './matchSaver.ts';
import { Blades, hasFought, isNew } from './blades.ts';
import { TablePhones } from './tableLog.ts';
import { ThrowLog } from './throwLog.ts';
import { SteerHand } from '../core/steerHand.ts';
import { best, bestLine, bestRun } from './best.ts';
import { bindKeyboard, KEYBOARD_NAME } from '../core/keyboard.ts';
import { Lobby, type LobbyPlayer } from '../core/lobby.ts';
import { ComeBack } from '../core/comeBack.ts';
import type { LineEnd } from '../core/hostLine.ts';
import { HostNet, KEYBOARD_PREFIX, tabSecret } from '../core/net.ts';
import type { About } from '../core/online/messages.ts';
import { OnTheWay } from '../core/onTheWay.ts';
import { lineReach, near, type Reach } from '../core/reach.ts';
import { SwingSense } from '../core/steer.ts';
import { CARD, type CardClick } from '../core/stage/cards.ts';
import { again } from '../core/fetching.ts';
import { GamePicker } from '../core/picker.ts';
import { MoveRecorder } from '../core/moveRecorder.ts';
import { MatchRecorder } from '../core/recorder.ts';
import { ActRecorder } from '../core/actRecorder.ts';
import { SLOW_FPS } from '../core/fps.ts';
import type { Slow } from '../core/slowCard.ts';
import { KeepAwake, WORD_MS } from '../core/keepAwake.ts';
import { OwnLine } from '../core/ownLine.ts';
import { PhoneLines, type PhoneWhy } from '../core/phoneLines.ts';
import { Once } from '../core/numbered.ts';
import { loadSwitch, saveSwitch, type Switch } from '../core/switches.ts';
import { ScreenDelayTest, loadScreenDelay, saveScreenDelay, screenDelayMs } from '../core/screenDelay.ts';
import { MatchSession, type PhoneState } from '../core/session.ts';
import { StrikeRecorder } from '../core/strikeRecorder.ts';
import type { RecordedMatch, RecordedPlayer } from '../core/tally.ts';
import { ThrowRecorder } from '../core/throwRecorder.ts';
import { ArrowRecorder } from '../core/arrowRecorder.ts';
import { calibrationView, el, endingView, messageView, resultsView, screenDelayView, warningView, type Chip } from '../core/ui.ts';
import { heldIn, readyView, selectorView, type SelectorModel } from '../core/selector.ts';
import { AimBox } from './aimBox.ts';
import { pictureOf } from './pictures.ts';
import { openRtc } from './rtc.ts';
import { ScreenLines } from './screenLines.ts';
import { attract, Display, show } from './display.ts';
import { DirectLines, speaksDirect } from './directLines.ts';
import { FarPhones } from './farPhones.ts';
import { helperUrl, onPhone, whereIs } from './where.ts';
import { JoinCode } from './joinCode.ts';
import { Screens } from './screens.ts';
import { SWORD_HAND } from '../core/swordHand.ts';
import { Known } from './known.ts';
import { Lately } from './lately.ts';
import { Twice } from './twice.ts';
import { firstGame } from '../core/wall.ts';

again.load = loadAgain;

type ScreenName = 'title' | 'lobby' | 'ready' | 'match' | 'results' | 'calibrate' | 'measure';

const params = new URLSearchParams(location.search);
const DEMO = params.has('demo');
const MAX_DT = 0.05;
const PING_MS = 1000;
/** The public site ends a room in which nobody has been or played for long. */
const PLAYING_MS = 60_000;
const DEMO_RESTART_MS = 4000;
const KEYBOARD_PLAYERS: [string, string][] = [[`${KEYBOARD_PREFIX}0`, `${KEYBOARD_NAME}Space`], [`${KEYBOARD_PREFIX}2`, `${KEYBOARD_NAME}Enter`]];

const lately = new Lately(() => localStorage);
const known = new Known(() => localStorage);
/** Those of which it was shown how they are played. */
const told = new Known(() => localStorage, 'games-told');
/** The chosen game: the lobby's pick, or in demo mode `?demo=badminton` (anything else is tennis). */
let game: Game = (DEMO ? GAMES.find((g) => g.id === params.get('demo')) ?? GAMES[0]! : firstGame(GAMES, lately.ids));
await loadFont(); // the scenes draw words with it, once, when they are built
const display = new Display();
const { hud, sfx } = display;
/** The game whose scene stands in `display`, and which `session` is a match of: another than the chosen one until Start. Null until the first is there: then there is only the sky. */
let built: Game | null = null;

/** What this screen speaks. */
const words = tongue();
const lobby = new Lobby();
lobby.setGame(game.id, game.defaultLength);
const clocks = new PhoneClocks();
/** By phone: what came by both ways counts once. */
const onces = new Map<string, Once>();
/** To phones at another screen, over its line. */
const farPhones = new FarPhones({ tell: (id, m) => net.send({ type: 'toScreen', screen: id, msg: m }), say: (id, m) => { screenLines.send(id, m); } });
/** The newest password for the relay, on the public site if it has one. */
let relay: RelayPass | null = null;
/** To the phones that are on the same Wi-Fi as this page, or as their own screen; or by the relay. */
const directLines = new DirectLines({ open: (on, id) => { const at = findPlayer(id)?.screen; return at === undefined ? openRtc(on, { relay }) : farPhones.open(at, on); }, relay: () => relay?.ip ?? null, offer: (id, m) => net.toPhone(id, m), heard: (id, m) => fromPhone(id, m, true), quick: isQuick });
/** The messages to the phones that go both ways are counted, all together; from anywhere, as the phones still know the numbers of this page before it was reloaded. */
let toldNo = Math.floor(Math.random() * 1e9);
/** On the public site every phone comes over the internet. */
const where = whereIs(document.documentElement.dataset);
const { site } = where;
/** Opened on a phone, it only says where to play. */
const onlyTells = site && onPhone(navigator.userAgent);
const net = new HostNet({ site, hello, onMsg: onServer, onLost: lineLost, onEnd: lineEnded });
/** The line of this page is gone, and is being tried again. */
let lost = false;
/** A newer version of the site waits for the matches that are on: this page can begin no new one. */
let updating = false;
/** When it was back, and the phones that were still there: each is told of once more. Whoever plays gets a moment to be ready. */
let backAt = -Infinity;
const stillHere = new Set<string>();
const comeBack = new ComeBack();
/** On the public site: by which connection each phone is there. The same one after the line was lost: that phone never went. */
const phoneLine = new Map<string, number>();
/** On the public site: which phone of the room each one is. That is all its server hears about whose match it was. */
const phoneNo = new Map<string, number>();
/** For trying it out, on the public site: the numbers of this match. */
let onTheWay = new OnTheWay();

let screen: ScreenName = 'title';
/** The match on screen. Not `live`: an AI attract match behind the title and lobby (no HUD, no sound). */
let session = attract(GAMES[0]!); // which needs nothing to be fetched
let live = false;
/** The record of the match a player is in, or of the last one until the next begins. */
let record: { recorder: MatchRecorder | MoveRecorder | ThrowRecorder | ArrowRecorder | StrikeRecorder | ActRecorder; saver: MatchSaver } | null = null;
/** Each match's saver, by match: one can still be saving when the next match begins. */
const savers = new Map<string, MatchSaver>();
const throws = new ThrowLog('throws');
const arrows = new ThrowLog('arrows');
/** The phones that steer a golden ball, and one reading in so many ms is kept for tuning. */
const steerHands = new Map<string, { hand: SteerHand; kept: number }>();
const STEER_KEPT_MS = 50;
/** By phone: what it measures in a sport with a bow, made into an aim. */
const bowHands = new Map<string, BowHand>();
/** What is known of each phone's swings in this match. */
const senses = new Map<string, SwingSense>();
const blades = new Blades();
/** The phones in a game at a table. */
const atTable = new TablePhones(() => game.table!.hand());
/** The server takes one calibration save in 5 s (SAVE_INTERVAL_MS in server/relay.ts). */
const BETWEEN_SAVES_MS = 5500;
let resultsUi: ReturnType<typeof resultsView> | null = null;
const code = new JoinCode(changed);
/** Whether friends elsewhere can join, as the server says. */
let online: OnlineState = { state: 'off' };
/** How late this screen shows the picture, ms (kept in this browser). */
let screenDelay = loadScreenDelay(() => localStorage);
const isOn = (name: Switch): boolean => loadSwitch(() => localStorage, name);
let [standStill, showStats, friendDirect] = [isOn('standStill'), isOn('showStats'), isOn('friendDirect')];
/** To the other screens, wherever they are. */
const screenLines = new ScreenLines({
  open: (on) => openRtc(on, { helper: helperUrl(where, location.hostname), relay }), offer: (id, m) => net.send({ type: 'toScreen', screen: id, msg: m }), got: (id, m) => screens.got(id, m, performance.now(), true),
  said: (id, m) => farPhones.said(id, m),
}, friendDirect);
/** The help for a slow computer has opened by itself. */
const slowTold = { card: isOn('slowCard'), match: isOn('slowMatch'), line: isOn('lineTold') };
/** This computer's own way to the server of the public site, which answers an echo if it `echoes`; and why the phones here are slow. */
const ownLine = new OwnLine();
const phoneLines = new PhoneLines();
let keepAwake = isOn('keepAwake');
const awake = new KeepAwake(ownLine);
/** Says the words that keep the Wi-Fi awake, while that is on. */
let waking: ReturnType<typeof setInterval> | undefined;
let echoes = false;
let unsteady = false;
/** How many pictures a second there were in the last match, if they were too few. */
let slowFps: number | null = null;
/** The measurement on screen 'measure'. */
let measuring: { test: ScreenDelayTest; ui: ReturnType<typeof screenDelayView>; over: boolean } | null = null;
let lobbyUi: ReturnType<typeof selectorView> | null = null;
const sentState = new Map<string, string>(); // last state JSON sent to each phone
let pingId = 0;
/** Counts the matches, so that another screen knows one from the next. */
let matchNo = 0;
const screens = new Screens((screen, msg) => net.send({ type: 'toScreen', screen, msg }), screenDark, (screen, msg) => screenLines.send(screen, msg));
/** The calibration on screen 'calibrate': its run, panel and save. */
/** Each phone's learned aim per game: asked of the database (through the relay) when it joins, and set by calibration. */
const aims = new AimCache();

/** The panel's last-drawn get-ready state, so frame() redraws it once when the pause runs out. */
let calShownReady = false;
let cal: { run: CalibrationRun; game: Game; ui: ReturnType<typeof calibrationView>; save: CalibrationSave; clientId: string; aimKept: boolean; aimNote: string | null; /** on the public site: where its aim is */ kept?: Word } | null = null;

/** Another match on screen: the one before is let go of. */
function play(next: MatchSession): void {
  session.dispose();
  session = next;
}

let pass: string | null = null;
/** What the owner's own link to a site that is not open yet ends with. Kept for this tab, and taken out of the address: it may be on a TV for all to see. */
function takePass(): void {
  const said = new URLSearchParams(location.hash.slice(1)).get('try');
  if (!said) return;
  pass = said;
  try { sessionStorage.setItem('try', said); } catch { /* forbidden: then until the page is loaded again */ }
  history.replaceState(null, '', location.pathname + location.search);
}
if (site) {
  try { pass = sessionStorage.getItem('try'); } catch { /* forbidden */ }
  takePass();
  addEventListener('hashchange', () => { if (location.hash.startsWith('#try=')) location.reload(); });
}

/** `back`: only this page's own room will do, on the public site. */
function hello(back: boolean): HostMsg {
  return { type: 'host', key: tabSecret('host'), ...(back ? { back } : {}), ...(pass ? { pass } : {}) };
}

/** Learned aim on the public site, whose server knows nothing of it. */
const aimBox = new AimBox(() => localStorage);
/** Sends what is to be stored. On the public site an aim stays in this browser, and how people moved nowhere. */
function keep(m: Extract<HostMsg, { type: 'saveCalibration' | 'saveAim' }>): void {
  if (!site) return net.send(m);
  if (m.type === 'saveAim' && cal) cal.kept = aimBox.keep(m.game, m.phoneId, m.profile) ? 'aimHere' : 'aimNow';
  if (m.type === 'saveCalibration' && screen === 'calibrate') queueMicrotask(() => cal?.save.reply(words.say(cal.kept ?? 'calibrated'))); // once it counts as sent
}

const isKeyboard = (clientId: string): boolean => clientId.startsWith(KEYBOARD_PREFIX);
const findPlayer = (clientId: string): LobbyPlayer | undefined => lobby.players().find((p) => p.clientId === clientId);
const slotOf = (clientId: string): number => findPlayer(clientId)?.slot ?? -1;
/** Whether the one who plays `slot` sits at `screen`; without one, at this. */
const sitsAt = (screen?: string) => (slot: number): boolean => {
  const p = lobby.players().find((q) => q.slot === session.phoneSlot(slot));
  return p !== undefined && p.screen === screen;
};
const viewsAt = (screen?: string): readonly View[] => (DEMO ? FULL_VIEW : viewsFor(lobby.mode, session.cfg.controllers, sitsAt(screen), game.whole));

// ---- screens ------------------------------------------------------------------

function showTitle(): void {
  screen = 'title';
  let pressed = false;
  show(titleView(() => {
    sfx.unlock();
    if (pressed) return;
    pressed = true;
    void whenFresh(() => {
      net.connect();
      setInterval(pingAll, PING_MS);
      if (site) setInterval(ownWay, PING_MS);
      if (site) setInterval(() => { if (screen === 'match') net.send({ type: 'playing' }); }, PLAYING_MS);
      showLobby();
    });
  }, { kept: site, phone: onlyTells }));
}

function showLobby(): void {
  const played = live;
  endCalibration();
  measuring = null;
  screen = 'lobby';
  for (const p of lobby.players()) if (!p.connected) forget(p.clientId);
  if (live) {
    matchOver();
    const fps = display.matchFps;
    if (fps !== null) slowFps = fps < SLOW_FPS ? fps : null;
  }
  live = false;
  readying = null;
  picker.letGo();
  play(attract(built ?? GAMES[0]!));
  display.end();
  lobbyUi ??= selectorView({
    onMode: (m) => { lobby.setMode(m); changed(); },
    onDifficulty: (d) => { lobby.difficulty = d; changed(); },
    onGame: pickGame,
    onLength: (g) => { lobby.length = g; changed(); },
    onSpecial: (on) => { lobby.special = on; changed(); },
    onScreenDelay: setScreenDelay,
    onStandStill: (on) => { standStill = on; turned('standStill', on); },
    onShowStats: (on) => { showStats = on; turned('showStats', on); },
    onFriendDirect: (on) => { friendDirect = on; screenLines.turn(on, performance.now()); turned('friendDirect', on); },
    onKeepAwake: (on) => { keepAwake = on; turned('keepAwake', on); },
    onSlowTold: () => {
      const why = slowNow()?.why;
      if (!why) return;
      slowTold[why] = true;
      turned(({ card: 'slowCard', match: 'slowMatch', line: 'lineTold' } as const)[why], true);
    },
    onMeasure: startMeasuring,
    onStart: startMatch,
    onOnline: (on) => net.send({ type: 'online', on }),
    onCalibrate: calibrate,
  }, pictureOf);
  show(lobbyUi.root);
  changed();
  lobbyUi.shown(played);
}

function setScreenDelay(ms: number): void {
  screenDelay = screenDelayMs(ms);
  saveScreenDelay(() => localStorage, screenDelay);
  changed();
}

function turned(name: Switch, on: boolean): void {
  saveSwitch(() => localStorage, name, on);
  changed();
}

/** Why matches are slow at this screen, if they are. */
function slowNow(): Slow | null {
  if (display.withoutCard) return { why: 'card', ask: !slowTold.card };
  if (slowFps !== null) return { why: 'match', fps: slowFps, ask: !slowTold.match };
  return unsteady && ownLine.high !== null ? { why: 'line', ms: ownLine.high, ask: !slowTold.line } : null;
}

/** Measure how late this screen is. As in a calibration, the court behind stands still. */
function startMeasuring(): void {
  const ui = screenDelayView({ onAgain: startMeasuring, onLobby: showLobby });
  measuring = { test: new ScreenDelayTest(performance.now()), ui, over: false };
  screen = 'measure';
  show(ui.root);
  changed();
}

/** Once a frame: draw the rings, and keep the result when there is one. */
function measureFrame(now: number): void {
  if (!measuring) return;
  measuring.ui.frame(measuring.test, now);
  const result = measuring.test.result(now);
  if (measuring.over || result === null) return;
  measuring.over = true;
  if (typeof result === 'number') setScreenDelay(result);
  else changed();
}

/** Its files are fetched when nobody clicks on; its scene is built only for a match. */
const picker = new GamePicker<Game>(game, changed);

/** The games whose warning was read. */
const warned = new Set<string>();
/** Another game is chosen. It counts at once: players, seats, mode and difficulty stay, as far as it has them. */
function pickGame(id: string): void {
  const next = GAMES.find((g) => g.id === id);
  if (!next || next.id === game.id) return;
  if (site && next.warning && !warned.has(id)) {
    const back = (): void => {
      if (!lobbyUi || screen !== 'lobby') return;
      show(lobbyUi.root);
      lobbyUi.shown();
    };
    const card = warningView({ game: next, onBack: back, onGo: () => { warned.add(id); pickGame(id); back(); } });
    show(el('div', 'on-blue', '', [card]));
    card.querySelector('button')?.focus();
    return;
  }
  game = next;
  lobby.setGame(next.id, next.defaultLength);
  lobby.fit((wanted) => modeForGame(wanted, next.soloPair === true, next.each === true, next.two === true));
  loadAims();
  picker.pick(next);
}

/** The chosen game comes on screen, played by the computer. Its files have to be here. */
function build(): void {
  if (built?.id !== game.id) {
    built = game;
    display.setGame(game);
  }
  play(attract(game));
}

/** Something to see behind the title. */
async function openFirst(): Promise<void> {
  if (!(await picker.whenHere()) || screen !== 'title') return; // in the lobby nothing is seen of it
  build();
  if (DEMO) startDemo();
}

type May = ReturnType<typeof mayStart>;
/** Between Start and the match, or the calibration: the game is fetched and built. `may`: whether it can still begin, and why not. `go`: it begins if nothing is missing any more. */
let readying: { ui: ReturnType<typeof readyView>; may(): May; go(): void; there: boolean } | null = null;
/** Somebody has just come, or come again: they are waited for. Anything else leads back to the lobby, which says why. */
const comes = (m: May): boolean => m.reason?.key === 'notReady';

/** `guide`: first shows how to hold the phone, until somebody says Go. */
function makeReady(first: { hold: boolean; how: boolean }, may: () => May, begin: () => void): void {
  let gone = !first.hold && !first.how;
  const go = (): void => {
    if (readying !== mine || !mine.there || !gone || !may().ok) return;
    readying = null;
    begin();
  };
  const ui = readyView({ game, picture: pictureOf(game.id, 'panel'), guide: first.hold, how: first.how, keys: keysHere(), onBack: showLobby, onGo: () => { gone = true; go(); } });
  const mine: NonNullable<typeof readying> = { ui, may, go, there: false };
  readying = mine;
  screen = 'ready';
  show(ui.root);
  ui.shown();
  changed();
  void picker.whenHere().then(async (here) => {
    if (!here || readying !== mine) return;
    await drawn(); // building holds the page up for a moment: what it is about is to be seen by then
    if (readying !== mine) return;
    build();
    mine.there = true;
    changed(); // which lets it begin
  });
}

/** What is on the page now has been drawn. In a hidden tab nothing is. */
const drawn = (): Promise<void> => new Promise((r) => {
  requestAnimationFrame(() => requestAnimationFrame(() => r()));
  setTimeout(r, 300);
});

/** Ask the relay for the aim of each connected phone in this game that the host does not know yet. */
function loadAims(): void {
  for (const p of lobby.players()) {
    if (p.connected && !isKeyboard(p.clientId) && !aims.known(game.id, p.clientId)) {
      if (site) aims.loaded(game.id, p.clientId, aimBox.load(game.id, p.clientId));
      else net.send({ type: 'loadAim', game: game.id, phoneId: p.clientId });
    }
  }
}

/** When the picture is seen, and how late a swing comes, does not matter for how it is played, or the sport sees to that itself. */
const untimed = (): boolean => game.each === true || game.sword === true || game.table !== undefined;

function lobbyModel(): SelectorModel {
  const way = specialNow(lobby, game.special);
  const calibrates = mayCalibrate(lobby);
  const slots = slotCards(lobby, rttOf, whyOf, isFull(game.full, way.on));
  return {
    room: code.room, url: code.url, qr: code.qr, slots,
    mode: lobby.mode, difficulty: lobby.difficulty,
    games: GAMES, sport: game, lately: lately.ids,
    lengths: way.on && game.special?.length !== undefined ? [] : game.lengths, lengthTitle: game.lengthTitle, length: lobby.length,
    ...(game.special && way.offered ? { special: { chosen: way.chosen } } : {}),
    bench: lobby.bench().map((p) => p.name),
    canStart: mayBegin(),
    each: game.each === true,
    two: game.two === true,
    untimed: untimed(),
    ...(game.table && lobby.mode === 'friends' && peopleOf(lobby).keys.length > 0 ? { open: true } : {}),
    ...(game.colors ? { colors: game.colors } : {}),
    note: lost ? say('lost') : updating ? say('updating') : picker.note,
    calibrate: !game.calibration ? null : calibrates.ok ? { ok: true, who: calibrates.who.name, keys: isKeyboard(calibrates.who.clientId) } : { ok: false, reason: calibrates.reason },
    settingUp: lobby.players().some((p) => p.connected && !p.ready && p.screen === undefined),
    pair: game.soloPair === true,
    screenDelay, standStill, showStats, friendDirect, keepAwake, slow: slowNow(),
    screenUrl: code.url && screenUrl(code.url), screens: screens.count,
    online,
    ...(site ? { kept: true } : {}),
    ...(site && code.url ? { link: screenUrl(code.url) } : {}),
  };
}

/** Something in the lobby changed: redraw it and tell the phones. */
function changed(): void {
  if (screen === 'lobby') lobbyUi?.update(lobbyModel());
  if (screen === 'ready' && readying) {
    const may = readying.may();
    if (!may.ok && !comes(may)) return showLobby();
    readying.ui.note(!may.ok ? may.reason! : readying.there ? null : picker.note ?? say('getting', { game: game.name }));
    readying.go();
  }
  if (screen === 'calibrate') calibrationChanged();
  if (screen === 'match') display.showViews(viewsAt()); // someone may have moved to another screen
  pushStates();
  tellScreens();
}

/** Somebody at this screen plays with a phone. */
const phoneHere = (): boolean => lobby.players().some((p) => p.slot >= 0 && p.screen === undefined && !isKeyboard(p.clientId));
const keysHere = (): boolean => lobby.players().some((p) => p.slot >= 0 && isKeyboard(p.clientId));
const mayBegin = (): May => (lost || updating ? { ok: false } : mayStart(lobby, game));

function startMatch(): void {
  if (screen !== 'lobby' || !mayBegin().ok) return;
  makeReady({ hold: phoneHere() && !known.has(game.id) && heldIn(game, words.lang).steps.length > 0, how: game.howTo !== undefined && !told.has(game.id) }, mayBegin, startNow);
}

function startNow(): void {
  const names: Record<number, string> = {};
  for (const p of lobby.players()) if (p.slot >= 0) names[p.slot] = p.name;
  const swords = phonesPlaying();
  const gentle = game.sword === true && playsAlone() && swords.length === 1 && isNew(() => localStorage, swords[0]!);
  const cfg: GameConfig = { ...gameConfigFrom(lobby, Date.now(), screenDelay, game.special, game.full), ...(gentle ? { gentle } : {}), ...(game.table ? peopleOf(lobby) : game.moves ? { keys: peopleOf(lobby).keys } : {}) };
  blades.begin(swords, performance.now(), game.moves ? game.moves.quick ?? SWORD_HAND.quick : null, game.moves?.push);
  steerHands.clear();
  senses.clear();
  for (const id of swords) atTable.forget(id);
  record = site && !where.keeps ? null : startRecord(cfg);
  onTheWay = new OnTheWay();
  play(new MatchSession(game, { ...cfg, ...(record?.recorder instanceof MatchRecorder ? { log: record.recorder } : {}) }, names));
  lately.played(game.id);
  if (game.howTo) told.add(game.id);
  if (phoneHere()) known.add(game.id); // at the keyboard nobody has seen how to hold one
  beginMatch();
}

/** The phones that play. */
const phonesPlaying = (): string[] => lobby.players().filter((p) => p.slot >= 0 && !isKeyboard(p.clientId)).map((p) => p.clientId);

/** The public site takes no message above 128 KB (server/site.ts), which no round of a real match comes near. */
const LARGEST_RECORD = 120_000;
function sendMatch(m: SaveMatch): void {
  if (site && JSON.stringify(m).length > LARGEST_RECORD) return void queueMicrotask(() => savers.get(m.id)?.reply(true, recordNo(m.record))); // let go of, for the ones after it
  net.send({ type: 'saveMatch', ...m });
}

/** Keep a record of the match about to begin (what is in it: src/shared/matchData.ts). */
function startRecord(cfg: GameConfig): NonNullable<typeof record> {
  const players = Object.keys(cfg.controllers).map(Number).sort((a, b) => a - b).map((slot): RecordedPlayer => {
    const p = cfg.controllers[slot] === 'human' ? lobby.players().find((q) => q.slot === (cfg.pair && slot === 1 ? 0 : slot)) : undefined;
    if (!p) return { slot, kind: 'ai', phoneId: null, name: 'AI', aim: null };
    if (isKeyboard(p.clientId)) return { slot, kind: 'keyboard', phoneId: null, name: p.name, aim: null };
    return { slot, kind: 'phone', phoneId: p.clientId, name: p.name, aim: aims.get(game.id, p.clientId) };
  }).map((p): RecordedPlayer => (site ? { ...p, phoneId: p.phoneId && String(phoneNo.get(p.phoneId) ?? ''), name: p.kind === 'ai' ? p.name : `Player ${p.slot + 1}`, aim: null } : p));
  const { mode, length, difficulty, seed } = cfg;
  const apart = { ...(cfg.gentle ? { gentle: true } : {}), ...(cfg.special ? { special: true } : {}), ...(cfg.items ? { items: true } : {}), ...(cfg.foe ? { foe: cfg.foe } : {}) };
  const rules = Object.keys(apart).length > 0 ? { ...(game.tuning?.(difficulty, cfg.special) as object), ...apart } : game.tuning?.(difficulty) ?? null;
  const match: RecordedMatch = {
    game: game.id, mode: `${game.each ? lobby.mode : cfg.pair ? 'solo2v2' : mode}${cfg.special ? SPECIAL : cfg.challenge ? CHALLENGE : cfg.items ? WITH_ITEMS : cfg.foe ? WITH_FOE : ''}`, length, difficulty, seed, rules,
    screenDelayMs: screenDelay, players, ...(game.each ? { each: true } : {}),
  };
  const recorder = game.throws ? new ThrowRecorder(match) : game.bow ? new ArrowRecorder(match) : game.sword ? new StrikeRecorder(match) : game.table ? new ActRecorder(match) : game.moves ? new MoveRecorder(match) : new MatchRecorder(match);
  const saver = new MatchSaver(matchId(), () => ({ age: recorder.age(), head: recorder.head() }), sendMatch, showSaved);
  savers.set(saver.id, saver);
  return { recorder, saver };
}

/** Of the results on screen: the best the player has done so far, where that is kept. */
let bestText = '';
/** What a sport with an end of its own says there, with the best run so far. */
let ending: GameView['ending'];

/** On the results: say so when the match could not be stored. */
function showSaved(): void {
  if (screen === 'results') resultsUi?.note([bestText, record?.saver.failed && !site ? words.say('notSaved') : '', site ? onTheWay.text() : ''].filter((t) => t !== '').join('\n'));
}

function beginMatch(): void {
  swordWait = null;
  leaving.forget();
  live = true;
  matchNo++;
  screen = 'match';
  show(null);
  display.begin(viewsAt());
  pushStates();
  tellScreens();
  if (site) net.send({ type: 'playing' }); // and once a minute from now on
}

/** On the public site: an update need not wait for this page any more. */
function matchOver(): void {
  if (site) net.send({ type: 'playing', on: false });
}

function showResults(): void {
  matchOver();
  screen = 'results';
  display.over();
  const standings = session.standings();
  const again = DEMO ? null : showLobby;
  ending = endOf(session.view);
  resultsUi = game.words && ending ? endingView(game.words, ending, again) : resultsView(session.title(), standings.length > 0 ? standings : session.view.resultLabel, again, game.colors);
  show(resultsUi.root);
  bestText = playsAlone() ? keepBest(session.view.progress) : '';
  showSaved();
  if (site) console.log(onTheWay.text());
  const { id } = game;
  if (game.sword) for (const id of phonesPlaying()) hasFought(() => localStorage, id);
  [...throws.take(), ...arrows.take(), ...blades.take()].forEach(({ phoneId, data }, i) => {
    const named = { phone: findPlayer(phoneId)?.name ?? '', ...data }; // now: they may have left by the time it is sent
    setTimeout(() => keep({ type: 'saveCalibration', game: id, data: named, phoneId }), i * BETWEEN_SAVES_MS);
  });
  pushStates();
  tellScreens();
  if (DEMO) setTimeout(startDemo, DEMO_RESTART_MS);
}

/** With what the best run is, for one player alone. */
function endOf(v: GameView): GameView['ending'] { return v.ending && { ...v.ending, lines: [...v.ending.lines, ...keepRun(v)] }; }
/** Keeps what a run came to, also one that is left. */
function keepRun({ best: got }: GameView): Say[] {
  const me = lobby.players().find((p) => p.slot === 0);
  if (!got || !me || !playsAlone()) return [];
  const { difficulty } = session.cfg;
  return bestRun(() => localStorage, `${game.id} ${difficulty} ${me.clientId}`, got, difficulty);
}

/** Keep how far someone got alone, by player and level, and say how that was. */
function keepBest(got: GameView['progress']): string {
  const me = lobby.players().find((p) => p.slot === 0);
  if (!got || !me) return '';
  const { difficulty } = session.cfg;
  return bestLine(got, best(() => localStorage, `${game.id} ${difficulty} ${me.clientId}`, got.done), WORDS[difficulty][0]) /* in English, as the rest of the line */;
}

function startDemo(): void {
  play(attract(game, params.has('special') ? { special: true } : params.has('items') ? { items: true } : {}));
  beginMatch();
}

// ---- calibration ----------------------------------------------------------------

/** Calibrate whoever is first in front of this screen, wherever they sit. */
function calibrate(): void {
  const m = mayCalibrate(lobby);
  if (screen !== 'lobby' || lost || updating || !game.calibration || !m.ok) return;
  const { clientId } = m.who;
  const may = (): May => {
    const p = findPlayer(clientId);
    if (lost || updating || !p?.connected) return { ok: false };
    return p.ready ? { ok: true } : { ok: false, reason: say('notReady', { name: p.name }) };
  };
  makeReady({ hold: false, how: false }, may, () => startCalibration(clientId));
}

/**
 * Calibrate this player's phone. The court stays on screen behind the panel with a fresh attract match
 * that is not stepped (frame() skips it), so no ball or shuttle is in play. The HUD stays hidden.
 */
function startCalibration(clientId: string): void {
  const calibration = game.calibration;
  const p = findPlayer(clientId);
  if (!calibration || !p) return;
  const run = new CalibrationRun(game.id, calibration, p.name, new Date(), { readyMs: CAL_READY_MS, now: () => performance.now() });
  const ui = calibrationView({
    onRedo: () => calibrationAct((r) => r.redo()),
    onSkip: () => calibrationAct((r) => r.skip()),
    onFinish: () => calibrationAct((r) => r.finish()),
    onLobby: showLobby,
  });
  const gameId = game.id;
  const phone = isKeyboard(p.clientId) ? {} : { phoneId: p.clientId };
  const save = new CalibrationSave(run, () => keep({ type: 'saveCalibration', game: gameId, data: run.toFile(), ...phone }), changed);
  cal = { run, game, ui, save, clientId: p.clientId, aimKept: false, aimNote: null };
  // The match that build() began has no ball in play yet: it stays frozen there.
  screen = 'calibrate';
  show(ui.root);
  changed();
}

function calibrationAct(act: (r: CalibrationRun) => void): void {
  if (screen !== 'calibrate' || !cal) return;
  act(cal.run);
  changed();
}

/** Redraw the panel, and once the run is saving, schedule its save (sent after CAL_SAVE_DELAY_MS). */
function calibrationChanged(): void {
  if (!cal) return;
  if (cal.run.phase !== 'running' && !cal.aimKept) {
    cal.aimKept = true; // once per run, when its last step is done or Finish is pressed
    const profile = aimToSave(cal.run.aim());
    if (profile !== undefined && !isKeyboard(cal.clientId)) {
      aims.learned(cal.game.id, cal.clientId, profile); // used from the next match on, whether or not the database keeps it
      keep({ type: 'saveAim', game: cal.game.id, phoneId: cal.clientId, profile });
    }
  }
  cal.save.update();
  calShownReady = cal.run.ready();
  const saved = [cal.save.text, cal.aimNote].filter((t) => t !== null).join(' \u00b7 ') || null;
  cal.ui.update(calibrationModel(cal.run, cal.game.calibration?.steps.length ?? 0, cal.game.name, saved));
}

/** Drop the run without saving (Esc, Back to lobby). */
function endCalibration(): void {
  cal?.save.cancel();
  cal?.ui.dispose();
  cal = null;
}

/** A swing, toss or follow-through from the one who calibrates; anyone else is ignored. */
function calibrationInput(clientId: string, act: (r: CalibrationRun) => void): void {
  if (cal?.clientId === clientId) calibrationAct(act);
}

// ---- network ------------------------------------------------------------------

function onServer(m: ServerToHost): void {
  switch (m.type) {
    case 'online':
      online = m;
      changed();
      break;
    case 'roomCreated':
      code.set(m.room, m.key);
      echoes = m.echoes === true;
      if (lost) lineBack(m.here ?? []);
      changed();
      break;
    case 'relay':
      relay = m;
      break;
    case 'echo': {
      const ms = ownLine.answered(m.t, performance.now());
      if (ms !== null && screen === 'match') record?.recorder.own(ms);
      break;
    }
    case 'updating':
      updating = true;
      changed();
      break;
    case 'phoneJoined':
      if (isKeyboard(m.clientId)) break; // keyboard ids are the host's own; a phone can't claim one
      if (m.no !== undefined) phoneNo.set(m.clientId, m.no);
      if (stillHere.has(m.clientId) && m.ready && m.line !== undefined && m.line === phoneLine.get(m.clientId)) { // it never went: its sword, its compass and all it does go on
        stillHere.delete(m.clientId);
        sentState.delete(m.clientId);
        pushStates();
        break;
      }
      if (m.line !== undefined) phoneLine.set(m.clientId, m.line);
      phoneJoined(m.clientId, m.name, m.app, m.screen);
      if (stillHere.delete(m.clientId) && !m.ready && screen === 'match') session.left(slotOf(m.clientId)); // it went and came while nobody here could hear it
      if (!m.ready) break;
      readyUp(m.clientId);
      changed();
      break;
    case 'phoneLeft':
      phoneLeft(m.clientId);
      break;
    case 'fromPhone':
      if (isKeyboard(m.clientId)) break;
      fromPhone(m.clientId, m.msg);
      break;
    case 'screenJoined':
      screens.joined(m.screen, performance.now());
      if (site) screenLines.joined(m.screen);
      changed();
      break;
    case 'screenLeft':
      screens.left(m.screen);
      screenLines.left(m.screen);
      changed();
      break;
    case 'fromScreen':
      if (m.msg.type === 'phoneLine') farPhones.told(m.screen, m.msg);
      else if (m.msg.type === 'direct') screenLines.said(m.screen, m.msg, performance.now());
      else screens.got(m.screen, m.msg, performance.now());
      break;
    case 'calibrationSaved':
    case 'calibrationError':
      cal?.save.reply(calibrationSavedText(m)); // ends the run and redraws, if this run's file was sent
      break;
    case 'matchSaved':
      savers.get(m.id)?.reply(m.ok, m.no);
      break;
    case 'aim':
      aims.loaded(m.game, m.phoneId, m.profile, m.failed === true);
      break;
    case 'aimSaved':
      if (cal && cal.clientId === m.phoneId && cal.game.id === m.game) {
        cal.aimNote = aimSavedText(m.ok);
        changed();
      }
      break;
  }
}

/** The match stands still until the line is back. */
function lineLost(): void {
  lost = true;
  ownLine.clear();
  phoneLines.anew();
  session.hold(true, 'line');
  changed();
}

/** `here`: the phones that are still there. What they do is heard again from now on. */
function lineBack(here: readonly string[]): void {
  lost = false;
  backAt = performance.now();
  if (screen === 'match') comeBack.begin(backAt); // and then frame() lets it go on
  else session.hold(false, 'line');
  stillHere.clear();
  for (const p of [...lobby.players()]) {
    if (!p.connected || isKeyboard(p.clientId)) continue;
    if (here.includes(p.clientId)) stillHere.add(p.clientId);
    else phoneLeft(p.clientId);
  }
}

const ENDS = { gone: 'hostGone', replaced: 'hostTwice', closed: 'closed', busy: 'busy', idle: 'idle', updating: 'updating', noServer: 'noServer', noSite: 'noSite' } as const satisfies Record<LineEnd, Word>;

/** There is no room any more, and no way back into one. */
function lineEnded(why: LineEnd): void {
  if (why !== 'noServer') {
    if (screen === 'match') keepRun(session.view);
    endCalibration();
    measuring = null;
    screen = 'title';
    live = false;
    readying = null;
    play(attract(built ?? GAMES[0]!));
    display.end();
  }
  const next = why === 'gone' || why === 'idle' ? 'newGame' : why === 'busy' || why === 'noSite' || why === 'updating' ? 'tryAgain' : undefined;
  show(messageView(words.say(ENDS[why]), next && { label: words.say(next), onClick: () => location.reload() }));
}

/** Another screen has gone, with all who look at it, or is back. */
function screenDark(id: string, dark: boolean): void {
  lobby.setDark(id, dark);
  if (screen === 'match') {
    for (const p of lobby.players()) {
      if (p.screen !== id || p.slot < 0 || !p.connected) continue;
      if (!dark && p.ready) session.joined(p.slot, p.name);
      if (!dark) continue;
      session.left(p.slot);
      record?.recorder.left(p.slot);
    }
  }
  changed();
}

/** What a screen shows around the match. */
function about(id: string): About {
  const wait = live ? waiting() : null;
  const standings = screen === 'results' ? session.standings() : [];
  const here = live ? [0, 1, 2, 3].filter((s) => session.inMatch(s) && session.isHuman(s) && sitsAt(id)(s)) : [];
  const seats = screen === 'match' && here.length === 0 ? seatsWaiting(lobby.players(), (s) => session.inMatch(s)) : [];
  return {
    game: game.id,
    match: matchNo,
    stage: screen === 'match' || screen === 'results' ? screen : 'lobby',
    views: live ? viewsAt(id) : FULL_VIEW,
    names: [...session.playerNames()],
    teams: teamNames(lobby),
    here,
    ...(seats.length > 0 ? { seats } : {}),
    chips: live ? chips() : [],
    ...(session.view.hudScore.items ? { hands: [handsOf(lobby, 0, id), handsOf(lobby, 1, id)] as const } : {}),
    ...(session.view.bags ? { ownHands: [...session.view.bags.keys()].map((s) => [s, handsAt(lobby, s)] as const) } : {}),
    solo: playsAlone() && sitsAt(id)(0),
    players: lobby.players().map((p) => ({ name: p.name, slot: p.slot, here: p.screen === id })),
    mode: lobby.mode,
    waiting: wait,
    title: screen === 'results' ? session.title() : '',
    result: standings.length > 0 ? standings : session.view.resultLabel,
    ...(screen === 'results' && ending ? { ending } : {}),
  };
}

/** Each other screen gets what it shows around the match, if that has changed. */
function tellScreens(): void {
  if (screens.count > 0) screens.about(about);
}

function phoneJoined(clientId: string, name: string, app?: string, at?: string): void {
  const p = lobby.join(clientId, name, app, at);
  if (at !== undefined && screens.isDark(at)) lobby.setDark(at, true);
  sentState.delete(clientId);
  if (!isKeyboard(clientId)) {
    clocks.reset(clientId);
    onces.set(clientId, new Once());
    // At home the server is this computer: there is no shorter way. A phone at another screen has to wait until that has a line (farLines).
    if (site && at === undefined) phoneLines.joined(clientId, app, performance.now());
    else phoneLines.left(clientId);
    if (site && at === undefined) directLines.joined(clientId, app, performance.now());
    else directLines.left(clientId);
    blades.forget(clientId);
    atTable.forget(clientId);
    senses.delete(clientId); // its compass may start anew
    steerHands.delete(clientId);
    bowHands.delete(clientId); // it may have dropped out in the middle of a pull, also without anyone noticing
    matchInput(clientId, { kind: 'draw', pull: null, yaw: 0, pitch: 0 });
    ping(clientId);
    loadAims();
  }
  if (isKeyboard(clientId)) readyUp(clientId); // keyboard players need no setup
  changed();
}

/** A player is ready to swing: gate the lobby start, or resume a paused match for a seated slot. */
function readyUp(clientId: string): void {
  lobby.setReady(clientId, true);
  const p = findPlayer(clientId);
  if (screen === 'match' && p && p.slot >= 0 && !p.dark) session.joined(p.slot, p.name);
  if (screen === 'calibrate' && cal?.clientId === clientId) cal.run.setPaused(false);
}

function phoneLeft(clientId: string): void {
  directLines.left(clientId);
  phoneLines.left(clientId);
  sentState.delete(clientId);
  if (screen === 'lobby' || screen === 'ready') {
    forget(clientId);
  } else {
    lobby.leave(clientId);
    const slot = slotOf(clientId);
    if (screen === 'match' && slot >= 0) {
      session.left(slot);
      record?.recorder.left(slot);
    }
    if (screen === 'calibrate' && cal?.clientId === clientId) cal.run.setPaused(true);
  }
  changed();
}

function forget(clientId: string): void {
  lobby.remove(clientId);
  clocks.remove(clientId);
  onces.delete(clientId);
}

/** `direct`: it came by the direct line. A copy of it may come by the server too, or have been here before. */
function fromPhone(clientId: string, msg: PhoneMsg & Numbered, direct = false): void {
  const now = performance.now();
  if (msg.type === 'direct') return directLines.answered(clientId, msg);
  if (onces.get(clientId)?.fresh(msg) === false) return;
  if (msg.type === 'pong') {
    const before = latencyColor(rttOf(clientId));
    clocks.pong(clientId, msg.h0, msg.p, now, direct);
    const way = wayOf(clientId);
    if (way !== null && direct === (way !== 'server') && ownLine.fair(msg.h0, now)) phoneLines.trip(clientId, now - msg.h0, way);
    if (screen === 'match' && isNear(clientId) && direct === directLines.alive(clientId, now)) onTheWay.trip(now - msg.h0);
    if (screen === 'lobby' && latencyColor(rttOf(clientId)) !== before) changed();
    return;
  }
  if (msg.type === 'ready') {
    readyUp(clientId);
    changed();
    return;
  }
  if (msg.type === 'pickTeam') {
    if (screen === 'lobby' && lobby.pickTeam(clientId, msg.team)) changed();
    return;
  }
  if (msg.type === 'felt') {
    const slot = slotOf(clientId);
    if (screen !== 'results' || !record || slot < 0) return;
    record.recorder.felt(slot, msg.felt);
    record.saver.save();
    return;
  }
  if (screen === 'measure') {
    if (msg.type === 'swing') measuring?.test.swing(clientId, { ms: now - clocks.ageSec(clientId, msg.t, now) * 1000, side: msg.side, power: msg.power });
    return;
  }
  if (screen === 'calibrate') {
    if (msg.type === 'swing') calibrationInput(clientId, (r) => r.swing(calSwing({ ...msg, side: senseOf(clientId).read(msg).side }, now)));
    else if (msg.type === 'serveReady') calibrationInput(clientId, (r) => r.toss());
    else if (msg.type === 'swingFollow') calibrationInput(clientId, (r) => r.follow(msg.t, msg.follow, msg.tipEnd));
    return;
  }
  if (game.table && (msg.type === 'blade' || msg.type === 'slide')) {
    const along = screen === 'match' ? atTable.heard(clientId, msg, session.view.phones?.get(slotOf(clientId))) : null;
    if (along !== null) matchInput(clientId, { kind: 'reach', along });
    return;
  }
  if (game.moves && (msg.type === 'choose' || msg.type === 'pad')) return screen !== 'match' ? undefined : matchInput(clientId, msg.type === 'pad' ? { kind: 'pad', x: msg.x, y: msg.y } : { kind: 'choose', what: msg.what });
  if (msg.type === 'choose' && !game.table) return msg.what === 'use' || msg.what === 'power' ? matchInput(clientId, { kind: msg.what }) : undefined;
  if (msg.type === 'choose') return matchInput(clientId, { kind: 'choose', what: msg.what });
  if (msg.type === 'blade' && game.throws) return steerInput(clientId, msg);
  if (msg.type === 'blade') {
    if (screen !== 'match' || !(game.sword || game.moves)) return;
    // While nothing is drawn, as in a hidden tab, the match stands still: a swing would meet a guard that cannot move.
    const asleep = now - last > ASLEEP_MS;
    for (const i of blades.feed(clientId, msg, clocks.ageSec(clientId, msg.t, now), now)) if (i.kind === 'blade' || !asleep) matchInput(clientId, i);
    return;
  }
  if (msg.type === 'serveReady' && (game.sword || game.moves)) return blades.aimHere(clientId);
  if (msg.type === 'draw' || msg.type === 'loose') return bowInput(clientId, msg);
  if (msg.type === 'throwTrace') throws.trace(clientId, msg);
  else if (msg.type === 'throw' && screen === 'match' && session.view.serveWaitSlot === slotOf(clientId)) throws.thrown(clientId, msg, aboutTurn());
  const ageSec = 't' in msg && msg.t !== undefined ? clocks.ageSec(clientId, msg.t, now) : (clocks.rtt(clientId) ?? 0) / 2000;
  if (msg.type === 'swing') {
    clocks.swung(clientId, ageSec);
    const p = findPlayer(clientId);
    if (p && screen === 'match' && isNear(clientId)) onTheWay.swing(ageSec, reachHere(p).transit, direct);
  }
  const input = phoneInput(msg, ageSec, now, aims.get(game.id, clientId), senseOf(clientId));
  if (input) matchInput(clientId, input);
}

/** It plays, at this screen. */
function isNear(clientId: string): boolean {
  const p = findPlayer(clientId);
  return p !== undefined && p.slot >= 0 && p.screen === undefined;
}

function senseOf(clientId: string): SwingSense {
  let s = senses.get(clientId);
  if (!s) senses.set(clientId, s = new SwingSense());
  return s;
}

/** A phone that steers a golden ball. */
function steerInput(clientId: string, msg: Extract<PhoneMsg, { type: 'blade' }>): void {
  if (screen !== 'match' || session.view.steering !== slotOf(clientId)) return void steerHands.delete(clientId); // the next ball begins anew
  let hand = steerHands.get(clientId);
  if (!hand) steerHands.set(clientId, hand = { hand: new SteerHand(), kept: 0 });
  matchInput(clientId, hand.hand.feed(msg));
  if (msg.t - hand.kept < STEER_KEPT_MS) return;
  hand.kept = msg.t;
  throws.steered(clientId, [Math.round(msg.t), Math.round(hand.hand.turned), ...msg.q.map((n) => Math.round(n * 1000) / 1000)]);
}

/** Once a picture, before the match goes on: every bow aims where it does now, not where the last message that came said. */
function aimBows(now: number): void {
  for (const [id, hand] of bowHands) {
    const t = clocks.phoneTime(id, now) ?? hand.heard;
    const i = t === null ? null : hand.shown(t);
    if (i) matchInput(id, i);
  }
}

/** A phone with a finger on the string, or one that has just let go. */
function bowInput(clientId: string, msg: Extract<PhoneMsg, { type: 'draw' | 'loose' }>): void {
  let hand = bowHands.get(clientId);
  if (!hand) bowHands.set(clientId, hand = new BowHand());
  const i = msg.type === 'draw' ? hand.draw(msg) : hand.loose(msg);
  if (!i) return;
  if (i.kind === 'loose' && i.pull >= LEAST_PULL && screen === 'match' && session.view.serveWaitSlot === slotOf(clientId)) {
    const { target, arrow, spec, wind, clock } = session.view.scene as Record<string, unknown>;
    arrows.add(clientId, { ...hand.last, aim: [i.yaw, i.pitch] }, { target, arrow, spec, wind, clock });
  }
  matchInput(clientId, i.kind === 'loose' && hand.last ? { ...i, phone: { ...hand.last, ageSec: clocks.ageSec(clientId, msg.t, performance.now()) } } : i);
}

/** Which ball a throw was, for the log. */
function aboutTurn(): Record<string, unknown> {
  const { frame, ball, aim } = session.view.scene as { frame?: number; ball?: number; aim?: unknown };
  return { frame, ball, aim };
}

function matchInput(clientId: string, i: PlayerInput): void {
  const slot = slotOf(clientId);
  if (screen === 'match' && slot >= 0) session.input(slot, i);
}

function ping(clientId: string): void {
  net.toPhone(clientId, { type: 'ping', id: ++pingId, h0: performance.now() });
}

/** Once a second: how long this computer's own way to the server takes, and what is wrong with whose line. */
function ownWay(): void {
  const now = performance.now();
  if (picker.note !== null || !built) ownLine.distract(now + 1000); // its files come over the same line
  if (echoes && !lost && document.visibilityState === 'visible') net.send({ type: 'echo', t: now });
  const wake = awake.tick(keepAwake && echoes) && !lost && document.visibilityState === 'visible';
  if (!wake) waking = void clearInterval(waking);
  else waking ??= setInterval(() => net.send({ type: 'awake' }), WORD_MS);
  const was = JSON.stringify([unsteady, whys]);
  unsteady = ownLine.unsteady(now);
  // While nobody looked at the page its lines went to sleep.
  if (ownLine.watched(now)) whys = Object.fromEntries(lobby.players().flatMap((p) => { const why = phoneLines.why(p.clientId, wayOf(p.clientId), !ownLine.calm, now); return why ? [[p.clientId, why]] : []; }));
  if (screen === 'lobby' && was !== JSON.stringify([unsteady, whys])) changed();
}
const ownNow = (): { ms: number; unsteady: boolean } | undefined => (ownLine.ms === null ? undefined : { ms: Math.round(ownLine.ms), unsteady });
let whys: Readonly<Record<string, PhoneWhy>> = {};
const whyOf = (clientId: string): PhoneWhy | null => whys[clientId] ?? null;

function pingAll(): void {
  for (const p of lobby.players()) {
    if (!p.connected || isKeyboard(p.clientId)) continue;
    ping(p.clientId);
    const way = site && screen === 'match' && p.slot >= 0 ? wayOf(p.clientId) : null; // at home there is only one
    if (way !== null) record?.recorder.went(p.slot, way);
  }
}

/** Send each phone its own `state` when it differs from what it last got. */
/** What a phone that is a sword shows when its own sword holds things up. */
function swordState(clientId: string, state: PhoneState): PhoneState {
  if (!game.sword || state.screen !== 'match') return state;
  // It only sends its sword while it fights, and it is to be seen when that is quick enough again.
  if (blades.gone(clientId)) return { ...state, sword: 'fight', banner: 'The computer fights for you until your sword is heard again' };
  return swordWait?.for === 'aim' && swordWait.id === clientId ? { ...state, banner: 'Point your sword at the other one' } : state;
}

function pushStates(): void {
  if (screen === 'title') return;
  for (const p of lobby.players()) {
    if (!p.connected || isKeyboard(p.clientId)) continue;
    const slot = p.slot >= 0 ? p.slot : null;
    const state = screen === 'lobby' || screen === 'ready' ? lobbyState(slot, game.each)
      : screen === 'measure' ? (measuring?.over ? lobbyState(slot) : measuringState(slot))
      : screen === 'calibrate' && cal ? calPhoneState(cal.run, p.clientId === cal.clientId)
      : swordState(p.clientId, session.phoneState(slot));
    if (site && !where.keeps && state.type === 'state') delete state.ask; // nobody would keep the answer
    const json = JSON.stringify(state);
    if (sentState.get(p.clientId) === json) continue;
    sentState.set(p.clientId, json);
    net.toPhone(p.clientId, state);
  }
}

// ---- keyboard -----------------------------------------------------------------

bindKeyboard(
  (key, i) => {
    const clientId = `${KEYBOARD_PREFIX}${key}`;
    if (screen === 'measure') {
      if (i.kind === 'swing') measuring?.test.swing(clientId, { ms: performance.now(), side: i.side, power: i.power });
    } else if (screen !== 'calibrate') matchInput(clientId, i);
    else if (i.kind === 'swing') {
      const now = performance.now(); // a keyboard swing has no phone clock: its host time stands in for t
      calibrationInput(clientId, (r) => calKeyboardSwing(r, { t: now, atMs: now, power: i.power, side: i.side, ...(i.shot ? { shot: i.shot } : {}) }));
    }
  },
  () => {
    if (screen !== 'lobby') return;
    const next = KEYBOARD_PLAYERS.find(([id]) => !findPlayer(id));
    if (!next) return;
    const first = KEYBOARD_PLAYERS.map(([id]) => findPlayer(id)).find((q) => q);
    phoneJoined(next[0], next[1]);
    if (first && lobby.mode === 'doubles') {
      const firstTeam = first.slot >= 2 ? 1 : 0;
      lobby.pickTeam(next[0], firstTeam === 0 ? 1 : 0); // the second keyboard player takes the other team
      changed();
    }
  },
  () => game.bow === true,
  () => game.sword === true,
  () => (game.table === undefined || screen !== 'match' ? null : keyboardsOf(lobby)),
  () => (game.moves === undefined || screen !== 'match' ? null : { who: keyboardsOf(lobby), leans: game.moves.leans === true, winds: game.moves.winds === true }),
);

/** Whether to leave a match is asked first, for as long as this. */
const leaving = new Twice(3000);
document.addEventListener(CARD, (e) => {
  const { slot, at } = (e as CustomEvent<CardClick>).detail;
  if (screen === 'match' && isHere(slot)) session.input(slot, { kind: 'choose', what: `card:${at}` });
});

/** Calibration keys, while a run is on screen: R redo, S skip, F finish, Esc back to the lobby without saving. Esc also ends a measurement, and a match at a table when it is pressed twice. */
window.addEventListener('keydown', (e) => {
  if ((screen === 'measure' || screen === 'ready') && e.code === 'Escape') return showLobby();
  if (screen === 'match' && game.table && !DEMO && e.code === 'Escape') {
    if (!e.repeat && leaving.press(performance.now())) { // not by a key that is only held down
      keepRun(session.view);
      showLobby();
    }
    return;
  }
  if (screen !== 'calibrate' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'KeyR') calibrationAct((r) => r.redo());
  else if (e.code === 'KeyS') calibrationAct((r) => r.skip());
  else if (e.code === 'KeyF') calibrationAct((r) => r.finish());
  else if (e.code === 'Escape') showLobby();
});

// ---- loop -----------------------------------------------------------------------

const playsAlone = (): boolean => !DEMO && (lobby.mode === 'solo' || lobby.mode === 'solo2');

function onEvents(events: GameEvent[]): void {
  display.happened(events, session.view, playsAlone());
  if (game.table) for (const p of lobby.players()) if (p.slot >= 0 && !isKeyboard(p.clientId)) for (const e of events) atTable.happened(p.clientId, p.slot, e);
  for (const e of events) {
    switch (e.type) {
      case 'hit':
        buzz(e.slot, { type: 'hit', quality: e.quality, ...(e.kind ? { kind: e.kind } : {}) });
        break;
      case 'buzz':
        buzz(e.slot, { type: 'hit', quality: e.quality ?? (e.kind === 'strike' ? 'perfect' : 'good'), kind: e.kind });
        break;
      case 'thrown':
        if (record?.recorder instanceof ThrowRecorder) record.saver.save(record.recorder.thrown(e.throw));
        break;
      case 'arrow':
        if (record?.recorder instanceof ArrowRecorder) record.saver.save(record.recorder.shot(e.arrow));
        break;
      case 'strike':
        strikeSeen(e.strike);
        break;
      case 'moved':
        if (record?.recorder instanceof MoveRecorder) record.recorder.moved(e.move);
        break;
      case 'act':
        if (record?.recorder instanceof ActRecorder) record.recorder.acted(e.act);
        break;
      case 'run':
        if (record?.recorder instanceof ActRecorder) record.recorder.ran(e.run);
        record?.saver.save();
        break;
      case 'point': case 'round':
        saveStrikes(e.type === 'point' ? e.team : null);
        break;
      case 'match':
        saveStrikes();
        if (record && !(record.recorder instanceof MatchRecorder)) record.saver.save(); // the last throw was stored before there was a winner
        showResults();
        break;
    }
  }
}

/** The phone that plays `slot` buzzes, if a person does. */
function buzz(slot: number, hit: Extract<HostToPhone, { type: 'hit' }>): void {
  const phone = lobby.players().find((q) => q.slot === session.phoneSlot(slot) && q.connected);
  if (!phone || !session.isHuman(slot)) return;
  const n = ++toldNo;
  net.toPhone(phone.clientId, directLines.send(phone.clientId, { ...hit, n }) ? { ...hit, n } : hit);
}

/** A swing in a sport with a sword: for the record, and for the log of whichever phone it was of or against. */
function strikeSeen(s: StrikeFacts): void {
  if (record?.recorder instanceof StrikeRecorder) record.recorder.struck(s);
  for (const p of lobby.players()) {
    if (p.slot < 0 || isKeyboard(p.clientId) || !session.isHuman(p.slot)) continue;
    if (p.slot === s.slot) blades.struck(p.clientId, s);
    else blades.met(p.clientId, s);
  }
}

/** The strikes, the shots and things, or the moves, of the round or the point that is over. `team`: who won that. */
function saveStrikes(team: 0 | 1 | null = null): void {
  if (record?.recorder instanceof MoveRecorder) for (const r of record.recorder.take(team)) record.saver.save(r);
  if (record?.recorder instanceof StrikeRecorder || record?.recorder instanceof ActRecorder) for (const r of record.recorder.take()) record.saver.save(r);
}

/** Whose sword the fight waits for, and what for. */
let swordWait: { id: string; name: string; for: 'news' | 'aim' } | null = null;
/** Once a frame, in a sport with a sword: nobody is hit while the news of their sword is on its way. */
function watchSwords(now: number): void {
  if (!game.sword || screen !== 'match' || DEMO || deaf(now)) return;
  const swords = lobby.players().filter((p) => session.inMatch(p.slot) && p.connected && !p.dark && !isKeyboard(p.clientId) && (session.isHuman(p.slot) || blades.gone(p.clientId)));
  const { waits, gone, back } = blades.check(swords.map((p) => p.clientId), now, session.view.phase === 'salute');
  // Connected, but its sword is not: as if the phone had left, and joined again.
  for (const p of swords) {
    if (gone.includes(p.clientId)) {
      session.left(p.slot);
      record?.recorder.left(p.slot);
    } else if (back.includes(p.clientId)) session.joined(p.slot, p.name);
  }
  swordWait = waits && { ...waits, name: findPlayer(waits.id)!.name };
  session.hold(waits !== null);
}

/** Nothing can be heard of anyone, or only since a moment ago: a silence is this page's own then, and not theirs. */
const deaf = (now: number): boolean => lost || now - backAt < 1000;

function waiting(): Say | null {
  if (lost) return say('lost');
  const n = screen === 'match' ? comeBack.left(performance.now()) : 0;
  if (n > 0) return say('backIn', { n });
  const wait = session.waitingFor();
  if (!wait && swordWait && screen === 'match') return say(swordWait.for === 'aim' ? 'waitAim' : 'waitPhone', { name: swordWait.name });
  if (wait && session.cfg.challenge) return say('waitOnly', { name: wait.name }); // nobody plays a run for somebody else
  return wait && say('waitFor', { name: wait.name, n: wait.secondsLeft });
}

/** Whether a phone's direct line is no slower than its way by the server, or nobody knows yet. A friend's screen that is busy drawing may hold its phones up. */
function isQuick(clientId: string): boolean {
  const [direct, server] = [clocks.rtt(clientId, true), clocks.rtt(clientId)];
  return direct === null || server === null || direct <= server + 30;
}

/** By which way a phone's messages come now; null when it has a line of which that is not known yet. */
function wayOf(clientId: string): LineWay | 'server' | null {
  if (!directLines.alive(clientId, performance.now())) return 'server';
  const at = findPlayer(clientId)?.screen; // its line goes over that screen's
  return at !== undefined && screenLines.way(at) === 'relay' ? 'relay' : directLines.way(clientId);
}

/** Whole ms: nobody reads more. */
function pingOf(clientId: string): { ping?: number; way?: LineWay } {
  const [rtt, way] = [rttOf(clientId), wayOf(clientId)];
  return rtt === null ? {} : { ping: Math.round(rtt), ...(way === null || way === 'server' ? {} : { way }) };
}

/** To that phone and back, ms, by the way that its messages take now; null for a keyboard, and as long as it is not known. */
function rttOf(clientId: string): number | null {
  if (isKeyboard(clientId)) return null;
  return (directLines.alive(clientId, performance.now()) ? clocks.rtt(clientId, true) : null) ?? clocks.rtt(clientId);
}

/** Everyone who plays, with how good their phone's connection is. */
function chips(): Chip[] {
  return lobby.players()
    .filter((p) => p.slot >= 0 && session.inMatch(p.slot))
    .map((p) => ({ name: p.name, team: p.slot < 2 ? 0 : 1, ...(game.colors?.[p.slot] ? { color: game.colors[p.slot]! } : {}), ...pingOf(p.clientId), latency: latencyColor(rttOf(p.clientId)), connected: p.connected, ...(whyOf(p.clientId) ? { hint: whyOf(p.clientId)! } : {}), ...(live && game.sword && blades.slow(p.clientId, performance.now()) ? { note: 'Slow Wi-Fi: move closer to the router' } : {}) }));
}

/** A person plays `slot` in front of this screen. */
const isHere = (slot: number): boolean => !DEMO && session.isHuman(slot) && sitsAt()(slot);

/** How far a player at this screen is. */
function reachHere(p: LobbyPlayer): Reach {
  const delay = screenDelay / 1000;
  const slow = game.sword ? 0 : clocks.slow(p.clientId);
  if (!site || untimed() || isKeyboard(p.clientId)) return near(delay, slow);
  const people = [0, 1, 2, 3].filter((s) => session.inMatch(s) && session.isHuman(s)); // now: the computer may have taken over from someone
  return lineReach(delay, clocks.rtt(p.clientId), slow, standStill && personAcross(p.slot, people));
}

/** Players at another screen see the match later than those here, and are judged by what they saw. */
function setReaches(note: boolean): void {
  session.setButtonless(lobby.players().filter((p) => p.slot >= 0 && !hasItemButton(p)).map((p) => p.slot));
  for (const p of lobby.players()) {
    if (p.slot < 0) continue;
    const reach = p.screen === undefined ? reachHere(p) : screens.reach(p.screen, clocks.rtt(p.clientId), standStill);
    session.setReach(p.slot, reach);
    if (note && reach.waits) record?.recorder.seenLate(p.slot, reach.delay * 1000);
  }
}

/** The phones at another screen have a line as long as that screen has one. */
function farLines(now: number): void {
  for (const p of lobby.players()) {
    if (p.screen === undefined || isKeyboard(p.clientId)) continue;
    const known = directLines.knows(p.clientId);
    if (!known && p.connected && speaksDirect(p.app) && screenLines.alive(p.screen, now)) directLines.joined(p.clientId, p.app, now);
    else if (known && !screenLines.alive(p.screen, now)) directLines.left(p.clientId); // and anew, with all its tries, once that is back
  }
}

const TELL_MS = 100;
let toldAt = 0;
/** How often it is noted for the record how late they see it. */
const NOTE_MS = 1000;
let notedAt = 0;
/** So long without a frame, and the page is not drawn at all. */
const ASLEEP_MS = 300;
let last = performance.now();
function frame(t: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(Math.max((t - last) / 1000, 0), MAX_DT);
  const frameMs = t - last;
  const stepStart = last; // the host-clock time the sim is currently at
  last = t;
  if (!lost && comeBack.left(t) === 0) session.hold(false, 'line');
  if (!deaf(t)) screens.tick(t);
  ownLine.frame(t);
  directLines.tick(t);
  screenLines.tick(t);
  farLines(t);
  if (live) { // also with nobody elsewhere: someone may have just come over to this screen
    const note = screen === 'match' && t - notedAt >= NOTE_MS;
    if (note) notedAt = t;
    setReaches(note);
  }
  watchSwords(t);
  aimBows(t);
  // No phone is named: it is only about how people move, and nothing of this game goes with a player into the database.
  const made = screen === 'calibrate' ? null : atTable.log.next(t);
  if (made) keep({ type: 'saveCalibration', game: 'shell', data: made.data });
  // While calibrating or measuring, the attract match is frozen: the court is drawn, nothing moves.
  const covered = screen === 'lobby' || screen === 'ready'; // nothing is to be seen of a match, so none is played
  const events = covered || screen === 'calibrate' || screen === 'measure' ? [] : session.step(dt, stepStart);
  if (screen === 'calibrate' && cal && cal.run.ready() !== calShownReady) changed(); // the get-ready pause ran out
  measureFrame(t);
  const view = session.view;
  if (live && screen === 'match' && record) {
    const point = record.recorder.frame(view, dt, frameMs, (slot) => session.isHuman(slot));
    if (point) record.saver.save(point);
  }
  if (built && !covered) display.draw(view, dt, live && screen === 'match' ? isHere : null);
  if (live) {
    screens.frame(t, () => session.view, events); // before what follows from them: a match's end comes last
    onEvents(events);
    const why = screen === 'match' && leaving.asking(t) ? say('leaveAsk') : waiting();
    display.around(session.view, { names: session.playerNames(), teams: DEMO ? TEAM_NAME : teamNames(lobby), here: isHere, hands: (team) => handsOf(lobby, team), ownHands: (slot) => handsAt(lobby, slot), chips: chips(), stats: showStats && !DEMO, own: ownNow(), waiting: why && words.say(why) });
    pushStates();
    if (t - toldAt >= TELL_MS) {
      toldAt = t;
      tellScreens();
    }
  } else {
    display.quietly(events);
    if (built && session.view.winner !== null) play(attract(built));
  }
}

if (DEMO) {
  window.addEventListener('pointerdown', () => { sfx.unlock(); sfx.startCrowd(); }, { once: true });
} else {
  showTitle();
}
if (!onlyTells) void openFirst(); // some MB, for nothing there
requestAnimationFrame(frame);
