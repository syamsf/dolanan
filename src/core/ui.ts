import type { Difficulty } from './types.ts';
import type { LatencyColor, SlotCard } from './helpers.ts';
import type { Mode } from './lobby.ts';
import { TEAM_COLORS } from './render/player.ts';

const LABEL_MS = 800;
const TOAST_MS = 1400;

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

/** A row of toggle buttons, built once; set() presses the one matching a value. */
function segmented<T>(title: string, options: [T, string][], pick: (v: T) => void): { node: HTMLElement; set(v: T): void } {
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
  };
}

const dot = (c: LatencyColor): HTMLElement => el('span', `dot dot-${c}`);

// ---- title ------------------------------------------------------------------

export function titleView(onStart: () => void): HTMLElement {
  return el('div', 'panel title', '', [
    el('h1', '', 'Phone Games'),
    el('p', 'note', 'Your phone is the racket. Up to four players on one big screen.'),
    button('Start', onStart, 'btn primary big'),
  ]);
}

export function messageView(text: string): HTMLElement {
  return el('div', 'panel title', '', [el('p', 'big', text)]);
}

// ---- lobby ------------------------------------------------------------------

export interface LobbyModel {
  room: string | null;
  url: string | null;
  qr: string | null;
  mode: Mode;
  difficulty: Difficulty;
  games: { id: string; name: string }[];
  gameId: string;
  lengths: { value: number; label: string }[];
  lengthTitle?: string;
  length: number;
  slots: SlotCard[];
  bench: string[];
  canStart: { ok: boolean; reason?: string };
}

export interface LobbyHandlers {
  onMode(m: Mode): void;
  onDifficulty(d: Difficulty): void;
  onGame(id: string): void;
  onLength(n: number): void;
  onStart(): void;
}

/**
 * The lobby. Its controls are built once and updated in place, so a click is never lost to a
 * rebuild; only the slot cards (which hold no buttons) are re-created, and only when they change.
 */
export function lobbyView(h: LobbyHandlers): { root: HTMLElement; update(m: LobbyModel): void } {
  const qr = el('img', 'qr');
  qr.alt = 'QR code to join';
  const code = el('div', 'room-code', '\u2026');
  const url = el('div', 'url', 'Creating room\u2026');
  const join = el('div', 'join', '', [el('div', 'field-title', 'Scan to join'), qr, url, el('div', 'field-title', 'Room'), code]);

  const cards = el('div', 'slots');
  const bench = el('div', 'bench');
  const mode = segmented<Mode>('Mode', [['solo', 'Solo'], ['versus', 'Versus'], ['doubles', 'Doubles']], h.onMode);
  const ai = segmented<Difficulty>('AI', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], h.onDifficulty);
  const game = el('div', 'seg-slot');
  const lengthSlot = el('div', 'seg-slot');
  const start = button('Start match', h.onStart, 'btn primary big');
  const reason = el('div', 'reason');
  const setup = el('div', 'setup', '', [
    game, cards, bench, mode.node, ai.node, lengthSlot, start, reason,
    el('div', 'hint', 'No phone? Press K to add a keyboard player \u2014 Space / Enter to swing.'),
  ]);
  const root = el('div', 'panel lobby', '', [join, setup]);
  let cardsKey = '';
  let gameKey = '';
  let lengthKey = '';
  let gameSeg: ReturnType<typeof segmented<string>> | null = null;
  let lengthSeg: ReturnType<typeof segmented<number>> | null = null;

  function update(m: LobbyModel): void {
    if (m.qr && qr.src !== m.qr) qr.src = m.qr;
    qr.hidden = !m.qr;
    code.textContent = m.room ?? '\u2026';
    url.textContent = m.url ?? 'Creating room\u2026';

    const key = JSON.stringify(m.slots);
    if (key !== cardsKey) {
      cardsKey = key;
      cards.replaceChildren(...m.slots.map((s) => {
        const card = el('div', `slot slot-${s.kind}${s.connected ? '' : ' gone'}`, '', [
          el('div', 'slot-team', `${s.team === 0 ? 'A' : 'B'} \u00b7 P${s.slot + 1}`),
          el('div', 'slot-name', s.label, s.kind === 'human' ? [dot(s.latency)] : []),
          ...(s.kind === 'human' && !s.ready ? [el('div', 'slot-setup', 'Setting up\u2026')] : []),
        ]);
        card.style.borderColor = TEAM_COLORS[s.team];
        return card;
      }));
    }
    // The game and length controls are rebuilt only when their options change, never per update.
    const nextGameKey = JSON.stringify(m.games);
    if (nextGameKey !== gameKey || !gameSeg) {
      gameKey = nextGameKey;
      gameSeg = segmented<string>('Game', m.games.map((g): [string, string] => [g.id, g.name]), h.onGame);
      game.replaceChildren(gameSeg.node);
    }
    gameSeg.set(m.gameId);
    const nextLengthKey = JSON.stringify([m.gameId, m.lengthTitle, m.lengths]);
    if (nextLengthKey !== lengthKey || !lengthSeg) {
      lengthKey = nextLengthKey;
      lengthSeg = segmented<number>(m.lengthTitle ?? 'Length', m.lengths.map((l): [number, string] => [l.value, l.label]), h.onLength);
      lengthSlot.replaceChildren(lengthSeg.node);
    }
    lengthSeg.set(m.length);
    bench.textContent = m.bench.length ? `Bench: ${m.bench.join(', ')}` : '';
    mode.set(m.mode);
    ai.set(m.difficulty);
    start.disabled = !m.canStart.ok;
    reason.textContent = m.canStart.ok ? '' : (m.canStart.reason ?? '');
  }

  return { root, update };
}

