import type { Game, GameEvent, GameView, ItemKind } from '../core/game.ts';
import { aidsFor } from '../core/aids.ts';
import { Sfx } from '../core/audio.ts';
import { calloutFor, Callouts, halvesFor } from '../core/callouts.ts';
import { Fps, WholeFps } from '../core/fps.ts';
import { FULL_VIEW, sideOf, type View } from '../core/follow.ts';
import { sportOf, usedSay, wordFor, type ItemSport } from '../core/items.ts';
import { labelLook, labelPlace, labelSide, labelText, labelX } from '../core/labels.ts';
import { GameRenderer } from '../core/render/scene.ts';
import { tongue } from '../core/lang.ts';
import { MatchSession } from '../core/session.ts';
import { Tips, TurnTips, type Hands, type Tip } from '../core/tips.ts';
import { Hud, messageView, type Chip } from '../core/ui.ts';
import type { LineWay } from '../shared/protocol.ts';

const MISSED_TEXT = { early: 'Too early', late: 'Too late', lag: 'Wi-Fi lag' } as const;

/** What is shown around a match. */
export interface Around {
  /** What to call the player in each slot, and each side on the scoreboard. */
  names: ReadonlyMap<number, string>;
  teams: readonly [string, string];
  /** Whether a person at this screen plays `slot`. */
  here: (slot: number) => boolean;
  chips: readonly Chip[];
  /** Whether fps and ping are shown. */
  stats: boolean;
  /** At another screen: by which line the match comes, past the game's server. */
  way?: LineWay;
  /** How long this computer's own way to the game's server takes, there and back; not known at home. */
  own?: { ms: number; unsteady: boolean } | undefined;
  /** How those of a side at this screen use their items; left out: with their phones. */
  hands?: (team: 0 | 1) => Hands;
  /** ... or each of them, where everyone plays for themselves. */
  ownHands?: (slot: number) => Hands;
  /** Why the match stands still. */
  waiting: string | null;
}

/** A match of computers, to look at behind the title and the lobby. */
export const attract = (game: Game, way: { special?: true; items?: true } = {}): MatchSession =>
  new MatchSession(game, { mode: game.two || game.table ? 'singles' : 'doubles', length: game.lengths.at(-1)?.value ?? game.defaultLength, controllers: {}, difficulty: 'hard', seed: Date.now(), ...way }, {});

/** The panel over the picture: the title, the lobby, the results. */
export function show(node: Node | null): void {
  document.getElementById('screen')!.replaceChildren(...(node ? [node] : []));
}

/** The picture, the sound and the scoreboard of a match, wherever it runs. */
export class Display {
  readonly sfx = new Sfx();
  readonly hud = new Hud();
  private readonly renderer: GameRenderer;
  private callouts = new Callouts();
  private tips = new Tips();
  /** ... of a sport of turns with items, and which it is; and what everyone is called. */
  private turnTips: TurnTips | null = null;
  private sport: ItemSport = 'badminton';
  private names: ReadonlyMap<number, string> = new Map();
  /** What the picture shows: one view, or two next to each other. */
  private views: readonly View[] = FULL_VIEW;
  /** Without a crowd. */
  private quiet = false;
  private readonly fps = new Fps();
  private drawnAt = performance.now();
  /** Of the match on screen, or of the last one that was. */
  private match = new WholeFps();
  private playing = false;
  /** The picture was simpler already. */
  private simpler = false;
  /** Labels in flight, each kept beside its player, in the view from their side if the screen is split. `width`: in px; `under`: how much lower than the others it hangs, px. */
  private labels: { node: HTMLElement; slot: number; side: 'left' | 'right'; view: number; width: number; under: number }[] = [];

  constructor() {
    const canvas = document.getElementById('game') as HTMLCanvasElement;
    try {
      this.renderer = new GameRenderer(canvas);
    } catch (err) {
      // A browser can refuse 3D graphics, as Chrome does once its graphics process has crashed a few times: say so, not a blank page.
      show(messageView(tongue().say('no3d')));
      throw err;
    }
    new ResizeObserver(() => this.renderer.resize()).observe(document.getElementById('stage')!);
    document.getElementById('hud')!.append(this.hud.root);
  }

  /** The processor draws, and not a graphics card. */
  get withoutCard(): boolean { return this.renderer.withoutCard; }

  /** How many pictures a second there were in the match on screen or the last one, null if it was too short to say. */
  get matchFps(): number | null { return this.match.fps; }

