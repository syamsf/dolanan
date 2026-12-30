import { sideOf, type Side } from './follow.ts';
import type { GameEvent, GameView, ItemKind, SideItems } from './game.ts';
import { answerTo, doesOf, hardestOf, mixOf, wordFor, type ItemSport } from './items.ts';
import { say } from './words.ts';
import type { Say } from './lang.ts';

/** How long one is there to be read, ms. */
const SHOWN_MS = 5000;

/** How a side at this screen uses its items: with their phones, with keys, not at all because only their partner at another screen can, or an older app has them go off by themselves. */
export type Hands = { by: 'phone' | 'partner' | 'itself' } | { by: 'keys'; use: string; power: string };
/** What to know now, and what to do. `gold`: about their own great shot. */
export interface Tip { look: ItemKind | 'great'; title: Say; more: Say | readonly Say[]; gold?: true }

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

/** The same where one after the other has their turn (GameView.bags). What a rival has sent is said each time, for as long as it can be answered; what is one's own once in a match. */
export class TurnTips {
  private readonly told = new Set<string>();
  /** `over`: what it is about is done, or gone. */
  private shown: { tip: Tip; until: number; over(bags: ReadonlyMap<number, SideItems>): boolean } | null = null;
  private last = 0;
  /** What was said last, and the tip it was: as long as nothing changes it stays the same one, so that it is not drawn anew. */
  private same: { key: string; tip: Tip } | null = null;

  constructor(private readonly sport: Exclude<ItemSport, 'badminton'>) {}

  private keep(key: string, make: () => Tip): Tip {
    if (this.same?.key !== key) this.same = { key, tip: make() };
    return this.same.tip;
  }

  /** `here`: who sits at this screen. `quiet`: something is shown once more. */
  next(view: Pick<GameView, 'phase' | 'bags' | 'sent' | 'steering' | 'players'>, here: (slot: number) => boolean, hands: (slot: number) => Hands, names: ReadonlyMap<number, string>, now: number, quiet = false): Tip | null {
    const { sport } = this;
    const passed = now - this.last;
    this.last = now;
    const { bags, sent, steering } = view;
    if (!bags) return null;
    if (steering !== undefined && here(steering)) {
      return this.keep('steer', () => ({ look: 'great', gold: true, title: say('steerNow'), more: say(hands(steering).by === 'keys' ? 'steerKeys' : 'steerTilt') }));
    }
    if (sent && here(sent.slot)) {
      const { from, blows, slot } = sent;
      const [item = 'wind', second] = new Set(sent.items);
      const name = from.map((s) => names.get(s) ?? '').join(' & ');
      return this.keep(`sent ${from} ${slot} ${sent.items.join()} ${blows}`, () => ({
        look: item,
        title: second ? say('sentYouTwo', { name, item, second }) : say('sentYou', { name, item }),
        more: [...(blows ? [say(blows > 0 ? 'aimLeft' : 'aimRight')] : []), ...(sent.items.includes('glue') ? [say(`${sport}_glueSent`)] : [])],
      }));
    }
    // Only while somebody aims: a ball on its way, and what it came to, are to be seen.
    if (quiet || view.phase !== 'aim') {
      if (this.shown) this.shown.until += passed;
      return null;
    }
    if (this.shown && (now >= this.shown.until || this.shown.over(bags))) this.shown = null;
    for (const { slot } of view.players) {
      if (this.shown) break;
      const bag = here(slot) ? bags.get(slot) : undefined;
      if (!bag) continue;
      const by = hands(slot);
      const show = (key: string, tip: Tip, over: (now: SideItems) => boolean): void => {
        this.told.add(key);
        this.shown = { tip, until: now + SHOWN_MS, over: (all) => over(all.get(slot)!) };
      };
      const item = bag.held.find((k) => !this.told.has(k));
      if (item) show(item, { look: item, title: say('tipWon', { item, does: doesOf(item, sport) }), more: by.by === 'keys' ? say('turnKey', { key: by.use }) : say('turnTap') }, (b) => b.set === true || !b.held.includes(item));
      else if (bag.power >= 100 && !bag.great && !this.told.has('full')) {
        show('full', { look: 'great', gold: true, title: say(wordFor('tipFull', sport)), more: by.by === 'keys' ? say('turnRaiseKey', { key: by.power }) : say(`${sport}_turnRaise`) }, (b) => b.great === true || b.power < 100);
      }
    }
    return this.shown?.tip ?? null;
  }
}
