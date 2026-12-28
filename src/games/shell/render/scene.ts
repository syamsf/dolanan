import { AdditiveBlending, Group, Mesh, MeshBasicMaterial, TorusGeometry, Vector3, type Quaternion } from 'three';
import { FULL_VIEW, type View } from '../../../core/follow.ts';
import type { CameraPose, GameEvent, OwnScene, Sky, SoundCue } from '../../../core/game.ts';
import { reducedMotion } from '../../../core/motion.ts';
import { clamp, smooth } from '../../../core/render/ease.ts';
import { createRng } from '../../../core/rng.ts';
import { TIMES, type ShellView } from '../match.ts';
import { MASKS, type ItemKind, type Look, type MaskId, type ShellKind, type Sort, type Special } from '../rules.ts';
import { BLACK, CHARMS, type CharmId } from '../charms.ts';
import { DAWN } from '../run.ts';
import { clack, soundOf, Undertone } from '../sound.ts';
import { WORDS } from '../words.ts';
import { tell, tongue } from '../../../core/lang.ts';
import { Air } from './air.ts';
import { fromSeat, fromSide } from './around.ts';
import { charmTag } from './charms.ts';
import { Cloth } from './cloth.ts';
import { Cuffs } from './cuffs.ts';
import { TableCamera, type Pose } from './camera.ts';
import { Gun, GUN } from './gun.ts';
import { HeldGun } from './held.ts';
import { Loading } from './loading.ts';
import { EDGE, Loose, Thing } from './loose.ts';
import { LYING } from './items.ts';
import { lid } from './items12.ts';
import { MAKE } from './made.ts';
import { lampPlace, lie, Places } from './lying.ts';
import { mask, SKULL } from './masks.ts';
import { Offer } from './offer.ts';
import type { Mood } from '../dealer.ts';
import { byOne, seenFrom } from '../views.ts';
import { besideOf, planOf, sideOf, type Plan } from './plan.ts';
import { Rack } from './rack.ts';
import { Room } from './room.ts';
import { angleOf, farOf, isFirst, local, localOf, nth, seatsOf, towards, turned, world, worldOf, type Player, type Seats, type Who } from './seats.ts';
import { rest, SEAT, Sitter, TOP } from './sitter.ts';
import { Stall, type Shown } from './stall.ts';
import { FUSE, Traps } from './traps.ts';
import { Adding } from './uses/adding.ts';
import { USES } from './uses/all.ts';
import { shutBy } from './uses/cuffing.ts';
import { MOUTH } from './uses/opening.ts';
import { Sawing } from './uses/sawing.ts';
import type { DrawnMove, Use } from './uses/use.ts';
import { barrelEnd, blangkon, glow, lampBowl, shell, SHELL_SIZE } from './things.ts';

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
/** The night around the theatre. It has no light of its own. */
const NIGHT: Sky = { background: '#0d0a24', fogNear: 2.5, fogFar: 22 };
const LOOKS = [
  { skin: '#c98a5e', hair: '#4b2a19', eyes: '#5a341c', dye: '#ff6a2b' },
  { skin: '#b9794c', hair: '#1c1518', eyes: '#2b1a10', dye: '#4a2470' },
] as const;
/** Friends: how the others look, and what each wears, by the order of their slots. */
const FRIENDS = [
  { skin: '#e3ab84', hair: '#2a1a14', eyes: '#3a5a3a', dye: '#2f7fd0' }, { skin: '#d9a27c', hair: '#6b3a20', eyes: '#3f6b58', dye: '#2f9a55' }, { skin: '#a9693f', hair: '#17110f', eyes: '#2b1a10', dye: '#e0a52a' },
] as const;
const DYES = [LOOKS[0].dye, ...FRIENDS.map((f) => f.dye)] as const;
/** What he wears where the player sat. */
const GUEST = '#2c6e63';
/** The second mask, at the side of his head: rad. */
const ASKEW = { size: 1.07, turn: -1.5, tilt: 0.12 } as const;
/** At a bang the picture stands still for so long, s, and goes on from this slow, at such a rate. The match knows nothing of it. */
const STOP = { sec: 0.085, slow: 0.02, rate: 7 } as const;
/** The match has not moved for so long, s: it is paused. (Pictures may come faster than its steps.) */
const PAUSED = 0.05;
/** The player drums on the table when they take this long, s. */
const WAITS = 7;
/** To saw, the camera comes closer once the gun is so far off its stand. */
const NEAR = 0.6;
/** How large a thing on the table is drawn. */
const SIZE = 1.15;
const RODS = { shell: { r: 0.025, half: 0.034 }, barrel: { r: 0.019, half: 0.081 }, cuffs: { r: 0.012, half: 0.05 } } as const;
/** Things are dealt from so far into `deal` on, one after the other, s. */
const DEALS = 0.3;

/** He takes the mask before his face from so far into `mask` on, for so long, s. */
const PUTS_ON = { from: 0.45, sec: 0.75 } as const;
/** The camera is at the stall after so long, s: from then on the table is not drawn. */
const THERE = 0.9;
/** Chili in the eyes is rubbed for so long, s, and again after so long, until the next load. */
const RUBS = { first: 2.2, again: 1.1, every: 5.5 } as const;
/** In place of the id of a thing that is a secret. */
const SECRET = -7;
/** The round is over and something else goes on: whoever lost it sits up again, but at the end of a run. */
const sitsUp = ({ phase, tale }: ShellView): boolean => phase.name === 'bargain' || phase.name === 'ask' || (phase.name === 'tale' && tale?.moment !== 'lost');
/** Somebody turns on their stool to whoever they aim at, and back, so fast, each second. */
const TURNS = 5.5;
/** They let go of the gun when it is so near its stand, 0..1. */
const LEAVES = 0.25;
/** Dalang's hand comes with what nobody is to see from here, seen from his seat. */
const HIDDEN = [-0.24, TOP, -0.36] as const;
/** The shadows dance for so long when a round is won, s. */
const DANCE = 2.6;

/** The ring of an echo: how wide it is at first and in the end, m, and for how long it is seen, s. */
const RING = { from: 0.05, to: 0.55, sec: 0.95 } as const;
const ring = (): Mesh => {
  const o = new Mesh(new TorusGeometry(1, 0.035, 8, 48), new MeshBasicMaterial({ color: '#b98aff', transparent: true, opacity: 0.8, blending: AdditiveBlending, depthWrite: false }));
  o.name = 'ring';
  return o;
};
const [WHITE, HONEY] = ['#f4f2ff', '#ffb52e'] as const;

