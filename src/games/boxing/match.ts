import type { GameConfig, GameView, PlayerInput } from '../../core/game.ts';
import type { Pad } from '../../shared/protocol.ts';
import { Thumb } from '../../core/stage/thumb.ts';
import { flickOf, type Flick } from '../../core/stage/hand.ts';
import { StageMatch } from '../../core/stage/match.ts';
import type { Reach } from '../../core/reach.ts';
import { v3, type Vec3 } from '../../core/vec.ts';
import { Bout, type Boxer, type BoutEvent, type Input, type Opening } from './bout.ts';
import { FOES, levelOf } from './foes.ts';
import { FALLS, HEAVY, STOPS, type Guard, type Hand, type Punch } from './rules.ts';
import { Strength } from './strength.ts';

/** `t`: s from when it lands. `heavy`: it goes through a person's guard; `stopped`: it met a guard, or will if nothing changes: for the picture. */
export interface PunchView { kind: Punch; hand: Hand; t: number; wind: number; from: number; power: number; heavy: boolean; feint: boolean; stopped: boolean }
export interface BoxerView {
  slot: number; x: number; z: number; vx: number; vz: number; turn: number; /** 0..1 */ life: number; breath: number; tired: boolean; guard: Guard; /** hands up */ covers: boolean;
  slip: number; duck: number; load: { kind: Punch; hand: Hand; k: number } | null; /** the glove follows the hand that holds the phone: right and up, -1..1 */ hand: { x: number; y: number };
  punch: PunchView | null; /** s since they were hit */ hurt: number;
  state: Boxer['state']; /** s since that began */ since: number;
  downs: number; /** how long they still stand open, s */ open: number; /** 0..1: how near they are to getting up; null for the computer */ beats: number | null;
}
export interface BoxView {
  phase: Bout['phase']; since: number; round: number; rounds: number; left: number;
  boxers: [BoxerView, BoxerView];
  /** Where each can hit the other one now. */
  opens: [Opening | null, Opening | null];
  winner: 0 | 1 | null;
  /** Who stands while the other one is down, or has won. */
  best: 0 | 1;
  /** How fast the time goes, 1 as the clock does. */
  rate: number;
  /** Who of FOES stands at the far side, and, in a run of all of them, the which it is of how many; null is nobody in particular. */
  foe: { no: number; of: number | null } | null;
}
/** What a hand does, beside its punches. */
interface Held { slip: number; duck: boolean; load: Punch | null; x: number; y: number; /** it moves quickly now, and so many times it began to since the last step */ quick: boolean; beats: number }

/** A punch below this is a soft one; and what the numbers over their heads are, against what it takes. */
const SOFTLY = 0.45;
const POINTS = 5;
/** What goes where a guard is. */
const GOES: Readonly<Record<Guard, string>> = { wide: 'Gloves at the sides: push straight!', tight: 'Gloves in front: swing around them!', low: 'Gloves down: hit the head!' };
/** How long someone new stands there before it begins, s; and how long whoever is beaten lies there before the next one comes. */
const MEETS = 1.3;
const CHEERS = 4.2;
/** ... but not for more than this, s. */
const LATEST = 0.35;
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const still = (): Held => ({ slip: 0, duck: false, load: null, x: 0, y: 0, quick: false, beats: 0 });
/** The phone is quicker than this only in a punch, deg/s: then it does not say how it is held. */
const CALM = 260;
/** To and fro with the phone, for whoever lies there: quick above the one, and over below the other, deg/s. */
const SHAKE = { on: 240, off: 130 } as const;
/** Tilted this far it begins to count, and so much further is all the way: of 1, the phone flat on its side. */
const TILT = { from: 0.22, more: 0.4 } as const;

export class BoxMatch extends StageMatch {
  bout: Bout;
  /** Who of FOES it is, and whether the others come after them. */
  private no: number | null;
  private readonly run: boolean;
  private readonly held: [Held, Held] = [still(), still()];
  private readonly thumbs: [Thumb, Thumb] = [new Thumb(), new Thumb()];
  private readonly strength: [Strength, Strength] = [new Strength(), new Strength()];
  private best: 0 | 1 = 0;
  /** How often each was told that a hard punch goes through the guard: twice will do. */
  private readonly warned: [number, number] = [0, 0];
  /** How often they were told that someone is out of puff. */
  private puffs = 0;
  /** ... that ducking does not help against what comes from below; and how often in a row the same guard stopped them, and that they were told what goes there. */
  private readonly below: [number, number] = [0, 0];
  private readonly met: [{ row: number; told: number }, { row: number; told: number }] = [{ row: 0, told: 0 }, { row: 0, told: 0 }];

