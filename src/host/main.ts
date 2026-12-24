import './style.css';
import { loadFont } from './font.ts';
import QRCode from 'qrcode';
import type { HostToPhone, PhoneMsg, ServerToHost } from '../shared/protocol.ts';
import { iconUrl } from '../shared/logo.ts';
import { TEAM_NAME, type Game, type GameConfig, type GameEvent, type PlayerInput } from '../core/game.ts';
import { aidsFor } from '../core/aids.ts';
import { FULL_VIEW, sideOf, type View } from '../core/follow.ts';
import { Sfx } from '../core/audio.ts';
import { Callouts } from '../core/callouts.ts';
import { PhoneClocks } from '../core/clocks.ts';
import { AimCache, aimToSave } from '../core/aim.ts';
import { BowHand, LEAST_PULL } from '../core/bowHand.ts';
import { CAL_READY_MS, CalibrationRun, CalibrationSave, calKeyboardSwing, calPhoneState } from '../core/calibration.ts';
import {
  aimSavedText, calibrationModel, calibrationSavedText, joinUrl, latencyColor, lobbyState, gameConfigFrom, mayStart, measuringState, modeForGame, slotCards, teamNames, viewsFor,
} from '../core/helpers.ts';
import { GAMES } from '../games/index.ts';
import { calSwing, phoneInput } from './phoneInput.ts';
import { MatchSaver, matchId } from './matchSaver.ts';
import { ThrowLog } from './throwLog.ts';
import { bindKeyboard } from '../core/keyboard.ts';
import { Lobby, type LobbyPlayer } from '../core/lobby.ts';
import { HostNet, KEYBOARD_PREFIX } from '../core/net.ts';
import { labelLook, labelPlace, labelSide, labelText, labelX } from '../core/labels.ts';
import { GameRenderer } from '../core/render/scene.ts';
import { GamePicker } from '../core/picker.ts';
import { MatchRecorder } from '../core/recorder.ts';
import { ScreenDelayTest, loadScreenDelay, saveScreenDelay, screenDelayMs } from '../core/screenDelay.ts';
import { MatchSession } from '../core/session.ts';
import type { RecordedMatch, RecordedPlayer } from '../core/tally.ts';
import { ThrowRecorder } from '../core/throwRecorder.ts';
import { ArrowRecorder } from '../core/arrowRecorder.ts';
import { Hud, calibrationView, lobbyView, messageView, resultsView, screenDelayView, titleView, type LobbyModel } from '../core/ui.ts';

type ScreenName = 'title' | 'lobby' | 'match' | 'results' | 'calibrate' | 'measure';

const params = new URLSearchParams(location.search);
const DEMO = params.has('demo');
const MAX_DT = 0.05;
const PING_MS = 1000;
const DEMO_RESTART_MS = 4000;
/** How often the lobby re-checks the laptop's LAN address, so a Wi-Fi switch can't leave a stale QR code. */
const LAN_CHECK_MS = 5000;
const MISSED_TEXT = { early: 'Too early', late: 'Too late', lag: 'Wi-Fi lag' } as const;
const KEYBOARD_PLAYERS: [string, string][] = [[`${KEYBOARD_PREFIX}0`, 'Keys: Space'], [`${KEYBOARD_PREFIX}2`, 'Keys: Enter']];

document.head.append(Object.assign(document.createElement('link'), { rel: 'icon', href: iconUrl() }));
const stage = document.getElementById('stage')!;
const canvas = document.getElementById('game') as HTMLCanvasElement;
const layer = document.getElementById('screen')!;
/** The game on screen: the lobby's pick, or in demo mode `?demo=badminton` (anything else is tennis). */
let game: Game = (DEMO ? GAMES.find((g) => g.id === params.get('demo')) : null) ?? GAMES[0]!;
await loadFont(); // the scenes draw words with it, once, when they are built
const renderer = startRenderer();
await game.load?.(); // only ever the demo's: the lobby starts with a sport that needs nothing
renderer.setGame(game.createScene());
new ResizeObserver(() => renderer.resize()).observe(stage);
const hud = new Hud();
hud.setBoard(game.createBoard?.() ?? null);
document.getElementById('hud')!.append(hud.root);

const sfx = new Sfx();
const lobby = new Lobby();
const clocks = new PhoneClocks();
const net = new HostNet(onServer, () => show(messageView('Lost the connection to the server \u2014 reload the page')));

