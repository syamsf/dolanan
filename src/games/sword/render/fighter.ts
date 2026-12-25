import { Group, Object3D, Quaternion, Vector3 } from 'three';
import { BODY } from '../../../core/render/person/bones.ts';
import { alive, between, Change, STAND, type Channels, type Part } from '../../../core/render/person/channels.ts';
import { mix } from '../../../core/render/person/clay.ts';
import { moodPose } from '../../../core/render/person/moods.ts';
import { Mover } from '../../../core/render/person/mover.ts';
import { Person } from '../../../core/render/person/person.ts';
import { TEAM_COLORS, type Mood } from '../../../core/render/player.ts';
import type { FighterView } from '../match.ts';
import { foamSword, Trail } from './blade.ts';

/** How fast the drawn sword gets to where it is: holding it, and in a swing. */
const FOLLOW = { hold: 15, swing: 60 } as const;
/** From one pose to the next, per second: into a stumble at once, out of it slower. */
const RATE = 14;
/** The left hand holds the sword this much nearer to its end, m. */
const SECOND = 0.115;
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/** `edge`: how close to the edge of the deck, 0..1. `wet`: in the water, having come up again. */
export interface Around { mood: Mood | null; edge: number; wet: boolean }

/** The right foot ahead, the knees soft, the eyes on the other one. */
const GUARD: Part = {
  Rx: 0.14, Rz: -0.2, Rw: -0.05, Lx: -0.13, Lz: 0.2, Lw: 0.6, Lh: 0.12, hy: -0.075, hyaw: 0.16, cyaw: 0.1, cbend: 0.16, nyaw: -0.1, nbend: -0.06,
  rex: 0.8, rey: -1, rez: 0.35, lex: -0.8, ley: -1, lez: 0.3, rg: 0.9, lg: 0.9, focus: 0.45, smile: 0.15, hook: 1,
};
const pose = (p: Part): Channels => ({ ...STAND, ...p });

/** A player with a soft helmet and vest and both hands on a foam sword. */
export class Fighter {
  readonly group = new Group();
  readonly trail = new Trail();
  private readonly person: Person;
  private readonly mover: Mover;
  private readonly sword: Group;
  private readonly blade = new Vector3(0, 0.4, -0.9);
  /** Where the sword points when nobody fights with it. */
  private readonly along = new Vector3(0, 0.4, -0.9);
  private now = pose(GUARD);
  private readonly change = new Change();
  private time: number;
  private moodAge = 0;
  private stab = 0;
  /** How much of a fall can be seen: turning over, 0..1. */
  private tumble = 0;
  /** How surely the sword is held again after a cheer or a fall, 0..1. */
  private firm = 1;

  constructor(side: 0 | 1) {
    this.time = side * 1.7;
    this.person = new Person(side * 2, 'fighter');
    this.mover = new Mover(this.person);
    this.group.add(this.person.group);
    this.sword = foamSword(TEAM_COLORS[side]);
    this.person.props.add(this.sword);
    const helmet = new Object3D(); // the middle of the head, for whoever looks for it
    helmet.name = 'helmet';
    helmet.position.set(0, BODY.skull - BODY.head, 0);
    this.person.bones.head.add(helmet);
    this.group.rotation.y = side === 0 ? 0 : Math.PI;
    this.group.rotation.order = 'YXZ';
  }

  /** As if they had stood there all along. */
  reset(): void {
    this.trail.reset();
    this.mover.reset();
    this.now = pose(GUARD);
    this.tumble = this.stab = 0;
    this.firm = 1;
    this.blade.set(0, 0.4, -0.9).normalize();
    this.along.copy(this.blade);
  }