  constructor(cfg: GameConfig) {
    super(cfg);
    const no = FOES.findIndex((f) => f.id === cfg.foe);
    this.run = cfg.challenge === true;
    this.no = this.run ? 0 : no < 0 ? null : no;
    this.bout = this.meet();
  }
  /** Someone comes into the ring. */
  private meet(): Bout {
    const foe = this.no === null ? null : FOES[this.no]!, bout = new Bout(levelOf(foe, this.cfg.difficulty), this.cfg.length, this.rng);
    if (foe) {
      bout.since = -MEETS; // there is something to read first
      this.tell({ type: 'toast', text: this.run ? `${this.no! + 1} of ${FOES.length}: ${foe.name}` : foe.name, team: 1, note: foe.line[0] });
    }
    return bout;
  }
  /** This one is beaten, and another one comes. */
  private get goesOn(): boolean { return this.run && this.bout.winner === 0 && this.no! < FOES.length - 1; }
  private next(): void {
    const { late } = this.bout;
    this.no!++;
    this.best = 0;
    this.bout = this.meet();
    Object.assign(this.bout.late, late);
    for (const q of this.met) q.row = 0;
  }

  /** Leaning over goes on until the hand says otherwise; a thumb, or a key, holds them down. */
  protected override hears(slot: number, i: PlayerInput): void {
    const n = slot ? 1 : 0, h = this.held[n];
    if (this.thumbs[n].hears(i)) return;
    if (i.kind === 'blade' && (h.quick ? i.speed < SHAKE.off : i.speed > SHAKE.on)) { h.quick = !h.quick; if (h.quick) h.beats++; }
    if (i.kind === 'hold') Object.assign(h, { slip: clamp(i.x, -1, 1), duck: i.y > 0.5 });
    else if (i.kind === 'keys') h.load = loadOf(i);
    else if (i.kind === 'blade' && i.speed < CALM) Object.assign(h, { slip: clamp((Math.abs(i.way.x) - TILT.from) / TILT.more, 0, 1) * Math.sign(i.way.x), x: clamp(i.way.x * 1.3, -1, 1), y: clamp(i.way.y * 1.2, -1, 1) });
  }
  override setController(slot: number, c: 'human' | 'ai'): void {
    super.setController(slot, c);
    this.held[slot ? 1 : 0] = still();
    this.thumbs[slot ? 1 : 0] = new Thumb();
    this.strength[slot ? 1 : 0] = new Strength();
  }

  /** Whoever sees it late, as a friend at another screen does, has so much longer for it. */
  override setReach(slot: number, r: Reach): void {
    super.setReach(slot, r);
    this.bout.late[slot ? 1 : 0] = clamp(r.delay, 0, LATEST);
  }
  private handOf(i: 0 | 1): Input | null {
    const slot = i * 2, h = this.held[i], t = this.thumbs[i];
    const f = this.flick(slot), beats = h.beats;
    h.beats = 0;
    t.press(); // its one button is held, not pressed
    if (!this.human(slot)) return null;
    const [kind, hand] = f ? punchOf(f) : [];
    return { slip: h.slip, duck: h.duck || t.holds('duck'), load: h.load, punch: f && kind ? { kind, ...(hand ? { hand } : {}), power: this.strength[i].of(f), f } : null, beat: f !== null || beats > 0 };
  }

  protected go(dt: number): void {
    const { bout } = this;
    for (const e of bout.step(dt, [this.handOf(0), this.handOf(1)])) this.happened(e);
    if (bout.phase === 'over' && bout.since > CHEERS && this.goesOn) this.next();
  }
  // ---- what there is to tell

  private buzz(i: 0 | 1, kind: 'cut' | 'block' | 'blocked' | 'struck' | 'splash', quality: 'perfect' | 'good' | 'weak' = 'good'): void { this.tell({ type: 'buzz', slot: i * 2, kind, quality }); }
  /** Two people box each other. */
  private get duel(): boolean { return this.human(0) && this.human(2); }
  /** `text` is good news for `team`, and `other` what the other one reads. Between two people each only reads their own. */
  private toast(text: string, team: 0 | 1, other?: string, big?: true): void { this.tell({ type: 'toast', text, team, ...(other !== undefined || this.duel ? { other: other ?? '' } : {}), ...(this.duel ? { each: true as const } : {}), ...(big ? { big } : {}) }); }
  /** What might help `i`, who was just hit. */
  private advise(i: 0 | 1, text: string): void { this.toast(text, this.duel ? i : ((1 - i) as 0 | 1)); }

