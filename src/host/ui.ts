import type { Difficulty } from '../sim/types.ts';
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

/** A row of toggle buttons; the one matching `current` is pressed. */
function segmented<T>(title: string, options: [T, string][], current: T, pick: (v: T) => void): HTMLElement {
  const row = el('div', 'seg');
  for (const [v, label] of options) {
    const b = button(label, () => pick(v), `btn${v === current ? ' on' : ''}`);
    b.setAttribute('aria-pressed', String(v === current));
    row.append(b);
  }
  return el('div', 'field', '', [el('div', 'field-title', title), row]);
}

const dot = (c: LatencyColor): HTMLElement => el('span', `dot dot-${c}`);

// ---- title ------------------------------------------------------------------

export function titleView(onStart: () => void): HTMLElement {
  return el('div', 'panel title', '', [
    el('h1', '', 'Phone Tennis'),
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
  gamesToWin: 1 | 2 | 3;
  slots: SlotCard[];
  bench: string[];
  canStart: { ok: boolean; reason?: string };
}

export interface LobbyHandlers {
  onMode(m: Mode): void;
  onDifficulty(d: Difficulty): void;
  onLength(g: 1 | 2 | 3): void;
  onStart(): void;
}

export function lobbyView(h: LobbyHandlers): { root: HTMLElement; update(m: LobbyModel): void } {
  const qr = el('img', 'qr');
  qr.alt = 'QR code to join';
  const code = el('div', 'room-code', '\u2026');
  const url = el('div', 'url', 'Creating room\u2026');
  const join = el('div', 'join', '', [el('div', 'field-title', 'Scan to join'), qr, url, el('div', 'field-title', 'Room'), code]);
  const right = el('div', 'setup');
  const root = el('div', 'panel lobby', '', [join, right]);

  function update(m: LobbyModel): void {
    if (m.qr) qr.src = m.qr;
    qr.hidden = !m.qr;
    code.textContent = m.room ?? '\u2026';
    url.textContent = m.url ?? 'Creating room\u2026';

    const cards = el('div', 'slots');
    for (const s of m.slots) {
      const card = el('div', `slot slot-${s.kind}${s.connected ? '' : ' gone'}`, '', [
        el('div', 'slot-team', `${s.team === 0 ? 'A' : 'B'} \u00b7 P${s.slot + 1}`),
        el('div', 'slot-name', s.label, s.kind === 'human' ? [dot(s.latency)] : []),
      ]);
      card.style.borderColor = TEAM_COLORS[s.team];
      cards.append(card);
    }
    const start = button('Start match', h.onStart, 'btn primary big');
    start.disabled = !m.canStart.ok;
    right.replaceChildren(
      cards,
      el('div', 'bench', m.bench.length ? `Bench: ${m.bench.join(', ')}` : ''),
      segmented<Mode>('Mode', [['solo', 'Solo'], ['versus', 'Versus'], ['doubles', 'Doubles']], m.mode, h.onMode),
      segmented<Difficulty>('AI', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], m.difficulty, h.onDifficulty),
      segmented<1 | 2 | 3>('Length', [[1, '1 game'], [2, '3 games'], [3, '5 games']], m.gamesToWin, h.onLength),
      start,
      el('div', 'reason', m.canStart.ok ? '' : (m.canStart.reason ?? '')),
      el('div', 'hint', 'No phone? Press K to add a keyboard player \u2014 Space / Enter to swing.'),
    );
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
