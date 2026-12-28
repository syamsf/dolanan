import { isFog, loaded } from './mind.ts';
import { FULL_VIEW, type View } from '../../core/follow.ts';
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
import { breaks } from './dares.ts';
import { DAWN } from './run.ts';
import { countsAs, type Special, type Told } from './rules.ts';
import { countAt } from './score.ts';
import { byOne, seenFrom } from './views.ts';
import { FLIES } from './sound.ts';
import { WORDS, type Key } from './words.ts';

/** From so many seconds on it gets late. */
const LATE = 5;
/** Numbers with more digits than this are drawn smaller, together. */
const ROOM = 9;
const MENU: Record<OwnDoes, Key> = { left: 'toLeft', right: 'toRight', sell: 'sell' };

/** What the player is busy with: `k`: how far it is, 0..1, where that says something; `costs`: it would break the dare. */
interface Doing { costs?: boolean; what: Key | null; does: Key | null; how: Key | null; k: number | null; /** So long is left to choose, s. */ left?: number; /** Whom that is about, or whose thing it is. */ of?: number }

/** Of `me`. `keys`: whoever plays does so at the keyboard; a phone shows its own choices. */
function doingOf(v: ShellView, keys: boolean, me: ShellView['seats'][number]): Doing | null {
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
    const of = v.seats.length > 2 ? v.seats.find((s) => s.items.some((x) => x === his))?.slot : undefined;
    return his ? { of, what: his.kind, does: `${his.kind}_`, how: keys ? 'key_use' : null, k: null, left } : { what: 'choose', does: keys ? 'keys' : null, how: null, k: null, left };
  }
  if (v.asking?.what === 'whom') return is === 'at' ? { what: 'atHim', of: Number(no), does: null, how: keys ? 'key_this' : null, k: null } : { what: 'whom', does: keys ? 'keys' : null, how: null, k: null };
  if (v.asking) { // live or blank, or which of their own goes
    const one = me.items.find((x) => is === 'gives' && x.id === Number(no));
    return { what: one ? one.kind : v.asking.what === 'kind' ? 'which' : 'burnWhich', does: one ? 'burnWhich' : keys && !v.focus ? 'keys' : null, how: keys && v.focus ? 'key_this' : null, k: null };
  }
  const dare = v.dare?.taken ? v.dare.which : null;
  if (is === 'at') return { costs: dare !== null && breaks(dare, { do: 'shoot', self: Number(no) === me.slot }), of: Number(no), what: Number(no) === me.slot ? 'atMe' : 'atHim', does: Number(no) === me.slot ? 'goOn' : null, how: keys ? 'key_shoot' : null, k: v.trigger };
  const item = me.items.find((x) => is === 'item' && x.id === Number(no));
  if (item) return { costs: dare !== null && !v.no && breaks(dare, { do: 'use' }), what: item.kind, does: v.no ?? `${item.kind}_`, how: keys && !v.no ? 'key_use' : null, k: null };
  return keys ? { what: null, does: 'keys', how: null, k: null } : null;
}

/** What is looked at at the stall, what it does, and what can be done about it. */
function shopping({ stall, focus, charms, points, market }: ShellView, keys: boolean, t: (s: Say | Key) => string | null): Record<'what' | 'does' | 'how', string | null> {
  const [is, no] = focus?.split(':') ?? [];
  const space = (w: Say | Key): string => (keys ? t({ key: 'space', parts: { w: t(w)! } })! : t(w)!);
  if (is === 'fresh') return { what: t('fresh'), does: null, how: points < stall!.fresh ? t({ key: 'no_points', parts: { n: stall!.fresh - points } }) : space({ key: 'buy', parts: { p: stall!.fresh } }) };
  const leave: Key = market ? 'ready' : 'leave';
  if (is === 'leave') return { what: t(leave), does: null, how: keys ? t({ key: 'space', parts: { w: t(leave)! } }) : null };
  const own = is === 'own' ? charms[Number(no)] : undefined;
  if (own) return { what: t(own.id), does: t(`${own.id}_`), how: stall!.sells[Number(no)] === null ? t('kept') : null };
  const good = stall!.goods.find((g) => is === 'good' && g.id === Number(no));
  if (!good) return { what: null, does: t(market ? 'stallHintAll' : 'stallHint'), how: keys ? t('keys') : null };
  const { ware, price } = good;
  const [name, text]: [Key, Key] = ware.kind === 'lamp' ? ['lampGood', 'lampGood_'] : [ware.what, `${ware.what}_`];
  const why = good.no === 'no_points' ? t({ key: 'no_points', parts: { n: price - points } }) : good.no ? t(good.no) : null;
  return { what: t(name), does: ware.kind === 'item' ? `${t(text)} ${t('itemNext')}` : t(text), how: good.sold ? t('sold') : why ?? space(price === 0 ? 'takeIt' : { key: 'buy', parts: { p: price } }) };
}