let screen: ScreenName = 'title';
/** The match on screen. Not `live`: an AI attract match behind the title and lobby (no HUD, no sound). */
let session = aiSession();
let live = false;
/** The record of the match a player is in, or of the last one until the next begins. */
let record: { recorder: MatchRecorder | ThrowRecorder | ArrowRecorder; saver: MatchSaver } | null = null;
/** Each match's saver, by match: one can still be saving when the next match begins. */
const savers = new Map<string, MatchSaver>();
const throws = new ThrowLog('throws');
const arrows = new ThrowLog('arrows');
/** By phone: what it measures in a sport with a bow, made into an aim. */
const bowHands = new Map<string, BowHand>();
/** The server takes one calibration save in 5 s (SAVE_INTERVAL_MS in server/relay.ts). */
const BETWEEN_SAVES_MS = 5500;
let resultsUi: ReturnType<typeof resultsView> | null = null;
let callouts = new Callouts();
let room: string | null = null;
let url: string | null = null;
let qr: string | null = null;
/** How late this screen shows the picture, ms (kept in this browser). */
let screenDelay = loadScreenDelay(() => localStorage);
/** The measurement on screen 'measure'. */
let measuring: { test: ScreenDelayTest; ui: ReturnType<typeof screenDelayView>; over: boolean } | null = null;
let lobbyUi: ReturnType<typeof lobbyView> | null = null;
const sentState = new Map<string, string>(); // last state JSON sent to each phone
let pingId = 0;
/** What the picture shows: one view, or two next to each other. */
let views: readonly View[] = FULL_VIEW;
function showViews(next: readonly View[]): void {
  views = next;
  renderer.setViews(next);
  hud.setSplit(next.length > 1);
}
/** Labels in flight, each kept beside its player, in the view from their side if the screen is split. `width`: in px. */
let labels: { node: HTMLElement; slot: number; side: 'left' | 'right'; view: number; width: number }[] = [];
function addLabel(text: string, look: string, slot: number): void {
  const x = session.view.players.find((p) => p.slot === slot)?.pos.x ?? 0;
  const view = Math.max(0, views.findIndex((v) => v.side === sideOf(slot)));
  const node = hud.label(text, look);
  labels.push({ node, slot, side: labelSide(slot, x, views[view]!.side), view, width: node.offsetWidth });
}
/** The calibration on screen 'calibrate': its run, panel and save. */
/** Each phone's learned aim per game: asked of the database (through the relay) when it joins, and set by calibration. */
const aims = new AimCache();

/** The panel's last-drawn get-ready state, so frame() redraws it once when the pause runs out. */
let calShownReady = false;
let cal: { run: CalibrationRun; game: Game; ui: ReturnType<typeof calibrationView>; save: CalibrationSave; clientId: string; aimKept: boolean; aimNote: string | null } | null = null;

function aiSession(): MatchSession {
  const cfg: GameConfig = { mode: 'doubles', length: game.lengths[game.lengths.length - 1]!.value, controllers: {}, difficulty: 'hard', seed: Date.now() };
  return new MatchSession(game, cfg, {});
}

/** A browser can refuse 3D graphics, as Chrome does once its graphics process has crashed a few times: say so, not a blank page. */
function startRenderer(): GameRenderer {
  try {
    return new GameRenderer(canvas);
  } catch (err) {
    show(messageView('This browser has turned 3D graphics off, so the game can\u2019t start. Quit the browser completely, open it again, then come back to this page.'));
    throw err;
  }
}

/** Another match on screen: the one before is let go of. */
function play(next: MatchSession): void {
  session.dispose();
  session = next;
}

function show(node: Node | null): void {
  layer.replaceChildren(...(node ? [node] : []));
}

const isKeyboard = (clientId: string): boolean => clientId.startsWith(KEYBOARD_PREFIX);
const findPlayer = (clientId: string): LobbyPlayer | undefined => lobby.players().find((p) => p.clientId === clientId);
const slotOf = (clientId: string): number => findPlayer(clientId)?.slot ?? -1;

// ---- screens ------------------------------------------------------------------

function showTitle(): void {
  screen = 'title';
  showViews(FULL_VIEW);
  show(titleView(() => {
    sfx.unlock();
    net.connect();
    net.send({ type: 'host' });
    setInterval(pingAll, PING_MS);
    setInterval(() => void refreshJoinUrl(), LAN_CHECK_MS);
    showLobby();
  }));
}

