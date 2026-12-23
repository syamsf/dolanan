import type { ShotType } from '../shared/protocol.ts';
import type { PlayerInput } from './game.ts';

const POWER = 0.7;

/** Keyboard slot for each swing key: Space plays for keyboard player 0, Enter for keyboard player 2. */
const SWING_KEYS: Record<string, number> = { Space: 0, Enter: 2, NumpadEnter: 2 };

/**
 * Dev keyboard controls. A swing key swings (or tosses and serves) with the shot from a held
 * modifier: ArrowUp = lob, ArrowDown = slice, Shift = topspin, none = flat. Holding D makes it a
 * drop shot. "K" calls onAddPlayer.
 * Keys pressed on a focused button are left to the button. Returns an unbind function.
 */
export function bindKeyboard(
  onInput: (slot: number, i: PlayerInput) => void,
  onAddPlayer: () => void = () => {},
): () => void {
  const held = new Set<string>();

  const shot = (shift: boolean): ShotType =>
    held.has('ArrowUp') ? 'lob' : held.has('ArrowDown') ? 'slice' : shift ? 'topspin' : 'flat';

  const down = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLButtonElement) return;
    held.add(e.code);
    const slot = SWING_KEYS[e.code];
    if (slot !== undefined) {
      e.preventDefault();
      if (!e.repeat) onInput(slot, { kind: 'swing', ageSec: 0, power: POWER, side: 'auto', shot: shot(e.shiftKey), ...(held.has('KeyD') ? { drop: true } : {}) });
    } else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
      e.preventDefault();
    } else if (e.code === 'KeyK' && !e.repeat) {
      onAddPlayer();
    }
  };
  const up = (e: KeyboardEvent): void => {
    held.delete(e.code);
  };
  const blur = (): void => held.clear();

  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', blur);
  return () => {
    window.removeEventListener('keydown', down);
    window.removeEventListener('keyup', up);
    window.removeEventListener('blur', blur);
  };
}
