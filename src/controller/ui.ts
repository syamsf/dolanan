import type { HostToPhone, PhoneMsg } from '../shared/protocol.ts';
import { classifyTouch } from './input-mode.ts';

export type StateMsg = Extract<HostToPhone, { type: 'state' }>;

export interface View {
  root: HTMLElement;
  update?(s: StateMsg): void;
  setText?(t: string): void;
  flash?(q: 'perfect' | 'good' | 'weak'): void;
}

export const TEAM_NAME = ['Team A', 'Team B'] as const;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, cls = '', text = '', kids: Node[] = [],
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  for (const k of kids) e.appendChild(k);
  return e;
}

function button(text: string, onClick: () => void, cls = ''): HTMLButtonElement {
  const b = el('button', `btn ${cls}`.trim(), text);
  b.addEventListener('click', onClick);
  return b;
}

export function messageView(text: string, onRetry?: () => void): View {
  const kids: Node[] = [el('p', 'big', text)];
  if (onRetry) kids.push(button('Try again', onRetry));
  return { root: el('div', 'screen center', '', kids) };
}

export function joinView(o: {
  room: string; name: string; error: string;
  onJoin(room: string, name: string): void;
}): View {
  const room = el('input', 'field');
  room.placeholder = 'Room code';
  room.maxLength = 4;
  room.autocapitalize = 'characters';
  room.value = o.room;
  const name = el('input', 'field');
  name.placeholder = 'Your name';
  name.maxLength = 12;
  name.value = o.name;
  const go = button('Join game', () => o.onJoin(room.value.trim().toUpperCase(), name.value.trim()));
  const kids: Node[] = [el('h1', '', 'Phone Tennis')];
  if (!o.room) kids.push(room);
  kids.push(name, go);
  if (o.error) kids.push(el('p', 'err', o.error));
  return { root: el('div', 'screen center', '', kids) };
}

export function motionView(onEnable: () => void, note = ''): View {
  const kids: Node[] = [
    el('p', 'big', 'Use your phone as the racket'),
    button('Enable motion', () => {
      if (enable.disabled) return;
      enable.disabled = true;
      onEnable();
    }, 'primary'),
  ];
  const enable = kids[1] as HTMLButtonElement;
  if (note) kids.push(el('p', 'note', note));
  return { root: el('div', 'screen center', '', kids) };
}

export function calibrateView(text: string, onTouch: () => void): View {
  const p = el('p', 'big', text);
  const skip = button('Use touch controls', onTouch);
  return { root: el('div', 'screen center', '', [el('h2', '', 'Calibrate'), p, skip]), setText: (t) => { p.textContent = t; } };
}

export function bannerNote(root: HTMLElement, text: string): void {
  root.insertBefore(el('div', 'banner', text), root.firstChild);
}

const teamClass = (t: 0 | 1 | null): string => (t === null ? 'team-none' : `team-${t}`);

export function waitingView(name: string, onPick: (team: 0 | 1) => void, touchNote: boolean): View {
  const who = el('p', 'big');
  const sub = el('p', 'note');
  const banner = el('div', 'banner');
  const picks = el('div', 'row', '', [
    button(TEAM_NAME[0], () => onPick(0), 'team-0'),
    button(TEAM_NAME[1], () => onPick(1), 'team-1'),
  ]);
  const kids: Node[] = [banner, el('h2', '', name), who, sub, picks];
  const root = el('div', 'screen center', '', kids);
  if (touchNote) root.appendChild(el('p', 'note', 'Motion not available \u2014 using touch controls'));
  return {
    root,
    update(s) {
      root.className = `screen center ${teamClass(s.team)}`;
      who.textContent = s.slot === null ? 'Waiting for a slot' : `Player ${s.slot + 1}`;
      sub.textContent = s.team === null ? 'Pick a team' : TEAM_NAME[s.team];
      banner.textContent = s.banner ?? '';
      banner.hidden = !s.banner;
    },
  };
}

export function matchView(o: {
  touch: boolean; send(m: PhoneMsg): void;
}): View {
  const banner = el('div', 'banner');
  const score = el('div', 'score');
  const prompt = button('Raise your phone or tap to serve', () => {
    o.send({ type: 'serveReady', t: performance.now() });
  }, 'prompt');
  prompt.hidden = true;
  const kids: Node[] = [banner, score, prompt];
  if (o.touch) {
    const pad = el('div', 'pad', 'Tap to swing \u2022 swipe up: lob \u2022 down: slice');
    let t0 = 0;
    let y0 = 0;
    let active: number | null = null;
    pad.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || active !== null) return;
      e.preventDefault();
      active = e.pointerId;
      t0 = performance.now();
      y0 = e.clientY;
      pad.setPointerCapture?.(e.pointerId);
    });
    pad.addEventListener('pointerup', (e) => {
      if (e.pointerId !== active) return;
      active = null;
      const shot = classifyTouch(e.clientY - y0, performance.now() - t0);
      o.send({ type: 'swing', t: t0, power: 0.7, side: 'auto', shot });
    });
    pad.addEventListener('pointercancel', (e) => {
      if (e.pointerId === active) active = null;
    });
    kids.push(pad);
  }
  const root = el('div', 'screen match', '', kids);
  return {
    root,
    update(s) {
      root.className = `screen match ${teamClass(s.team)}`;
      score.textContent = s.score;
      prompt.hidden = s.prompt !== 'serve';
      banner.textContent = s.screen === 'paused' ? (s.banner ?? 'Paused') : (s.banner ?? '');
      banner.hidden = !banner.textContent;
    },
    flash(q) {
      root.classList.remove('flash-perfect', 'flash-good', 'flash-weak');
      void root.offsetWidth;
      root.classList.add(`flash-${q}`);
      navigator.vibrate?.(q === 'perfect' ? 30 : q === 'good' ? 60 : 15);
    },
  };
}

export function resultsView(): View {
  const score = el('p', 'big');
  const banner = el('p', 'note');
  const root = el('div', 'screen center', '', [el('h2', '', 'Match over'), score, banner]);
  return {
    root,
    update(s) {
      root.className = `screen center ${teamClass(s.team)}`;
      score.textContent = s.score;
      banner.textContent = s.banner ?? '';
    },
  };
}
