import { sideOf, type Side } from './follow.ts';
import type { GameEvent, GameView, ItemKind } from './game.ts';
import { answerTo, doesOf, hardestOf, mixOf } from './items.ts';
import { say } from './words.ts';
import type { Say } from './lang.ts';

/** How long one is there to be read, ms. */
const SHOWN_MS = 5000;

/** How a side at this screen uses its items: with their phones, with keys, not at all because only their partner at another screen can, or an older app has them go off by themselves. */
export type Hands = { by: 'phone' | 'partner' | 'itself' } | { by: 'keys'; use: string; power: string };
/** What to know now, and what to do. `gold`: about their own great shot. */
export interface Tip { look: ItemKind | 'great'; title: Say; more: Say; gold?: true }

interface ForSide { told: Set<string>; shown: { tip: Tip; until: number } | null; /** what the other side just hit with */ hitWith: readonly ItemKind[] | 'great' | null }
const nothing = (): ForSide => ({ told: new Set(), shown: null, hitWith: null });

/** What is said in a match with items the first time something happens to a side: each once in a match. */
export class Tips {
  private readonly sides: readonly [ForSide, ForSide] = [nothing(), nothing()];
  private last: [number, number] = [0, 0];

  happened(events: readonly GameEvent[]): void {
    for (const e of events) {
      if (e.type !== 'hit') continue;
      const what = e.great === 'shot' ? 'great' : e.items?.length ? e.items : null;
      if (what) this.sides[sideOf(e.slot) === 0 ? 1 : 0].hitWith = what;
    }
  }

  /** For those of `team` at this screen; `hands` null: there are none. `quiet`: a replay is on, and what they were reading waits for its end. */
  next(team: Side, view: Pick<GameView, 'hudScore' | 'contact'>, hands: Hands | null, now: number, quiet = false): Tip | null {
    const side = this.sides[team];
    const passed = now - this.last[team];
    this.last[team] = now;
    const { hitWith } = side;
    side.hitWith = null;
    const mine = view.hudScore.items?.[team];
    if (!hands || !mine) return null;
    if (quiet) {
      if (side.shown) side.shown.until += passed;
      return null;
    }
    if (side.shown && now >= side.shown.until) side.shown = null;
    const show = (key: string, tip: Tip): void => {
      side.told.add(key);
      side.shown = { tip, until: now + SHOWN_MS };
    };

    // What comes at them now matters more than anything they are reading.
    if (hitWith === 'great') {
      if (!side.told.has('theirs great')) show('theirs great', { look: 'great', title: say('tipGreat'), more: say('tipGreatAnswer') });
    } else if (hitWith) {
      const item = hardestOf(hitWith); // the answer has to be right for all that came
      if (item && !side.told.has(`theirs ${item}`)) show(`theirs ${item}`, { look: item, title: say('tipTheirs', { item: mixOf(hitWith) ?? item }), more: say(answerTo(item)) });
    }
    if (side.shown) return side.shown.tip;

    // Of their own they read once the shuttle is on its way to the others.
    if (view.contact && sideOf(view.contact.slot) === team) return null;
    const item = mine.held.find((k) => !side.told.has(k));
    if (item) {
      const more = hands.by === 'keys' ? say('tipKey', { key: hands.use }) : say(({ phone: 'tipTap', partner: 'tipPartner', itself: 'tipByItself' } as const)[hands.by]);
      show(item, { look: item, title: say('tipWon', { item, does: doesOf(item) }), more });
    } else if (mine.power >= 100 && !mine.great && (hands.by === 'phone' || hands.by === 'keys') && !side.told.has('full')) {
      show('full', { look: 'great', gold: true, title: say('tipFull'), more: hands.by === 'keys' ? say('tipRaiseKey', { key: hands.power }) : say('tipRaise') });
    }
    return (side as ForSide).shown?.tip ?? null;
  }
}