// ---- match HUD ----------------------------------------------------------------

export interface Chip {
  name: string;
  team: 0 | 1;
  latency: LatencyColor;
  connected: boolean;
}

export class Hud {
  readonly root = el('div', 'hud');
  private readonly games = el('div', 'games');
  private readonly points = el('div', 'points');
  private readonly chips = el('div', 'chips');
  private readonly labels = el('div', 'labels');
  private readonly toastBox = el('div', 'toast');
  private readonly waitBox = el('div', 'wait');
  private chipKey = '';
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.root.append(el('div', 'scoreboard', '', [this.games, this.points, this.chips]), this.labels, this.toastBox, this.waitBox);
    this.toastBox.hidden = true;
    this.waitBox.hidden = true;
    this.hide();
  }

  show(): void {
    this.root.hidden = false;
  }

  hide(): void {
    this.root.hidden = true;
    this.labels.replaceChildren();
  }

  setScore(games: string, points: string): void {
    if (this.games.textContent !== games) this.games.textContent = games;
    if (this.points.textContent !== points) this.points.textContent = points;
  }

  setChips(chips: Chip[]): void {
    const key = JSON.stringify(chips);
    if (key === this.chipKey) return;
    this.chipKey = key;
    this.chips.replaceChildren(
      ...chips.map((c) => {
        const chip = el('span', `chip${c.connected ? '' : ' gone'}`, '', [dot(c.latency), document.createTextNode(c.name)]);
        chip.style.borderColor = TEAM_COLORS[c.team];
        return chip;
      }),
    );
  }

  /** A short label that fades out over 0.8 s; the caller places it with placeLabel(). */
  label(text: string, cls: string): HTMLElement {
    const l = el('div', `label ${cls}`, text);
    this.labels.append(l);
    setTimeout(() => l.remove(), LABEL_MS);
    return l;
  }

  static placeLabel(l: HTMLElement, x: number, y: number): void {
    l.style.left = `${x}px`;
    l.style.top = `${y}px`;
  }

  toast(text: string): void {
    this.toastBox.textContent = text;
    this.toastBox.hidden = false;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toastBox.hidden = true), TOAST_MS);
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

export function resultsView(winner: string, score: string, onAgain: (() => void) | null): HTMLElement {
  const kids: Node[] = [el('h1', '', winner), el('p', 'big', score)];
  if (onAgain) kids.push(button('Play again', onAgain, 'btn primary big'));
  return el('div', 'panel title results', '', kids);
}