  setGame(game: Game): void {
    this.renderer.setGame(game.createScene());
    this.quiet = game.quiet === true;
    this.sport = sportOf(game.id);
    this.hud.root.dataset.sport = this.sport;
    this.hud.setBoard(game.createBoard?.() ?? null);
    if (this.views[0]) this.hud.from(this.views[0]);
  }

  showViews(next: readonly View[]): void {
    if (JSON.stringify(next) !== JSON.stringify(this.views)) this.cutTo(next);
  }

  private cutTo(next: readonly View[]): void {
    this.views = next;
    this.renderer.setViews(next);
    this.hud.setSplit(next.length > 1);
    if (next[0]) this.hud.from(next[0]);
  }

  /** A match begins that is to be seen and heard. */
  begin(views: readonly View[]): void {
    this.callouts = new Callouts();
    this.tips = new Tips();
    this.turnTips = this.sport === 'badminton' ? null : new TurnTips(this.sport);
    this.cutTo(views); // also to the same views: nothing of the match before may be left in the picture
    this.match = new WholeFps();
    this.playing = true;
    this.hud.show();
    if (!this.quiet) this.sfx.startCrowd();
  }

  /** It is over: its picture and score stay. */
  over(): void {
    this.playing = false;
    this.sfx.stopCrowd();
    this.hud.setWaiting(null);
    this.hud.clearToast();
    this.hud.clearTips();
  }

  /** Nothing is played any more. */
  end(): void {
    this.playing = false;
    this.showViews(FULL_VIEW);
    this.sfx.stopCrowd();
    this.hud.hide();
  }

  /** `here`: whom to help with rings and marks; null for nobody. */
  draw(view: GameView, dt: number, here: ((slot: number) => boolean) | null): void {
    this.count();
    const again = this.renderer.render(view, dt, here ? this.views.map((v) => aidsFor(view, here, this.views.length > 1 ? v.side : 'both')) : []);
    for (const e of again) this.hear(e); // of a replay
    const noises = this.renderer.noises(); // asked also when nobody listens: they are not kept for later
    if (here) for (const n of noises) this.sfx.cue(n);
    this.hud.setReplay(this.renderer.replaying);
  }

  /** One more picture. */
  private count(): void {
    const now = performance.now();
    this.fps.next(now - this.drawnAt);
    if (this.playing) this.match.next(now - this.drawnAt);
    this.drawnAt = now;
    const { simpler } = this.renderer;
    if (simpler && !this.simpler && this.playing) this.hud.notice(tongue().say('simpler'));
    this.simpler = simpler;
  }

  /** What a hit, a landing or the net sounds like. */
  private hear(e: GameEvent): void {
    if (e.type === 'hit' && !this.renderer.ownHits) this.sfx.hit(e.quality, e.hard);
    const cue = e.type === 'fx' ? this.renderer.sound(e) : null;
    if (cue) this.sfx.cue(cue);
  }

  /** The look only: no sound, no HUD, a still camera. */
  quietly(events: readonly GameEvent[]): void {
    for (const e of events) this.renderer.onEvent(e, false);
  }

  /** `solo`: someone plays alone against the computer, and points are told from their side. */
  happened(events: readonly GameEvent[], view: GameView, solo: boolean): void {
    const callout = this.callouts.take(events, view.atServeBoundary, solo);
    const halves = callout && halvesFor(callout, this.views);
    if (halves) halves.forEach((text, i) => { if (text) this.hud.toastIn(i as 0 | 1, text, this.views[i]!.side, callout!.big); });
    else if (callout) {
      const text = calloutFor(callout, this.views);
      if (text) this.hud.toast(text, callout.each && this.views.length === 1 && this.views[0]!.camera === 'solo' ? this.views[0]!.side : callout.team, callout.note, callout.big);
    }
    this.sfx.setRally(this.callouts.rally);
    this.tips.happened(events);
    for (const e of events) {
      this.renderer.onEvent(e);
      this.hear(e);
      if (e.type === 'fx' && view.bags) this.tellTurn(e.name, e.data);
      else if (e.type === 'hit' && e.great) this.addLabel(tongue().say(e.great === 'back' ? 'sentBack' : 'greatShot'), 'used great', e.slot, view);
      else if (e.type === 'hit' && e.items) this.addLabel(tongue().say(usedSay(e.items)), `used ${e.items.at(-1)}`, e.slot, view);
      else if (e.type === 'hit') this.addLabel(labelText(e.label), labelLook(e), e.slot, view);
      else if (e.type === 'fx' && e.name === 'full') this.addLabel(tongue().say('fullPower'), 'got under', (e.data as { slot: number }).slot, view);
      else if (e.type === 'fx' && e.name === 'box') {
        const { slot, item } = e.data as { slot: number; item: ItemKind };
        this.addLabel(tongue().say({ key: 'gotItem', parts: { item } }), 'got', slot, view);
      }
      else if (e.type === 'swingMissed') this.addLabel(MISSED_TEXT[e.why], 'weak', e.slot, view);
      else if (e.type === 'point') this.sfx.cheer();
    }
  }