/** Something is on its way into a bag. */
const goesIn = ({ o }: Thing): boolean => o.name.startsWith('goes in');

type Lamp = ReturnType<typeof lampBowl>;
const poseOf = ({ at, look, fov }: ReturnType<Stall['eye']>): Pose => ({ at: at.toArray(), look: look.toArray(), fov });

/** What a friend thinks of it. */
function faceOf({ aim, phase, friends, seats }: ShellView, slot: number): Mood {
  const { name } = phase;
  if (name === 'aim') return aim?.at === slot ? 'afraid' : seats.length < 3 || aim?.by === slot ? 'sure' : 'think';
  if (name === 'over' && friends && seats.length > 2) return friends.wins[seats.findIndex((s) => s.slot === slot)] === Math.max(...friends.wins) ? 'glad' : 'hurt';
  if (name === 'won' || name === 'over') return seats.find((s) => s.lamps > 0 || s.dark)?.slot === slot ? 'glad' : 'hurt';
  return friends && name === 'turn' ? 'think' : 'calm';
}

/** A shadow theatre at night, seen from the player's own seat. It draws what the match says, and decides nothing. */
export class ShellScene implements OwnScene {
  readonly root = new Group();
  readonly sky = NIGHT;
  readonly film = { tone: 'aces', exposure: 1.2, near: 0.03 } as const;
  private readonly me = new Sitter(LOOKS[0], true);
  private readonly dalang = new Sitter(LOOKS[1], false);
  private readonly friends = FRIENDS.map((f) => new Sitter(f, false));
  /** Those who play, by the order of the seats: the one at the front, and across from them Dalang; or friends. */
  sitters: readonly Sitter[] = [this.me, this.dalang];
  /** Who sits where. */
  private seats: Seats = seatsOf(1, 0);
  /** It is seen with the eyes of the first one; else from the side, by both. */
  eyes = true;
  private seen: View = FULL_VIEW[0]!;
  readonly sitter = (w: Who): Sitter => this.sitters[nth(w)] ?? this.dalang;
  /** Where Dalang sits, who loads. */
  get loader(): Who { return this.seats.dalang; }
  /** Where everyone else does. */
  get players(): readonly Who[] { return this.seats.players; }
  readonly gun = new Gun();
  readonly hold = new HeldGun(this.gun);
  readonly loose = new Loose();
  readonly loading = new Loading();
  readonly air = new Air();
  private readonly sawing = new Sawing();
  private readonly room = new Room();
  private readonly rack = new Rack();
  readonly traps = new Traps();
  readonly stall = new Stall();
  /** The story is told there. */
  private readonly cloth = new Cloth();
  private readonly hat = blangkon();
  /** What he holds out for a lamp. */
  private readonly offer = new Offer();
  /** The echo: a ring that goes out from the gun, and its gleam until the next shot. */
  private readonly ring = ring();
  private readonly gleam = glow('#a45bff', 0.5, 0);
  private rung = Infinity;
  /** What Dalang has before his face. */
  readonly face = new Group();
  private readonly lens = new TableCamera();
  private readonly table = new Group();
  private things = new Map<number, { thing: Thing; by: Player }>();
  private readonly places = Array.from({ length: 4 }, () => new Places());
  private lamps: { who: Player; no: number; bowl: Lamp }[] = [];
  /** How many lamps burn before each. */
  private lit: number[] | null = null;
  private load = 0;
  /** How many empty shells lie there. */
  private spent = 0;
  private readonly uses = new Map(Object.entries(USES).map(([kind, make]): [string, Use] => [kind, make()]));
  /** One of everything that only comes during a match, never seen: so it is drawn once before, and the first thing dealt does not make the picture stop. */
  private readonly samples = new Group();
  /** What is in somebody's hand, and the lamp they mean to light. */
  private inHand: { id: number; by: Player; thing: Thing; use: Use | null; wick: Vector3 } | null = null;
  /** What somebody's hand has let go of in this very picture, and how it was held until then: what happened is told only after the picture. */
  private dropped: { id: number; by: Player; thing: Thing; at: Vector3; q: Quaternion; goal: Sitter['goal'] } | null = null;
  /** What was in somebody's hand when a firecracker flew at it: it is there until that goes off. */
  private fused: { id: number; by: Player; t: number; goal: Sitter['goal'] } | null = null;
  private readonly cuffs = Array.from({ length: 4 }, () => new Cuffs());
  private plan: Plan | null = null;
  private last: ShellView | null = null;
  private t = 0;
  /** How much time went by in the picture for the last one, s, and how long the match has stood still. */
  private dt = 0;
  private stood = 0;
  private stop = 0;
  private slow = 1;
  private readonly rng = createRng(21);
  private readonly under = new Undertone();
  /** What was heard since it was asked last. */
  private heard: SoundCue[] = [];

  constructor() {
    this.cuffs.forEach((c, i) => { c.root.name = `cuffs ${i}`; });
    this.loose.onClack = (hard) => { this.heard.push(clack(hard)); };
    const { me, dalang: him, friends, hat } = this;
    for (const [s, w] of [[me, 0], [him, 1], ...friends.map((f) => [f, 1] as const)] as const) this.sits(s, w);
    for (const f of friends) f.root.visible = false;
    hat.name = 'hat';
    hat.position.y = 0.175;
    him.wear(hat);
    him.wear(this.face);
    this.loading.seat(this.seats);
    this.room.seat(this.seats);
    this.samples.visible = false;
    this.samples.add(lampBowl().o, ...Object.values(MAKE).map((make) => make()), ...(['live', 'blank', 'dark', 'gold', 'salt', 'honey', 'echo'] as const).map((kind) => shell(kind)), ring(), glow('#a45bff', 0.5, 0), lid(), ...[...this.uses.values()].flatMap((u) => u.props ?? []), ...[...CHARMS, ...BLACK].map(charmTag), ...MASKS.map(mask), this.stall.samples);
    this.table.add(this.traps.root);
    this.ring.visible = this.gleam.visible = false;
    this.gleam.name = 'gleam';
    this.gleam.position.set(0, 0.02, -0.18);
    this.gun.root.add(this.gleam);
    this.root.add(this.samples, this.room.root, this.stall.root, me.root, him.root, ...friends.map((f) => f.root), this.gun.root, this.loose.root, this.loading.root, this.air.root, this.rack.root, this.offer.root, this.cloth.root, this.ring, this.table, ...this.cuffs.map((c) => c.root));
  }

  private sits(s: Sitter, w: Who): void {
    s.root.position.copy(worldOf(s, w, v3(0, 0, 0)));
    s.root.rotation.y = angleOf(w) + s.turn;
  }

