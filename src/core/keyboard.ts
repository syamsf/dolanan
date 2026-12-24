import type { ShotType } from '../shared/protocol.ts';
import type { PlayerInput } from './game.ts';

const POWER = 0.7;
/** Left and right, for stepping aside and for turning. */
const AIM_KEYS = { move: ['ArrowLeft', 'ArrowRight'], turn: ['KeyA', 'KeyD'] } as const;
/** Throws that curve, + to the left. */
const CURVE_KEYS: Record<string, number> = { KeyZ: 0.5, KeyX: -0.5 };
const CURVE_POWER = 0.5;

/** Keyboard slot for each swing key: Space plays for keyboard player 0, Enter for keyboard player 2. */
const SWING_KEYS: Record<string, number> = { Space: 0, Enter: 2, NumpadEnter: 2 };

/**
 * Dev keyboard controls. A swing key swings (or tosses and serves) with the shot from a held
 * modifier: ArrowUp = lob, ArrowDown = slice, Shift = topspin, none = flat. Holding D makes it a
 * drop shot. In a sport of aiming and throwing the left and right arrows step aside, A and D turn, and Z and X
 * throw a curve; these go to both keyboard players, as the match knows whose turn it is. With a `bow` the arrows aim
 * and a held swing key pulls that player's string. "K" calls onAddPlayer.
 * Keys pressed on a focused button are left to the button. Returns an unbind function.
 */
export function bindKeyboard(
  onInput: (slot: number, i: PlayerInput) => void,
  onAddPlayer: () => void = () => {},
  bow: () => boolean = () => false,
): () => void {
  const held = new Set<string>();

  const shot = (shift: boolean): ShotType =>
    held.has('ArrowUp') ? 'lob' : held.has('ArrowDown') ? 'slice' : shift ? 'topspin' : 'flat';

  let aim = '0 0';
  const sendAim = (): void => {
    const way = ([left, right]: readonly [string, string]): -1 | 0 | 1 => ((held.has(right) ? 1 : 0) - (held.has(left) ? 1 : 0)) as -1 | 0 | 1;
    const [move, turn] = [way(AIM_KEYS.move), way(AIM_KEYS.turn)];
    if (`${move} ${turn}` === aim) return;
    aim = `${move} ${turn}`;
    toBoth({ kind: 'aim', move, turn });
  };
  const bows = new Map<number, string>();
  const sendBow = (): void => {
    if (!bow()) return;
    const way = (less: string, more: string): -1 | 0 | 1 => ((held.has(more) ? 1 : 0) - (held.has(less) ? 1 : 0)) as -1 | 0 | 1;
    const [x, y] = [way('ArrowLeft', 'ArrowRight'), way('ArrowDown', 'ArrowUp')];
    for (const slot of new Set(Object.values(SWING_KEYS))) {
      const pull = Object.entries(SWING_KEYS).some(([code, s]) => s === slot && held.has(code));
      const now = `${x} ${y} ${pull}`;
      if (now === (bows.get(slot) ?? '0 0 false')) continue;
      bows.set(slot, now);
      onInput(slot, { kind: 'keys', x, y, pull });
    }
  };
  const toBoth = (i: PlayerInput): void => { for (const slot of new Set(Object.values(SWING_KEYS))) onInput(slot, i); };

  const down = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLButtonElement) return;
    held.add(e.code);
    sendAim();
    sendBow();
    const curve = CURVE_KEYS[e.code];
    if (curve !== undefined && !e.repeat) toBoth({ kind: 'throw', power: CURVE_POWER, curve });
    const slot = SWING_KEYS[e.code];
    if (slot !== undefined) {
      e.preventDefault();
      if (!e.repeat) onInput(slot, { kind: 'swing', ageSec: 0, power: POWER, side: 'auto', shot: shot(e.shiftKey), ...(held.has('KeyD') ? { drop: true } : {}) });
    } else if (e.code.startsWith('Arrow')) {
      e.preventDefault();
    } else if (e.code === 'KeyK' && !e.repeat) {
      onAddPlayer();
    }
  };
  const up = (e: KeyboardEvent): void => {
    held.delete(e.code);
    sendAim();
    sendBow();
  };
  const blur = (): void => {
    // Nobody let go on purpose: the string is let down, not shot.
    for (const [slot, said] of bows) if (said.endsWith('true')) onInput(slot, { kind: 'draw', pull: null, yaw: 0, pitch: 0 });
    held.clear();
    sendAim();
    sendBow();
  };

  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', blur);
  return () => {
    window.removeEventListener('keydown', down);
    window.removeEventListener('keyup', up);
    window.removeEventListener('blur', blur);
  };
}
