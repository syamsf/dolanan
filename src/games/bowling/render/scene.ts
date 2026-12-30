import { BoxGeometry, Color, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';
import type { GameEvent, OwnScene, SoundCue } from '../../../core/game.ts';
import { reducedMotion } from '../../../core/motion.ts';
import { smooth } from '../../../core/render/ease.ts';
import { canvasTexture, matte } from '../../../core/render/kit.ts';
import { v3, type Vec3 } from '../../../core/vec.ts';
import { PLAYER_COLORS, type Mood } from '../../../core/render/player.ts';
import { LANE } from '../lane.ts';
import { SWEPT, TIMES, type BowlingView } from '../match.ts';
import { ballMesh } from './ball.ts';
import { Bowler, RELEASE, THROW_SEC } from './bowler.ts';
import { CLOSE_UP, LaneCamera } from './camera.ts';
import { Blocks } from './blocks.ts';
import { Confetti } from './confetti.ts';
import { Guests } from './guests.ts';
import { LaneItems } from './items.ts';
import { buildHall, HALL_SKY, STRIPS } from './hall.ts';
import { HALL_LIGHT } from './hallLight.ts';
import { Lights } from './lights.ts';
import { Neighbours } from './neighbours.ts';
import { Pins } from './pins.ts';
import { Replay } from './replay.ts';
import { Trail } from './trail.ts';

/** Where the others wait, in the order they will play: x, z, and their turn towards the lane. */
const WAITING = [[2, 1.5, 0.75], [2.75, 0.9, 0.95], [-2.1, 1.3, -0.75]] as const;
/** The show as a player sees it, s: the bar comes down, sweeps back, and goes up; the pins that stand are lifted meanwhile. */
const SHOW = { sec: TIMES.show[0], swept: TIMES.show[0] * SWEPT, down: 0.7, sweep: 1.1, up: 2, drops: 0.8 } as const;
const BAR = { front: -LANE.head + 0.42, travel: 1.5, high: 0.85 } as const;
/** Fewer pins than this are nothing to be happy about. */
const POOR = 4;
/** What everyone looks at once the ball is there. */
const PINS_AT = new Vector3(0, 0.2, -LANE.head - 0.3);
/** High enough to be hidden behind the wall over the pins, m. */
const LIFT = 0.75;

const SOUNDS: Record<string, SoundCue> = { release: 'roll', gutter: 'gutter', counted: 'stopRoll', tense: 'tense', bump: 'bump', stuck: 'bump', lastFrame: 'lights' };
/** For a great moment: pieces of paper for a spare, a strike and more in a row, and how long the lights go round, s. */
const PARTY = { paper: [40, 80, 120], lights: 2.6, hue: 0.9 } as const;
const GOLDEN = { color: '#ffc400', glow: '#8a5600' } as const;
/** What `clear` says: how many strikes in a row, 0 for a spare, and whether that was a split. */
type Clear = { streak: number; split: boolean };
const greatness = ({ streak, split }: Clear): 1 | 2 | 3 => (streak > 1 ? 3 : streak === 1 || split ? 2 : 1);

class BowlingScene implements OwnScene {
  readonly root = new Group();
  readonly sky = { ...HALL_SKY, light: HALL_LIGHT };
  private readonly guests = new Guests();
  private readonly bowlers = PLAYER_COLORS.map((_, slot) => new Bowler(slot));
  private readonly pins = new Pins();
  private readonly ball = ballMesh(PLAYER_COLORS[0]);
  private readonly twin = ballMesh(PLAYER_COLORS[0], false);
  private readonly bar = new Mesh(new BoxGeometry(2 * LANE.half + 0.35, 0.28, 0.05), matte('#ffd21f', 0.4));
  private readonly guide = guideMesh();
  private readonly blocks = new Blocks();
  private readonly items = new LaneItems();
  private readonly neighbours = new Neighbours();
  private readonly lights: Lights;
  private readonly trail = new Trail();
  private readonly replay = new Replay();
  private readonly confetti = new Confetti();
  private readonly strips: MeshBasicMaterial;
  private readonly light = new Color(STRIPS);
  /** How great the last thing was, how long ago, s, and whether the bowler had their paper too. */
  private party: { great: 1 | 2 | 3; age: number; bowler: boolean } | null = null;
  private readonly lens = new LaneCamera();
  private turn = '';

  constructor() {
    const { group, mirror, strips } = buildHall();
    this.strips = strips;
    this.lights = new Lights(group);
    const { pins, pinTwins, balls } = this.neighbours;
    mirror.add(this.pins.twin, this.twin.group, this.blocks.twin, pinTwins);
    this.root.add(group, this.lights.group, this.guests.group, this.blocks.group, pins, balls, this.pins.mesh, this.ball.group, this.bar, this.guide, this.trail.mesh, this.confetti.mesh, this.items.group, ...this.bowlers.map((b) => b.group));
  }

  /** In the last frame the windows are dark too. */
  get skyLeft(): number { return this.lights.left; }

  update(view: unknown, dt: number): void {
    const v = view as BowlingView;
    const t = showTime(v);
    this.replay.watch(v, dt);
    // Shown again, the lane is as it was then; the bowlers and all else go on.
    const seen: BowlingView = v.replay !== null && this.replay.ready ? { ...v, phase: 'roll', ...this.replay.at(v.replay, v.items) } : v;
    this.moveBowlers(v, t, dt);
    this.neighbours.update(dt, this.bowlers.flatMap((bowler, slot) => (v.slots.includes(slot) ? [] : [{ slot, bowler }])));
    // It goes dark for the golden ball too.
    this.lights.update((v.frame === v.frameCount - 1 && v.frameCount > 1) || (v.items?.golden === true && v.phase !== 'show'), dt);
    this.blocks.update(v.course, v.phase === 'aim' ? v.t : null);
    this.moveMachine(seen, t);
    this.moveBall(seen);
    this.items.update(seen, PLAYER_COLORS[v.slot]!, dt);
    this.guests.update(v, t, dt);
    this.celebrate(v, t, dt);
    this.trail.update(v);
    this.guide.visible = v.phase === 'aim' && !v.quick;
    this.guide.position.set(v.aim.x, 0.004, -0.1);
    this.guide.rotation.y = -v.aim.angle;
  }

  private celebrate(v: BowlingView, t: number, dt: number): void {
    this.confetti.update(dt);
    const p = this.party;
    if (!p) return;
    p.age += dt;
    if (!p.bowler && v.phase === 'show' && v.replay === null && t >= CLOSE_UP) {
      p.bowler = true;
      this.throwPaper(p.great, [v3(v.aim.x - 1.3, 0.9, 0.6), v3(v.aim.x + 1.1, 0.9, 0.6)], 5.2, 0.4);
    }
    const left = 1 - p.age / PARTY.lights;
    if (left > 0 && !reducedMotion()) this.strips.color.setHSL(p.great === 1 ? 0.13 : (p.age * PARTY.hue) % 1, 1, 0.6).lerp(this.light, 1 - smooth(left * 2));
    else this.strips.color.copy(this.light);
    if (left <= 0 && p.bowler) this.party = null;
  }

  /** From both sides, up and to the middle. */
  private throwPaper(great: 1 | 2 | 3, from: [Vec3, Vec3], up: number, away: number): void {
    if (reducedMotion()) return;
    from.forEach((at, i) => this.confetti.burst(at, v3(i ? -1.4 : 1.4, up, away), PARTY.paper[great - 1]! / 2));
  }

  private moveBowlers(v: BowlingView, shown: number, dt: number): void {
    const turn = `${v.slot} ${v.frame} ${v.ball}`;
    const fresh = v.phase === 'aim' && turn !== this.turn;
    if (fresh) this.turn = turn;
    const at = v.slots.indexOf(v.slot);
    const ball = v.rolling && new Vector3(v.rolling.pos.x, v.rolling.pos.y, v.rolling.pos.z);
    const look = v.phase === 'show' ? PINS_AT : ball;
    this.bowlers.forEach((b, slot) => {
      const place = v.slots.indexOf(slot);
      b.group.visible = true; // those who do not play bowl on other lanes
      if (place < 0) return;
      if (slot !== v.slot) {
        const [x, z, y] = WAITING[(place - at + v.slots.length) % v.slots.length - 1]!;
        b.wait(x, z, y);
        b.update(dt, { throwing: null, holds: false, mood: moodOf(v, slot, shown), look: look ?? new Vector3(v.aim.x, 1.5, 3) });
        return;
      }
      if (v.items?.golden) b.hold(GOLDEN.color, GOLDEN.glow);
      else b.hold();
      if (fresh) b.come();
      b.stand(v.aim.x, v.aim.angle);
      const t = throwTime(v);
      b.update(dt, { throwing: t, holds: v.phase === 'aim' || v.phase === 'run', mood: t === null ? moodOf(v, slot, shown) : null, look, rolls: v.phase === 'roll' ? v.rolling?.pos.x ?? null : null });
    });
  }

  /** The bar, and the pins it sweeps away and the machine sets up. */
  private moveMachine(v: BowlingView, t: number): void {
    const show = v.phase === 'show';
    const high = show ? 1 - smooth((t - SHOW.down) / 0.35) + smooth((t - SHOW.up) / 0.4) : 1;
    const back = show ? smooth((t - SHOW.sweep) / 0.55) * (1 - smooth((t - 1.8) / 0.2)) : 0;
    this.bar.visible = high < 0.98;
    this.bar.position.set(0, 0.17 + high * BAR.high, BAR.front - BAR.travel * back);
    const lift = !show ? 0 : t < SHOW.swept ? smooth((t - SHOW.down) / 0.35) : 1 - smooth((t - SHOW.swept) / SHOW.drops);
    this.pins.update(v.pins, v.standing, lift * LIFT, show && t > SHOW.sweep && t < SHOW.swept ? this.bar.position.z - 0.08 : null);
  }

  private moveBall(v: BowlingView): void {
    const b = v.rolling;
    this.ball.group.visible = b !== null;
    this.twin.group.visible = b !== null && b.pos.y > 0.09;
    if (!b) return;
    for (const { group, paint } of [this.ball, this.twin]) {
      group.position.set(b.pos.x, b.pos.y, b.pos.z);
      group.quaternion.set(...b.turn);
      const golden = v.items?.golden === true;
      paint.color.set(golden ? GOLDEN.color : PLAYER_COLORS[v.slot]!);
      paint.emissive.set(golden ? GOLDEN.glow : '#000000');
    }
  }

  camera(view: unknown, dt: number): ReturnType<LaneCamera['update']> {
    const v = view as BowlingView;
    return this.lens.update(v, showTime(v), dt);
  }

  cut(): void {
    this.lens.cut();
    this.guests.cut();
    this.trail.clear();
    this.replay.clear();
    this.confetti.clear();
    this.items.cut();
    this.lights.cut();
    this.party = null;
    this.strips.color.copy(this.light);
    this.turn = '';
    for (const b of this.bowlers) b.reset();
  }

  onEvent(e: GameEvent): void {
    if (e.type !== 'fx') return;
    if (e.pos && e.name === 'burst') this.items.burst(e.pos);
    if (e.pos && e.name === 'stuck') this.items.stuck(e.pos);
    if (e.pos && e.name === 'box') this.items.taken(e.pos);
    if (e.name === 'impact') this.lens.hit((e.data as { hard: number }).hard);
    if (e.name !== 'clear') return;
    this.party = { great: greatness(e.data as Clear), age: 0, bowler: false };
    this.throwPaper(this.party.great, [v3(-0.85, 0.1, -LANE.head + 0.9), v3(0.85, 0.1, -LANE.head + 0.9)], 4.6, 0.3);
  }

  sound(e: GameEvent): SoundCue | null {
    if (e.type !== 'fx') return null;
    if (e.name === 'full' || e.name === 'raised' || e.name === 'box') return { fanfare: e.name === 'box' ? 1 : 2 };
    if (e.name === 'burst') return { crash: 1 };
    if (e.name === 'pins') return { pins: (e.data as { n: number }).n };
    if (e.name === 'impact') return { crash: (e.data as { hard: number }).hard };
    if (e.name === 'clear') return { fanfare: greatness(e.data as Clear) };
    return SOUNDS[e.name] ?? null;
  }
}

/** How far into the show, s, as if it were as long as a player's: the computer's is played faster. */
const showTime = (v: BowlingView): number => (v.phase === 'show' ? (v.t * SHOW.sec) / TIMES.show[v.quick ? 1 : 0] : 0);

/** Everyone is glad about a strike or a spare, and at the end the winner. `shown`: how far into the show, s. */
function moodOf(v: BowlingView, slot: number, shown: number): Mood | null {
  if (v.winners) return v.winners.includes(slot) ? 'cheer' : 'droop';
  // While the hit is shown again they wait: their joy begins as the picture comes back to them.
  if (!v.result || shown < CLOSE_UP - 0.3 || v.replay !== null) return null;
  if (v.result.clear) return 'cheer';
  return slot === v.slot && v.result.felled < POOR ? 'droop' : null;
}

/** How far into the throw the bowler is, s; null when standing. */
function throwTime(v: BowlingView): number | null {
  if (v.throwing !== null) return v.throwing;
  const t = v.phase === 'roll' ? RELEASE + v.t : null;
  return t !== null && t < THROW_SEC ? t : null;
}

/** Arrows along the way the ball will start. */
function guideMesh(): Group {
  const map = canvasTexture(64, 1024, (g) => {
    g.fillStyle = '#fff';
    for (let i = 0; i < 12; i++) {
      const y = 20 + i * 84;
      g.globalAlpha = (0.95 * (i + 1)) / 12;
      g.beginPath();
      for (const [x, dy] of [[32, 0], [60, 40], [60, 58], [32, 20], [4, 58], [4, 40]] as const) g.lineTo(x, y + dy);
      g.fill();
    }
  });
  const strip = new Mesh(
    new PlaneGeometry(0.13, 7).rotateX(-Math.PI / 2).translate(0, 0, -3.5),
    new MeshBasicMaterial({ ...(map ? { map } : {}), transparent: true, depthWrite: false, toneMapped: false }),
  );
  strip.renderOrder = 3;
  return new Group().add(strip);
}

export const createBowlingScene = (): OwnScene => new BowlingScene();
