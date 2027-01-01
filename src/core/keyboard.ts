import type { ShotType } from '../shared/protocol.ts';
import type { PlayerInput } from './game.ts';

/** What a player at the keyboard is called begins with this, and goes on with their key. */
export const KEYBOARD_NAME = 'Keys: ';

const POWER = 0.7;
/** Left and right, for stepping aside and for turning. */
const AIM_KEYS = { move: ['ArrowLeft', 'ArrowRight'], turn: ['KeyA', 'KeyD'] } as const;
/** Throws that curve, + to the left. */
const CURVE_KEYS: Record<string, number> = { KeyZ: 0.5, KeyX: -0.5 };
const CURVE_POWER = 0.5;
/** How hard the keys swing and stab a sword: about as people do. */
const SWORD_STRENGTH = 0.55;

/** ... and the ones that say that the next hit uses their items, or is their great shot. */
const ITEM_KEYS: Record<string, readonly [slot: number, kind: 'use' | 'power']> = { KeyE: [0, 'use'], KeyP: [2, 'use'], KeyR: [0, 'power'], KeyO: [2, 'power'] };
/** The letters of the keyboard player `slot` for them. */
export function itemKeysOf(slot: number): { use: string; power: string } {
  const letter = (kind: 'use' | 'power'): string => Object.keys(ITEM_KEYS).find((k) => ITEM_KEYS[k]![0] === slot && ITEM_KEYS[k]![1] === kind)?.replace('Key', '') ?? '';
  return { use: letter('use'), power: letter('power') };
}

/** Keyboard slot for each swing key: Space plays for keyboard player 0, Enter for keyboard player 2. */
const SWING_KEYS: Record<string, number> = { Space: 0, Enter: 2, NumpadEnter: 2 };

type TableKey = Extract<PlayerInput, { kind: 'key' }>['key'];
/** At a table, for one player: all of them. */
const TABLE_KEYS: Record<string, TableKey> = {
  ArrowLeft: 'left', ArrowUp: 'left', ArrowRight: 'right', ArrowDown: 'right', Tab: 'tab', Space: 'act', Enter: 'act', NumpadEnter: 'act', Backspace: 'back',
};
const LEFT_KEYS: Record<string, TableKey> = { KeyA: 'left', KeyD: 'right', KeyW: 'tab', KeyS: 'tab', Space: 'act', KeyQ: 'back' };
const RIGHT_KEYS: Record<string, TableKey> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'tab', ArrowDown: 'tab', Enter: 'act', NumpadEnter: 'act', Backspace: 'back' };