  private happened(e: BoutEvent): void {
    const { bout } = this;
    switch (e.type) {
      case 'round': this.tell({ type: 'fx', name: 'bell' }, { type: 'toast', text: `Round ${bout.round}` }); return;
      case 'bell': if (bout.phase === 'rest') this.tell({ type: 'fx', name: 'bell' }); if (bout.phase === 'rest') this.tell({ type: 'toast', text: 'End of the round' }); this.tell({ type: 'round' }); return;
      case 'swing': this.tell({ type: 'fx', name: 'swish', data: { power: e.power } }); return;
      case 'tell': if (e.heavy) this.tell({ type: 'fx', name: 'warn' }); return;
      case 'tired': if (this.duel) this.toast('They are out of breath!', (1 - e.who) as 0 | 1, 'Out of breath!'); else this.toast('Out of breath!', (1 - e.who) as 0 | 1); return;
      case 'rope': this.tell({ type: 'fx', name: 'rope', data: { hard: clamp(e.hard / 3.5, 0, 1) } }); if (this.human((1 - e.who) * 2)) this.toast('Off the ropes: hit now!', (1 - e.who) as 0 | 1); return;
      case 'spent': if (this.human((1 - e.who) * 2) && this.puffs++ < 4) this.toast('Out of puff: hit now!', (1 - e.who) as 0 | 1); return;
      case 'dizzy': this.tell({ type: 'fx', name: 'dizzy' }); this.toast('Dizzy! One hard punch', (1 - e.who) as 0 | 1, 'You are dizzy! Punch to shake it off', true); return;
      case 'count': this.toast(String(e.n), this.best, `${e.n}${bout.two[1 - this.best]!.downs < FALLS && this.human((1 - this.best) * 2) ? ': punch!' : ''}`); this.tell({ type: 'fx', name: 'tick', data: { n: e.n } }); return;
      case 'up': this.rose(e.who, 'good'); this.tell({ type: 'fx', name: 'up' }); this.toast('Up again!', e.who); return;
      case 'past': return this.past(e);
      case 'land': return this.land(e);
      case 'down':
        this.best = (1 - e.who) as 0 | 1;
        this.tell({ type: 'round' });
        this.toast('Down!', this.best, bout.two[e.who].downs < FALLS ? 'Punch, punch to get up!' : 'Down for the third time', true);
        this.tell({ type: 'fx', name: 'down', data: { who: e.who, kind: e.kind, hand: e.hand, power: e.power } });
        this.buzz(e.who, 'splash');
        return;
      case 'over': {
        const to = this.best = bout.winner!;
        if (bout.how === 'ko') this.rose((1 - to) as 0 | 1, 'none');
        this.tell({ type: 'round' }, { type: 'fx', name: 'bell', data: { n: 3 } }, { type: 'fx', name: 'won' }, { type: 'toast', text: bout.how === 'ko' ? 'Knockout!' : 'On points', team: to, big: true }, { type: 'point', team: to });
        if (!this.goesOn) this.tell({ type: 'match', team: to });
      }
    }
  }
  /** For the record: which round it is, counted on through a run. */
  private get part(): number { return (this.run ? this.no! * this.cfg.length : 0) + this.bout.round; }
  /** For the record: what a punch came to, and what the one it came at did about it. */
  private keeps(e: Extract<BoutEvent, { type: 'past' | 'land' }>, came: string, hurt: number, did: string, theirs: string): void {
    const [a, d] = [this.bout.two[e.by], this.bout.two[1 - e.by]!], { p } = e, part = this.part;
    this.moved(e.by * 2, p.kind, came, { part, faced: 'faced' in e && e.faced ? e.faced : undefined, more: { hurt, breath: a.breath, secs: p.wind, power: p.power } }, p.f);
    if (this.human((1 - e.by) * 2)) this.moved((1 - e.by) * 2, did, theirs, { part, faced: p.kind, asked: p.hand === 'R' ? 'right' : 'left', late: -d.dodged, more: { lean: d.slip, secs: p.wind, power: p.power, hurt } });
  }
  private past(e: Extract<BoutEvent, { type: 'past' }>): void {
    this.keeps(e, 'past', 0, e.how === 'duck' ? 'duck' : 'lean', e.well ? 'perfect' : 'good');
    this.tell({ type: 'fx', name: 'past' });
    if (this.human((1 - e.by) * 2)) this.toast(e.well ? 'Perfect! Hit back!' : 'Now hit back!', (1 - e.by) as 0 | 1, 'It went past');
    else this.toast('Slipped it!', (1 - e.by) as 0 | 1);
  }
  private land(e: Extract<BoutEvent, { type: 'land' }>): void {
    const on = (1 - e.by) as 0 | 1, d = this.bout.two[on], theirs = this.human(on * 2), did = d.duck > 0.5 ? 'duck' : Math.abs(d.slip) > 0.3 ? 'lean' : 'guard';
    const clean = e.was === 'hit';
    this.keeps(e, clean ? (e.counter ? 'counter' : 'hit') : 'blocked', e.hurt, did, clean ? 'struck' : 'good');
    if (!clean) {
      this.tell({ type: 'fx', name: 'pad', data: { by: e.by, on, kind: e.kind, hand: e.hand, power: e.power, hurt: 0, counter: false, was: e.was } });
      if (e.was === 'broken') this.toast('Guard broken!', e.by, theirs ? 'Your guard broke!' : undefined);
      else if (!theirs && e.faced && STOPS[e.faced].includes(e.kind) && ++this.met[e.by].row >= 2 && this.met[e.by].told < 3) { Object.assign(this.met[e.by], { row: 0, told: this.met[e.by].told + 1 }); this.toast(GOES[e.faced], e.by); }
      this.buzz(e.by, 'blocked', 'weak');
      return this.buzz(on, 'block');
    }
    this.met[e.by].row = 0;
    const k = this.bout.two[e.by], hard = e.p.power >= HEAVY;
    const label = e.counter ? 'Counter!' : e.rope ? 'Off the ropes!' : k.combo === 4 ? 'Combo!' : hard && !theirs ? 'Hard!' : '';
    // The burst of light and the shake are only for the hard ones: a soft one would look like them.
    if (hard || label) this.tell({ type: 'hit', slot: e.by * 2, quality: hard || e.counter ? 'perfect' : 'good', label, hard, pos: this.mark(on, e.kind) });
    this.tell({ type: 'fx', name: 'blow', data: { by: e.by, on, kind: e.kind, hurt: Math.max(1, Math.round(e.hurt * POINTS)), counter: e.counter, hand: e.hand, power: e.power, was: 'hit' } });
    if (theirs && e.p.heavy && did === 'guard' && this.warned[on]++ < 2) this.advise(on, 'Too hard to guard: dodge!');
    if (theirs && e.p.heavy && did === 'duck' && this.below[on]++ < 3) this.advise(on, 'That came from below: lean aside!');
    // The hand feels how hard it was: a tap, a knock or a thump.
    this.buzz(e.by, 'cut', hard ? 'perfect' : e.p.power < SOFTLY ? 'weak' : 'good');
    this.buzz(on, 'struck', hard ? 'good' : 'weak');
  }
  /** For the record: whether whoever lay there got up in time, and how near they were. */
  private rose(i: 0 | 1, came: 'good' | 'none'): void { if (this.human(i * 2)) this.moved(i * 2, 'rise', came, { part: this.part, more: { need: this.bout.need(i), downs: this.bout.two[i].downs, pts: this.bout.two[i].beats } }); }
  /** About where a punch meets them. */
  private mark(i: 0 | 1, kind: Punch): Vec3 { const k = this.bout.two[i]; return v3(k.x + k.slip * 0.24 * Math.cos(k.turn), kind === 'body' ? 1.05 : 1.55 - k.duck * 0.3, k.z); }

