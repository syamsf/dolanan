import type { GameBoard } from '../../core/game.ts';
import { KEYBOARD_NAME } from '../../core/keyboard.ts';
import { loadLang, number, saveLang, tell, type Lang, type Say } from '../../core/lang.ts';
import { el } from '../../core/ui.ts';
import type { ShellView } from './match.ts';
import { countAt } from './score.ts';
import { FLIES } from './sound.ts';
import { WORDS, type Key } from './words.ts';

/** What the player is busy with: `k`: how far it is, 0..1, where that says something. */
interface Doing { what: Key | null; does: Key | null; how: Key | null; k: number | null }

/** `keys`: whoever plays does so at the keyboard; a phone shows its own choices. */
function doingOf(v: ShellView, keys: boolean): Doing | null {
  const me = v.seats[0]!;
  const { move, focus } = v;
  if (move) {
    if (move.by !== me.slot) return null;
    const what: Key = keys && move.job === 'pump' ? 'pumpNow' : `do_${move.part}${move.touch && !keys ? '_touch' : ''}`;
    return { what, does: null, how: keys ? 'do_saw_keys' : null, k: move.k };
  }
  if (v.phase.name !== 'turn' || v.up !== me.slot) return null;
  const [is, no] = focus?.split(':') ?? [];
  if (is === 'at') return { what: Number(no) === me.slot ? 'atMe' : 'atHim', does: Number(no) === me.slot ? 'goOn' : null, how: keys ? 'key_shoot' : null, k: v.trigger };
  const item = me.items.find((x) => is === 'item' && x.id === Number(no));
  if (item) return { what: item.kind, does: `${item.kind}_`, how: keys ? 'key_use' : null, k: null };
  return keys ? { what: null, does: 'keys', how: null, k: null } : null;
}

/** Good, bad or neither for the player, whose slot is `me`. */
function moodOf(v: ShellView, me: number): 'good' | 'bad' | '' {
  const key = v.call?.key;
  if (key === 'live') return v.aim?.at === me ? 'bad' : 'good';
  if (key === 'blank') return (v.aim?.by === me) === (v.aim?.at === me) ? 'good' : '';
  return key === 'winRound' || key === 'winMatch' ? 'good' : key === 'loseRound' || key === 'loseMatch' ? 'bad' : '';
}

/**
 * Points at the left; at the right the lamps of both and what was loaded; in the middle what was fired, and how it counts; below what happens. What
 * the player has chosen stands at the right: the things on the table are in the middle, and have to be seen. All of it in the language of this screen.
 */