  from(view: View): void { this.seen = view; }
  /** Who sits where: against Dalang, or friends, from the side or from the seat of one of them. */
  private seat(v: ShellView, eyes: boolean): void {
    const n = v.friends ? v.seats.length : 1;
    const slot = v.seats[0]!.slot;
    /** Whoever looks, by the order of the slots. */
    const own = v.seats.filter((s) => s.slot < slot).length;
    const seats = seatsOf(n, eyes ? own : null);
    if (seats === this.seats && eyes === this.eyes) return;
    if (n > 2 || this.seats.players.length > 2) this.clears();
    Object.assign(this, { seats, eyes });
    // Everyone looks the same on every screen, but for whoever looks: the one at the front of the first has the place of that one.
    this.sitters = n === 1 ? [this.me, this.dalang] : seats.players.map((_, i) => (i === 0 ? this.me : this.friends[((own + i) % n || own) - 1]!));
    this.sits(this.dalang, seats.dalang);
    this.me.own = eyes;
    for (const s of [this.me, ...this.friends, this.dalang]) s.reset();
    this.sitters.forEach((s, i) => {
      s.close = n > 2;
      this.sits(s, seats.players[i]!);
    });
    this.loading.seat(seats);
    this.room.seat(seats);
    this.loose.edge = EDGE * seats.table;
    this.lens.out = seats.table > 1 ? farOf(seats.players[0]!) - SEAT : 0;
    this.lens.cut();
  }
  /** What lies on the table has another place now. */
  private clears(): void {
    for (const id of [...this.things.keys()]) this.forget(id);
    for (const { bowl } of this.lamps) bowl.o.removeFromParent();
    this.lamps = [];
    this.lit = null;
    this.traps.reset();
    this.inHand?.use?.props?.removeFromParent();
    this.inHand = this.dropped = this.fused = null;
    for (const c of this.cuffs) c.reset();
    this.hold.reset();
    this.last = null;
  }
  /** Where whoever plays that slot sits. */
  private readonly who = (slot: number, { seats } = this.last!): Player => this.seats.players[Math.max(0, seats.findIndex((s) => s.slot === slot))]!;

  /** How many lamps burn before each: first the one who looks. */
  get burning(): readonly number[] { return this.lit ?? [0, 0]; }

  /** How many lamps stand on the table, lit or not. */
  get bowls(): number { return this.lamps.length; }

  /** The lamp somebody means to light now. */
  get wick(): Vector3 | null { return this.inHand?.wick ?? null; }

  update(view: unknown, passed: number): void {
    const v = seenFrom(view as ShellView, this.seen);
    this.seat(v, byOne(v, this.seen));
    const calm = reducedMotion();
    const dt = this.dt = this.passed(v, passed);
    this.heard.push(...this.under.hear(v, dt === 0 ? 0 : passed));
    if (dt === 0) return;
    this.t += dt;
    const { me, dalang: him } = this;
    const p = this.plan = planOf(v, this.loader, this.players);
    if (this.players.length > 2) this.turns(v, p, dt);
    this.takeUp(v);
    this.layOut(v);

    this.burn(dt);
    this.masks(v, calm);
    this.tells(v, dt, calm);

    const { move } = v;
    const { inHand } = this;
    this.gun.sawn = v.sawn;
    const kind = v.chalk?.kind ?? (move?.part === 'chalk' && move.says !== 'hidden' ? move.says : null);
    this.gun.chalk.word = kind && tell(WORDS, { key: `c_${kind}` }, tongue().lang);
    if (kind) this.gun.chalk.done = v.chalk ? 1 : move!.k;
    this.gun.back = move?.job === 'pump' ? clamp(-move.along * 1.1, 0, 1) : (move && inHand?.use?.back?.(move, v.inGun)) ?? 0;
    const saws = p.held?.how === 'sawing' && move ? { by: p.held.by, move, saw: inHand?.thing ?? null } : null;
    if (saws === null) {
      this.sawing.reset();
      this.gun.cut = 0;
    }
    this.hold.update(p, this.sitter, saws ? this.sawing.lie(saws.by, saws.move) : p.held?.how === 'loading' ? this.loading.lie(p.held.by) : (p.held && inHand?.use?.lie?.(p.held.by)) ?? null, dt);
    this.room.stand.rotation.y = this.hold.stand;
    this.gun.update(dt);

    for (const w of this.players) this.pose(w, v, p);
    if (v.friends) this.host(v, p);
    const holds = this.offer.before(v, dt);
    if (holds) him.goal.R = holds;
    this.loading.before(v, p, this.sitter, this.loose, this.gun.root, this.hold, inHand?.thing.home ?? null, dt);
    if (saws) this.sawing.before(saws.by, this.sitter(saws.by), saws.move, saws.saw?.o ?? null, this.gun, this.hold, dt);
    const drawn: DrawnMove | null = move && inHand?.use ? {
      ...move, wick: inHand.wick, port: this.onGun(v3(0, 0.012, 0.012)), taken: this.things.get(move.take ?? -1)?.thing ?? null,
      gun: this.gun, hold: this.hold, shells: v.inGun, ball: this.loading.ball, traps: this.traps, n: v.used?.kind === 'dice' ? v.used.n ?? null : null, to: move.at === null ? null : this.who(move.at, v),
      told: (isFirst(inHand.by) && v.used?.id === move.id && v.known.find((x) => x.place === v.used!.place)) || null,
    } : null;
    if (drawn) inHand!.use!.goals(inHand!.by, this.sitter(inHand!.by), inHand!.thing, drawn, dt);
    me.update(this.t, dt);
    him.update(this.t + 2.1, dt);
    this.friends.forEach((f, i) => { if (this.sitters.includes(f)) f.update(this.t + 4.3 + i * 1.7, dt); });
    // What is held comes after the hands: otherwise it would slip through the fingers.
    this.loading.after(this.sitter, dt);
    if (saws?.saw) {
      this.sawing.after(saws.by, this.sitter(saws.by), saws.saw.o);
      if (this.sawing.dust(saws.by, saws.move, this.air, dt)) this.lens.shake(0.08);
    }

    if (drawn) inHand!.use!.follow(inHand!.by, this.sitter(inHand!.by), inHand!.thing, drawn, this.air);
    this.fallen(inHand?.use);
    this.tie(v, dt);

    this.loose.update(dt);
    for (const [id, { thing }] of this.things) {
      const gone = thing.state === 'held' && goesIn(thing);
      if (gone) this.air.puff(thing.o.position, 4, 0.05, 0.4, '#8a7fa8');
      if (gone || !thing.update(dt)) this.forget(id);
      if (thing.struck > 0) this.heard.push(clack(thing.struck));
      thing.struck = 0;
    }
    for (const { who, no, bowl } of this.lamps) bowl.set(no < this.lit![nth(who)]!, this.t + no * 2 + nth(who));
    this.rack.update(this.t, dt, calm);
    this.offer.after(him, this.rack, v.bargain, this.t, calm);
    this.rack.without(this.offer.flying);
    this.echoes(v, dt, calm);
    this.air.update(dt);
    this.room.lit = this.burning;
    this.room.dark = v.seats.map((s) => s.dark);
    this.room.update(dt, calm);
    this.stall.update(v.stall || v.market ? { goods: v.stall?.goods ?? [], focus: v.focus, masks: v.masks?.ids ?? [], friends: v.market && this.atStall(v) } : null, dt, calm, tongue().lang, this.stall.lit > 0 || v.stall || v.market ? this.room.flash : undefined);
    this.heard.push(...this.stall.noises().map(clack));
    const there = v.phase.name !== 'stall' || v.phase.t < THERE;
    for (const o of [me.root, this.gun.root, this.room.stand, this.loose.root, this.loading.root, this.table]) o.visible = there;
    this.offer.root.visible &&= there;
    // After dawn his chair is empty, until somebody takes it.
    for (const f of this.friends) f.root.visible = there && this.sitters.includes(f);
    him.root.visible = there && !(v.beaten && v.night === DAWN && !v.seat);
    for (const o of [this.rack.root, ...this.cuffs.map((c) => c.root)]) o.visible &&= there;
    this.last = v;
  }