  update(v: FighterView, at: Vector3, dt: number, { mood, edge, wet }: Around): void {
    this.time += dt;
    this.moodAge = mood ? this.moodAge + dt : 0;
    this.stab = mix(this.stab, v.stab ? 1 : 0, ease(v.stab ? 40 : 12, dt));
    // A hand is smooth by itself, and anything more would only be late.
    this.blade.lerp(new Vector3(v.way.x, v.way.y, v.way.z).normalize(), v.live ? 1 : ease(v.fast > 0 || v.stab ? FOLLOW.swing : FOLLOW.hold, dt));
    if (this.blade.lengthSq() < 1e-4) this.blade.set(0, 0, -1);
    const blade = this.blade.clone().normalize();
    const falling = v.fallen && !wet;
    this.tumble = falling ? this.tumble + dt : mix(this.tumble, 0, ease(5, dt));
    this.group.position.copy(at);
    this.group.rotation.x = Math.min(1.15, this.tumble * 1.7); // over backwards

    const loose = mood !== null || v.fallen; // no longer holding the sword before them
    const dizzy = v.stun > 0 ? Math.sin(this.time * 14) * 0.16 * Math.min(1, v.stun * 2) : 0;
    const rest = falling ? this.fall() : wet ? this.swim() : mood ? moodPose(mood, this.moodAge) : this.guard(blade, v, edge, dizzy);
    this.now = between(this.now, pose({ ...(loose ? {} : GUARD), ...rest }), this.change.step(falling ? 'fall' : wet ? 'wet' : mood, RATE, dt));
    const p = alive(this.now, this.time, loose ? 0 : 0.12, this.person.slot);
    if (!loose) { // both hands go where the sword wants them, at once
      Object.assign(p, HANDS);
      p.rx = 0.2 + blade.x * 0.24;
      p.ry = 1.14 + blade.y * 0.2;
      p.rz = -0.38 + Math.min(0, blade.z) * 0.16 - this.stab * 0.16;
    }
    this.firm = loose ? 0 : Math.min(1, this.firm + dt / 0.25);
    this.along.lerp(loose ? (mood === 'droop' ? DOWN : UP) : blade, loose ? ease(RATE, dt) : this.firm);
    const along = this.along.clone().normalize();

    const { mover, person, sword } = this;
    mover.trunk(p);
    const right = new Vector3(p.rx, p.ry, p.rz);
    mover.limbs(p, dt, {
      R: { thumb: along, k: 1, ...(loose ? {} : { at: () => right.clone() }) },
      ...(p.hook > 0.01 ? { L: { thumb: along, k: Math.min(1, p.hook), at: () => mover.grip('R').addScaledVector(along, -SECOND) } } : {}),
    });
    mover.shade.visible = !v.fallen;
    sword.position.copy(person.outside(mover.grip('R')));
    sword.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), along);
    this.group.updateMatrixWorld(true);
    this.trail.update(sword, v.fast, dt);
  }

  private guard(blade: Vector3, v: FighterView, edge: number, dizzy: number): Part {
    const teeter = edge * Math.sin(this.time * 11) * 0.13;
    const hurt = v.stun > 0 || v.hurt > 0;
    return {
      cyaw: 0.1 - blade.x * 0.45 + dizzy - this.stab * 0.3, hyaw: 0.16 - blade.x * 0.2 - this.stab * 0.15,
      cbend: 0.16 - blade.z * 0.08 + this.stab * 0.22 - v.hurt * 1.6 - edge * 0.12, hbend: this.stab * 0.1 - v.hurt * 0.5,
      ctilt: -blade.x * 0.08 + dizzy + teeter, htilt: 0.4 * (dizzy + teeter), nyaw: -0.1 + blade.x * 0.3 + dizzy * 1.5,
      hy: -0.075 - this.stab * 0.05, hz: -0.1 * this.stab, Rz: -0.2 - this.stab * 0.2,
      ...(hurt ? { focus: 0, sad: 0.6, smile: -0.5, open: 0.4, brow: 0.6, eye: 0.7 } : edge > 0.3 ? { focus: 0, brow: 1, open: 0.45, smile: -0.2, eye: 1.1 } : v.fast > 0 || v.stab ? { focus: 1, open: 0.5 } : {}),
    };
  }

  /** Arms and legs go round and round on the way down. */
  private fall(): Part {
    const spin = this.time * 13;
    const [up, ahead] = [(s: number): number => 1.5 + 0.3 * Math.sin(spin + s), (s: number): number => 0.3 * Math.cos(spin + s)];
    const kick = (i: number): number => 0.25 * Math.sin(spin + i * 3);
    const lift = (i: number): number => 0.25 + 0.1 * Math.sin(spin + i * 3);
    return {
      cbend: -0.35, hbend: -0.1, rx: 0.45, ry: up(1), rz: ahead(1), lx: -0.45, ly: up(-1), lz: ahead(-1), rex: 0.8, rey: -0.8, rez: 0.3, lex: -0.8, ley: -0.8, lez: 0.3, rg: 0.9, lg: 0.1,
      Rx: 0.16, Rz: -0.17 + kick(0), Ry: lift(0), Lx: -0.15, Lz: 0.16 + kick(1), Ly: lift(1), eye: 1.15, brow: 1, open: 0.8, smile: -0.3,
    };
  }

  /** Up again, with both arms in the air: it is only water. */
  private swim(): Part {
    const wave = (s: number): number => 1.5 + 0.12 * Math.sin(this.time * 5 + s);
    return { rx: 0.5, ry: wave(1), rz: -0.25, lx: -0.5, ly: wave(-1), lz: -0.25, rex: 0.8, rey: -0.8, rez: 0.3, lex: -0.8, ley: -0.8, lez: 0.3, rg: 0.9, lg: 0.1, smile: 0.9, open: 0.5, arc: 1, eye: 0.6 };
  }
}
/** The arms of a fight, whatever they did before. */
const HANDS: Part = { rex: 0.8, rey: -1, rez: 0.35, lex: -0.8, ley: -1, lez: 0.3, rg: 0.9, lg: 0.9, hook: 1 };
/** The sword in one hand: for joy and in the water, and when it is lost. */
const UP = new Vector3(0.15, 1, -0.3).normalize();
const DOWN = new Vector3(0.1, -0.8, -0.5).normalize();
