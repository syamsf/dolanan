import type { View } from './follow.ts';
import { guideView } from './guide/view.ts';
import { SCREEN_DELAY, type ScreenDelayTest } from './screenDelay.ts';
import type { OnlineState } from '../shared/protocol.ts';
import type { Difficulty } from './types.ts';
import { isBehind, namesOf, sayOf, summaryRowText, swingReadout, waysOf, type LatencyColor, type SlotCard, type Sport } from './helpers.ts';
import type { Mode, Special } from './lobby.ts';
import type { CalDemo } from './calibration.ts';
import type { Game, GameBoard, GameView, HudScore } from './game.ts';
import { tongue, type Lang, type Say, type Tongue, type Words } from './lang.ts';
import type { Standing } from './session.ts';
import { demoView } from './demo/view.ts';
import { TEAM_COLORS } from './render/player.ts';
import type { Word } from './words.ts';
import { wordmarkHtml } from '../shared/logo.ts';

const LABEL_MS = 900; // as long as its animation in style.css
const TOAST_MS = 1500; // as long as its animation in style.css
const NOTED_MS = 2500; // ... with advice to read below it

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = '',
  text = '',
  kids: Node[] = [],
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  e.append(...kids);
  return e;
}

function button(text: string, onClick: () => void, cls = 'btn'): HTMLButtonElement {
  const b = el('button', cls, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

/** A row of toggle buttons, built once; set() presses the one matching a value, show() hides or shows one. */
function segmented<T>(
  title: string,
  options: [T, string][],
  pick: (v: T) => void,
): { node: HTMLElement; set(v: T): void; show(v: T, visible: boolean): void } {
  const buttons = options.map(([v, label]) => ({ v, b: button(label, () => pick(v)) }));
  const node = el('div', 'field', '', [el('div', 'field-title', title), el('div', 'seg', '', buttons.map((x) => x.b))]);
  return {
    node,
    set(current: T): void {
      for (const { v, b } of buttons) {
        b.classList.toggle('on', v === current);
        b.setAttribute('aria-pressed', String(v === current));
      }
    },
    show(value: T, visible: boolean): void {
      for (const { v, b } of buttons) if (v === value) b.hidden = !visible;
    },
  };
}

const dot = (c: LatencyColor): HTMLElement => el('span', `dot dot-${c}`);

/** The app, straight from this page. Not there when this computer has not built it. */
function appLink(cls: string): { node: HTMLElement; say(t: Tongue): void } {
  const a = el('a', cls);
  const note = el('span', 'app-note');
  a.href = '/dolanan.apk';
  a.download = 'dolanan.apk';
  const node = el('div', 'app', '', [a, note]);
  node.hidden = true;
  void fetch(a.href, { method: 'HEAD' }).then((r) => { node.hidden = !r.ok; }, () => {});
  return {
    node,
    say(t) {
      a.textContent = t.say('app');
      note.textContent = t.say('appFor');
    },
  };
}

// ---- title ------------------------------------------------------------------

/** The button for the language, for a panel that `again` puts into it where it stands. */
function switcher(t: Tongue, again: () => void): { root: HTMLElement; say(): void } {
  const b = langButton('lang', () => {
    t.set(t.lang === 'en' ? 'id' : 'en');
    again();
  });
  return { root: b.root, say: () => b.show(t.lang, t.say('toLang')) };
}

/** The small link to the public site's page about what it keeps (server/kept-page.ts). */
function keptLink(t: Tongue): HTMLAnchorElement {
  const a = el('a', 'kept', t.say('whatKept'));
  a.href = '/kept';
  a.target = '_blank';
  return a;
}

/** `kept`: on the public site, which has a page about what it keeps. `phone`: this is opened on one, where nothing can be played. */
export function titleView(onStart: () => void, o: { kept?: boolean; phone?: boolean } = {}, t: Tongue = tongue()): HTMLElement {
  const name = el('h1', 'wordmark');
  name.ariaLabel = 'Dolanan';
  name.innerHTML = wordmarkHtml(); // our own constant, nothing from outside
  const line = el('p', 'note');
  const start = button('', onStart, 'btn primary big');
  const app = appLink('btn');
  const more = keptLink(t);
  const other = switcher(t, draw);
  function draw(): void {
    line.textContent = t.say(o.phone ? 'needsScreen' : 'tagline');
    if (!o.phone) start.textContent = t.say('start');
    app.say(t);
    more.textContent = t.say('whatKept');
    other.say();
  }
  draw();
  return el('div', 'panel title', '', [name, line, ...(o.phone ? [] : [start]), app.node, ...(o.kept ? [more] : []), other.root]);
}

export function messageView(text: string, next?: { label: string; onClick(): void }): HTMLElement {
  return el('div', 'panel title', '', [el('p', 'big', text), ...(next ? [button(next.label, next.onClick, 'btn primary big')] : [])]);
}

/** Before a game that is not for everyone. */
export function warningView({ game, onGo, onBack }: { game: Sport & Pick<Game, 'warning'>; onGo(): void; onBack(): void }, t: Tongue = tongue()): HTMLElement {
  return el('div', 'panel title', '', [
    el('p', 'big', sayOf(game, t.lang).name), el('p', 'note warning', game.warning?.[t.lang === 'id' ? 1 : 0] ?? ''),
    el('div', 'seg', '', [button(t.say('otherGame'), onBack), button(t.say('playIt'), onGo, 'btn primary big')]),
  ]);
}

// ---- lobby ------------------------------------------------------------------

const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];
const MODES: readonly Mode[] = ['solo', 'solo2', 'versus', 'doubles', 'friends', 'calibrate'];

/** What the lobby shows. In no language yet: what is to be read in it comes as sentences, or in both. */
export interface LobbyModel {
  room: string | null;
  url: string | null;
  qr: string | null;
  mode: Mode;
  difficulty: Difficulty;
  games: readonly Sport[];
  /** The one that was picked. */
  gameId: string;
  /** The one that is there: another until the picked one has loaded. The rest is about it. */
  sport: Sport;
  lengths: { value: number; label: string }[];
  lengthTitle?: string;
  length: number;
  /** Whether the sport's other way to play it is chosen, or its third one, if there is one now. */
  special?: { chosen: Special };
  slots: SlotCard[];
  bench: string[];
  canStart: { ok: boolean; reason?: Say };
  /** The selected game has calibration, so the mode picker offers Calibrate. */
  calibrate: boolean;
  /** ... and this one Solo 2v2. */
  pair: boolean;
  /** Everyone plays for themselves: no teams. */
  each: boolean;
  /** One against one only. */
  two: boolean;
  /** Somebody without a phone will have their secrets on the screen. */
  open?: true;
  /** When the picture is seen does not matter for how it is played. */
  untimed: boolean;
  /** Each player's colour, by slot, where they do not have their team's. */
  colors?: readonly string[];
  /** About the sport just picked: it is loading, or could not be. */
  note: Say | null;
  /** The screen delay setting, ms. */
  screenDelay: number;
  /** What to open for another screen, and how many there are. */
  screenUrl: string | null;
  screens: number;
  /** Whether friends elsewhere can join, and how. */
  online: OnlineState;
  /** On the public site, where everyone comes over the internet: the link for a friend elsewhere. */
  link?: string;
  /** ... which has a page about what it keeps. */
  kept?: boolean;
}

export interface LobbyHandlers {
  onMode(m: Mode): void;
  onDifficulty(d: Difficulty): void;
  onGame(id: string): void;
  onLength(n: number): void;
  onSpecial(on: Special): void;
  onScreenDelay(ms: number): void;
  onMeasure(): void;
  onStart(): void;
  onOnline(on: boolean): void;
}

/** Why friends elsewhere cannot join, when they could or should. */
const OFFLINE = {
  missing: 'off_missing', failed: 'off_failed', slow: 'off_slow', address: 'off_address', ended: 'off_ended', elsewhere: 'off_elsewhere', dev: 'off_dev',
} as const satisfies Record<NonNullable<Extract<OnlineState, { state: 'off' }>['why']>, Word>;

/** A way in for friends elsewhere: a button, and then the link to send them. `ready`: it is there without any button. */
function onlineField(t: Tongue, onOnline: (on: boolean) => void): { node: HTMLElement; set(s: OnlineState, ready?: string): void } {
  const go = button(t.say('online'), () => onOnline(true));
  const say = el('div', 'others');
  const link = el('input', 'link');
  link.readOnly = true;
  link.setAttribute('aria-label', t.say('link'));
  link.addEventListener('focus', () => link.select());
  const copy = button(t.say('copy'), () => {
    link.select();
    const done = (): void => { copy.textContent = t.say('copied'); setTimeout(() => { copy.textContent = t.say('copy'); }, 1500); };
    // The clipboard is for safe addresses only, such as localhost; the older way works on the others.
    if (navigator.clipboard) void navigator.clipboard.writeText(link.value).then(done, () => {});
    else if (document.execCommand('copy')) done();
  });
  const stop = button(t.say('stop'), () => onOnline(false));
  const node = el('div', 'online', '', [go, say, link, el('div', 'seg', '', [copy, stop])]);
  return {
    node,
    set(s, ready) {
      go.hidden = ready !== undefined || s.state !== 'off';
      stop.hidden = ready !== undefined || s.state === 'off';
      const url = ready ?? (s.state === 'on' ? s.url : '');
      copy.hidden = link.hidden = url === '';
      if (link.value !== url) link.value = url;
      say.textContent = ready !== undefined ? t.say('farFriend') : s.state === 'on' ? t.say('sendLink') : s.state === 'starting' ? t.say('linkMaking') : s.why ? t.say(OFFLINE[s.why]) : '';
      say.hidden = say.textContent === '';
    },
  };
}

/** How late the screen shows the picture, with buttons to change it. */
function delayField(t: Tongue, onChange: (ms: number) => void, also: HTMLElement[] = []): { node: HTMLElement; set(ms: number): void } {
  let now = 0;
  const less = button('\u2212', () => onChange(now - SCREEN_DELAY.step));
  const more = button('+', () => onChange(now + SCREEN_DELAY.step));
  less.setAttribute('aria-label', t.say('lateLess'));
  more.setAttribute('aria-label', t.say('lateMore'));
  const text = el('div', 'delay-value');
  const node = el('div', 'field', '', [el('div', 'field-title', t.say('screen')), el('div', 'seg delay', '', [less, text, more, ...also])]);
  return {
    node,
    set(ms) {
      now = ms;
      text.textContent = t.say({ key: 'late', parts: { n: ms } });
      less.disabled = ms <= 0;
      more.disabled = ms >= SCREEN_DELAY.max;
    },
  };
}

export interface FriendModel {
  /** The code for the phones at this screen, and where it leads. */
  room: string | null;
  url: string | null;
  qr: string | null;
  players: readonly { name: string; slot: number; here: boolean }[];
  /** What will be played and how; null until the host has said so. */
  sport: Sport | null;
  mode: Mode | null;
  screenDelay: number;
  /** The line to the host is broken for now. */
  lost: boolean;
}

/** The parts of a lobby that stay when it is put into the other language: the picture to scan, the app, the moving pictures. */
interface Kept { qr: HTMLImageElement; app: ReturnType<typeof appLink>; guide: ReturnType<typeof guideView>; other: HTMLElement }

/** What is made anew in each language, and how it follows its model. */
interface Said<M> { nodes: Node[]; update(m: M): void }

/** A lobby in the language of its screen. Another language, and `make` makes its words and buttons again, with the model it had. */
function lobbyPanel<M extends { qr: string | null }>(t: Tongue, make: (k: Kept) => Said<M>, guided: (m: M) => Sport | null): { root: HTMLElement; update(m: M): void } {
  const root = el('div', 'panel lobby');
  const other = switcher(t, () => { if (last) update(last); });
  const kept: Kept = { qr: el('img', 'qr'), app: appLink('app-link'), guide: guideView(), other: other.root };
  let last: M | null = null;
  let said: { by: Said<M>; in: Lang } | null = null;

  function update(m: M): void {
    last = m;
    if (said?.in !== t.lang) { // also when it was changed elsewhere, on the board of a game
      said = { by: make(kept), in: t.lang };
      kept.qr.alt = t.say('qr');
      kept.app.say(t);
      other.say();
      root.replaceChildren(...said.by.nodes, kept.guide.root);
    }
    if (m.qr && kept.qr.src !== m.qr) kept.qr.src = m.qr;
    kept.qr.hidden = !m.qr;
    const sport = guided(m);
    kept.guide.set(sport?.guide ?? NO_GUIDE, { title: t.say('holdPhone'), mirror: t.say('mirror'), texts: sport ? sayOf(sport, t.lang).guide : [] });
    said.by.update(m);
  }

  return { root, update };
}
const NO_GUIDE: NonNullable<Sport['guide']> = [];

/** The lobby at another screen: its own code to scan, and what is about to be played. The rest is up to the host. */
export function friendView(onScreenDelay: (ms: number) => void, t: Tongue = tongue()): { root: HTMLElement; update(m: FriendModel): void } {
  return lobbyPanel<FriendModel>(t, (kept) => {
    const code = el('div', 'room-code', '\u2026');
    const url = el('div', 'url');
    const players = el('div', 'slots');
    const line = el('div', 'line');
    const delay = delayField(t, onScreenDelay);
    const reason = el('div', 'reason');
    return {
      nodes: [
        el('div', 'join', '', [el('div', 'field-title', t.say('scanHere')), kept.qr, url, el('div', 'field-title', t.say('room')), code, kept.app.node, kept.other]),
        el('div', 'setup', '', [line, players, delay.node, reason]),
      ],
      update(m) {
        code.textContent = m.room ?? '\u2026';
        url.textContent = m.url ?? '';
        line.textContent = m.sport && m.mode ? `${sayOf(m.sport, t.lang).name}, ${t.say(m.mode)}` : '';
        players.replaceChildren(...m.players.filter((p) => p.slot >= 0).map((p) => {
          const card = el('div', 'slot slot-human', '', [el('div', 'slot-team', t.say(p.here ? 'atThis' : 'atOther')), el('div', 'slot-name', p.name)]);
          card.style.borderColor = TEAM_COLORS[p.slot < 2 ? 0 : 1];
          return card;
        }));
        delay.set(m.screenDelay);
        reason.textContent = t.say(m.lost ? 'lost' : 'hostStarts');
      },
    };
  }, (m) => m.sport);
}

export const lobbyView = (h: LobbyHandlers, t: Tongue = tongue()): { root: HTMLElement; update(m: LobbyModel): void } =>
  lobbyPanel<LobbyModel>(t, (kept) => lobbyControls(h, t, kept), (m) => m.games.find((g) => g.id === m.gameId) ?? null);

/**
 * The lobby. Its controls are built once in a language and updated in place, so a click is never lost to a
 * rebuild; only the slot cards (which hold no buttons) are re-created, and only when they change.
 */
function lobbyControls(h: LobbyHandlers, t: Tongue, kept: Kept): Said<LobbyModel> {
  const code = el('div', 'room-code', '\u2026');
  const url = el('div', 'url');
  const others = el('div', 'others');
  const online = onlineField(t, h.onOnline);
  const more = el('div', 'more');
  const join = el('div', 'join', '', [el('div', 'field-title', t.say('scan')), kept.qr, url, el('div', 'field-title', t.say('room')), code, kept.app.node, others, online.node, more, kept.other]);

  const cards = el('div', 'slots');
  const bench = el('div', 'bench');
  const mode = segmented<Mode>(t.say('mode'), MODES.map((m) => [m, t.say(m)]), h.onMode);
  const ai = segmented<Difficulty>(t.say('ai'), DIFFICULTIES.map((d) => [d, t.say(d)]), h.onDifficulty);
  const game = el('div', 'seg-slot');
  const lengthSlot = el('div', 'seg-slot');
  const specialSlot = el('div', 'seg-slot');
  const delay = delayField(t, h.onScreenDelay, [button(t.say('measure'), h.onMeasure)]);
  const start = button('', h.onStart, 'btn primary big');
  const reason = el('div', 'reason');
  const hint = el('div', 'hint');
  const setup = el('div', 'setup', '', [
    game, cards, bench, mode.node, ai.node, lengthSlot, specialSlot, delay.node, start, reason,
    hint,
  ]);
  let cardsKey = '';
  let gameKey = '';
  let lengthKey = '';
  let gameSeg: ReturnType<typeof segmented<string>> | null = null;
  let specialKey = '';
  let specialSeg: ReturnType<typeof segmented<Special>> | null = null;
  let lengthSeg: ReturnType<typeof segmented<number>> | null = null;

  function update(m: LobbyModel): void {
    const names = namesOf(m.games);
    const sport = sayOf(m.sport, t.lang);
    code.textContent = m.room ?? '\u2026';
    // With the key in it the address is too long to type: the picture is enough.
    url.textContent = m.link !== undefined && m.qr !== null ? '' : m.url ?? t.say('making');
    others.textContent = m.screens > 0 ? (m.screens === 1 ? t.say('screenOne') : t.say({ key: 'screenSome', parts: { n: m.screens } })) : m.screenUrl && m.link === undefined ? t.say({ key: 'screenOpen', parts: { url: m.screenUrl } }) : '';
    online.set(m.online, m.link);
    if (m.kept && more.children.length === 0) more.replaceChildren(keptLink(t));

    const key = JSON.stringify([m.slots, m.each, m.two, m.colors]);
    if (key !== cardsKey) {
      cardsKey = key;
      const slots = m.each || m.two ? m.slots.filter((s) => s.kind !== 'off') : m.slots;
      cards.replaceChildren(...slots.map((s, i) => {
        const card = el('div', `slot slot-${s.kind}${s.connected ? '' : ' gone'}`, '', [
          el('div', 'slot-team', t.say(m.each || m.two ? { key: 'player', parts: { n: i + 1 } } : { key: 'seat', parts: { team: s.team === 0 ? 'A' : 'B', n: s.slot + 1 } })),
          el('div', 'slot-name', typeof s.label === 'string' ? s.label : t.say(s.label), s.kind === 'human' ? [dot(s.latency)] : []),
          ...(s.kind === 'human' && !s.ready ? [el('div', 'slot-setup', t.say('settingUp'))] : s.elsewhere ? [el('div', 'slot-setup', t.say(s.elsewhere))] : []),
        ]);
        card.style.borderColor = m.colors?.[s.slot] ?? TEAM_COLORS[s.team];
        return card;
      }));
    }
    // The game and length controls are rebuilt only when their options change, never per update.
    const nextGameKey = JSON.stringify(m.games.map((g) => g.id));
    if (nextGameKey !== gameKey || !gameSeg) {
      gameKey = nextGameKey;
      gameSeg = segmented<string>(t.say('game'), m.games.map((g): [string, string] => [g.id, sayOf(g, t.lang).name]), h.onGame);
      gameSeg.node.classList.add('sports');
      game.replaceChildren(gameSeg.node);
    }
    gameSeg.set(m.gameId);
    const nextLengthKey = JSON.stringify([m.gameId, m.lengthTitle, m.lengths]);
    if (nextLengthKey !== lengthKey || !lengthSeg) {
      lengthKey = nextLengthKey;
      lengthSeg = segmented<number>(m.lengthTitle ?? t.say('length'), m.lengths.map((l): [number, string] => [l.value, l.label]), h.onLength);
      lengthSlot.replaceChildren(lengthSeg.node);
    }
    lengthSeg.set(m.length);
    lengthSlot.hidden = m.mode === 'calibrate' || m.lengths.length === 0;
    const ways = m.special ? waysOf(m.mode, sport.special) : [];
    const nextSpecialKey = m.special ? `${m.sport.id} ${ways.map(([w]) => w).join()}` : '';
    if (nextSpecialKey !== specialKey) {
      specialKey = nextSpecialKey;
      specialSeg = m.special && sport.special ? segmented<Special>(sport.special.title, ways, h.onSpecial) : null;
      specialSlot.replaceChildren(...(specialSeg ? [specialSeg.node] : []));
    }
    specialSlot.hidden = !m.special || m.mode === 'calibrate';
    if (m.special) specialSeg?.set(m.special.chosen);
    ai.node.hidden = m.mode === 'calibrate' || m.mode === 'friends'; // no AI plays there
    bench.textContent = m.bench.length ? t.say({ key: 'bench', parts: { name: m.bench.join(', ') } }) : '';
    mode.show('calibrate', m.calibrate);
    mode.show('solo2', m.pair);
    mode.show('versus', !m.each);
    mode.show('doubles', !m.each && !m.two);
    mode.show('friends', m.each);
    mode.set(m.mode);
    ai.set(m.difficulty);
    delay.set(m.screenDelay);
    delay.node.hidden = m.mode === 'calibrate' || m.untimed; // it is about timing in a match only
    start.textContent = t.say(m.mode === 'calibrate' ? 'startCalibration' : 'startMatch');
    start.disabled = !m.canStart.ok;
    const why = m.note ?? (m.canStart.ok ? undefined : m.canStart.reason);
    reason.textContent = why ? t.say(why, names) : '';
    hint.textContent = t.say({ key: 'keyboard', parts: { keys: sport.keys ?? t.say('swingKeys') } }) + (m.open ? ` ${t.say('keysSecret')}` : '');
  }

  return { nodes: [join, setup], update };
}

// ---- screen delay --------------------------------------------------------------

/** Rings to swing along with, then what the swings say. `frame` is called once a frame while it is on screen. */
export function screenDelayView(h: { onAgain(): void; onLobby(): void }): { root: HTMLElement; frame(t: ScreenDelayTest, now: number): void } {
  const ring = el('div', 'delay-closing');
  const rings = el('div', 'delay-rings', '', [el('div', 'delay-still'), ring]);
  const text = el('p', 'big');
  const note = el('p', 'note');
  const again = button('Measure again', h.onAgain, 'btn big');
  const root = el('div', 'panel title', '', [text, rings, note, el('div', 'seg', '', [again, button('Back to lobby', h.onLobby, 'btn primary big')])]);
  return {
    root,
    frame(t: ScreenDelayTest, now: number): void {
      const result = t.result(now);
      const over = result !== null;
      rings.hidden = over;
      again.hidden = !over;
      ring.style.transform = `scale(${1 + 2 * t.ring(now)})`;
      const [head, say] = result === null
        ? ['Swing each time the rings meet', t.done === 0 ? 'Swing your phone as in a match, or press Space. The first two are for finding the rhythm.' : `${t.done} of ${t.total}`]
        : result === 'unsure'
          ? ['Those swings don\u2019t tell', 'The setting has not changed. Try again: feel the rhythm and swing as the rings meet, not once they have.']
          : [`This screen is about ${result} ms late`, result === 0 ? 'Nothing to make up for.' : 'Saved. Your swings will be judged by what you see.'];
      if (text.textContent !== head) text.textContent = head!;
      if (note.textContent !== say) note.textContent = say!;
    },
  };
}

// ---- calibration --------------------------------------------------------------

export interface CalibrationModel {
  game: string; stepNo: number; total: number; text: string; done: number; count: number;
  last: { power: number; side: string; tip?: number; aim?: number; label: string; ok: boolean | null } | null;
  paused: boolean;
  /** False during the get-ready pause after a swing or at a step's start; true when the next swing counts. */
  ready: boolean;
  /** Once done: the aim the run learned, or why it did not (core/aim.ts aimText); null when not taught. */
  aim: string | null;
  summary: { text: string; ok: number; total: number; graded: number; skipped: boolean }[] | null; saved: string | null;
  /** The current step's swing demo; null while saving and once done. */
  demo: CalDemo | null;
}

export interface CalibrationHandlers {
  onRedo(): void;
  onSkip(): void;
  onFinish(): void;
  onLobby(): void;
}

/**
 * The calibration panel: the step and its instruction, progress dots, the last swing's readout and
 * the Redo / Skip / Finish controls; once saved, a summary per step and a button back to the lobby.
 * Built once and updated in place. A clicked button gives up focus, so Space keeps swinging.
 */
export function calibrationView(h: CalibrationHandlers): { root: HTMLElement; update(m: CalibrationModel): void; dispose(): void } {
  const unfocused = (text: string, act: () => void, cls?: string): HTMLButtonElement =>
    button(text, () => { (document.activeElement as HTMLElement | null)?.blur(); act(); }, cls);
  const title = el('div', 'cal-title');
  const stepNo = el('div', 'cal-step');
  const text = el('div', 'cal-text');
  const progress = el('div', 'cal-progress');
  const cue = el('div', 'cal-cue');
  const lastSwing = el('div', 'cal-line');
  const gameRead = el('div', 'cal-line');
  const paused = el('div', 'cal-paused', 'Phone disconnected: waiting');
  const dots = el('div', 'cal-dots');
  const redo = unfocused('[R]edo step', h.onRedo);
  const skip = unfocused('[S]kip step', h.onSkip);
  const finish = unfocused('[F]inish', h.onFinish);
  const demo = demoView();
  const demoCol = el('div', 'cal-demo-col', '', [demo.root, el('div', 'cal-demo-note', 'Mirror it if you\u2019re left-handed')]);
  const live = el('div', 'cal-live', '', [
    el('div', 'cal-lead', '', [demoCol, el('div', 'cal-instruction', '', [text, progress, cue])]),
    lastSwing, gameRead, paused,
    el('div', 'cal-foot', '', [dots, el('div', 'cal-controls', '', [redo, skip, finish])]),
    el('div', 'hint', 'Esc: back to the lobby without saving'),
  ]);
  const rows = el('div', 'cal-summary');
  const saved = el('div', 'cal-saved');
  const aimLine = el('div', 'cal-aim');
  const done = el('div', 'cal-done', '', [rows, aimLine, saved, unfocused('Back to lobby', h.onLobby, 'btn primary big')]);
  const root = el('div', 'panel calibration', '', [el('div', 'cal-head', '', [title, stepNo]), live, done]);
  let summaryKey = '';

  function update(m: CalibrationModel): void {
    title.textContent = `${m.game.toUpperCase()} CALIBRATION`;
    const over = m.summary !== null;
    live.hidden = over;
    done.hidden = !over;
    stepNo.textContent = over ? 'done' : `step ${m.stepNo} / ${m.total}`;
    demo.set(m.demo);
    demoCol.hidden = m.demo === null;
    if (m.summary) {
      const key = JSON.stringify(m.summary);
      if (key !== summaryKey) {
        summaryKey = key;
        rows.replaceChildren(...m.summary.map((r) => el('div', 'cal-row', '', [
          el('span', '', r.text),
          el('span', 'cal-count', summaryRowText(r)),
        ])));
      }
      saved.textContent = m.saved ?? 'Saving\u2026';
      aimLine.hidden = m.aim === null;
      aimLine.textContent = m.aim ?? '';
      return;
    }
    text.textContent = m.text;
    progress.textContent = m.count > 0 ? `(${m.done} of ${m.count})` : '';
    cue.hidden = m.count === 0;
    cue.textContent = m.ready ? 'Swing!' : 'Back to ready\u2026';
    cue.className = `cal-cue ${m.ready ? 'go' : 'wait'}`;
    const readout = m.last && swingReadout(m.last);
    lastSwing.textContent = `last swing:  ${readout?.swing ?? '\u2014'}`;
    gameRead.textContent = `game read:  ${readout?.read ?? '\u2014'}`;
    paused.hidden = !m.paused;
    dots.textContent = '\u25cf'.repeat(m.done) + '\u25cb'.repeat(Math.max(m.count - m.done, 0));
    const running = m.count > 0;
    redo.disabled = !running;
    skip.disabled = !running;
    finish.disabled = !running;
  }

  return { root, update, dispose: demo.dispose };
}

// ---- match HUD ----------------------------------------------------------------

export interface Chip {
  name: string;
  team: 0 | 1;
  latency: LatencyColor;
  connected: boolean;
  /** What is wrong with it. */
  note?: string;
}

export class Hud {
  readonly root = el('div', 'hud');
  private readonly scoreboard = el('div', 'scoreboard');
  private readonly board = el('div', 'board');
  private readonly rally = el('div', 'rally');
  private readonly chips = el('div', 'chips');
  private readonly labels = el('div', 'labels');
  private readonly chanceBox = el('div', 'chance', 'Chance! Smash it');
  private readonly replayBox = el('div', 'replay', 'Replay');
  private readonly toastBox = el('div', 'toast');
  private readonly waitBox = el('div', 'wait');
  /** The sport's own scoreboard, if it has one. */
  private own: GameBoard | null = null;
  private boardKey = '';
  private chipKey = '';
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    // The banner and the rally count share a place under the score: the banner hides the count (style.css).
    this.scoreboard.append(this.board, this.chanceBox, this.rally);
    this.root.append(this.scoreboard, this.chips, this.labels, this.replayBox, this.toastBox, this.waitBox);
    this.chanceBox.hidden = true;
    this.replayBox.hidden = true;
    this.toastBox.hidden = true;
    this.waitBox.hidden = true;
    this.hide();
  }

  show(): void {
    this.root.hidden = false;
  }

  setBoard(own: GameBoard | null): void {
    this.own = own;
    this.root.classList.toggle('own-board', own !== null);
    this.scoreboard.replaceChildren(...(own ? [own.root] : [this.board, this.chanceBox, this.rally]));
  }

  /** From where the picture is seen. */
  from(view: View): void { this.own?.from?.(view); }

  /** The sport's own scoreboard draws itself from its scene view: true if there is one. */
  updateBoard(scene: unknown, names: ReadonlyMap<number, string>): boolean {
    this.own?.update(scene, names);
    return this.own !== null;
  }

  hide(): void {
    this.root.hidden = true;
    this.labels.replaceChildren();
    this.chanceBox.hidden = true;
  }

  /** A pill per team, side by side, with the points in its colour where they meet: name, a dot if it serves, games (if the sport has them). */
  setScore(names: readonly [string, string], score: HudScore): void {
    const key = JSON.stringify([names, score]);
    if (key === this.boardKey) return;
    this.boardKey = key;
    this.board.replaceChildren(
      ...([0, 1] as const).map((team) => {
        return el('div', `pill team-${team}`, '', [
          el('span', score.serving === team ? 'serve on' : 'serve'),
          el('span', 'name', names[team]),
          el('span', 'games', score.games ? String(score.games[team]) : ''),
          el('span', 'points', score.points[team]),
        ]);
      }),
    );
  }

  /** Whether the screen shows two halves: a line between them, and what is for one side goes in its half. */
  setSplit(on: boolean): void {
    this.root.classList.toggle('split', on);
  }

  /** What is on screen has already been: one picture over all of it, also in split screen. */
  setReplay(on: boolean): void {
    this.replayBox.hidden = !on;
    this.root.classList.toggle('again', on);
  }

  /** Fades the score while the ball is behind it, at one of `ps` in px: a high shuttle often is, just before it has to be hit. */
  seeThrough(ps: readonly { x: number; y: number }[]): void {
    const parts = [...this.board.children, this.rally, this.chanceBox].map((e) => e.getBoundingClientRect());
    const near = (parts[0]?.height ?? 0) / 2; // about the size of the shuttle
    const behind = ps.some((p) => parts.some((r) => isBehind(p, r, near)));
    this.scoreboard.classList.toggle('behind', behind);
  }

  /** Tells the players of a side that the other one is off balance. */
  setChance(side: 0 | 1 | null): void {
    if (side !== null) this.chanceBox.classList.toggle('blue', side === 1);
    if (this.chanceBox.hidden === (side !== null)) this.chanceBox.hidden = side === null;
  }

  /** Shown from the second hit. */
  setRally(hits: number): void {
    const text = hits >= 2 ? `Rally ${hits}` : '';
    if (this.rally.textContent !== text) this.rally.textContent = text;
  }

  setChips(chips: readonly Chip[]): void {
    const key = JSON.stringify(chips);
    if (key === this.chipKey) return;
    this.chipKey = key;
    this.chips.replaceChildren(
      ...chips.map((c) => {
        const chip = el('span', `chip${c.connected ? '' : ' gone'}${c.note ? ' noted' : ''}`, '', [dot(c.latency), document.createTextNode(c.note ? `${c.name} \u00b7 ${c.note}` : c.name)]);
        chip.style.borderColor = TEAM_COLORS[c.team];
        return chip;
      }),
    );
  }

  /** A short label that fades out over LABEL_MS; the caller places it with placeLabel(). */
  label(text: string, cls: string): HTMLElement {
    const l = el('div', `label ${cls}`, text);
    this.labels.append(l);
    setTimeout(() => l.remove(), LABEL_MS);
    return l;
  }

  /** The label's end nearest the player is at `p`, in px; it runs from there to `side`. */
  static placeLabel(l: HTMLElement, p: { x: number; y: number }, side: 'left' | 'right'): void {
    l.style.left = `${p.x}px`;
    l.style.top = `${p.y}px`;
    l.style.translate = side === 'left' ? '-100% -100%' : '0 -100%';
  }

  /** `team`: whose good news it is, for its colour. `note`: smaller, below it. `big`: a great moment. */
  toast(text: string, team: 0 | 1 | null, note?: string, big = false): void {
    const noted = note !== undefined && !big;
    this.toastBox.classList.toggle('big', big);
    this.toastBox.classList.toggle('noted', noted);
    this.toastBox.replaceChildren(el('span', team === null ? '' : `team-${team}`, text), ...(note ? [el('small', '', note)] : [])); // a new element, so its animation starts over
    this.toastBox.hidden = false;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toastBox.hidden = true), noted ? NOTED_MS : TOAST_MS);
  }

  clearToast(): void {
    this.toastBox.hidden = true;
  }

  setWaiting(text: string | null): void {
    this.waitBox.hidden = text === null;
    if (text !== null && this.waitBox.textContent !== text) this.waitBox.textContent = text;
  }
}

