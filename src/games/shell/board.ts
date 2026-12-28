import { isFog, loaded } from './mind.ts';
import type { GameBoard } from '../../core/game.ts';
import { CLIPS } from '../../core/guide/clips.ts';
import { drawClip } from '../../core/guide/view.ts';
import { KEYBOARD_NAME } from '../../core/keyboard.ts';
import { loadLang, number, saveLang, tell, type Lang, type Say } from '../../core/lang.ts';
import { reducedMotion } from '../../core/motion.ts';
import { el, langButton } from '../../core/ui.ts';
import { FirstTimes, type Kept } from './first.ts';
import type { ShellView } from './match.ts';
import type { Told } from './rules.ts';
import { countAt } from './score.ts';
import { FLIES } from './sound.ts';
import { WORDS, type Key } from './words.ts';

/** What the player is busy with: `k`: how far it is, 0..1, where that says something. */
interface Doing { what: Key | null; does: Key | null; how: Key | null; k: number | null; /** So long is left to choose, s. */ left?: number }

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
  if (v.taking) {
    const his = v.seats.flatMap((s) => s.items).find((x) => is === 'take' && x.id === Number(no));
    const left = Math.ceil(v.taking.left);
    return his ? { what: his.kind, does: `${his.kind}_`, how: keys ? 'key_use' : null, k: null, left } : { what: 'choose', does: keys ? 'keys' : null, how: null, k: null, left };
  }
  if (is === 'at') return { what: Number(no) === me.slot ? 'atMe' : 'atHim', does: Number(no) === me.slot ? 'goOn' : null, how: keys ? 'key_shoot' : null, k: v.trigger };
  const item = me.items.find((x) => is === 'item' && x.id === Number(no));
  if (item) return { what: item.kind, does: v.no ?? `${item.kind}_`, how: keys && !v.no ? 'key_use' : null, k: null };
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
export function createShellBoard({ lang: chosen = loadLang, keep = saveLang, seen }: { lang?: () => Lang; keep?: (l: Lang) => void; seen?: Kept } = {}): GameBoard {
  const part = (name: string, kids: Node[] = [], tag: 'div' | 'b' | 'span' = 'div'): HTMLElement => el(tag, `shell-${name}`, '', kids);
  const [round, potName, potSum] = [part('round'), part('pot-name', [], 'span'), part('pot-sum', [], 'b')];
  const pot = part('pot', [potName, potSum]);
  const whose = [0, 1].map(() => ({ name: part('name', [], 'span'), lamps: part('lamps', [], 'span'), dark: part('dark', [], 'span') }));
  const [shapes, told] = [part('shapes', [], 'span'), part('told', [], 'span')];
  const [rest, known] = [part('rest'), part('known')];
  const load = part('load', [part('row', [shapes, told]), rest, known]);
  const side = part('side', [...whose.map(({ name, lamps, dark }) => part('who', [name, dark, lamps])), load]);
  const call = part('call');
  const [chipName, chipAdds] = [part('chip-name', [], 'span'), part('chip-adds', [], 'b')];
  const chip = part('chip', [chipName, chipAdds]);
  const [pts, mul] = [part('pts', [], 'b'), part('mul', [], 'b')];
  const times = part('times', [el('span', '', '\u00d7'), mul], 'span');
  const sum = part('sum', [pts, times]);
  const total = part('total');
  const count = part('count', [chip, sum, total]);
  const [secs, clip, what, does, how, bar] = [part('secs'), el('canvas', 'shell-clip'), part('what'), part('does'), part('how'), part('bar')];
  clip.setAttribute('aria-hidden', 'true');
  const focus = part('focus', [secs, what, does, how, bar]);
  const firsts = part('first');
  const note = part('note');
  const esc = part('esc', [], 'span');
  const other = langButton('shell-lang', () => {
    keep(lang === 'en' ? 'id' : 'en');
    draw();
  });
  const corner = part('corner', [esc, other.root]);
  const root = part('board', [part('match', [round, pot]), side, firsts, part('below', [clip, note]), call, count, focus, corner]);
  let lang = chosen();
  const first = new FirstTimes(seen);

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
  let rows = '';
  let news = '';
  let last: { v: ShellView; names: ReadonlyMap<number, string> } | null = null;

  function draw(): void {
    if (!last) return;
    lang = chosen();
    const { v, names } = last;
    const t = (say: Say | Key | null): string | null => (say === null ? null : tell(WORDS, typeof say === 'string' ? { key: say } : say, lang));
    const me = v.seats[0]!.slot;

    write(round, t({ key: 'roundCall', parts: { r: v.round } }));
    write(potName, t('pot'));
    write(potSum, number(v.points, lang));
    jump(potSum, String(v.points));
    const next = JSON.stringify([v.seats.map((s) => [s.lamps, s.max]), v.told]);
    if (next !== icons) {
      icons = next;
      whose.forEach(({ lamps }, i) => lamps.replaceChildren(...Array.from({ length: v.seats[i]!.max }, (_, n) => el('i', n < v.seats[i]!.lamps ? 'lit' : ''))));
      shapes.replaceChildren(...(isFog(v.told) ? Array<'hidden'>(v.told.all).fill('hidden') : (['live', 'blank'] as const).flatMap((kind) => Array<string>((v.told as Told)[kind]).fill(kind))).map((kind) => el('i', kind)));
    }
    whose.forEach(({ name, dark }, i) => {
      write(name, t(i ? 'dalang' : 'you'));
      write(dark, v.seats[i]!.dark ? t('inDark') : null);
    });
    const lie = loaded(v.told) > 0 && !['round', 'mask', 'deal', 'steal'].includes(v.phase.name);
    shapes.hidden = !lie;
    write(told, lie ? t(isFog(v.told) ? { key: 'fogRow', parts: { n: v.told.all } } : { key: 'loaded', parts: { l: v.told.live, b: v.told.blank } }) : null);
    write(rest, lie && v.rest ? t({ key: 'left', parts: { l: v.rest.live, b: v.rest.blank } }) : null);
    // No further than the last one they have seen: how many are left is for them to count.
    known.hidden = v.known.length === 0;
    load.hidden = !lie && known.hidden;
    const row = JSON.stringify([v.known, lang]);
    if (row !== rows) {
      rows = row;
      const at = new Map(v.known.map((x) => [x.place, x.kind]));
      known.replaceChildren(...Array.from({ length: Math.max(0, ...at.keys()) }, (_, i) => {
        const kind = at.get(i + 1);
        return el('i', kind ?? '', kind ? t(`${kind}Letter`)! : String(i + 1));
      }));
    }

    const keys = names.get(me)?.startsWith(KEYBOARD_NAME) === true;
    first.update(v, !keys);
    const fresh = JSON.stringify([first.lines, lang]);
    if (fresh !== news) {
      news = fresh;
      firsts.replaceChildren(...first.lines.map((k) => el('div', '', '', [el('b', '', t(k)!), el('span', '', t(`${k}_`)!)])));
    }
    firsts.hidden = first.lines.length === 0 || v.call !== null;

    write(call, v.count || v.phase.name === 'over' ? null : t(v.call));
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
      const shot = v.aim !== null; // else it is what is left after a round: there is nothing to multiply
      const adds = step?.add ?? step?.mul ?? 0;
      times.hidden = !shot;
      write(chipName, t(step?.charm ?? (shot ? 'shotBase' : 'pot')));
      write(chipAdds, step ? `${adds < 0 ? '\u2212' : '+'}${number(Math.abs(adds), lang)}` : null);
      write(pts, number(now.points, lang));
      write(mul, number(now.mul, lang));
      write(total, open ? null : number(c.total, lang));
      jump(chip, String(now.done));
      jump(pts, String(now.points));
      jump(mul, String(now.mul));
      total.style.setProperty('--s', (1 + Math.min(1, Math.max(0, Math.log10(c.total / 40) / 1.8))).toFixed(2));
      count.classList.toggle('flies', !open && v.phase.t >= v.phase.sec - FLIES);
    } else for (const n of [chip, pts, mul]) jumps.delete(n); // the next one begins still

    const d = doingOf(v, keys);
    focus.hidden = d === null;
    if (d) {
      write(secs, d.left === undefined ? null : String(d.left));
      write(what, t(d.what));
      write(does, t(d.does));
      write(how, t(d.how));
      bar.hidden = d.k === null;
      if (d.k !== null) bar.style.setProperty('--k', d.k.toFixed(2));
    }
    clip.hidden = first.clip === null;
    if (first.clip) {
      clip.setAttribute('data-clip', first.clip);
      const { ms, best } = CLIPS[first.clip];
      drawClip(clip, first.clip, reducedMotion() ? best : ((v.t * 1000) / ms) % 1);
    }
    write(note, t(v.say));
    corner.hidden = v.phase.name === 'over'; // the end has a button of its own
    write(esc, t('esc'));
    other.show(lang, t('toLang')!);
  }

  return {
    root,
    update(scene, names) {
      last = { v: scene as ShellView, names };
      draw();
    },
  };
}