function showLobby(): void {
  endCalibration();
  measuring = null;
  screen = 'lobby';
  for (const p of lobby.players()) if (!p.connected) forget(p.clientId);
  live = false;
  play(aiSession());
  showViews(FULL_VIEW);
  sfx.stopCrowd();
  hud.hide();
  lobbyUi = lobbyView({
    onMode: (m) => { lobby.setMode(m); changed(); },
    onDifficulty: (d) => { lobby.difficulty = d; changed(); },
    onGame: pickGame,
    onLength: (g) => { lobby.length = g; changed(); },
    onScreenDelay: setScreenDelay,
    onMeasure: startMeasuring,
    onStart: startMatch,
  });
  show(lobbyUi.root);
  changed();
}

function setScreenDelay(ms: number): void {
  screenDelay = screenDelayMs(ms);
  saveScreenDelay(() => localStorage, screenDelay);
  changed();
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

const picker = new GamePicker<Game>(switchGame, changed);

function pickGame(id: string): void {
  const next = GAMES.find((g) => g.id === id);
  if (next && next.id !== (picker.loading ?? game).id) picker.pick(next);
}

/** The lobby picked another game: swap the scene and attract match, keep players, slots, mode and difficulty. */
function switchGame(next: Game): void {
  if (next.id === game.id) { // back to it while another was loading
    changed();
    return;
  }
  game = next;
  lobby.setGame(next.id, next.defaultLength);
  const mode = modeForGame(lobby.mode, next.calibration !== undefined, next.soloPair === true, next.each === true);
  if (mode !== lobby.mode) lobby.setMode(mode);
  renderer.setGame(next.createScene());
  hud.setBoard(next.createBoard?.() ?? null);
  play(aiSession());
  loadAims();
  changed();
}

/** Ask the relay for the aim of each connected phone in this game that the host does not know yet. */
function loadAims(): void {
  for (const p of lobby.players()) {
    if (p.connected && !isKeyboard(p.clientId) && !aims.known(game.id, p.clientId)) net.send({ type: 'loadAim', game: game.id, phoneId: p.clientId });
  }
}

function lobbyModel(): LobbyModel {
  const slots = slotCards(lobby, (id) => (isKeyboard(id) ? null : clocks.rtt(id)));
  return {
    room, url, qr, slots,
    mode: lobby.mode, difficulty: lobby.difficulty,
    games: GAMES.map((g) => ({ id: g.id, name: g.name })), gameId: (picker.loading ?? game).id,
    lengths: game.lengths, lengthTitle: game.lengthTitle, length: lobby.length,
    bench: lobby.bench().map((p) => p.name),
    canStart: mayStart(lobby, game, picker.loading),
    each: game.each === true,
    ...(game.colors ? { colors: game.colors } : {}),
    keys: game.keys ?? 'Space / Enter to swing',
    note: picker.note,
    calibrate: game.calibration !== undefined,
    pair: game.soloPair === true,
    screenDelay,
  };
}

/** Something in the lobby changed: redraw it and tell the phones. */
function changed(): void {
  if (screen === 'lobby') lobbyUi?.update(lobbyModel());
  if (screen === 'calibrate') calibrationChanged();
  pushStates();
}

function startMatch(): void {
  if (!mayStart(lobby, game, picker.loading).ok) return;
  if (lobby.mode === 'calibrate') {
    startCalibration();
    return;
  }
  const names: Record<number, string> = {};
  for (const p of lobby.players()) if (p.slot >= 0) names[p.slot] = p.name;
  const cfg = gameConfigFrom(lobby, Date.now(), screenDelay);
  record = startRecord(cfg);
  play(new MatchSession(game, { ...cfg, ...(record.recorder instanceof MatchRecorder ? { log: record.recorder } : {}) }, names));
  beginMatch(viewsFor(lobby.mode, cfg.controllers));
}

/** Keep a record of the match about to begin (what is in it: src/shared/matchData.ts). */
function startRecord(cfg: GameConfig): NonNullable<typeof record> {
  const players = Object.keys(cfg.controllers).map(Number).sort((a, b) => a - b).map((slot): RecordedPlayer => {
    const p = cfg.controllers[slot] === 'human' ? lobby.players().find((q) => q.slot === (cfg.pair && slot === 1 ? 0 : slot)) : undefined;
    if (!p) return { slot, kind: 'ai', phoneId: null, name: 'AI', aim: null };
    if (isKeyboard(p.clientId)) return { slot, kind: 'keyboard', phoneId: null, name: p.name, aim: null };
    return { slot, kind: 'phone', phoneId: p.clientId, name: p.name, aim: aims.get(game.id, p.clientId) };
  });
  const { mode, length, difficulty, seed } = cfg;
  const match: RecordedMatch = {
    game: game.id, mode: game.each ? lobby.mode : cfg.pair ? 'solo2v2' : mode, length, difficulty, seed, rules: game.tuning?.(difficulty) ?? null,
    screenDelayMs: screenDelay, players, ...(game.each ? { each: true } : {}),
  };
  const recorder = game.throws ? new ThrowRecorder(match) : game.bow ? new ArrowRecorder(match) : new MatchRecorder(match);
  const saver = new MatchSaver(matchId(), () => ({ age: recorder.age(), head: recorder.head() }), (m) => net.send({ type: 'saveMatch', ...m }), showSaved);
  savers.set(saver.id, saver);
  return { recorder, saver };
}

/** On the results: say so when the match could not be stored. */
function showSaved(): void {
  if (screen === 'results') resultsUi?.note(record?.saver.failed ? 'This match was not saved: the game\u2019s database is not running.' : '');
}

function beginMatch(next: readonly View[]): void {
  live = true;
  callouts = new Callouts();
  screen = 'match';
  showViews(next);
  show(null);
  hud.show();
  sfx.startCrowd();
  pushStates();
}

function showResults(): void {
  screen = 'results';
  sfx.stopCrowd();
  hud.setWaiting(null);
  hud.clearToast();
  const standings = session.standings();
  resultsUi = resultsView(session.title(), standings.length > 0 ? standings : session.view.resultLabel, DEMO ? null : showLobby, game.colors);
  show(resultsUi.root);
  showSaved();
  const { id } = game;
  [...throws.take(), ...arrows.take()].forEach(({ phoneId, data }, i) => {
    const named = { phone: findPlayer(phoneId)?.name ?? '', ...data }; // now: they may have left by the time it is sent
    setTimeout(() => net.send({ type: 'saveCalibration', game: id, data: named, phoneId }), i * BETWEEN_SAVES_MS);
  });
  pushStates();
  if (DEMO) setTimeout(startDemo, DEMO_RESTART_MS);
}

function startDemo(): void {
  play(aiSession());
  beginMatch(FULL_VIEW);
}

// ---- calibration ----------------------------------------------------------------

/**
 * Calibrate the phone in P1. The court stays on screen behind the panel with a fresh attract match
 * that is not stepped (frame() skips it), so no ball or shuttle is in play. The HUD stays hidden.
 */
function startCalibration(): void {
  const calibration = game.calibration;
  const p = lobby.players().find((q) => q.slot === 0);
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
  const save = new CalibrationSave(run, () => net.send({ type: 'saveCalibration', game: gameId, data: run.toFile(), ...phone }), changed);
  cal = { run, game, ui, save, clientId: p.clientId, aimKept: false, aimNote: null };
  play(aiSession()); // a new match has no ball in play yet; it stays frozen there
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
      net.send({ type: 'saveAim', game: cal.game.id, phoneId: cal.clientId, profile });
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

/** A swing, toss or follow-through from the phone or keyboard player in P1; anyone else is ignored. */
function calibrationInput(clientId: string, act: (r: CalibrationRun) => void): void {
  if (slotOf(clientId) === 0) calibrationAct(act);
}

// ---- network ------------------------------------------------------------------

function onServer(m: ServerToHost): void {
  switch (m.type) {
    case 'roomCreated':
      room = m.room;
      changed();
      void refreshJoinUrl();
      break;
    case 'phoneJoined':
      if (isKeyboard(m.clientId)) break; // keyboard ids are the host's own; a phone can't claim one
      phoneJoined(m.clientId, m.name, m.app);
      break;
    case 'phoneLeft':
      phoneLeft(m.clientId);
      break;
    case 'fromPhone':
      if (isKeyboard(m.clientId)) break;
      fromPhone(m.clientId, m.msg);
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

/**
 * Looks up the laptop's LAN address and rebuilds the join URL and QR code if it changed. Runs on
 * room creation and every LAN_CHECK_MS, because the address is only known at lookup time: a laptop
 * that hops Wi-Fi networks would otherwise keep showing a QR code for an address it no longer has.
 */
async function refreshJoinUrl(): Promise<void> {
  const forRoom = room;
  if (!forRoom) return;
  const info = await fetch('/api/info')
    .then((r) => r.json() as Promise<{ lanIp: string | null }>)
    .catch(() => null);
  if (!info && url) return; // a failed check keeps the code already on screen
  const next = joinUrl(info?.lanIp ?? null, location.hostname, location.port, forRoom);
  if (room !== forRoom || next === url) return; // a newer room took over, or nothing changed
  url = next;
  changed();
  try {
    const image = await QRCode.toDataURL(next, { width: 280, margin: 1 });
    if (url === next) {
      qr = image;
      changed();
    }
  } catch (err) {
    console.error('QR code failed; the join URL is still shown', err);
  }
}

function phoneJoined(clientId: string, name: string, app?: string): void {
  const p = lobby.join(clientId, name, app);
  sentState.delete(clientId);
  if (!isKeyboard(clientId)) {
    clocks.reset(clientId);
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
  if (screen === 'match' && p && p.slot >= 0) session.joined(p.slot, p.name);
  if (screen === 'calibrate' && p?.slot === 0) cal?.run.setPaused(false);
}

function phoneLeft(clientId: string): void {
  sentState.delete(clientId);
  if (screen === 'lobby') {
    forget(clientId);
  } else {
    lobby.leave(clientId);
    const slot = slotOf(clientId);
    if (screen === 'match' && slot >= 0) {
      session.left(slot);
      record?.recorder.left(slot);
    }
    if (screen === 'calibrate' && slot === 0) cal?.run.setPaused(true);
  }
  changed();
}

function forget(clientId: string): void {
  lobby.remove(clientId);
  clocks.remove(clientId);
}

function fromPhone(clientId: string, msg: PhoneMsg): void {
  const now = performance.now();
  if (msg.type === 'pong') {
    const before = latencyColor(clocks.rtt(clientId));
    clocks.pong(clientId, msg.h0, msg.p, now);
    if (screen === 'lobby' && latencyColor(clocks.rtt(clientId)) !== before) changed();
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
    if (msg.type === 'swing') calibrationInput(clientId, (r) => r.swing(calSwing(msg, now)));
    else if (msg.type === 'serveReady') calibrationInput(clientId, (r) => r.toss());
    else if (msg.type === 'swingFollow') calibrationInput(clientId, (r) => r.follow(msg.t, msg.follow, msg.tipEnd));
    return;
  }
  if (msg.type === 'draw' || msg.type === 'loose') return bowInput(clientId, msg);
  if (msg.type === 'throwTrace') throws.trace(clientId, msg);
  else if (msg.type === 'throw' && screen === 'match' && session.view.serveWaitSlot === slotOf(clientId)) throws.thrown(clientId, msg, aboutTurn());
  const input = phoneInput(msg, 't' in msg ? clocks.ageSec(clientId, msg.t, now) : 0, now, aims.get(game.id, clientId));
  if (input) matchInput(clientId, input);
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

function pingAll(): void {
  for (const p of lobby.players()) if (p.connected && !isKeyboard(p.clientId)) ping(p.clientId);
}

/** Send each phone its own `state` when it differs from what it last got. */
function pushStates(): void {
  if (screen === 'title') return;
  for (const p of lobby.players()) {
    if (!p.connected || isKeyboard(p.clientId)) continue;
    const slot = p.slot >= 0 ? p.slot : null;
    const state = screen === 'lobby' ? lobbyState(slot, game.each)
      : screen === 'measure' ? (measuring?.over ? lobbyState(slot) : measuringState(slot))
      : screen === 'calibrate' && cal ? calPhoneState(cal.run, p.slot === 0)
      : session.phoneState(slot);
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
);

/** Calibration keys, only while a run is on screen: R redo, S skip, F finish, Esc back to the lobby without saving. */
window.addEventListener('keydown', (e) => {
  if (screen === 'measure' && e.code === 'Escape') showLobby();
  if (screen !== 'calibrate' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'KeyR') calibrationAct((r) => r.redo());
  else if (e.code === 'KeyS') calibrationAct((r) => r.skip());
  else if (e.code === 'KeyF') calibrationAct((r) => r.finish());
  else if (e.code === 'Escape') showLobby();
});

// ---- loop -----------------------------------------------------------------------

function onEvents(events: GameEvent[]): void {
  const callout = callouts.take(events, session.view.atServeBoundary, !DEMO && (lobby.mode === 'solo' || lobby.mode === 'solo2'));
  if (callout) hud.toast(callout.text, callout.team);
  sfx.setRally(callouts.rally);
  for (const e of events) {
    renderer.onEvent(e);
    switch (e.type) {
      case 'hit': {
        sfx.hit(e.quality, e.hard);
        addLabel(labelText(e.label), labelLook(e), e.slot);
        buzz(e.slot, { type: 'hit', quality: e.quality, ...(e.kind ? { kind: e.kind } : {}) });
        break;
      }
      case 'buzz':
        buzz(e.slot, { type: 'hit', quality: e.quality ?? (e.kind === 'strike' ? 'perfect' : 'good'), kind: e.kind });
        break;
      case 'swingMissed':
        addLabel(MISSED_TEXT[e.why], 'weak', e.slot);
        break;
      case 'point':
        sfx.cheer();
        break;
      case 'thrown':
        if (record?.recorder instanceof ThrowRecorder) record.saver.save(record.recorder.thrown(e.throw));
        break;
      case 'arrow':
        if (record?.recorder instanceof ArrowRecorder) record.saver.save(record.recorder.shot(e.arrow));
        break;
      case 'match':
        if (record && !(record.recorder instanceof MatchRecorder)) record.saver.save(); // the last throw was stored before there was a winner
        showResults();
        break;
      case 'fx': {
        const cue = renderer.sound(e);
        if (cue) sfx.cue(cue);
        break;
      }
    }
  }
}

/** The phone that plays `slot` buzzes, if a person does. */
function buzz(slot: number, hit: Extract<HostToPhone, { type: 'hit' }>): void {
  const phone = lobby.players().find((q) => q.slot === session.phoneSlot(slot) && q.connected);
  if (phone && session.isHuman(slot)) net.toPhone(phone.clientId, hit);
}

function updateHud(): void {
  const view = session.view;
  hud.seeThrough(view.ball ? renderer.shownAt(view.ball) : []); // first: it measures the page, the rest changes it
  labels = labels.filter((l) => l.node.isConnected);
  for (const l of labels) {
    const p = view.players.find((q) => q.slot === l.slot);
    if (!p) continue;
    const at = renderer.worldToScreen(labelPlace(p.slot, p.pos, l.side, views[l.view]!.side), l.view);
    Hud.placeLabel(l.node, { x: labelX(at.x, l.side, l.width, renderer.room(l.view)), y: at.y }, l.side);
  }
  if (!hud.updateBoard(view.scene, session.playerNames())) hud.setScore(DEMO ? TEAM_NAME : teamNames(lobby), view.hudScore);
  hud.setRally(callouts.rally);
  hud.setChance(!DEMO && !view.paused && view.chance != null && session.isHuman(view.chance) ? sideOf(view.chance) : null);
  hud.setChips(
    lobby.players()
      .filter((p) => p.slot >= 0 && session.inMatch(p.slot))
      .map((p) => ({
        name: p.name,
        team: p.slot < 2 ? 0 : 1,
        latency: latencyColor(isKeyboard(p.clientId) ? null : clocks.rtt(p.clientId)),
        connected: p.connected,
      })),
  );
  const wait = session.waitingFor();
  hud.setWaiting(wait && `Waiting for ${wait.name}\u2026\nAI takes over in ${wait.secondsLeft} s`);
}

let last = performance.now();
function frame(t: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(Math.max((t - last) / 1000, 0), MAX_DT);
  const frameMs = t - last;
  const stepStart = last; // the host-clock time the sim is currently at
  last = t;
  // While calibrating or measuring, the attract match is frozen: the court is drawn, nothing moves.
  const events = screen === 'calibrate' || screen === 'measure' ? [] : session.step(dt, stepStart);
  if (screen === 'calibrate' && cal && cal.run.ready() !== calShownReady) changed(); // the get-ready pause ran out
  measureFrame(t);
  const view = session.view;
  if (live && screen === 'match' && record) {
    const point = record.recorder.frame(view, dt, frameMs, (slot) => session.isHuman(slot));
    if (point) record.saver.save(point);
  }
  const aids = live && screen === 'match' && !DEMO ? views.map((v) => aidsFor(view, (slot) => session.isHuman(slot), views.length > 1 ? v.side : 'both')) : [];
  renderer.render(view, dt, aids);
  if (live) {
    onEvents(events);
    updateHud();
    pushStates();
  } else {
    for (const e of events) renderer.onEvent(e, false); // the look only: no sound, no HUD, a still camera
    if (session.view.winner !== null) play(aiSession());
  }
}

if (DEMO) {
  window.addEventListener('pointerdown', () => { sfx.unlock(); sfx.startCrowd(); }, { once: true });
  startDemo();
} else {
  showTitle();
}
requestAnimationFrame(frame);
