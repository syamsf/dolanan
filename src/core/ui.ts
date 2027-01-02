import type { View } from './follow.ts';
import { guideView } from './guide/view.ts';
import { SCREEN_DELAY, type ScreenDelayTest } from './screenDelay.ts';
import type { LineWay, OnlineState } from '../shared/protocol.ts';
import type { Difficulty } from './types.ts';
import { fpsColor } from './fps.ts';
import type { PhoneWhy } from './phoneLines.ts';
import { isBehind, namesOf, sayOf, summaryRowText, swingReadout, waysOf, withWay, type LatencyColor, type SlotCard, type Sport } from './helpers.ts';
import type { Mode, Special } from './lobby.ts';
import type { CalDemo } from './calibration.ts';
import type { Game, GameBoard, GameView, HudScore, ItemKind, SideItems } from './game.ts';
import { tongue, type Lang, type Say, type Tongue, type Words } from './lang.ts';
import type { Standing } from './session.ts';
import { demoView } from './demo/view.ts';
import { TEAM_COLORS } from './render/player.ts';
import type { Tip } from './tips.ts';
import { say, type Word } from './words.ts';

const LABEL_MS = 900; // as long as its animation in style.css
const TOAST_MS = 1500; // as long as its animation in style.css
const NOTED_MS = 2500; // ... with advice to read below it
const NOTICE_MS = 4000;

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

