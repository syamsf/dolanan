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
import type { OwnDoes } from './visit.ts';
import { countsAs, type Told } from './rules.ts';
import { countAt } from './score.ts';
import { FLIES } from './sound.ts';
import { WORDS, type Key } from './words.ts';

/** From so many seconds on it gets late. */
const LATE = 5;
/** Numbers with more digits than this are drawn smaller, together. */
const ROOM = 9;
const MENU: Record<OwnDoes, Key> = { left: 'toLeft', right: 'toRight', sell: 'sell' };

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
  if (v.asking) { // live or blank, or which of their own goes
    const one = me.items.find((x) => is === 'gives' && x.id === Number(no));
    return { what: one ? one.kind : v.asking.what === 'kind' ? 'which' : 'burnWhich', does: one ? 'burnWhich' : keys && !v.focus ? 'keys' : null, how: keys && v.focus ? 'key_this' : null, k: null };
  }
  if (is === 'at') return { what: Number(no) === me.slot ? 'atMe' : 'atHim', does: Number(no) === me.slot ? 'goOn' : null, how: keys ? 'key_shoot' : null, k: v.trigger };
  const item = me.items.find((x) => is === 'item' && x.id === Number(no));
  if (item) return { what: item.kind, does: v.no ?? `${item.kind}_`, how: keys && !v.no ? 'key_use' : null, k: null };
  return keys ? { what: null, does: 'keys', how: null, k: null } : null;
}

/** What is looked at at the stall, what it does, and what can be done about it. */
function shopping({ stall, focus, charms, points }: ShellView, keys: boolean, t: (s: Say | Key) => string | null): Record<'what' | 'does' | 'how', string | null> {
  const [is, no] = focus?.split(':') ?? [];
  const space = (w: Say | Key): string => (keys ? t({ key: 'space', parts: { w: t(w)! } })! : t(w)!);
  if (is === 'fresh') return { what: t('fresh'), does: null, how: points < stall!.fresh ? t({ key: 'no_points', parts: { n: stall!.fresh - points } }) : space({ key: 'buy', parts: { p: stall!.fresh } }) };
  if (is === 'leave') return { what: t('leave'), does: null, how: keys ? t({ key: 'space', parts: { w: t('leave')! } }) : null };
  const own = is === 'own' ? charms[Number(no)] : undefined;
  if (own) return { what: t(own.id), does: t(`${own.id}_`), how: null };
  const good = stall!.goods.find((g) => is === 'good' && g.id === Number(no));
  if (!good) return { what: null, does: t('stallHint'), how: keys ? t('keys') : null };
  const { ware, price } = good;
  const [name, text]: [Key, Key] = ware.kind === 'lamp' ? ['lampGood', 'lampGood_'] : [ware.what, `${ware.what}_`];
  const why = good.no === 'no_points' ? t({ key: 'no_points', parts: { n: price - points } }) : good.no ? t(good.no) : null;
  return { what: t(name), does: ware.kind === 'item' ? `${t(text)} ${t('itemNext')}` : t(text), how: good.sold ? t('sold') : why ?? space(price === 0 ? 'takeIt' : { key: 'buy', parts: { p: price } }) };
}

/** Good, bad or neither for the player, whose slot is `me`. */
function moodOf(v: ShellView, me: number): 'good' | 'bad' | '' {
  const key = v.call?.key;
  if (key === 'live') return v.aim?.at === me ? 'bad' : 'good';
  if (key === 'blank') return (v.aim?.by === me) === (v.aim?.at === me) ? 'good' : '';
  return key === 'winRound' || key === 'winMatch' || key === 'winNight' ? 'good' : key === 'loseRound' || key === 'loseMatch' ? 'bad' : '';
}

/**
 * Points at the left; at the right the lamps of both and what was loaded; in the middle what was fired, and how it counts; below what happens. What
 * the player has chosen stands at the right: the things on the table are in the middle, and have to be seen. All of it in the language of this screen.
 */
