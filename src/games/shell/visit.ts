import type { Say } from '../../core/lang.ts';
import type { Rng } from '../../core/rng.ts';
import type { TableState } from '../../shared/protocol.ts';
import type { Run } from './run.ts';
import { buy, cannot, change, freshPrice, move, openStall, sell, sellPrice, type Good, type NotSold } from './stall.ts';

export type OwnDoes = 'left' | 'right' | 'sell';
const OWN: readonly OwnDoes[] = ['left', 'right', 'sell'];
/** `sells`: what each own charm would bring, null if it cannot be sold; `fresh`: what other things cost; `menu`: what is about to be done, by key, with the charm that is looked at. */
export interface StallView { goods: (Good & { no: NotSold | null })[]; fresh: number; bought: Run['bought']; menu: OwnDoes | null; sells: (number | null)[] }

const AGAIN = 0.5;
const GREETS = ['stallHi1', 'stallHi2'] as const;
const THANKS = ['bought1', 'bought2', 'bought3'] as const;
const say = (key: string, parts?: Say['parts']): Say => (parts ? { key, parts } : { key });

/** Someone at the stall, from the moment it opens until they go back to the table. */
export class Visit {
  /** What is looked at: 'good:<id>', 'own:<place>', 'fresh' or 'leave'. */
  focus: string | null = null;
  say: Say;
  private menu: OwnDoes | null = null;
  /** Other things are not asked for again so soon, s: that was one tap too many. */
  private wait = 0;

  /** `mine`: things that lie before them. */
  constructor(private readonly run: Run, gift: boolean, private readonly mine: number, first: boolean, private readonly rng: Rng, private readonly fx: (name: string, data: object) => void) {
    openStall(run, gift, rng);
    this.say = say(gift ? 'stallGift' : first ? 'stallFirst' : this.any(GREETS));
    fx('stall', { open: true });
  }

  tick(sec: number): void { this.wait = Math.max(0, this.wait - sec); }

  private any<T>(of: readonly T[]): T { return of[Math.floor(this.rng() * of.length)]!; }
  private get goods(): Good[] { return this.run.stall!.goods; }
  private get good(): Good | undefined { return this.goods.find((g) => `good:${g.id}` === this.focus); }
  /** The place of the charm that is looked at. */
  private get own(): number | null { return this.focus?.startsWith('own:') ? Number(this.focus.slice(4)) : null; }

  /** True: back to the table. */
  choose(what: string): boolean {
    if (what === 'leave') return this.leave();
    if (what === 'fresh') this.fresh();
    else if (what === 'buy') this.buy();
    else if (what === 'left' || what === 'right' || what === 'sell') this.does(what);
    else if (this.all.includes(what)) this.look(what);
    return false;
  }

  key(key: 'left' | 'right' | 'act' | 'back' | 'tab'): boolean {
    const way = key === 'left' ? -1 : 1;
    if (key === 'back') {
      if (this.menu) this.menu = null;
      else this.look(null);
      return false;
    }
    if (key === 'act') {
      if (this.menu) this.does(this.menu);
      else if (this.own !== null) this.menu = 'left';
      else if (this.focus?.startsWith('good:')) this.buy();
      else if (this.focus) return this.choose(this.focus);
      return false;
    }
    if (key === 'tab') {
      const groups = [...new Set(this.all.map((x) => x.split(':')[0]!))];
      const next = groups[(groups.indexOf(this.focus?.split(':')[0] ?? '') + 1) % groups.length]!;
      this.look(this.all.find((x) => x.startsWith(next))!);
    } else if (this.menu) {
      const c = this.own === null ? undefined : this.run.charms[this.own];
      const all = OWN.filter((x) => x !== 'sell' || (c && sellPrice(this.run, c.id) !== null));
      this.menu = all[(all.indexOf(this.menu) + way + all.length) % all.length]!;
    }
    else {
      const { all } = this;
      const at = this.focus === null ? -1 : all.indexOf(this.focus);
      this.look(all[at < 0 ? (way > 0 ? 0 : all.length - 1) : (at + way + all.length) % all.length]!);
    }
    return false;
  }

  /** From left to right, all that can be looked at. */
  private get all(): string[] { return [...this.goods.map((g) => `good:${g.id}`), ...this.run.charms.map((_, i) => `own:${i}`), 'fresh', 'leave']; }
  private look(what: string | null): void {
    this.menu = null;
    this.focus = what;
    if (what) this.fx('look', { what });
  }

  private buy(): void {
    const { good } = this;
    if (!good || good.sold) return;
    const no = cannot(this.run, good.id, this.mine);
    if (no) {
      this.say = say(no, no === 'no_points' ? { n: good.price - this.run.pot } : undefined);
      return this.fx('refuse', { id: good.id });
    }
    buy(this.run, good.id, this.mine);
    this.say = say(this.any(THANKS));
    this.fx('bought', { id: good.id, kind: good.ware.kind, what: good.ware.what, price: good.price });
  }

  private fresh(): void {
    if (this.wait > 0) return;
    const cost = freshPrice(this.run);
    if (!change(this.run, this.rng)) {
      this.say = say('no_points', { n: cost - this.run.pot });
      return this.fx('refuse', { id: null });
    }
    if (this.focus?.startsWith('good:')) this.look(null);
    this.say = say('freshened');
    this.wait = AGAIN;
    this.fx('fresh', { price: cost });
  }

  private does(what: OwnDoes): void {
    const no = this.own;
    const c = no === null ? undefined : this.run.charms[no];
    if (no === null || !c) return;
    if (what === 'sell') {
      const price = sell(this.run, no);
      if (price === null) return this.fx('refuse', { id: null });
      this.menu = null;
      this.focus = null;
      this.say = say('soldBack');
      return this.fx('sold', { what: c.id, price });
    }
    const way = what === 'left' ? -1 : 1;
    if (!move(this.run, no, way)) return;
    this.focus = `own:${no + way}`;
    this.say = say('orderNote');
    this.fx('moved', { what: c.id });
  }

  private leave(): true {
    this.run.stall = null;
    this.fx('stall', { open: false });
    return true;
  }

  get view(): StallView {
    const { run, mine, menu } = this;
    return { goods: this.goods.map((g) => ({ ...g, no: g.sold ? null : cannot(run, g.id, mine) })), fresh: freshPrice(run), bought: { ...run.bought }, menu, sells: run.charms.map(({ id }) => sellPrice(run, id)) };
  }
  get phone(): NonNullable<TableState['stall']> {
    const { goods, fresh, sells } = this.view;
    return {
      points: this.run.pot, fresh,
      goods: goods.map(({ id, ware, price, sold, no }) => ({ id, kind: ware.kind, what: ware.what, price, sold, ...(no ? { no } : {}) })),
      own: this.run.charms.map(({ id }, i) => ({ what: id, sell: sells[i] ?? 0, ...(sells[i] === null ? { kept: true as const } : {}) })),
    };
  }
}