  /** What happened to the items of a sport of turns: big, as it is for everyone to see. */
  private tellTurn(name: string, data: unknown): void {
    const t = tongue();
    const nameOf = (slot: number): string => this.names.get(slot) ?? '';
    if (name === 'box') {
      const { slot, item } = data as { slot: number; item: ItemKind };
      this.hud.toast(t.say({ key: 'wonItem', parts: { name: nameOf(slot), item } }), null);
    } else if (name === 'used') {
      const { slot, items, great, to } = data as { slot: number; items: readonly ItemKind[]; great: boolean; to: number | null };
      const note = to === null ? undefined : t.say({ key: 'sentItem', parts: { name: nameOf(slot), name2: nameOf(to) } });
      if (!great) this.hud.toast(t.say(usedSay(items, this.sport)), null, note);
    } else if (name === 'raised') this.hud.toast(t.say(wordFor('greatShot', this.sport)), null, undefined, true);
    else if (name === 'full') this.hud.toast(t.say('fullPower'), null, nameOf((data as { slot: number }).slot));
  }

  private addLabel(text: string, look: string, slot: number, match: GameView): void {
    if (text === '') return; // a hit there is nothing to say of
    const x = match.players.find((p) => p.slot === slot)?.pos.x ?? 0;
    const view = Math.max(0, this.views.findIndex((v) => v.side === sideOf(slot)));
    // It says more than the label of the hit it came from, which hangs in the same place.
    if (look === 'got') for (const l of this.labels) if (l.slot === slot && !l.under) l.node.remove();
    const node = this.hud.label(text, look);
    this.labels.push({ node, slot, side: labelSide(slot, x, this.views[view]!.side), view, width: node.offsetWidth, under: look.endsWith('under') ? node.offsetHeight * 1.15 : 0 });
  }

  around(view: GameView, a: Around): void {
    const { hud, renderer } = this;
    this.names = a.names;
    hud.seeThrough(view.ball && !renderer.replaying ? renderer.shownAt(view.ball) : []); // first: it measures the page, the rest changes it
    this.labels = this.labels.filter((l) => l.node.isConnected);
    for (const l of this.labels) {
      const p = view.players.find((q) => q.slot === l.slot);
      const seen = this.views[l.view];
      if (!p || !seen) continue;
      const at = renderer.worldToScreen(labelPlace(p.slot, p.pos, l.side, seen.side), l.view);
      Hud.placeLabel(l.node, { x: labelX(at.x, l.side, l.width, renderer.room(l.view)), y: at.y + l.under }, l.side);
    }
    if (!hud.updateBoard(view.scene, a.names, view.bags)) hud.setScore(a.teams, view.hudScore);
    hud.setRally(this.callouts.rally);
    hud.setChance(!view.paused && view.chance != null && a.here(view.chance) ? sideOf(view.chance) : null);
    hud.setFps(a.stats ? this.fps.shown : null, { way: a.way, ...a.own });
    hud.setChips(a.chips);
    hud.setWaiting(a.waiting);
    for (const i of [0, 1] as const) {
      hud.setTip(i, this.tipFor(i, view, a));
      const seen = this.views[i];
      if (!seen) continue;
      const marks = [view.landing?.team === seen.side ? view.landing.pos : null, view.contact && sideOf(view.contact.slot) === seen.side ? view.contact.pos : null];
      hud.tipSeeThrough(i, marks.flatMap((p) => (p ? [renderer.worldToScreen(p, i)] : [])));
    }
  }
  /** For whoever looks at the half `i`, or at all of the screen. */
  private tipFor(i: 0 | 1, view: GameView, a: Around): Tip | null {
    const side = this.views[i]?.side;
    if (side === undefined || !this.playing) return null; // the picture goes on behind the results
    if (view.bags) return i === 0 ? this.turnTips?.next(view, a.here, (slot) => a.ownHands?.(slot) ?? { by: 'phone' }, a.names, performance.now(), a.waiting !== null) ?? null : null;
    const someone = view.players.some((p) => p.team === side && a.here(p.slot));
    return this.tips.next(side, view, someone ? a.hands?.(side) ?? { by: 'phone' } : null, performance.now(), this.renderer.replaying);
  }
}