/** In a game of quick moves: each key is one, the same way. The left half of the keyboard and the right one, for one player or for two. */
const LEFT_MOVES: Record<string, readonly [x: number, y: number]> = { KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, 1], KeyS: [0, -1] };
const RIGHT_MOVES: Record<string, readonly [x: number, y: number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
const MOVE_STRENGTH = 0.6;
/** In one with `winds`: held no longer than `tap`, ms, a key makes the softest move, and after so much more the hardest. */
const WIND = { tap: 90, full: 420 } as const;
/** ... and in one with `leans`: what is held to lean over (x) or to guard (y). One player has A, S and D for it, and the arrows for the rest. */
const ONE_LEANS: Record<string, readonly [slot: number, x: number, y: number]> = { KeyA: [0, -1, 0], KeyD: [0, 1, 0], KeyS: [0, 0, 1] };
const TWO_LEAN: Record<string, readonly [slot: number, x: number, y: number]> = { KeyQ: [0, -1, 0], KeyE: [0, 1, 0], KeyF: [0, 0, 1], Comma: [2, -1, 0], Period: [2, 1, 0], Slash: [2, 0, 1] };

/**
 * Dev keyboard controls. A swing key swings (or tosses and serves) with the shot from a held
 * modifier: ArrowUp = lob, ArrowDown = slice, Shift = topspin, none = flat. Holding D makes it a
 * drop shot. E and P use the items of the first and the second, R and O their great shot. In a sport of aiming and throwing the left and right arrows step aside, A and D turn, and Z and X
 * throw a curve; these go to both keyboard players, as the match knows whose turn it is. With a `bow` the arrows aim
 * and a held swing key pulls that player's string. With a `sword` the arrows hold it, for both, a swing key swings it
 * along the way it is held, and S stabs for the first. At a `table`, which says who of them plays, there are only TABLE_KEYS, or, for two, LEFT_KEYS for 0 and RIGHT_KEYS for 2. In a game of quick `moves`, which says who plays, each arrow and each of W, A, S and D is one, for the only player or, for two, WASD and Space for 0 and the arrows and Enter for 2; Space and Enter push ahead; with `winds` it is made when the key is let go, the harder the longer it was held. "K" calls onAddPlayer.
 * Keys pressed on a focused button are left to the button, but for K. Returns an unbind function.
 */
export function bindKeyboard(
  onInput: (slot: number, i: PlayerInput) => void,
  onAddPlayer: () => void = () => {},
  bow: () => boolean = () => false,
  sword: () => boolean = () => false,
  table: () => readonly number[] | null = () => null,
  moves: () => { who: readonly number[]; leans?: boolean; winds?: boolean } | null = () => null,
): () => void {
  const held = new Set<string>();
  /** Those of a table, whose they are and what for: they are let go of also when that is over. */
  const heldThere = new Map<string, { slot: number; key: TableKey }>();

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
  const arrows = (): readonly [-1 | 0 | 1, -1 | 0 | 1] => {
    const way = (less: string, more: string): -1 | 0 | 1 => ((held.has(more) ? 1 : 0) - (held.has(less) ? 1 : 0)) as -1 | 0 | 1;
    return [way('ArrowLeft', 'ArrowRight'), way('ArrowDown', 'ArrowUp')];
  };
  let hold = '0 0';
  /** The way the sword is held, of length 1, or 0, 0. */
  const heldWay = (): { x: number; y: number } => {
    const [x, y] = arrows();
    const k = x !== 0 && y !== 0 ? Math.SQRT1_2 : 1;
    return { x: x * k, y: y * k };
  };
  /** `again`: also when nothing changed, as a match that has begun since knows nothing of it. */
  const sendHold = (again = false): void => {
    const now = sword() ? arrows().join(' ') : '0 0';
    if (now === hold && !(again && sword())) return;
    hold = now;
    toBoth({ kind: 'hold', ...(sword() ? heldWay() : { x: 0, y: 0 }) });
  };
  const bows = new Map<number, string>();
  const sendBow = (): void => {
    if (!bow()) return;
    const [x, y] = arrows();
    for (const slot of new Set(Object.values(SWING_KEYS))) {
      const pull = Object.entries(SWING_KEYS).some(([code, s]) => s === slot && held.has(code));
      const now = `${x} ${y} ${pull}`;
      if (now === (bows.get(slot) ?? '0 0 false')) continue;
      bows.set(slot, now);
      onInput(slot, { kind: 'keys', x, y, pull });
    }
  };
  const leaning = new Map<number, string>();
  const sendLeans = (who: readonly number[]): void => {
    const pair = who.length > 1;
    for (const slot of pair ? [0, 2] : who) {
      const all = [...held].flatMap((code) => { const k = (pair ? TWO_LEAN : ONE_LEANS)[code]; return k && (!pair || k[0] === slot) ? [k] : []; });
      const [x, y] = [Math.sign(all.reduce((s, k) => s + k[1], 0)), all.some((k) => k[2] > 0) ? 1 : 0];
      if (`${x} ${y}` === (leaning.get(slot) ?? '0 0')) continue;
      leaning.set(slot, `${x} ${y}`);
      onInput(slot, { kind: 'hold', x, y });
    }
  };
  /** Keys that wind up now: whose, and since when. */
  const wound = new Map<string, { slot: number; at: number }>();
  /** What is held in a game of moves, by player. */
  const pushes = new Map<number, string>();
  const sendMoves = (who: readonly number[], leans = false): void => {
    const pair = who.length > 1;
    const moves = (code: string): boolean => !(leans && !pair && ONE_LEANS[code]); // those only lean
    for (const slot of pair ? [0, 2] : who) {
      const keys = !pair ? { ...LEFT_MOVES, ...RIGHT_MOVES } : slot ? RIGHT_MOVES : LEFT_MOVES;
      const all = [...held].flatMap((code) => (keys[code] && moves(code) ? [keys[code]!] : []));
      const [x, y] = [0, 1].map((n) => Math.sign(all.reduce((s, k) => s + k[n]!, 0)) as -1 | 0 | 1) as [-1 | 0 | 1, -1 | 0 | 1];
      const pull = Object.entries(SWING_KEYS).some(([code, s]) => held.has(code) && (!pair || s === slot));
      const now = `${x} ${y} ${pull}`;
      if (now === (pushes.get(slot) ?? '0 0 false')) continue;
      pushes.set(slot, now);
      onInput(slot, { kind: 'keys', x, y, pull });
    }
  };
  /** No such game is played: the next one knows nothing of what was held in this one. */
  const letGo = (): void => { pushes.clear(); leaning.clear(); wound.clear(); };
  /** A key goes down in such a game. Whether it means anything there. */
  const moved = (e: KeyboardEvent, { who, leans, winds }: { who: readonly number[]; leans?: boolean; winds?: boolean }): boolean => {
    const pair = who.length > 1;
    if (leans && (pair ? TWO_LEAN : ONE_LEANS)[e.code]) {
      e.preventDefault();
      held.add(e.code);
      sendLeans(who);
      return true;
    }
    const [left, right, pushed] = [LEFT_MOVES[e.code], RIGHT_MOVES[e.code], SWING_KEYS[e.code]];
    const slot = !pair ? who[0] ?? 0 : left ? 0 : right ? 2 : pushed;
    const way = left ?? right;
    if (slot === undefined || (!way && pushed === undefined) || e.ctrlKey || e.metaKey || e.altKey) return false;
    e.preventDefault();
    if (e.repeat) return true;
    held.add(e.code);
    sendMoves(who, leans);
    if (winds) wound.set(e.code, { slot, at: performance.now() });
    else onInput(slot, way ? { kind: 'cut', x: way[0], y: way[1], strength: MOVE_STRENGTH } : { kind: 'stab', strength: MOVE_STRENGTH });
    return true;
  };
  /** ... and is let go: the harder the longer it was held. */
  const thrown = (code: string): void => {
    const w = wound.get(code);
    if (!w) return;
    wound.delete(code);
    const way = LEFT_MOVES[code] ?? RIGHT_MOVES[code];
    const strength = Math.min(1, Math.max(0, (performance.now() - w.at - WIND.tap) / WIND.full));
    onInput(w.slot, way ? { kind: 'cut', x: way[0], y: way[1], strength, keyed: true } : { kind: 'stab', strength, keyed: true });
  };
  const toBoth = (i: PlayerInput): void => { for (const slot of new Set(Object.values(SWING_KEYS))) onInput(slot, i); };

  const down = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLButtonElement) {
      if (e.code === 'KeyK' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) onAddPlayer(); // it means nothing to a button
      return;
    }
    const at = table();
    if (at) {
      const pair = at.length > 1;
      const slot = !pair ? at[0] ?? 0 : LEFT_KEYS[e.code] ? 0 : 2;
      const key = (!pair ? TABLE_KEYS : slot ? RIGHT_KEYS : LEFT_KEYS)[e.code];
      if (e.code === 'Tab') e.preventDefault(); // also where it does nothing: it would take the keys out of the page
      if (!key || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      if (e.repeat || heldThere.has(e.code)) return;
      heldThere.set(e.code, { slot, key });
      onInput(slot, { kind: 'key', key, down: true });
      return;
    }
    const quick = moves();
    if (!quick) letGo();
    if (quick) {
      if (!moved(e, quick) && e.code === 'KeyK' && !e.repeat) onAddPlayer();
      return;
    }
    held.add(e.code);
    sendAim();
    sendBow();
    sendHold(e.repeat && e.code.startsWith('Arrow'));
    const curve = CURVE_KEYS[e.code];
    if (curve !== undefined && !e.repeat) toBoth({ kind: 'throw', power: CURVE_POWER, curve });
    const slot = SWING_KEYS[e.code];
    if (slot !== undefined) {
      e.preventDefault();
      if (e.repeat) return;
      if (sword()) {
        const { x, y } = heldWay();
        onInput(slot, { kind: 'cut', ...(x || y ? { x: -x + 0, y: -y + 0 } : { x: 0, y: -1 }), strength: SWORD_STRENGTH }); // + 0: never -0
      } else onInput(slot, { kind: 'swing', ageSec: 0, power: POWER, side: 'auto', shot: shot(e.shiftKey), ...(held.has('KeyD') ? { drop: true } : {}) });
    } else if (e.code.startsWith('Arrow')) {
      e.preventDefault();
    } else if (e.code === 'KeyS' && sword()) {
      if (!e.repeat) onInput(0, { kind: 'stab', strength: SWORD_STRENGTH });
    } else if (ITEM_KEYS[e.code] !== undefined) {
      if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) onInput(ITEM_KEYS[e.code]![0], { kind: ITEM_KEYS[e.code]![1] });
    } else if (e.code === 'KeyK' && !e.repeat) {
      onAddPlayer();
    }
  };
  const up = (e: KeyboardEvent): void => {
    const there = heldThere.get(e.code);
    if (there) {
      heldThere.delete(e.code);
      return onInput(there.slot, { kind: 'key', key: there.key, down: false });
    }
    held.delete(e.code);
    const quick = moves();
    if (quick) thrown(e.code);
    if (quick) { sendLeans(quick.who); return sendMoves(quick.who, quick.leans); }
    letGo();
    sendAim();
    sendBow();
    sendHold();
  };
  const blur = (): void => {
    // Nor was the trigger let go of, or pulled, on purpose.
    const all = [...heldThere.values()];
    for (const { slot, key } of all) if (key === 'act') onInput(slot, { kind: 'key', key: 'back', down: true });
    for (const { slot, key } of all) onInput(slot, { kind: 'key', key, down: false });
    heldThere.clear();
    // Nobody let go on purpose: the string is let down, not shot.
    for (const [slot, said] of [...bows, ...pushes]) if (said.endsWith('true')) onInput(slot, { kind: 'draw', pull: null, yaw: 0, pitch: 0 });
    held.clear();
    wound.clear(); // nobody let go on purpose
    const quick = moves();
    if (quick) { sendLeans(quick.who); return sendMoves(quick.who, quick.leans); }
    letGo();
    sendAim();
    sendBow();
    sendHold();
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