  /** Friends at the stall, in the same order on every screen. */
  private atStall({ seats, friends, market }: ShellView): NonNullable<Shown['friends']> {
    return seats.map((s, i) => ({ slot: s.slot, name: friends!.names[i]! })).sort((a, b) => a.slot - b.slot).map((s, i) => ({ ...s, dye: DYES[i]! })).filter(({ slot }) => market!.there.includes(slot)).map(({ slot, name, dye }) => ({ name, dye, ready: market!.ready.includes(slot) }));
  }

  /** The ring grows and is gone; the gun gleams as long as the echo waits. */
  private echoes({ echo }: ShellView, dt: number, calm: boolean): void {
    const { ring: o, gleam } = this;
    this.rung += dt;
    const k = this.rung / RING.sec;
    o.visible = k < 1;
    if (o.visible) {
      o.scale.setScalar(calm ? RING.to * 0.4 : RING.from + (RING.to - RING.from) * (1 - (1 - k) ** 2));
      (o.material as MeshBasicMaterial).opacity = 0.8 * (1 - k);
    }
    const m = gleam.material;
    m.opacity += ((echo ? 0.42 + (calm ? 0 : 0.12 * Math.sin(this.t * 4)) : 0) - m.opacity) * Math.min(1, dt * 14);
    gleam.visible = m.opacity > 0.02;
  }

  /** The mask of the night is on the cloth until he puts it on. */
  private masks({ masks: all, phase }: ShellView, calm: boolean): void {
    const { face } = this;
    const ids = all?.on ? all.ids : [];
    const now = ids.join();
    if (now !== (face.userData.now ?? '')) {
      face.userData.now = now;
      face.clear();
      ids.forEach((id, i) => {
        const o = mask(id);
        if (i > 0) { // askew, at the side of his head, over the edge of the first
          o.scale.setScalar(ASKEW.size);
          o.rotation.set(0, ASKEW.turn, ASKEW.tilt, 'YXZ');
        }
        face.add(o);
      });
    }
    const k = phase.name !== 'mask' ? 1 : calm ? Number(phase.t > PUTS_ON.from) : clamp((phase.t - PUTS_ON.from) / PUTS_ON.sec, 0, 1);
    face.visible = ids.length > 0 && k > 0;
    face.position.set(0, SKULL.y - 0.14 * (1 - smooth(k)), SKULL.z - 0.3 * (1 - smooth(k)));
    this.room.masks = all && (!all.on || k === 0) ? all.ids : [];
  }

  /** The shadow in pieces, the morning, and who sits where. */
  private tells(v: ShellView, dt: number, calm: boolean): void {
    const { night, shadow, seat, tale } = v;
    this.cloth.update(v, dt, calm);
    const { me, dalang: him } = this;
    him.throws = night === null;
    me.throws = !this.eyes || (night !== null && shadow === 3 && this.cloth.empty);
    const dawn = night !== null && !seat && night >= DAWN && v.stall === null;
    this.room.sun = dawn ? (v.beaten ? 1 : 0.55) : 0;
    this.room.hill = tale?.moment !== 'freed'; // it would stand in the way of whoever runs
    this.hat.visible = !seat;
    if (v.friends) {
      const slots = v.seats.map((x) => x.slot).sort((a, b) => a - b);
      this.sitters.forEach((s, i) => { s.dye = DYES[slots.indexOf(v.seats[i]!.slot)]!; });
    } else me.dye = LOOKS[seat ? 1 : 0].dye;
    him.dye = seat ? GUEST : LOOKS[1].dye;
  }

  /** How much time goes by in the picture: none while the match is paused, and next to none at a bang. */
  private passed(v: ShellView, real: number): number {
    this.stood = v.t === this.last?.t ? this.stood + real : 0;
    if (this.stood > PAUSED) return 0;
    if (this.stop > 0) {
      this.stop -= real;
      this.slow = STOP.slow;
    } else this.slow += (1 - this.slow) * (1 - Math.exp(-real * STOP.rate));
    return Math.max(1e-4, real * this.slow);
  }