/** Good, bad or neither for the player, whose slot is `me`; for two at one screen it is neither. */
function moodOf(v: ShellView, me: number): 'good' | 'bad' | '' {
  const key = v.call?.key;
  if (v.friends && (key === 'f_round' || key === 'f_match')) return v.call!.parts!.name === v.friends.names[0] ? 'good' : 'bad';
  if (v.seats.length > 2 && v.aim && v.aim.by !== me && v.aim.at !== me) return '';
  if (key === 'live' || key === 'gold' || key === 'salt') return v.aim?.at === me ? 'bad' : 'good';
  if (key === 'honey') return v.aim?.at === me ? 'good' : 'bad';
  if (key === 'blank' || key === 'echo') return (v.aim?.by === me) === (v.aim?.at === me) ? 'good' : '';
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
  // Two of them in some nights.
  const rules = [0, 1].map(() => ({ name: part('mask-name', [], 'b'), rule: part('mask-rule', [], 'span') }));
  const [mask, clock, dared] = [part('mask', rules.map(({ name, rule }) => el('div', '', '', [name, rule]))), part('clock'), part('dared')];
  const [own, pouch, options, menu] = [part('own'), part('pouch'), part('options'), part('menu')];
  const whose = [0, 1, 2, 3].map(() => ({ name: part('name', [], 'span'), lamps: part('lamps', [], 'span'), wins: part('wins', [], 'span'), dark: part('dark', [], 'span'), wants: part('wants', [], 'span') }));
  const [shapes, told] = [part('shapes', [], 'span'), part('told', [], 'span')];
  const [rest, known] = [part('rest'), part('known')];
  const [written, echo] = [part('written'), part('echo')];
  const load = part('load', [part('row', [shapes, told]), rest, known, written, echo]);
  const who = whose.map(({ name, lamps, wins, dark, wants }) => part('who', [wants, name, wins, dark, lamps]));
  /** Which way round the turns go. */
  const way = part('way');
  way.setAttribute('role', 'img');
  const side = part('side', [...who.slice(0, 2), way, load]);
  let sat = 2;
  const call = part('call');
  const [chipName, chipAdds] = [part('chip-name', [], 'span'), part('chip-adds', [], 'b')];
  const chip = part('chip', [chipName, chipAdds]);
  const [pts, mul] = [part('pts', [], 'b'), part('mul', [], 'b')];
  const times = part('times', [el('span', '', '\u00d7'), mul], 'span');
  const sum = part('sum', [pts, times]);
  const total = part('total');
  const count = part('count', [chip, sum, total]);
  const [secs, clip, what, does, costs, how, bar] = [part('secs'), el('canvas', 'shell-clip'), part('what'), part('does'), part('costs'), part('how'), part('bar')];
  clip.setAttribute('aria-hidden', 'true');
  const focus = part('focus', [secs, what, does, costs, how, menu, bar]);
  const firsts = part('first');
  const note = part('note');
  const waits = part('waits');
  const esc = part('esc', [], 'span');
  const other = langButton('shell-lang', () => {
    keep(lang === 'en' ? 'id' : 'en');
    draw();
  });
  const corner = part('corner', [esc, other.root]);
  const [line, far, goes] = [part('line'), part('far', [], 'span'), part('goes')];
  const stops = part('stops');
  const tale = part('tale', [stops, line, part('steps', [far, goes])]);
  /** All that belongs to the table: the story has the screen for itself. */
  const table = part('table', [part('match', [round, pot, odds, dared]), mask, waits, clock, side, firsts, part('below', [clip, note]), call, count, focus, options, pouch, own]);
  const root = part('board', [table, tale, corner]);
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
  let from: View = FULL_VIEW[0]!;

  function draw(): void {
    if (!last) return;
    lang = chosen();
    const { names } = last;
    const v = seenFrom(last.v, from);
    const { friends } = v;
    /** Two in front of this screen: it is told as to both. */
    const two = !byOne(v, from);
    const t = (say: Say | Key | null): string | null => (say === null ? null : tell(WORDS, typeof say === 'string' ? { key: say } : say, lang));
    const me = v.seats[0]!.slot;
    /** Whose choices and movements are shown. */
    const actor = v.seats.find((s) => s.slot === v.market?.for) ?? ((two && v.seats.find((s) => s.slot === (v.move?.by ?? v.up))) || v.seats[0]!);
    root.classList.toggle('shell-two', two);
    root.classList.toggle('shell-left', two && actor === v.seats[0]);
    // Whoever chooses at the keyboard has no other screen for their points.
    pot.hidden = friends !== null && v.market?.for == null;
    const several = v.seats.length > 2;
    root.classList.toggle('shell-several', several);
    if (v.seats.length !== sat) {
      sat = v.seats.length;
      side.replaceChildren(...who.slice(0, sat), way, load);
      icons = '';
    }
    const on = v.way === 1;
    write(way, several ? two ? (on ? '\u2192' : '\u2190') : on ? '\u2193' : '\u2191' : null);
    if (several) {
      way.setAttribute('aria-label', t('turnsGo')!);
      jump(way, String(v.way));
    }

    write(round, t(v.night === null ? { key: 'roundCall', parts: { r: v.round } } : v.night === DAWN ? 'dawnCall' : { key: 'nightCall', parts: { n: v.night, r: v.round } }));
    write(potName, friends ? friends.names[v.seats.indexOf(actor)]! : t('pot'));
    write(potSum, number(v.points, lang));
    jump(potSum, String(v.points));
    const { stall } = v;
    chips(odds, v.odds ? ([['atHim', v.odds.other], ['atMe', v.odds.self]] as const).map(([k, x]) => ({ text: `${t(k)!} ${x === null ? '\u2013' : `\u00d7${number(x, lang)}`}` })) : []);
    const holds = v.masks?.on === true;
    mask.hidden = !v.masks?.ids[0] || !(holds || stall || (v.phase.name === 'round' && v.round === 1));
    rules.forEach(({ name, rule }, i) => {
      const id = v.masks?.ids[i];
      write(name, id ? t(holds || i > 0 ? id : { key: 'soon', parts: { m: id } }) : null);
      write(rule, id ? t(`${id}_`) : null);
    });
    mask.classList.toggle('two', (v.masks?.ids.length ?? 0) > 1);
    const open = stall !== null || v.market !== null;
    const ends = v.market?.left ?? v.clock;
    const late = ends === null ? null : Math.ceil(ends);
    write(clock, late === null ? null : String(late));
    clock.classList.toggle('late', late !== null && late <= LATE);
    root.classList.toggle('shell-stall', open);
    root.classList.toggle('shell-dares', v.phase.name === 'dare');
    root.classList.toggle('shell-bargains', v.phase.name === 'bargain');
    side.hidden = open || v.ask !== null || v.bargain !== null;
    // Chili in the eyes: they are told nothing about the shells.
    const blind = !two && v.seats[0]!.blind;
    root.classList.toggle('shell-burnt', blind);
    // In an order of its own: the row on the table tells nothing, and neither does this one.
    const gold = v.shown.filter((k) => k === 'gold').length;
    const special = v.shown.find((k): k is Special => k === 'salt' || k === 'honey' || k === 'echo') ?? null;
    const next = JSON.stringify([v.seats.map((s) => [s.lamps, s.max]), v.told, v.more, gold, special]);
    if (next !== icons) {
      icons = next;
      whose.slice(0, sat).forEach(({ lamps }, i) => lamps.replaceChildren(...Array.from({ length: v.seats[i]!.max }, (_, n) => el('i', n < v.seats[i]!.lamps ? 'lit' : ''))));
      shapes.replaceChildren(...(isFog(v.told) ? Array<'hidden'>(v.told.all).fill('hidden') : [...Array<string>((v.told as Told).live - gold).fill('live'), ...Array<string>(gold).fill('gold'), ...Array<string>((v.told as Told).blank).fill('blank')]).map((kind) => el('i', kind)), ...(special ? [el('i', special)] : []), ...v.more.map((kind) => el('i', `${kind} more`)));
    }
    whose.slice(0, sat).forEach(({ name, wins, dark, wants }, i) => {
      wins.hidden = friends === null;
      if (friends) wins.replaceChildren(...(several ? [0, 1, 2] : [0, 1]).map((n) => el('i', n < friends.wins[i]! ? 'lit' : '')));
      who[i]!.classList.toggle('up', friends !== null && v.phase.name !== 'round' && v.phase.name !== 'over' && v.seats[i]!.slot === v.up);
      write(wants, i === 1 && v.wants ? t({ key: 'wantsNow', parts: { i: v.wants } }) : null);
      write(name, friends && (two || i) ? friends.names[i]! : t(i ? 'dalang' : 'you'));
      const { slot, max, dark: last } = v.seats[i]!;
      const gone = friends !== null && several && (friends.out.includes(slot) || max === 0);
      who[i]!.classList.toggle('out', gone);
      write(dark, gone ? t(max === 0 ? 'watchesNow' : 'outNow') : last ? t('inDark') : null);
    });
    const lie = loaded(v.told) > 0 && !['round', 'mask', 'deal', 'steal'].includes(v.phase.name);
    shapes.hidden = !lie || blind;
    write(told, lie ? blind ? t('chiliHud') : `${t(isFog(v.told) ? { key: friends ? 'shellsLeft' : 'fogRow', parts: { n: v.told.all } } : { key: gold > 0 ? 'loadedGold' : 'loaded', parts: { l: v.told.live, b: v.told.blank } })!}${special ? ` + ${t(special)!}` : ''}` : null);
    write(rest, lie && v.rest && !blind ? t({ key: 'left', parts: { l: v.rest.live, b: v.rest.blank } }) : null);
    // No further than the last one they have seen: how many are left is for them to count.
    const looks = v.shows && (two || v.shows.slot === me) ? v.shows.known : v.known;
    known.hidden = looks.length === 0 || blind;
    write(written, v.chalk ? `${t('chalk')!}: ${t(`c_${v.chalk.kind}`)!}` : null);
    write(echo, v.echo ? t('echoOn') : null);
    load.hidden = !lie && known.hidden && written.hidden && echo.hidden;
    write(dared, v.dare?.taken ? t(`dareNow_${v.dare.which}`) : null);
    const row = JSON.stringify([looks, lang]);
    if (row !== rows) {
      rows = row;
      const at = new Map(looks.map((x) => [x.place, x.kind]));
      known.replaceChildren(...Array.from({ length: Math.max(0, ...at.keys()) }, (_, i) => {
        const kind = at.get(i + 1);
        return el('i', kind ?? '', kind ? t(`${countsAs(kind)}Letter`)! : String(i + 1));
      }));
    }

    const typed = (slot: number): boolean => names.get(slot)?.startsWith(KEYBOARD_NAME) === true;
    const keys = typed(actor.slot);
    /** At a keyboard for two each has keys of their own. */
    const ours = friends && v.seats.filter((s) => typed(s.slot)).length > 1 ? (names.get(actor.slot) === `${KEYBOARD_NAME}Enter` ? '_r' : '_l') : '';
    const byKey = (k: Key | null): Key | null => (k === 'keys' && ours ? `keys${ours}` : ours === '_r' && (k === 'key_use' || k === 'key_this' || k === 'key_shoot' || k === 'do_saw_keys') ? `${k}_r` : k);
    first.update(!friends ? v : { ...v, human: true, seats: [{ ...actor, items: two ? v.seats.flatMap((s) => s.items) : actor.items }, v.seats[1]!] }, !keys);
    const fresh = JSON.stringify([first.lines, lang]);
    if (fresh !== news) {
      news = fresh;
      firsts.replaceChildren(...first.lines.map((k) => el('div', '', '', [el('b', '', t(k)!), el('span', '', t(`${k}_`)!)])));
    }
    write(waits, [v.mine?.trap ? t({ key: 'underCloth', parts: { i: v.mine.trap } }) : null, v.human && v.seats[0]!.doll ? t('dollThere') : null].filter((x) => x !== null).join('\n') || null);
    const asked = v.phase.name === 'dare' || v.phase.name === 'bargain';
    firsts.hidden = first.lines.length === 0 || (v.call !== null && !asked);
    waits.hidden ||= open || !firsts.hidden; // they stand in the same place

    write(call, v.count || v.phase.name === 'over' ? null : t(v.call));
    const mood = two ? '' : moodOf(v, me);
    for (const m of ['good', 'bad']) call.classList.toggle(m, m === mood);
    call.classList.toggle('long', v.call?.key.startsWith('f_') === true);
    call.classList.toggle('small', v.call?.key !== 'live' && v.call?.key !== 'blank' && v.call?.key !== 'gold');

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

    const d = doingOf(v, keys, actor);
    const offered = v.bargain?.taken === null ? v.bargain.id : null;
    focus.hidden = d === null && !stall && !offered;
    write(costs, offered ? t('bargain_') : d?.costs ? t('dareCosts') : null);
    if (stall) {
      const s = shopping(v, keys, t);
      write(secs, null);
      write(what, s.what);
      write(does, s.does);
      write(how, s.how);
      bar.hidden = true;
    }
    if (offered) {
      write(secs, null);
      write(what, t(offered));
      write(does, t(`${offered}_`));
      write(how, null);
      bar.hidden = true;
    }
    write(pouch, stall && v.own.length > 0 ? `${t('pouch')!}: ${v.own.map((k) => t(k)!).join(', ')}` : null);
    const yesNo: readonly [Key, Key] | null = v.phase.name === 'dare' ? ['accept', 'refuse'] : offered ? ['bargainYes', 'bargainNo'] : null;
    const mine = stall && v.focus?.startsWith('own:') ? Number(v.focus.slice(4)) : null;
    chips(menu, stall?.menu && mine !== null ? (Object.keys(MENU) as OwnDoes[]).filter((k) => k !== 'sell' || stall.sells[mine] !== null).map((k) => ({ text: t({ key: MENU[k], parts: { p: stall.sells[mine] ?? 0 } })!, on: k === stall.menu }))
      : offered && yesNo ? yesNo.map((k, i) => ({ text: t(k)!, on: v.focus === (i ? 'no' : 'yes') }))
      : v.asking?.by === actor.slot && v.asking.what === 'kind' ? (['live', 'blank'] as const).map((k) => ({ text: t(`c_${k}`)!, on: v.focus === k })) : []);
    if (!keys && !offered) menu.hidden = true; // the phone has its own buttons
    chips(own, !stall ? [] : [
      ...v.charms.map(({ id }, i) => ({ text: t(id)!, on: i === mine })),
      ...(keys ? [{ text: t('fresh')!, more: number(stall.fresh, lang), on: v.focus === 'fresh' }, { text: t(v.market ? 'ready' : 'leave')!, on: v.focus === 'leave' }] : []),
    ]);
    chips(options, yesNo && !offered ? yesNo.map((k, i) => ({ text: t(k)!, on: v.focus === (i ? 'no' : 'yes') })) : v.ask ? [{ text: t({ key: 'goHome', parts: { n: v.ask.points } })!, on: v.focus === 'home' }, { text: t(v.ask.next === 'seat' ? 'takeSeat' : v.ask.next === 'dawn' ? 'goDawn' : 'goOnNight')!, on: v.focus === 'on' }] : []);
    if (d) {
      write(secs, d.left === undefined ? null : String(d.left));
      const whom = friends && d.of !== undefined ? friends.names[v.seats.findIndex((s) => s.slot === d.of)]! : null;
      write(what, whom && d.what === 'atHim' ? whom : whom && d.what && v.taking ? `${whom}: ${t(d.what)!}` : t(d.what));
      write(does, t(byKey(d.does)));
      write(how, t(byKey(d.how)));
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
    write(note, v.say.key === 'stallAll' && v.market?.for != null ? null : t(v.say)); // they choose here
    table.hidden = v.tale !== null;
    tale.hidden = v.tale === null;
    if (v.tale) {
      write(line, t(v.tale.keys[v.tale.at]!));
      write(far, v.tale.keys.length > 1 ? `${v.tale.at + 1}/${v.tale.keys.length}` : null);
      jump(line, `${v.tale.moment} ${v.tale.at}`);
      write(stops, v.say.key === v.tale.keys[v.tale.at] ? null : t(v.say)); // why nothing goes on
    }
    chips(goes, v.tale && keys ? [{ text: t({ key: 'space', parts: { w: t('nextLine')! } })! }, { text: t({ key: 'backspace', parts: { w: t('skipTale')! } })! }] : []);
    corner.hidden = v.phase.name === 'over'; // the end has a button of its own
    write(esc, t('esc'));
    other.show(lang, t('toLang')!);
  }

  return {
    root,
    from(view) {
      from = view;
      draw();
    },
    update(scene, names) {
      last = { v: scene as ShellView, names };
      draw();
    },
  };
}