export function createShellBoard({ lang = loadLang(), keep = saveLang }: { lang?: Lang; keep?: (l: Lang) => void } = {}): GameBoard {
  const part = (name: string, kids: Node[] = [], tag: 'div' | 'b' | 'span' = 'div'): HTMLElement => el(tag, `shell-${name}`, '', kids);
  const [potName, potSum] = [part('pot-name', [], 'span'), part('pot-sum', [], 'b')];
  const pot = part('pot', [potName, potSum]);
  const whose = [0, 1].map(() => ({ name: part('name', [], 'span'), lamps: part('lamps', [], 'span') }));
  const [shapes, told] = [part('shapes', [], 'span'), part('told', [], 'span')];
  const side = part('side', [...whose.map(({ name, lamps }) => part('who', [name, lamps])), part('load', [shapes, told])]);
  const call = part('call');
  const [chipName, chipAdds] = [part('chip-name', [], 'span'), part('chip-adds', [], 'b')];
  const chip = part('chip', [chipName, chipAdds]);
  const [pts, mul] = [part('pts', [], 'b'), part('mul', [], 'b')];
  const sum = part('sum', [pts, el('span', 'shell-times', '\u00d7'), mul]);
  const total = part('total');
  const count = part('count', [chip, sum, total]);
  const [what, does, how, bar] = [part('what'), part('does'), part('how'), part('bar')];
  const focus = part('focus', [what, does, how, bar]);
  const note = part('note');
  const esc = part('esc', [], 'span');
  const button = el('button', 'shell-lang', '', [el('span', '', 'ID'), el('span', '', 'EN')]);
  button.tabIndex = -1;
  const root = part('board', [pot, side, call, count, focus, note, part('corner', [esc, button])]);

  const said = new Map<HTMLElement, string>();
  const write = (n: HTMLElement, s: string | null): void => {
    n.hidden = s === null;
    if (s === null || said.get(n) === s) return;
    said.set(n, s);
    n.textContent = s;
  };
  /** A number that changes jumps: there are two of the same movement, so that it begins again each time. */
  const jumps = new Map<HTMLElement, { at: string; no: number }>();
  const jump = (n: HTMLElement, at: string): void => {
    const last = jumps.get(n);
    if (last?.at === at) return;
    const no = (last?.no ?? -1) + 1;
    jumps.set(n, { at, no });
    for (const k of [0, 1]) n.classList.toggle(`jump-${k}`, no > 0 && no % 2 === k);
  };
  let icons = '';
  let last: { v: ShellView; names: ReadonlyMap<number, string> } | null = null;

  function draw(): void {
    if (!last) return;
    const { v, names } = last;
    const t = (say: Say | Key | null): string | null => (say === null ? null : tell(WORDS, typeof say === 'string' ? { key: say } : say, lang));
    const me = v.seats[0]!.slot;

    write(potName, t('pot'));
    write(potSum, number(v.points, lang));
    jump(potSum, String(v.points));
    const next = JSON.stringify([v.seats.map((s) => [s.lamps, s.max]), v.told]);
    if (next !== icons) {
      icons = next;
      whose.forEach(({ lamps }, i) => lamps.replaceChildren(...Array.from({ length: v.seats[i]!.max }, (_, n) => el('i', n < v.seats[i]!.lamps ? 'lit' : ''))));
      shapes.replaceChildren(...(['live', 'blank'] as const).flatMap((kind) => Array.from({ length: v.told[kind] }, () => el('i', kind))));
    }
    whose.forEach(({ name }, i) => write(name, t(i ? 'dalang' : 'you')));
    const lie = v.told.live + v.told.blank > 0 && v.phase.name !== 'round' && v.phase.name !== 'deal';
    shapes.hidden = !lie;
    write(told, lie ? t({ key: 'loaded', parts: { l: v.told.live, b: v.told.blank } }) : null);

    write(call, v.count ? null : t(v.call));
    const mood = moodOf(v, me);
    for (const m of ['good', 'bad']) call.classList.toggle(m, m === mood);
    call.classList.toggle('small', v.call?.key !== 'live' && v.call?.key !== 'blank');

    const c = v.count;
    count.hidden = c === null;
    if (c) {
      const now = countAt(c, v.phase.t);
      const step = c.steps[now.done - 1];
      const open = now.total === null;
      chip.hidden = sum.hidden = !open;
      write(chipName, t(step?.charm ?? 'shotBase'));
      write(chipAdds, step ? `+${number(step.add ?? step.mul ?? 0, lang)}` : null);
      write(pts, number(now.points, lang));
      write(mul, number(now.mul, lang));
      write(total, open ? null : number(c.total, lang));
      jump(chip, String(now.done));
      jump(pts, String(now.points));
      jump(mul, String(now.mul));
      total.style.setProperty('--s', (1 + Math.min(1, Math.max(0, Math.log10(c.total / 40) / 1.8))).toFixed(2));
      count.classList.toggle('flies', !open && v.phase.t >= v.phase.sec - FLIES);
    } else for (const n of [chip, pts, mul]) jumps.delete(n); // the next one begins still

    const d = doingOf(v, names.get(me)?.startsWith(KEYBOARD_NAME) === true);
    focus.hidden = d === null;
    if (d) {
      write(what, t(d.what));
      write(does, t(d.does));
      write(how, t(d.how));
      bar.hidden = d.k === null;
      if (d.k !== null) bar.style.setProperty('--k', d.k.toFixed(2));
    }
    write(note, t(v.say));
    write(esc, t('esc'));
    button.setAttribute('aria-label', t('toLang')!);
    [...button.children].forEach((n, i) => n.classList.toggle('on', (i === 0) === (lang === 'id')));
  }

  button.addEventListener('click', () => {
    lang = lang === 'en' ? 'id' : 'en';
    keep(lang);
    button.blur(); // else the next Space would press it again
    draw();
  });

  return {
    root,
    update(scene, names) {
      last = { v: scene as ShellView, names };
      draw();
    },
  };
}