  /** What lies on the table: the shells of a new load, the things of each, and their lamps. */
  private layOut(v: ShellView): void {
    if (v.load !== this.load || v.spent < this.spent) this.loose.clear(); // a new round begins without a load
    if (v.load !== this.load && v.phase.name === 'drop') this.drop(v.shown);
    this.load = v.load;
    this.spent = v.spent;
    v.seats.forEach((seat, i) => {
      const w = this.players[i]!;
      const places = this.places[i]!.keep(seat.items.map((x) => x.id), w);
      const dealt = v.dealt.find((d) => d.slot === seat.slot)?.ids ?? [];
      for (const { id, kind } of seat.items) {
        const { at, size } = lie(w, places.get(id)!, seat.items.length);
        const now = this.things.get(id);
        if (now) {
          now.by = w;
          now.thing.up = v.focus === `item:${id}` || v.focus === `take:${id}`;
          now.thing.belongs(at, size * SIZE);
        } else if (v.phase.name !== 'deal' || v.phase.t >= DEALS + dealt.indexOf(id) * TIMES.thing) this.put(id, kind, w, at, size * SIZE, v.move?.part === 'bag' && v.move.by === seat.slot);
      }
      this.lamps = this.lamps.filter(({ who, no, bowl }) => {
        if (who !== w || no < seat.max) return true;
        bowl.o.removeFromParent(); // of a match before this one
        return false;
      });
      for (let no = this.lamps.filter((l) => l.who === w).length; no < seat.max; no++) {
        const bowl = lampBowl();
        bowl.o.scale.setScalar(1.1);
        bowl.o.position.copy(lampPlace(w, no));
        this.lamps.push({ who: w, no, bowl });
        bowl.o.name = `lamp ${i} ${no}`;
        this.table.add(bowl.o);
      }
      for (let no = seat.lamps; no < (this.lit?.[i] ?? 0); no++) this.air.puff(lampPlace(w, no).add(v3(0, 0.09, 0)), 4, 0.05, 0.3, '#b9a9c4');
      this.sitters[i]!.out = seat.max > 0 && seat.lamps === 0 && !seat.dark && v.aim?.by !== seat.slot && !sitsUp(v) && !(this.eyes && this.players.length > 2 && i === 0); // whoever shot themselves still pumps; and nobody looks at their own back
    });
    this.lit = v.seats.map((s) => s.lamps);
    const there = new Set(v.seats.flatMap((s) => s.items.map((x) => x.id)));
    for (const [id, { thing, by }] of this.things) {
      if (there.has(id) || v.move?.id === id || thing.state === 'gone' || thing.state === 'flies' || this.fused?.id === id || goesIn(thing)) continue;
      if (!thing.o.visible || v.move?.secret) { // it is on somebody's wrists, or under a cloth: nobody is to see which it was
        this.forget(id);
        continue;
      }
      if (v.move?.part === 'bag' && this.who(v.move.by, v) === by) { // into the bag with it
        thing.o.name = `goes in ${id}`;
        thing.flip(world(by, MOUTH), 0.16);
        continue;
      }
      thing.toss(turned(by, v3(0.5 + 0.5 * this.rng(), 0, 1.6)).setY(2.1)); // used up: over the shoulder with it
    }
    const lays = v.move && (v.move.part === 'mirror' || v.move.part === 'cracker' || v.move.part === 'doll') ? this.who(v.move.by, v) : null;
    this.traps.update(v.seats, lays, this.air, this.dt, this.players);
    this.rack.hang(v.charms.map((c) => c.id));
    this.rack.stand(v.own);
    this.rack.root.visible = v.charms.length + v.own.length > 0;
  }

  private put(id: number, kind: ItemKind, by: Player, at: Vector3, size: number, fromBag = false): void {
    const o = MAKE[kind]();
    o.name = `item ${id}`;
    o.userData.kind = kind;
    const thing = new Thing(o, at, angleOf(by) + (LYING[kind] ?? 0) + (((id * 7) % 5) - 2) * 0.05, size, this.rng);
    if (this.last) thing.fall(fromBag ? world(by, MOUTH) : v3((this.rng() - 0.5) * 0.2, TOP + 0.55, (this.rng() - 0.5) * 0.2));
    this.things.set(id, { thing, by });
    this.table.add(o);
  }

  private forget(id: number): void {
    this.things.get(id)?.thing.o.removeFromParent();
    this.things.delete(id);
  }

  /** Somebody takes a thing into their hand, or lets go of it. */
  private takeUp({ move, seats }: ShellView): void {
    const was = this.inHand;
    this.dropped = null;
    if ((move?.secret ? SECRET : move?.id ?? null) === (was?.id ?? null)) return;
    if (was) {
      const { thing, use, id, by } = was;
      const { o } = thing;
      const { goal } = this.sitter(by);
      this.dropped = { id, by, thing, at: o.visible || use instanceof Adding ? o.position.clone() : this.sitter(by).palm('R').at, q: o.quaternion.clone(), goal: { R: goal.R, L: goal.L } };
      const left = seats.some((s) => s.items.some((x) => x.id === id));
      use?.leave?.(thing, !left);
      this.fallen(use);
      if (thing.state === 'held' && left) thing.letGo();
      use?.props?.removeFromParent();
    }
    this.inHand = null;
    if (!move) return;
    const i = seats.findIndex((x) => x.slot === move.by);
    const by = this.players[i]!;
    const hidden = (): { thing: Thing; by: Player } => ({ thing: new Thing(new Group(), world(by, v3(...HIDDEN)), 0, 1, this.rng), by });
    const now = move.secret ? hidden() : this.things.get(move.id ?? -1);
    if (!now) return;
    now.thing.state = 'held';
    const kind = move.job as ItemKind;
    const use = this.uses.get(kind) ?? null; // the saw needs the gun too, and is drawn by itself
    use?.reset();
    if (use?.props) this.root.add(use.props);
    const { lamps, max } = seats[i]!;
    this.inHand = { id: move.secret ? SECRET : move.id!, by, thing: now.thing, use, wick: lampPlace(by, Math.min(lamps, max - 1)).add(v3(0, 0.07, 0)) };
  }

  private fallen(use: Use | null | undefined): void {
    for (const { o, v, spin, r, half } of use?.drops?.splice(0) ?? []) this.loose.add(o, o.position.clone(), v, spin, r, half);
  }

  /** Handcuffs: on their way to somebody's wrists, on them, or falling off. */
  private tie(v: ShellView, dt: number): void {
    this.cuffs.forEach((c, i) => {
      const [seat, a] = [v.seats[i], this.sitters[i]];
      if (!seat || !a) return;
      const coming = v.move?.job === 'cuffs' && v.move.at === seat.slot ? shutBy(v.move.k) : 0;
      const off = c.update(a, a.out ? 0 : seat.tied === 'tied' ? 2 : coming, (v.move ? this.sitter(this.who(v.move.by, v)) : this.sitters[i ? 0 : 1]!).palm('R').at, dt);
      if (off) this.loose.add(off, off.position.clone(), turned(this.players[i]!, v3(-0.1, 1, -0.7)), 7, RODS.cuffs.r, RODS.cuffs.half);
    });
  }

  private drop(kinds: ShellView['shown']): void {
    kinds.forEach((k, i) => {
      const row = v3((i - (kinds.length - 1) / 2) * 0.075 + (this.rng() - 0.5) * 0.02, TOP + 0.3 + i * 0.05, 0.155 + (this.rng() - 0.5) * 0.05);
      if (this.players.length > 2) row.z += 0.03; // around the stand, inside all lamps
      const at = this.eyes ? row : turned(3, row); // before whoever looks
      this.shellAt(k, at, v3(0, -0.9, (this.rng() - 0.5) * 0.15), 1);
    });
  }