  /** What there is to touch on the phones, and what they say. */
  private touches(): Pick<GameView, 'pads' | 'hows'> {
    const [pads, hows] = [new Map<number, Pad>(), new Map<number, readonly [string, string]>()], { bout } = this;
    for (const i of [0, 1] as const) {
      const slot = i * 2, k = bout.two[i];
      if (!this.human(slot)) continue;
      if (bout.phase === 'fight' || bout.phase === 'ready') pads.set(slot, { buttons: [{ id: 'duck', text: ['Hold to duck', 'Tahan: menunduk'], hold: true, main: true }] });
      if (k.state === 'down') hows.set(slot, ['Punch, punch, punch to get up!', 'Pukul, pukul, pukul untuk bangun!']);
      else if (k.state === 'stagger') hows.set(slot, ['You are dizzy! Punch to shake it off.', 'Kamu pusing! Pukul-pukul supaya sadar.']);
      else if (k.tired) hows.set(slot, ['Out of breath: your punches are weak. Wait a moment.', 'Kehabisan napas: pukulanmu lemah. Tunggu sebentar.']);
      else if (bout.phase === 'fight') hows.set(slot, ['Hit where the gloves are not. Harder hurts more. Tilt or hold to dodge.', 'Pukul yang tidak tertutup sarung. Lebih keras lebih sakit. Miringkan atau tahan untuk menghindar.']);
    }
    return { pads, hows };
  }

