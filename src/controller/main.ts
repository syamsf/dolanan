import './style.css';
import { PROTOCOL_VERSION, parseJson } from '../shared/protocol.ts';
import type { PhoneMsg, ServerToPhone } from '../shared/protocol.ts';
import { chooseInputMode, type InputMode } from './input-mode.ts';
import { angleBetween, RaiseTrigger, toMotionSample, type RawMotion } from './motion.ts';
import { Calibrator, SwingDetector, type Calibration, type MotionSample } from './swing.ts';
import {
  calibrateView, joinView, matchView, messageView, motionView, resultsView, waitingView,
  type StateMsg, type View,
} from './ui.ts';

const SERVE_RAISE_DEG = 45;
const NEUTRAL_MS = 1000;
const FOREHAND_TIMEOUT_MS = 5000;
const FOREHAND_SETTLE_MS = 600;

const app = document.getElementById('app')!;
const isIOS = typeof (globalThis as { DeviceMotionEvent?: { requestPermission?: unknown } })
  .DeviceMotionEvent?.requestPermission === 'function';

function stored(key: string, make: () => string): string {
  let v = localStorage.getItem(key);
  if (!v) { v = make(); localStorage.setItem(key, v); }
  return v;
}
const clientId = stored('pt.clientId', () => crypto.randomUUID());

type Phase = 'join' | 'motion' | 'calibrate' | 'play' | 'fatal';
let phase: Phase = 'join';
let room = (new URLSearchParams(location.search).get('room') ?? '').trim().toUpperCase();
let name = localStorage.getItem('pt.name') ?? '';
let mode: InputMode = 'touch';
let view: View | null = null;
let viewKind = '';
let lastState: StateMsg | null = null;
let ws: WebSocket | null = null;
let joinMsg: PhoneMsg | null = null;

// motion pipeline
let sampleHandler: ((s: MotionSample) => void) | null = null;
let detector: SwingDetector | null = null;
let calibration: Calibration | null = null;
const raise = new RaiseTrigger();
const calTimers = new Set<ReturnType<typeof setTimeout>>();
let enabling = false;
const MAX_RETRIES = 3;

function later(fn: () => void, ms: number): ReturnType<typeof setTimeout> {
  const h = setTimeout(() => { calTimers.delete(h); fn(); }, ms);
  calTimers.add(h);
  return h;
}
function clearCalTimers(): void {
  for (const h of calTimers) clearTimeout(h);
  calTimers.clear();
}

function show(kind: string, v: View): void {
  view = v;
  viewKind = kind;
  app.replaceChildren(v.root);
  if (lastState) v.update?.(lastState);
}

/** Player-initiated sends; a serveReady is deduplicated per prompt (tap plus raise). */
function send(m: PhoneMsg): void {
  if (m.type === 'serveReady') {
    if (raise.alreadySent) return;
    raise.markSent();
  }
  wire(m);
}

function wire(m: PhoneMsg): void {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
}

// ---- wake lock ----
let wakeLock: { release(): Promise<void> } | null = null;
async function requestWakeLock(): Promise<void> {
  try {
    const wl = (navigator as { wakeLock?: { request(t: 'screen'): Promise<typeof wakeLock> } }).wakeLock;
    if (wl) wakeLock = await wl.request('screen');
  } catch { /* not supported or denied */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && viewKind === 'match') void requestWakeLock();
});

// ---- socket ----
function connect(): void {
  if (phase === 'fatal') return;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const sock = new WebSocket(`${proto}://${location.host}/ws`);
  ws = sock;
  sock.addEventListener('open', () => { if (joinMsg) send(joinMsg); });
  sock.addEventListener('message', (e) => {
    const m = parseJson<ServerToPhone>(String(e.data));
    if (m) onServer(m);
  });
  sock.addEventListener('close', () => {
    if (ws === sock && phase !== 'fatal') setTimeout(connect, 1000);
  });
}

function fatal(text: string): void {
  phase = 'fatal';
  clearCalTimers();
  sampleHandler = null;
  show('fatal', messageView(text, () => location.reload()));
}

function onServer(m: ServerToPhone): void {
  switch (m.type) {
    case 'joined':
      if (phase === 'join') { phase = 'motion'; showMotion(); }
      break;
    case 'error':
      if (m.reason === 'noRoom') fatal('Room not found \u2014 check the code on the big screen');
      else if (m.reason === 'full') fatal('This game already has 4 players');
      else if (m.reason === 'hostLeft') fatal('Game closed on the big screen');
      break;
    case 'ping':
      send({ type: 'pong', id: m.id, h0: m.h0, p: performance.now() });
      break;
    case 'hit':
      view?.flash?.(m.quality);
      break;
    case 'state':
      onState(m);
      break;
  }
}