  private shellAt(kind: ShellView['shown'][number], at: Vector3, v: Vector3, spin: number): void {
    const o = shell(kind === 'hidden' ? 'dark' : kind);
    o.name = 'shell';
    o.userData.kind = kind;
    o.scale.setScalar(SHELL_SIZE);
    o.rotation.set((this.rng() - 0.5) * 0.3, 0, (this.rng() - 0.5) * 0.3);
    this.loose.add(o, at, v, spin, RODS.shell.r, RODS.shell.half);
  }

  /** What someone's hands do who has nothing else to do, or the gun. */
  private pose(w: Player, v: ShellView, p: Plan): void {
    const i = nth(w);
    const [a, seat, first, larger] = [this.sitters[i]!, v.seats[i]!, isFirst(w), this.players.length > 2];
    const { hold } = this;
    a.goal = { R: rest('R'), L: rest('L') };
    a.goal.R.at.z = a.goal.L.at.z = seat.items.length > 4 ? -0.3 : -0.4; // not on the second row
    if (larger) for (const [S, s] of [['R', 1], ['L', -1]] as const) a.goal[S].at.set(s * 0.315, TOP + 0.014, -0.29);
    const his = w === 1 && !v.friends;
    if (his) {
      a.goal.R.at.set(0.16, TOP + 0.014, -0.35);
      a.goal.L.at.set(-0.2, TOP + 0.014, -0.33);
    }
    const mine = p.held?.by === w && (hold.by === w || hold.by === null) ? p.held : null;
    if (mine) a.goal = { R: hold.hand(w, a, 'R'), L: hold.hand(w, a, 'L') };
    // The muzzle is towards them: their hands are spread on the table.
    if (p.self === w) for (const [S, s] of [['R', 1], ['L', -1]] as const) a.goal[S] = { at: v3(s * 0.4, TOP + 0.02, -0.34), thumb: v3(-s, 0.1, -0.2), fingers: v3(-s * 0.2, -0.4, -1), grip: 0.55 };
    // Look at your hands: they darken the table again.
    if (first && p.shot === 'hands') for (const [S, s] of [['R', 1], ['L', -1]] as const) a.goal[S] = { at: v3(s * (0.17 + 0.03 * Math.sin(this.t * 1.3 + s)), TOP + 0.17 + 0.03 * Math.sin(this.t * 1.7 + s), -0.5), thumb: v3(-s, 0.15, 0), fingers: v3(-s * 0.12, -0.1, -1), grip: 0.2 + 0.2 * Math.sin(this.t * 2 + s) };
    // Tied, or about to be: the hands are together over the table.
    const cuffs = this.cuffs[i]!;
    a.cuffed = !a.out && (seat.tied === 'tied' || cuffs.tug > 0);
    const busy = mine !== null || v.move?.by === seat.slot; // a doll may tie them in their own turn: they still do what they do
    if ((a.cuffed && !busy) || (v.move?.job === 'cuffs' && v.move.at === seat.slot)) {
      const { tug } = cuffs;
      for (const [S, s] of [['R', 1], ['L', -1]] as const) a.goal[S] = {
        at: v3(s * (0.07 + 0.02 * tug * Math.abs(Math.sin(this.t * 17))), TOP + 0.17 + 0.03 * tug * Math.max(0, Math.sin(this.t * 8.5)), -0.42), thumb: v3(-s * 0.25, 1, 0), fingers: v3(-s * 0.15, 0, -1), grip: 0.75,
      };
    }
    if (his && v.phase.name === 'mask' && v.phase.t < PUTS_ON.from + PUTS_ON.sec) {
      const k = clamp(v.phase.t / PUTS_ON.from - 0.2, 0, 1);
      for (const [S, s] of [['R', 1], ['L', -1]] as const) a.goal[S] = { at: v3(s * 0.19, 1.08 + 0.14 * k, -0.46 + 0.16 * k), thumb: v3(-s * 0.4, 0.2, 1), fingers: v3(-s * 0.2, 1, 0.1), grip: 0.35 };
    }
    if (this.fused?.by === w) a.goal = this.fused.goal;
    a.under = false;
    a.across = 0;
    a.still = false;
    a.brace = mine !== null && (mine.how === 'aimed' || mine.how === 'ready');
    a.recoil = a.brace ? hold.recoil : 0;
    a.lean = !first && mine?.how === 'aimed' ? 0.05 : 0;
    const waits = v.phase.name === 'turn' && p.up === w && !v.move;
    // Only a hand that has nothing to do can rub an eye.
    if (mine || a.cuffed || p.self === w || p.cup || !seat.blind || (v.move && v.move.by === seat.slot)) a.rub = 0;
    else if ((!first || !this.eyes) && a.rub === 0 && this.t - (this.rubbed[i] ?? 0) > RUBS.every) this.rubs(i, RUBS.again);
    if (v.friends) {
      a.mood = faceOf(v, seat.slot);
      a.look = first && this.eyes ? null : larger ? this.looks(v, w, a, waits) : waits ? v3(0, TOP + 0.1, -SEAT) : v3(0, 1.2, -2 * SEAT + 0.2);
      a.drum = waits && v.focus === null && v.phase.t > WAITS;
      a.body = this.lens.behind(a, w);
    } else if (!first) {
      a.mood = v.mood;
      a.look = waits ? v3(0, TOP + 0.1, -SEAT) : null; // at the gun
      a.drum = waits && v.mood === 'think';
    } else {
      a.drum = waits && v.focus === null && v.phase.t > WAITS;
      a.body = this.lens.behind(a, w);
    }
  }