export function createShellBoard({ lang: chosen = loadLang, keep = saveLang, seen }: { lang?: () => Lang; keep?: (l: Lang) => void; seen?: Kept } = {}): GameBoard {
  const part = (name: string, kids: Node[] = [], tag: 'div' | 'b' | 'span' = 'div'): HTMLElement => el(tag, `shell-${name}`, '', kids);
  const [round, potName, potSum] = [part('round'), part('pot-name', [], 'span'), part('pot-sum', [], 'b')];
  const pot = part('pot', [potName, potSum]);
  const odds = part('odds');
  const [maskName, maskRule] = [part('mask-name', [], 'b'), part('mask-rule', [], 'span')];
  const [mask, clock] = [part('mask', [maskName, maskRule]), part('clock')];
  const [own, options, menu] = [part('own'), part('options'), part('menu')];
  const whose = [0, 1].map(() => ({ name: part('name', [], 'span'), lamps: part('lamps', [], 'span'), dark: part('dark', [], 'span') }));
  const [shapes, told] = [part('shapes', [], 'span'), part('told', [], 'span')];
  const [rest, known] = [part('rest'), part('known')];
  const written = part('written');
  const load = part('load', [part('row', [shapes, told]), rest, known, written]);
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
  const focus = part('focus', [secs, what, does, how, menu, bar]);
  const firsts = part('first');
  const note = part('note');
  const waits = part('waits');
  const esc = part('esc', [], 'span');
  const other = langButton('shell-lang', () => {
    keep(lang === 'en' ? 'id' : 'en');
    draw();
  });
  const corner = part('corner', [esc, other.root]);
  const root = part('board', [part('match', [round, pot, odds]), mask, waits, clock, side, firsts, part('below', [clip, note]), call, count, focus, options, own, corner]);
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
  /** Texts beside each other, the chosen one marked. Without any it is not there. */
  const rowsOf = new Map<HTMLElement, string>();
  const chips = (n: HTMLElement, all: readonly { text: string; more?: string; on?: boolean }[]): void => {
    n.hidden = all.length === 0;
    const now = JSON.stringify(all);
    if (rowsOf.get(n) === now) return;
    rowsOf.set(n, now);
    n.replaceChildren(...all.map(({ text, more, on }) => el('span', on ? 'on' : '', text, more === undefined ? [] : [el('b', '', more)])));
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

    write(round, t(v.night === null ? { key: 'roundCall', parts: { r: v.round } } : { key: 'nightCall', parts: { n: v.night, r: v.round } }));
    write(potName, t('pot'));
    write(potSum, number(v.points, lang));
    jump(potSum, String(v.points));
    const { stall } = v;
    chips(odds, v.odds ? ([['atHim', v.odds.other], ['atMe', v.odds.self]] as const).map(([k, x]) => ({ text: `${t(k)!} ${x === null ? '\u2013' : `\u00d7${number(x, lang)}`}` })) : []);
    const holds = v.mask?.on === true;
    mask.hidden = !v.mask || !(holds || stall || (v.phase.name === 'round' && v.round === 1));
    if (v.mask) {
      write(maskName, t(holds ? v.mask.id : { key: 'soon', parts: { m: v.mask.id } }));
      write(maskRule, t(`${v.mask.id}_`));
    }
    const late = v.clock === null ? null : Math.ceil(v.clock);
    write(clock, late === null ? null : String(late));
    clock.classList.toggle('late', late !== null && late <= LATE);
    root.classList.toggle('shell-stall', stall !== null);
    side.hidden = stall !== null || v.ask !== null;
    // Chili in the eyes: they are told nothing about the shells.
    const { blind } = v.seats[0]!;
    root.classList.toggle('shell-burnt', blind);
    const next = JSON.stringify([v.seats.map((s) => [s.lamps, s.max]), v.told, v.more]);
    if (next !== icons) {
      icons = next;
      whose.forEach(({ lamps }, i) => lamps.replaceChildren(...Array.from({ length: v.seats[i]!.max }, (_, n) => el('i', n < v.seats[i]!.lamps ? 'lit' : ''))));
      shapes.replaceChildren(...(isFog(v.told) ? Array<'hidden'>(v.told.all).fill('hidden') : (['live', 'blank'] as const).flatMap((kind) => Array<string>((v.told as Told)[kind]).fill(kind))).map((kind) => el('i', kind)), ...v.more.map((kind) => el('i', `${kind} more`)));
    }
    whose.forEach(({ name, dark }, i) => {
      write(name, t(i ? 'dalang' : 'you'));
      write(dark, v.seats[i]!.dark ? t('inDark') : null);
    });
    const lie = loaded(v.told) > 0 && !['round', 'mask', 'deal', 'steal'].includes(v.phase.name);
    shapes.hidden = !lie || blind;
    write(told, lie ? blind ? t('chiliHud') : t(isFog(v.told) ? { key: 'fogRow', parts: { n: v.told.all } } : { key: 'loaded', parts: { l: v.told.live, b: v.told.blank } }) : null);
    write(rest, lie && v.rest && !blind ? t({ key: 'left', parts: { l: v.rest.live, b: v.rest.blank } }) : null);
    // No further than the last one they have seen: how many are left is for them to count.
    known.hidden = v.known.length === 0 || blind;
    write(written, v.chalk ? `${t('chalk')!}: ${t(`c_${v.chalk.kind}`)!}` : null);
    load.hidden = !lie && known.hidden && written.hidden;
    const row = JSON.stringify([v.known, lang]);
    if (row !== rows) {
      rows = row;
      const at = new Map(v.known.map((x) => [x.place, x.kind]));
      known.replaceChildren(...Array.from({ length: Math.max(0, ...at.keys()) }, (_, i) => {
        const kind = at.get(i + 1);
        return el('i', kind ?? '', kind ? t(`${countsAs(kind)}Letter`)! : String(i + 1));
      }));
    }

    const keys = names.get(me)?.startsWith(KEYBOARD_NAME) === true;
    first.update(v, !keys);
    const fresh = JSON.stringify([first.lines, lang]);
    if (fresh !== news) {
      news = fresh;
      firsts.replaceChildren(...first.lines.map((k) => el('div', '', '', [el('b', '', t(k)!), el('span', '', t(`${k}_`)!)])));
    }
    write(waits, [v.mine?.trap ? t({ key: 'underCloth', parts: { i: v.mine.trap } }) : null, v.human && v.seats[0]!.doll ? t('dollThere') : null].filter((x) => x !== null).join('\n') || null);
    firsts.hidden = first.lines.length === 0 || v.call !== null;
    waits.hidden ||= stall !== null || !firsts.hidden; // they stand in the same place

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
      const shot = v.counts !== 'round'; // after a round there is nothing to multiply
      const adds = step?.add ?? step?.mul ?? 0;
      times.hidden = !shot && now.mul === 1;
      write(chipName, t(step?.charm ?? (shot ? 'shotBase' : 'pot')));
      write(chipAdds, step ? step.times ? `\u00d7${number(step.times, lang)}` : `${adds < 0 ? '\u2212' : '+'}${number(Math.abs(adds), lang)}` : null);
      write(pts, number(now.points, lang));
      write(mul, number(now.mul, lang));
      write(total, open ? null : number(c.total, lang));
      jump(chip, String(now.done));
      jump(pts, String(now.points));
      jump(mul, String(now.mul));
      total.style.setProperty('--s', (1 + Math.min(1, Math.max(0, Math.log10(c.total / 40) / 1.8))).toFixed(2));
      const digits = Math.max(number(now.points, lang).length + (times.hidden ? 0 : number(now.mul, lang).length), number(c.total, lang).length);
      count.style.setProperty('--fit', Math.min(1, ROOM / digits).toFixed(2));
      count.classList.toggle('flies', !open && v.phase.t >= v.phase.sec - FLIES);
    } else for (const n of [chip, pts, mul]) jumps.delete(n); // the next one begins still

    const d = doingOf(v, keys);
    focus.hidden = d === null && !stall;
    if (stall) {
      const s = shopping(v, keys, t);
      write(secs, null);
      write(what, s.what);
      write(does, s.does);
      write(how, s.how);
      bar.hidden = true;
    }
    const mine = stall && v.focus?.startsWith('own:') ? Number(v.focus.slice(4)) : null;
    chips(menu, stall?.menu && mine !== null ? (Object.keys(MENU) as OwnDoes[]).map((k) => ({ text: t({ key: MENU[k], parts: { p: stall.sells[mine] ?? 0 } })!, on: k === stall.menu }))
      : v.asking?.by === me && v.asking.what === 'kind' ? (['live', 'blank'] as const).map((k) => ({ text: t(`c_${k}`)!, on: v.focus === k })) : []);
    if (!keys) menu.hidden = true; // the phone has its own buttons
    chips(own, !stall ? [] : [
      ...v.charms.map(({ id }, i) => ({ text: t(id)!, on: i === mine })),
      ...(keys ? [{ text: t('fresh')!, more: number(stall.fresh, lang), on: v.focus === 'fresh' }, { text: t('leave')!, on: v.focus === 'leave' }] : []),
    ]);
    chips(options, v.ask ? [{ text: t({ key: 'goHome', parts: { n: v.ask.points } })!, on: v.focus === 'home' }, { text: t('goOnNight')!, on: v.focus === 'on' }] : []);
    if (d) {
      write(secs, d.left === undefined ? null : String(d.left));
      write(what, t(d.what));
      write(does, t(d.does));
      write(how, t(d.how));
      bar.hidden = d.k === null;
      if (d.k !== null) bar.style.setProperty('--k', d.k.toFixed(2));
    }
    const shows = first.clip;
    clip.hidden = shows === null;
    if (shows) {
      clip.setAttribute('data-clip', shows);
      const { ms, best } = CLIPS[shows];
      drawClip(clip, shows, reducedMotion() ? best : ((v.t * 1000) / ms) % 1);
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