  get view(): GameView {
    const { bout, no } = this, { phase, round, two } = bout, winner = this.goesOn ? null : bout.winner, beaten = (no ?? 0) + Number(bout.winner === 0);
    const boxers = two.map((k, n): BoxerView => {
      const i = n as 0 | 1, p = k.punch, me = this.human(i * 2), theirs = this.human((1 - i) * 2), d = two[1 - i]!;
      const stopped = p !== null && (p.done ? p.done === 'guard' : theirs ? d.covers && !p.heavy : d.state === 'up' && (d.shell > 0 || bout.opens(i) !== 'now') && STOPS[d.guard].includes(p.kind));
      return {
        slot: i * 2, x: k.x, z: k.z, vx: k.vx, vz: k.vz, turn: k.turn, life: Math.max(0, k.hp / k.most), breath: k.breath / 100, tired: k.tired, guard: me || k.shell > 0 ? 'tight' : k.guard, covers: me ? k.covers : k.state === 'up' && k.open <= 0 && !p, slip: k.slip, duck: k.duck, load: k.load && { ...k.load },
        hand: me && !p ? { x: this.held[i].x, y: this.held[i].y } : { x: 0, y: 0 }, punch: p ? { kind: p.kind, hand: p.hand, t: p.t, wind: p.wind, from: p.from, power: p.power, heavy: p.heavy, feint: p.feint, stopped } : null, hurt: k.hurt && k.hurt.was !== 'guard' ? k.hurt.t : 9,
        state: k.state, since: k.since, downs: k.downs, open: k.open, beats: me && k.state === 'down' ? Math.min(1, k.beats / bout.need(i)) : null,
      };
    }) as [BoxerView, BoxerView];
    const scene: BoxView = { phase, since: bout.since, round, rounds: bout.rounds, left: bout.left, boxers, opens: [bout.opens(0), bout.opens(1)], winner: bout.winner, best: this.best, rate: bout.rate, foe: no === null ? null : { no, of: this.run ? FOES.length : null } };
    return {
      phase, serveWaitSlot: null, atServeBoundary: phase === 'ready' || phase === 'rest', paused: this.paused,
      players: two.map((k, i) => ({ slot: i * 2, team: i as 0 | 1, pos: v3(k.x, 0, k.z), swinging: 0, owner: false })),
      scoreLabel: `Round ${round}`, hudScore: { games: null, points: [String(two[1].downs), String(two[0].downs)], serving: 0 }, resultLabel: this.run ? `${beaten} of ${FOES.length} beaten` : `${two[1].downs}\u2013${two[0].downs}`, winner,
      ...(this.run ? { progress: { done: beaten, of: FOES.length } } : {}), ...(winner === null || no === null || (winner === 0 && !this.run) ? {} : { title: winner === 0 ? 'All three are beaten!' : `${FOES[no]!.name} wins!` }), ball: null, contact: null, landing: null, threat: null, scene, ...this.touches(),
    };
  }
}
/** A push whose tip comes down so far meanwhile, deg, is meant for the stomach: that is how people hit there, and not with a swing down. Of 49 pushes ten did, and the rest hardly (2027-01-01). */
const LOW_PUSH = 9;
/** To the left is the right hand's hook, as it comes round from the right. */
export function punchOf(f: Flick): [Punch, Hand?] {
  if (f.push) return [(f.dip ?? 0) >= LOW_PUSH ? 'body' : 'straight'];
  if (f.way === 'left') return ['hook', 'R'];
  if (f.way === 'right') return ['hook', 'L'];
  return [f.way === 'up' ? 'upper' : 'body'];
}
/** Which punch a held key winds up for. */
function loadOf(i: Extract<PlayerInput, { kind: 'keys' }>): Punch | null {
  if (i.pull) return 'straight';
  const f = i.x || i.y ? flickOf({ kind: 'cut', x: i.x, y: i.y, strength: 1 }) : null;
  return f && punchOf(f)[0];
}