export function button(text: string, onClick: () => void, cls = 'btn'): HTMLButtonElement {
  const b = el('button', cls, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

/** A row of toggle buttons, built once; set() presses the one matching a value, show() hides or shows one. */
export function segmented<T>(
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
export function appLink(cls: string): { node: HTMLElement; say(t: Tongue): void } {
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
export function switcher(t: Tongue, again: () => void): { root: HTMLElement; say(): void } {
  const b = langButton('lang', () => {
    t.set(t.lang === 'en' ? 'id' : 'en');
    again();
    b.root.focus();
  });
  b.root.tabIndex = 0; // no match is on whose keys it could take
  return { root: b.root, say: () => b.show(t.lang, t.say('toLang')) };
}

/** The small link to the public site's page about what it keeps (server/kept-page.ts). */
export function keptLink(t: Tongue): HTMLAnchorElement {
  const a = el('a', 'kept', t.say('whatKept'));
  a.href = '/kept';
  a.target = '_blank';
  return a;
}

const REPOSITORY = 'https://github.com/syamsf/dolanan';
const GITHUB = '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"/></svg>';

/** To where Dolanan is made, in a tab of its own: whoever hosts a game keeps it. `named`: with its name, else the mark alone. */
export function githubLink(named: boolean): { node: HTMLAnchorElement; say(t: Tongue): void } {
  const mark = el('span', 'github-mark');
  mark.innerHTML = GITHUB; // our own constant
  const node = el('a', 'github', '', [mark, ...(named ? [el('span', '', 'GitHub')] : [])]);
  node.href = REPOSITORY;
  node.target = '_blank';
  node.rel = 'noopener';
  return { node, say(t) { node.title = t.say('onGithub'); node.setAttribute('aria-label', t.say('onGithub')); } };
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

/** Why friends elsewhere cannot join, when they could or should. */
const OFFLINE = {
  missing: 'off_missing', failed: 'off_failed', slow: 'off_slow', address: 'off_address', ended: 'off_ended', elsewhere: 'off_elsewhere', dev: 'off_dev',
} as const satisfies Record<NonNullable<Extract<OnlineState, { state: 'off' }>['why']>, Word>;

/** Copies what stands in `link`, which is to be on the page and seen. The clipboard is for safe addresses only, such as localhost; the older way works on the others. */
export async function copied(link: HTMLInputElement): Promise<boolean> {
  try {
    if (navigator.clipboard) return await navigator.clipboard.writeText(link.value).then(() => true);
    link.select();
    return document.execCommand('copy');
  } catch {
    return false;
  }
}
/** Something else on a button for a moment. */
export function thanks(b: HTMLButtonElement, text: string): void {
  const was = b.textContent;
  b.textContent = text;
  setTimeout(() => { if (b.textContent === text) b.textContent = was; }, 1500);
}

/** A way in for friends elsewhere at home: a button, and then the link to send them. */
export function onlineField(t: Tongue, onOnline: (on: boolean) => void): { node: HTMLElement; set(s: OnlineState): void } {
  const go = button(t.say('online'), () => onOnline(true));
  const say = el('div', 'others');
  const link = el('input', 'link');
  link.readOnly = true;
  link.setAttribute('aria-label', t.say('link'));
  link.addEventListener('focus', () => link.select());
  const copy = button(t.say('copy'), () => {
    link.select();
    void copied(link).then((ok) => { if (ok) thanks(copy, t.say('copied')); });
  });
  const stop = button(t.say('stop'), () => onOnline(false));
  const node = el('div', 'online', '', [go, say, link, el('div', 'seg', '', [copy, stop])]);
  return {
    node,
    set(s) {
      go.hidden = s.state !== 'off';
      stop.hidden = s.state === 'off';
      const url = s.state === 'on' ? s.url : '';
      copy.hidden = link.hidden = url === '';
      if (link.value !== url) link.value = url;
      say.textContent = s.state === 'on' ? t.say('sendLink') : s.state === 'starting' ? t.say('linkMaking') : s.why ? t.say(OFFLINE[s.why]) : '';
      say.hidden = say.textContent === '';
    },
  };
}

/** How late the screen shows the picture, with buttons to change it. */
export function delayField(t: Tongue, onChange: (ms: number) => void, also: HTMLElement[] = []): { node: HTMLElement; set(ms: number): void } {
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
  showStats: boolean;
  /** Whether it may have a direct line to the page of the match; null where there is none. */
  direct: boolean | null;
  /** The line to the host is broken for now. */
  lost: boolean;
  /** This computer's own way to the server is. */
  unsteady: boolean;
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
export function friendView(onScreenDelay: (ms: number) => void, onShowStats: (on: boolean) => void, onDirect: (on: boolean) => void, t: Tongue = tongue()): { root: HTMLElement; update(m: FriendModel): void } {
  return lobbyPanel<FriendModel>(t, (kept) => {
    const code = el('div', 'room-code', '\u2026');
    const url = el('div', 'url');
    const players = el('div', 'slots');
    const line = el('div', 'line');
    const delay = delayField(t, onScreenDelay);
    const stats = segmented(t.say('statsShort'), [[false, t.say('turnedOff')], [true, t.say('turnedOn')]], onShowStats);
    const near = segmented(t.say('friendDirectShort'), [[false, t.say('turnedOff')], [true, t.say('turnedOn')]], onDirect);
    near.node.classList.add('direct-line');
    const nearWhy = el('div', 'others direct-why', t.say('friendDirectHere'));
    const reason = el('div', 'reason');
    return {
      nodes: [
        el('div', 'join', '', [el('div', 'field-title', t.say('scanHere')), kept.qr, url, el('div', 'field-title', t.say('room')), code, kept.app.node, kept.other]),
        el('div', 'setup', '', [line, players, delay.node, stats.node, near.node, nearWhy, reason]),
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
        stats.set(m.showStats);
        near.node.hidden = nearWhy.hidden = m.direct === null;
        if (m.direct !== null) near.set(m.direct);
        reason.textContent = m.lost ? t.say('lost') : m.unsteady ? `${t.say('lineNote')}. ${t.say('closer')}.` : t.say('hostStarts');
      },
    };
  }, (m) => m.sport);
}

/** In a match, at a screen where nobody plays: the code with which someone gets their seat back. */
export function seatView(t: Tongue = tongue()): { root: HTMLElement; update(m: { qr: string | null; names: readonly string[] }): void } {
  const text = el('div');
  const qr = document.createElement('img');
  qr.className = 'qr';
  qr.alt = '';
  const root = el('div', 'seat-back', '', [qr, text]);
  root.hidden = true;
  return {
    root,
    update({ qr: src, names }) {
      root.hidden = src === null || names.length === 0;
      if (root.hidden) return;
      if (qr.src !== src) qr.src = src!;
      text.textContent = t.say(say('scanBack', { name: names.join(', ') }));
    },
  };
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
  /** Their own, where players are no teams. */
  color?: string;
  latency: LatencyColor;
  /** To their phone and back, ms. */
  ping?: number;
  /** ... on a line past the game's server. */
  way?: LineWay;
  /** What makes their phone slow; only with fps and ping. */
  hint?: PhoneWhy;
  connected: boolean;
  /** What is wrong with it. */
  note?: string;
}

/** What a side holds, or an empty place for it. `fresh`: it was won just now; `set`: the next hit uses it. */
function itemPlace(item: ItemKind | undefined, fresh: boolean, set = false): HTMLElement {
  const place = el('span', item ? `item item-${item}${fresh ? ' fresh' : ''}${set ? ' set' : ''}` : 'item');
  if (item) {
    place.setAttribute('role', 'img');
    place.setAttribute('aria-label', tongue().say(item));
  }
  return place;
}

/** How near a side is to its great shot: a bar along the foot of its pill. */
function meter({ power, great }: SideItems): HTMLElement {
  const bar = el('span', `meter${power >= 100 ? ' full' : ''}${great ? ' set' : ''}`);
  bar.style.width = `${power}%`;
  return bar;
}

/** What a player holds, beside their row on the board of a sport of turns, and how full their bar is, along the foot of their name. `had`: how many they held before. */
export function bagOf(bag: SideItems, had: number): { places: HTMLElement; meter: HTMLElement } {
  return { places: el('span', 'places', '', [0, 1].map((i) => itemPlace(bag.held[i], i >= had, bag.set))), meter: meter(bag) };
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
  /** What only one half of a split screen is told, and until when. */
  private readonly halves = [0, 1].map((i) => ({ box: el('div', `toast in-${i}`), timer: null as ReturnType<typeof setTimeout> | null }));
  private readonly waitBox = el('div', 'wait');
  private readonly noticeBox = el('div', 'notice');
  /** Fps and ping are shown. */
  private stats = false;
  private readonly fpsDot = el('span', 'dot dot-none');
  private readonly fpsText = el('span');
  private readonly fps = el('span', 'chip fps', '', [this.fpsDot, this.fpsText]);
  /** What to know in a match with items, for each view. */
  private readonly tips = [el('div', 'tip at-0'), el('div', 'tip at-1')] as const;
  /** What stands there. */
  private readonly tipNow: [Tip | null, Tip | null] = [null, null];
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;
  /** The sport's own scoreboard, if it has one. */
  private own: GameBoard | null = null;
  private boardKey = '';
  /** How many items each side held on the board as it stands. */
  private held: readonly [number, number] = [0, 0];
  private chipKey = '';
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    // The banner and the rally count share a place under the score: the banner hides the count (style.css).
    this.scoreboard.append(this.board, this.chanceBox, this.rally);
    this.root.append(this.scoreboard, this.chips, this.labels, this.replayBox, this.toastBox, ...this.halves.map((h) => h.box), this.waitBox, this.noticeBox, ...this.tips);
    for (const t of [...this.tips, ...this.halves.map((h) => h.box)]) t.hidden = true;
    this.noticeBox.hidden = true;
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
  updateBoard(scene: unknown, names: ReadonlyMap<number, string>, bags?: ReadonlyMap<number, SideItems>): boolean {
    this.own?.update(scene, names, bags);
    return this.own !== null;
  }

  hide(): void {
    this.root.hidden = true;
    this.labels.replaceChildren();
    this.chanceBox.hidden = true;
    this.clearTips();
  }

  clearTips(): void {
    this.setTip(0, null);
    this.setTip(1, null);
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
          ...(score.items ? [meter(score.items[team])] : []),
          ...(score.items ? [0, 1].map((i) => itemPlace(score.items![team].held[i], i >= this.held[team], score.items![team].set)) : []),
        ]);
      }),
    );
    this.held = [score.items?.[0].held.length ?? 0, score.items?.[1].held.length ?? 0];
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

  /** How many pictures a second there are, and with it everyone's ping: null for neither. `way`: by which line, past the game's server, what they show comes; `ms`: how long this computer's own way to that server takes, there and back. */
  setFps(fps: number | null | undefined, { way, ms, unsteady = false }: { way?: LineWay | undefined; ms?: number | undefined; unsteady?: boolean } = {}): void {
    const on = fps != null;
    if (on !== this.stats) {
      this.stats = on;
      this.root.classList.toggle('stats', on);
      this.chipKey = '';
    }
    if (!on) return;
    const [text, color] = [`${withWay(`${fps} fps`, way, tongue())}${ms === undefined ? '' : ` \u00b7 ${ms} ms`}`, fpsColor(fps)];
    const dot = `dot dot-${unsteady && color === 'green' ? 'yellow' : color}`;
    if (this.fpsText.textContent === text && this.fpsDot.className === dot) return;
    this.fpsText.textContent = text;
    this.fpsDot.className = dot;
  }

  setChips(all: readonly Chip[]): void {
    const chips = this.stats ? all : all.map(({ ping: _, way: __, hint: ___, ...c }) => c as Chip);
    const key = JSON.stringify(chips);
    if (key === this.chipKey) return;
    this.chipKey = key;
    this.chips.replaceChildren(
      ...(this.stats ? [this.fps] : []),
      ...chips.map((c) => {
        const more = [...(c.ping === undefined ? [] : [withWay(`${c.ping} ms`, c.way, tongue())]), ...(c.note ? [`\u00b7 ${c.note}`] : c.hint ? [`\u00b7 ${tongue().say(c.hint)}`] : [])].join(' ');
        const chip = el('span', `chip${c.connected ? '' : ' gone'}${c.note ? ' noted' : ''}`, '', [dot(c.latency), el('span', 'chip-name', c.name), ...(more ? [el('span', '', more)] : [])]);
        chip.style.borderColor = c.color ?? TEAM_COLORS[c.team];
        return chip;
      }),
    );
  }

  /** Something to know that has nothing to do with the match: at the bottom, for as long as it takes to read. */
  notice(text: string): void {
    this.noticeBox.replaceChildren(el('span', 'slow-sign'), el('span', '', text));
    this.noticeBox.hidden = false;
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => { this.noticeBox.hidden = true; }, NOTICE_MS);
  }

  /** ... in the half `view` when the screen is split. Null: nothing. */
  setTip(view: 0 | 1, tip: Tip | null): void {
    if (this.tipNow[view] === tip) return;
    this.tipNow[view] = tip;
    const box = this.tips[view];
    box.hidden = tip === null;
    if (!tip) return;
    const t = tongue();
    box.replaceChildren(el('div', `tip-card${tip.gold ? ' gold' : ''}`, '', [
      el('span', `item-icon ${tip.look === 'great' ? 'tip-great' : `item-${tip.look}`}`),
      el('div', '', '', [el('div', 'tip-title', t.say(tip.title)), el('div', 'tip-more', (Array.isArray(tip.more) ? tip.more : [tip.more]).map((m) => t.say(m)).join(' '))]),
    ]));
  }

  /** Fades the tip of a view while one of `ps`, in px, is behind it: where the shuttle comes down matters more. */
  tipSeeThrough(view: 0 | 1, ps: readonly { x: number; y: number }[]): void {
    const box = this.tips[view];
    const card = box.children[0];
    if (box.hidden || !card) return;
    const r = card.getBoundingClientRect();
    box.classList.toggle('behind', ps.some((p) => isBehind(p, r, r.height / 2)));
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
    for (const h of this.halves) h.box.hidden = true;
    this.toastBox.classList.toggle('big', big);
    this.toastBox.classList.toggle('noted', noted);
    this.toastBox.replaceChildren(el('span', team === null ? '' : `team-${team}`, text), ...(note ? [el('small', '', note)] : [])); // a new element, so its animation starts over
    this.toastBox.hidden = false;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toastBox.hidden = true), noted ? NOTED_MS : TOAST_MS);
  }

  /** ... in one half of a split screen only; the other half keeps what it says. */
  toastIn(half: 0 | 1, text: string, team: 0 | 1, big = false): void {
    this.toastBox.hidden = true;
    const h = this.halves[half]!;
    h.box.classList.toggle('big', big);
    h.box.replaceChildren(el('span', `team-${team}`, text));
    h.box.hidden = false;
    if (h.timer) clearTimeout(h.timer);
    h.timer = setTimeout(() => (h.box.hidden = true), TOAST_MS);
  }

  clearToast(): void {
    for (const box of [this.toastBox, ...this.halves.map((h) => h.box)]) box.hidden = true;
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