  /** Whoever they aim at, or who aims at them; else whose turn it is. */
  private looks(v: ShellView, w: Who, a: Sitter, waits: boolean): Vector3 {
    const at = v.aim && v.phase.name !== 'pump' ? (v.aim.by === v.seats[nth(w)]!.slot ? v.aim.at : v.aim.by) : v.move?.at ?? v.up;
    const to = this.who(at, v);
    return localOf(a, w, waits || to === w ? v3(0, TOP + 0.1, 0) : world(to, v3(0, 1.22, -0.05)));
  }
  /** At the larger table they turn on their stool to whoever they aim at, and are back before they do anything else. */
  private turns(v: ShellView, p: Plan, dt: number): void {
    this.players.forEach((w, i) => {
      const a = this.sitters[i]!;
      const aims = p.held?.by === w && (p.held.how === 'aimed' || p.held.how === 'ready') && v.aim;
      // Until the gun is out of their hands: turning back with it, they would go through it.
      const keeps = !aims && this.hold.by === w && this.hold.k > LEAVES;
      const to = aims ? towards(w, this.who(aims.at, v)) : keeps ? { turn: a.turn, back: a.pushed } : { turn: 0, back: 0 };
      const k = 1 - Math.exp(-dt * TURNS);
      a.turn += (to.turn - a.turn) * k;
      a.pushed += (to.back - a.pushed) * k;
      if (Math.abs(a.turn) + a.pushed < 1e-3) a.turn = a.pushed = 0;
      this.sits(a, w);
      a.root.updateMatrixWorld(true);
      this.room.pushed(w, a.root.position.clone().add(turned(w, v3(0, 0, 0.03))));
    });
  }

  /** Dalang between friends: he loads, and looks at whoever has the gun or the turn. */
  private host(v: ShellView, p: Plan): void {
    const { dalang: a } = this;
    // Close to himself: both have their things beside him.
    a.goal = { R: { ...rest('R'), at: v3(0.19, TOP + 0.014, -0.27) }, L: { ...rest('L'), at: v3(-0.19, TOP + 0.014, -0.27) } };
    if (p.held?.by === this.loader || p.cup) return void (a.mood = 'sly');
    a.mood = v.mood;
    const at = v.phase.name === 'round' || v.phase.name === 'deal' ? null : v.aim && v.phase.name !== 'pump' ? v.aim.at : v.up;
    a.lean = a.recoil = 0;
    a.brace = a.under = a.cuffed = a.drum = a.out = false;
    if (this.players.length > 2) return void (a.look = at === null ? v3(0, 1.2, -SEAT) : local(this.loader, world(this.who(at, v), v3(0, 1.22, -0.05))));
    const slot0 = v.seats[0]!.slot;
    // From his seat the first one is at the right when he sits at their left.
    const side = at === null ? 0 : (at === slot0 ? 1 : -1) * (this.loader === 2 ? 1 : -1);
    a.look = v3(side * 0.95, 1.2, -SEAT);
  }

  /** When each of them rubbed their eyes last. */
  private readonly rubbed: number[] = [];
  private rubs(i: number, sec: number): void {
    this.sitters[i]!.rub = sec;
    this.rubbed[i] = this.t + sec;
  }

  /** The firecracker reached what was in the hand. */
  private burn(dt: number): void {
    const b = this.fused;
    if (!b || (b.t += dt) < FUSE) return;
    this.fused = null;
    const at = this.things.get(b.id)?.thing.o.position.clone() ?? this.sitter(b.by).palm('R').at;
    this.forget(b.id);
    this.air.sparks(at, 34, 1.7, '#ffd76a');
    this.air.puff(at, 14, 0.12, 0.6, '#e8d9c8');
    this.sitter(b.by).hit();
    this.thump(0.5);
  }

  camera(_view: unknown): CameraPose {
    const { shot, near } = this.plan ?? { shot: 'seat', near: 0 };
    if (shot === 'stall') return this.lens.update(shot, 0, reducedMotion(), this.dt, poseOf(this.stall.eye()));
    if (this.last?.friends && this.plan && this.players.length > 2) {
      const own = this.eyes ? fromSeat(this.last, this.plan, this.seats, this.me) : fromSide(this.last, this.plan, this.seats);
      return this.lens.update(own ? 'side' : shot, near, reducedMotion(), this.dt, own ?? undefined);
    }
    if (this.last?.friends && this.plan) {
      if (!this.eyes) return this.lens.update('side', 0, reducedMotion(), this.dt, sideOf(this.last, this.plan));
      if (shot === 'load') return this.lens.update('side', 0, reducedMotion(), this.dt, besideOf(this.loader));
    }
    // Not before the gun has come.
    return this.lens.update(shot === 'saw' && this.hold.k < NEAR ? 'seat' : shot, near, reducedMotion(), this.dt);
  }

  // --- what happens ---------------------------------------------------------

  private onGun(at: Vector3): Vector3 { return at.applyQuaternion(this.gun.root.quaternion).add(this.gun.root.position); }
  private thump(k: number): void {
    this.lens.shake(k);
    for (const { thing } of this.things.values()) thing.jump(k * 1.2);
  }

  onEvent(e: GameEvent): void {
    if (e.type !== 'fx') return;
    const d = (e.data ?? {}) as { by: number; at: number; kind: ShellKind; heavy: boolean; speed: number; n: number; charm: CharmId; size: number; slot: number; id: number; sort: Sort | null; lit: number };
    const who = (slot: number): Player => (this.last ? this.who(slot) : 0);
    this.stall.onEvent(e.name);
    switch (e.name) {
      case 'in':
        this.loading.jolt = 1;
        return this.thump(0.07);
      case 'shot':
        if (d.sort && d.sort !== 'gold') return this.special(d.sort, who(d.at));
        this.fire(who(d.at), d.kind === 'live', d.heavy);
        if (d.sort === 'gold') this.air.sparks(this.onGun(this.gun.muzzle), 26, 1.9, '#ffc83a');
        return;
      case 'honeyed': {
        const w = who(d.slot);
        for (let n = 0; n < d.lit; n++) this.air.sparks(lampPlace(w, this.last!.seats[nth(w)]!.lamps - 1 - n).add(v3(0, 0.07, 0)), 12, 0.7, '#ffd36a');
        return;
      }
      case 'leech': case 'well': {
        const at = this.rack.hop(e.name === 'leech' ? 'lintah' : 'sumur');
        if (at) this.air.sparks(at, 7, 0.5, '#ffd76a');
        for (let n = 0; e.name === 'leech' && n < d.lit; n++) this.air.sparks(lampPlace(0, this.last!.seats[0]!.lamps - 1 - n).add(v3(0, 0.07, 0)), 12, 0.7, '#ffd36a');
        return;
      }
      case 'piece': return this.cloth.comes(d.n);
      case 'freed': return this.cloth.frees(d.id as unknown as MaskId);
      case 'bargain':
        if ((d as unknown as { taken: boolean }).taken) this.thump(0.2);
        return;
      case 'sawn': return this.offWithIt();
      case 'mirror': return this.traps.spring(who(d.slot), 'mirror', null, who(d.at));
      case 'flash': return this.bang(who(d.at), false, this.traps.risen(who(d.slot), who(d.at)));
      case 'doll': return this.traps.spring(who(d.slot), 'doll');
      case 'burst': return this.burst(who(d.by), d.id, who(d.slot));
      case 'use':
        if ((d.kind as string) === 'chili' && d.at !== undefined && !(this.eyes && isFirst(who(d.at)))) this.rubs(nth(who(d.at)), RUBS.first);
        return;
      case 'snap': return this.thump(0.12);
      case 'won':
        this.room.dance = DANCE;
        return;
      case 'skip': return this.cuffs[nth(who(d.slot))]!.tear();
      case 'open': return this.eject(who(d.by), d.sort ?? d.kind, Math.min(1.6, d.speed / 6));
      case 'step': {
        const at = this.rack.hop(d.charm);
        if (at) this.air.sparks(at, 7, 0.5, '#ffd76a');
        return this.thump(0.1 + d.n * 0.05);
      }
      case 'total':
        this.air.embers(Math.round(8 + d.size * 55));
        if (d.size > 0.6) this.room.dance = 1.6;
        return this.thump(0.2 + d.size * 0.45);
    }
  }