// ---- screens ----
function showJoin(error = ''): void {
  show('join', joinView({
    room, name, error,
    onJoin(r, n) {
      if (ws) return;
      if (r.length === 0) return showJoin('Enter the room code');
      room = r;
      name = n || 'Player';
      localStorage.setItem('pt.name', name);
      joinMsg = { type: 'join', v: PROTOCOL_VERSION, room, name, clientId };
      connect();
    },
  }));
}

function showMotion(note = ''): void {
  show('motion', motionView(() => void enableMotion(), note));
}

async function enableMotion(): Promise<void> {
  if (enabling) return;
  enabling = true;
  const DME = (globalThis as { DeviceMotionEvent?: { requestPermission?: () => Promise<string> } }).DeviceMotionEvent;
  const hasMotionApi = DME !== undefined;
  let permission: 'granted' | 'denied' | 'not-needed' | 'error' = 'not-needed';
  if (hasMotionApi && typeof DME.requestPermission === 'function') {
    try {
      permission = (await DME.requestPermission()) === 'granted' ? 'granted' : 'denied';
    } catch { permission = 'error'; }
  }
  let saw = false;
  sampleHandler = () => { saw = true; };
  if (hasMotionApi) window.addEventListener('devicemotion', onDeviceMotion);
  await new Promise((r) => setTimeout(r, 1000));
  if (phase === 'fatal') return;
  mode = chooseInputMode({ hasMotionApi, permission, sawSampleWithin1s: saw });
  sampleHandler = null;
  if (mode === 'motion') startCalibration();
  else finishSetup();
}

function onDeviceMotion(e: DeviceMotionEvent): void {
  if (!sampleHandler) return;
  const s = toMotionSample(e as RawMotion, isIOS, performance.now());
  if (s) sampleHandler(s);
}

function useTouch(): void {
  if (phase === 'fatal') return;
  clearCalTimers();
  sampleHandler = null;
  mode = 'touch';
  finishSetup();
}

function startCalibration(): void {
  if (phase === 'fatal') return;
  phase = 'calibrate';
  const cal = new Calibrator();
  const v = calibrateView('Hold your phone like a racket handle and keep still', useTouch);
  show('calibrate', v);
  sampleHandler = (s) => cal.pushNeutral(s);
  later(() => {
    v.setText?.('Now do one forehand swing');
    let done = false;
    let settled = false;
    let failures = 0;
    const finish = (): void => {
      const result = cal.result();
      if (!result || phase !== 'calibrate') return;
      done = true;
      clearCalTimers();
      sampleHandler = null;
      calibration = result;
      detector = new SwingDetector(result);
      finishSetup();
    };
    const check = (): void => {
      if (done) return;
      if (cal.result()) return;
      failures++;
      if (failures >= MAX_RETRIES) return useTouch();
      v.setText?.('Didn\u2019t catch that \u2014 swing a bit harder');
      later(check, FOREHAND_TIMEOUT_MS);
    };
    later(check, FOREHAND_TIMEOUT_MS);
    sampleHandler = (s) => {
      if (done) return;
      cal.pushForehand(s);
      if (!settled && cal.result()) {
        settled = true;
        later(finish, FOREHAND_SETTLE_MS);
      }
    };
  }, NEUTRAL_MS);
}

function finishSetup(): void {
  if (phase === 'fatal') return;
  phase = 'play';
  if (mode === 'motion') sampleHandler = onPlaySample;
  render();
}

function onPlaySample(s: MotionSample): void {
  if (!detector || !calibration || lastState?.screen !== 'match') return;
  const swing = detector.push(s);
  if (swing) send({ type: 'swing', t: swing.t, power: swing.power, side: swing.side, shot: swing.shot });
  if (lastState.prompt === 'serve'
    && raise.update(angleBetween(s.grav, calibration.neutralGrav), SERVE_RAISE_DEG)) {
    wire({ type: 'serveReady', t: s.t });
  }
}

function onState(s: StateMsg): void {
  lastState = s;
  if (s.prompt !== 'serve') raise.reset();
  if (phase === 'play') render();
}

/** Pick the screen that matches the host's state, rebuilding only when the kind changes. */
function render(): void {
  const s = lastState;
  if (!s) return show('connecting', messageView('Connected \u2014 waiting for the big screen'));
  const kind = s.screen === 'lobby' ? 'waiting' : s.screen === 'results' ? 'results' : 'match';
  if (kind !== viewKind) {
    if (kind === 'waiting') {
      show(kind, waitingView(name, (team) => send({ type: 'pickTeam', team }), mode === 'touch'));
    } else if (kind === 'results') {
      show(kind, resultsView());
    } else {
      show(kind, matchView({ touch: mode === 'touch', send }));
      void requestWakeLock();
    }
  } else {
    view?.update?.(s);
  }
}

showJoin();