// ---- results ------------------------------------------------------------------

/**
 * `score`: a line of text, or in a sport played each for themselves everyone in order. `note` says something about
 * the match just played, such as that it was not saved; empty for nothing.
 */
export function resultsView(
  winner: string, score: string | readonly Standing[], onAgain: (() => void) | null, colors?: readonly string[], t: Tongue = tongue(),
): { root: HTMLElement; note: (text: string) => void } {
  const note = el('p', 'note');
  const kids: Node[] = [el('h1', '', winner), typeof score === 'string' ? el('p', 'big', score) : el('div', 'standings', '', score.map((p) => {
    const row = el('div', 'standing', '', [el('span', '', String(p.place)), el('b', '', p.name), el('span', 'total', String(p.total))]);
    row.style.borderColor = colors?.[p.slot] ?? '';
    return row;
  }))];
  if (onAgain) kids.push(button(t.say('again'), onAgain, 'btn primary big'));
  kids.push(note);
  return { root: el('div', 'panel title results', '', kids), note: (text) => { note.textContent = text; } };
}

/** The button between the two languages. It does not hold on to the keys, else the next Space would press it again. */
export function langButton(cls: string, onOther: () => void): { root: HTMLElement; show(lang: Lang, label: string): void } {
  const root = el('button', cls, '', [el('span', '', 'ID'), el('span', '', 'EN')]);
  root.tabIndex = -1;
  root.addEventListener('click', () => {
    root.blur();
    onOther();
  });
  return {
    root,
    show(lang, label) {
      root.setAttribute('aria-label', label);
      [...root.children].forEach((n, i) => n.classList.toggle('on', (i === 0) === (lang === 'id')));
    },
  };
}

/** The end of a game that has words of its own, in the language of this screen. */
export function endingView(
  words: Words, ending: NonNullable<GameView['ending']>, onAgain: (() => void) | null, t: Tongue = tongue(),
): ReturnType<typeof resultsView> {
  const title = el('h1');
  const lines = ending.lines.map(() => el('p', 'big'));
  const again = onAgain && button('', onAgain, 'btn primary big');
  const note = el('p', 'note');
  const other = switcher(t, draw);
  function draw(): void {
    title.textContent = t.say(ending.title, words);
    lines.forEach((n, i) => { n.textContent = t.say(ending.lines[i]!, words); });
    if (again) again.textContent = t.say('again', words);
    other.say();
  }
  draw();
  return { root: el('div', 'panel title results', '', [title, ...lines, ...(again ? [again] : []), note, other.root]), note: (text) => { note.textContent = text; } };
}