  private fire(at: Player, live: boolean, heavy: boolean): void {
    const muzzle = this.onGun(this.gun.muzzle);
    if (!live) {
      this.air.puff(muzzle, 3, 0.05, 0.3);
      this.hold.recoil = 0.12;
      return;
    }
    const way = v3(0, 0, -1.7).applyQuaternion(this.gun.root.quaternion);
    this.air.puff(muzzle, 16, 0.2, 0.5, '#d8c9d0', way);
    this.air.sparks(muzzle, 16, 1.5);
    this.hold.recoil = heavy ? 1.5 : 1;
    this.bang(at, heavy, muzzle);
  }

  /** A shell of the player's own does something else than put a lamp out. */
  private special(sort: Special, at: Player): void {
    const muzzle = this.onGun(this.gun.muzzle);
    const chest = world(at, v3(0, 1.02, isFirst(at) ? -0.42 : -0.3)); // not before the player's own eyes
    if (sort === 'salt') {
      this.air.puff(muzzle, 14, 0.12, 0.6, WHITE, v3(0, 0, -1.5).applyQuaternion(this.gun.root.quaternion));
      this.air.puff(chest, 14, 0.12, 0.7, WHITE);
      this.air.sparks(chest, 18, 1.4, '#ffffff');
      this.hold.recoil = 1;
      this.sitter(at).hit();
      return this.thump(0.5);
    }
    this.hold.recoil = 0.12;
    if (sort === 'honey') {
      this.air.puff(muzzle, 4, 0.06, 0.4, HONEY);
      this.air.puff(chest, 10, 0.1, 0.55, HONEY);
      return this.air.sparks(chest, 20, 0.9, '#ffd36a');
    }
    this.air.puff(muzzle, 6, 0.1, 0.45, '#a45bff');
    this.ring.position.copy(muzzle);
    this.ring.quaternion.copy(this.gun.root.quaternion);
    this.rung = 0;
  }

  /** `at` is hit, by a shot from there. */
  private bang(at: Player, heavy: boolean, from: Vector3): void {
    const calm = reducedMotion();
    this.room.bang(at, heavy, from, calm);
    this.lens.shake(heavy ? 1 : 0.8);
    if (!calm) this.stop = STOP.sec;
    for (const { thing } of this.things.values()) thing.jump(heavy ? 1.9 : 1.4);
    this.loading.cup.jump(1.3);
    this.loose.kick();
    this.rack.shake();
    this.sitter(at).hit();
    if (isFirst(at) && this.eyes) this.lens.knock();
  }

  /** A firecracker flies from its cloth at what somebody has just picked up. The match has taken that away already: until it burns it is in their hand once more. */
  private burst(by: Player, id: number, owner: Player): void {
    const { dropped } = this;
    if (!dropped) return this.traps.spring(owner, 'cracker', this.sitter(by).palm('R').at);
    const { at, q, goal } = dropped;
    const thing = this.things.get(id)?.thing ?? dropped.thing;
    thing.state = 'held';
    thing.o.visible = true;
    thing.o.position.copy(at);
    thing.o.quaternion.copy(q);
    if (!this.things.has(id)) {
      this.things.set(id, { thing, by });
      this.table.add(thing.o);
    }
    this.fused = { id, by, t: 0, goal };
    this.traps.spring(owner, 'cracker', at.clone());
  }

  /** The end of the barrel falls off. */
  private offWithIt(): void {
    const o = barrelEnd();
    o.name = 'barrel end';
    o.quaternion.copy(this.gun.root.quaternion).multiply(o.quaternion.clone().setFromAxisAngle(v3(1, 0, 0), -Math.PI / 2));
    const at = this.onGun(v3(0, 0.02, GUN.cut - 0.1));
    this.loose.add(o, at, v3(0, 0.38, 0.23), 2, RODS.barrel.r, RODS.barrel.half);
    this.air.sparks(at, 10, 1);
  }

  /** `hard`: how fast the slide came back. */
  private eject(by: Player, kind: Look, hard: number): void {
    const at = this.onGun(v3(0.02, 0.03, 0.02));
    const way = turned(by, v3(0.3 + 0.3 * this.rng(), 0, -0.1 - 0.25 * this.rng())).setY(1.3 + 0.4 * this.rng());
    this.shellAt(kind, at, way.multiplyScalar(1.92 * (0.75 + hard * 0.35)), 9);
    this.air.puff(at, 2, 0.05, 0.35);
  }

  sound(e: GameEvent): SoundCue | null { return soundOf(e); }

  noises(): readonly SoundCue[] {
    const { heard } = this;
    this.heard = [];
    return heard;
  }

  cut(): void {
    this.loose.clear();
    this.air.clear();
    this.room.reset();
    this.stall.reset();
    this.rack.reset();
    this.offer.reset();
    this.cloth.reset();
    this.rung = Infinity;
    this.gleam.material.opacity = 0;
    this.traps.reset();
    this.lens.cut();
    this.gun.reset();
    this.hold.reset();
    this.loading.reset();
    this.sawing.reset();
    this.inHand?.use?.props?.removeFromParent();
    for (const u of this.uses.values()) u.reset();
    for (const c of this.cuffs) c.reset();
    this.under.reset();
    this.heard = [];
    for (const s of [this.me, this.dalang, ...this.friends]) s.reset();
    for (const id of [...this.things.keys()]) this.forget(id);
    for (const p of this.places) p.clear();
    this.lit = this.last = this.plan = this.inHand = this.fused = this.dropped = null;
    this.rubbed.length = 0;
    this.load = this.spent = this.stood = this.stop = 0;
    this.slow = 1;
  }
}

export const createShellScene = (): OwnScene => new ShellScene();
