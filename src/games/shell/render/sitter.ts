import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, type Material, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SkinnedMesh, Vector3, type Object3D } from 'three';
import { armRest, BONES, palmRest, SIDES, signOf, type BoneName, type Side } from '../../../core/render/person/bones.ts';
import { alive, STAND, type Channels, type Part } from '../../../core/render/person/channels.ts';
import { clamp } from '../../../core/render/person/clay.ts';
import { Mover, type Hold } from '../../../core/render/person/mover.ts';
import { Person } from '../../../core/render/person/person.ts';
import { reducedMotion } from '../../../core/motion.ts';
import type { Mood } from '../dealer.ts';

/** How high the table is, and how far from its middle they sit, m. */
export const TOP = 0.74;
export const SEAT = 0.95;

/** How far the first and the second joint of the fingers bend, and the thumb over the palm and in, rad. */
export type Curl = [first: number, second: number, over: number, inward: number];
/**
 * What a hand is to do, seen from the seat: x to the right, y up from the floor, z negative ahead. `at`: where it holds things; `thumb`: where the
 * thumb's side goes; `fingers`: the way they point, else on from the forearm; `grip`: 0 open to 1 a fist; `rate`: how quickly it gets there, a second;
 * `curl`: each joint by itself, else `grip` says it all; `elbow`: where the elbow goes.
 */
export interface Hand { at: Vector3; thumb: Vector3; fingers?: Vector3; grip: number; rate?: number; curl?: Curl; elbow?: Vector3 }

const FACE: Record<Mood, Part> = {
  calm: { smile: 0.25, eye: 0.95, focus: 0.1 },
  glad: { smile: 1, open: 0.65, arc: 0.7, eye: 0.7, brow: 0.6 },
  afraid: { smile: -0.5, open: 0.4, eye: 1.15, brow: 1, sad: 0.7 },
  think: { smile: -0.35, eye: 0.85, brow: 0.25, sad: 0.4, focus: 0.35 },
  sure: { smile: 0.75, eye: 0.8, focus: 0.7, low: 0.3 },
  hurt: { smile: -0.9, open: 0.8, eye: 0.1, sad: 0.9 },
  sly: { smile: 0.9, eye: 0.7, focus: 0.9, low: 0.5, brow: 0.2 },
};
const FACE_PARTS = ['smile', 'open', 'eye', 'arc', 'focus', 'low', 'brow', 'sad'] as const;
/** Where the elbows go: as always; behind a gun; the left one under what it holds; the left one up and out, to reach over something. */
const ELBOWS = { usual: { rex: 0.8, rey: -0.5, rez: 0.35, lex: -0.8, ley: -0.5, lez: 0.35 }, brace: { rex: 1, rey: -0.62, rez: 0.35, lex: -0.45, ley: -1, lez: 0.1 }, under: { lex: 0.15, ley: -1, lez: 0.15 }, wing: { lex: -1, ley: 0.25, lez: 0.3 } } as const satisfies Record<string, Part>;
const ELBOW_PARTS = ['rex', 'rey', 'rez', 'lex', 'ley', 'lez'] as const;
/** How much of what an arm is too short each of its bones goes on. */
const LONGER = [['elbow', 0.45], ['fore', 0.5], ['tw1', 0.72], ['tw2', 0.88], ['hand', 1], ['f1', 1], ['f2', 1], ['thumb', 1]] as const;
/** The legs under the table, and wrists that no pose has a say in: hands are always told. */
const LEGS: Part = { Rx: 0.17, Lx: -0.17, Rz: -0.4, Lz: -0.4, Rw: -0.15, Lw: 0.15 };
const WRISTS: Part = { rx: 0.2, ry: 1.2, rz: -0.3, lx: -0.2, ly: 1.2, lz: -0.3 };
/** Behind a gun the chest is turned to the left, rad. */
const TURN = -0.5;
/** Thrown back by a hit: how fast, and the spring that brings them back. */
const HIT = { speed: 9, pull: 42, brake: 7 } as const;
/** So far back their hands fly up. */
const THROWN = 0.22;

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const about = (axis: Vector3, angle: number): Quaternion => new Quaternion().setFromAxisAngle(axis, angle);

/** On the table, open. */
export function rest(S: Side): Hand {
  const s = signOf(S);
  return { at: v3(s * 0.29, TOP + 0.014, -0.37), thumb: v3(-s, 0, -0.15), fingers: v3(-s * 0.3, 0, -1), grip: 0.18 };
}

/** `way` nearer to `to`; when they are opposite it goes there at once, as half-way it would point nowhere. */
function lean(way: Vector3, to: Vector3, k: number): void {
  way.lerp(to, k);
  if (way.lengthSq() < 1e-6) way.copy(to);
  way.normalize();
}

const TRUNK: ReadonlySet<string> = new Set(['chest', 'spine', 'pelvis', 'hem']);
const ARMS: ReadonlySet<string> = new Set(SIDES.flatMap((S) => ['shoulder', 'upper', 'elbow', 'fore', 'tw1', 'tw2', 'hand', 'f1', 'f2', 'thumb'].map((n) => `${n}${S}`)));
/** The faces of a body that its owner sees: the arms, and those with the chest. */
function ownFaces(g: BufferGeometry): { arms: number[]; chest: number[] } {
  const [i, bone, weight] = [g.index!, g.getAttribute('skinIndex'), g.getAttribute('skinWeight')];
  const on = (v: number): BoneName => {
    let best = 0;
    for (let k = 1; k < 4; k++) if (weight.getComponent(v, k) > weight.getComponent(v, best)) best = k;
    return BONES[bone.getComponent(v, best)]!;
  };
  const [arms, chest]: [number[], number[]] = [[], []];
  for (let k = 0; k < i.count; k += 3) {
    const face = [i.getX(k), i.getX(k + 1), i.getX(k + 2)];
    const bones = face.map(on);
    if (bones.every((b) => ARMS.has(b))) arms.push(...face);
    else if (bones.every((b) => ARMS.has(b) || TRUNK.has(b))) chest.push(...face);
  }
  return { arms, chest };
}

const COTTON = new Color('#e9e2d0');
const STICKY = new Color('#d9a02c');
const HEM = new Color('#2f7a4a');
/** The glove stands off the hand by so much, and goes so far up from the wrist, m. */
const GLOVE = { off: 0.0035, cuff: 0.035 } as const;
/** A glove for the right hand of a figure, cut from the surface of that hand, so that it fits however it is held. Without a surface there is none. */
function gloveOf(person: Person): SkinnedMesh | null {
  const body = person.group.children.find((o) => o instanceof SkinnedMesh);
  if (!body) return null;
  const of = body.geometry as BufferGeometry;
  const [at, normal, index] = [of.getAttribute('position'), of.getAttribute('normal'), of.index!];
  const [arm, palm, wrist] = [v3(...armRest(1)), v3(...palmRest(1)), person.rest.handR];
  const p = v3(0, 0, 0);
  /** How far down the arm a point is from the wrist: towards the fingers. */
  const down = Array.from({ length: at.count }, (_, i) => {
    p.fromBufferAttribute(at, i).sub(wrist);
    const along = p.dot(arm);
    return p.addScaledVector(arm, -along).length() < 0.09 ? along : -1;
  });
  const [place, color] = [new Float32Array(at.count * 3), new Float32Array(at.count * 3)];
  for (let i = 0; i < at.count; i++) {
    const n = v3(normal.getX(i), normal.getY(i), normal.getZ(i));
    p.fromBufferAttribute(at, i).addScaledVector(n, GLOVE.off).toArray(place, i * 3);
    (down[i]! < -GLOVE.cuff + 0.018 ? HEM : n.dot(palm) > 0.55 && down[i]! > 0.02 ? STICKY : COTTON).toArray(color, i * 3);
  }
  const faces: number[] = [];
  for (let k = 0; k < index.count; k += 3) {
    const f = [index.getX(k), index.getX(k + 1), index.getX(k + 2)];
    if (f.every((i) => down[i]! > -GLOVE.cuff)) faces.push(...f);
  }
  const g = new BufferGeometry().setAttribute('position', new BufferAttribute(place, 3)).setAttribute('normal', normal).setAttribute('color', new BufferAttribute(color, 3))
    .setAttribute('skinIndex', of.getAttribute('skinIndex')).setAttribute('skinWeight', of.getAttribute('skinWeight')).setIndex(faces);
  const o = new SkinnedMesh(g, new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: DoubleSide }));
  o.castShadow = o.receiveShadow = true;
  o.frustumCulled = false;
  person.group.add(o);
  o.bind(body.skeleton, new Matrix4());
  return o;
}

/** Someone sitting at the table, whose hands go where they are told. What they hold is to be put into the palm after `update`, never the other way round. */
export class Sitter {
  readonly root = new Group();
  goal: Record<Side, Hand> = { R: rest('R'), L: rest('L') };
  mood: Mood = 'calm';
  /** What they look at, from the seat. */
  look: Vector3 | null = null;
  /** Lying over the table. */
  out = false;
  /** Others sit close by: lying over the table they keep their hands to themselves. */
  close = false;
  /** Drums on the table with the right hand. */
  drum = false;
  /** Leans over the table, rad. */
  lean = 0;
  /** A gun against the shoulder: sits still behind it. */
  brace = false;
  under = false;
  wing = false;
  /** Sits up straight, however far the hands go. */
  still = false;
  /** Rises and leans far over the table, 0..1. */
  across = 0;
  /** Their hands are tied together: they fly up as one. */
  cuffed = false;
  /** Rubs their eyes for so long still, s. */
  rub = 0;
  /** How much of a gun's kick there is now, 0..1. */
  recoil = 0;
  /** So far they have turned on their stool to one side, rad, and pushed it back, m: see seats.ts. */
  turn = 0;
  pushed = 0;

  private readonly person: Person;
  private readonly mover: Mover;
  private readonly pose: Channels = { ...STAND };
  private readonly now: Record<Side, Hand> = { R: rest('R'), L: rest('L') };
  private readonly bent: Record<Side, Curl> = { R: [0.2, 0.2, 0.1, 0], L: [0.2, 0.2, 0.1, 0] };
  private back = 0;
  private speed = 0;
  private slump = 0;
  private glove: SkinnedMesh | null = null;
  private wants = false;
  /** What is drawn of each part: the arms only, the chest too, or all of it; and with what: arms that one looks into from both sides, a whole figure not, as that costs far more. */
  private faces: { mesh: Mesh; arms: BufferAttribute; chest: BufferAttribute; all: BufferAttribute; inner: Material; outer: Material }[] = [];
  /** Seen by the one it is, from the eyes. */
  private inside = false;

  /** `own`: it may be seen by the one it is, from the eyes: only the arms then. */
  constructor(look: { skin: string; hair: string; eyes: string; dye: string }, own: boolean) {
    this.person = new Person(0, 'bowler', { skin: look.skin, hair: look.hair, eyes: look.eyes });
    this.person.dye.set(look.dye);
    this.mover = new Mover(this.person);
    this.mover.shade.visible = false;
    this.root.add(this.person.group);
    if (!own) return;
    this.person.group.traverse((o) => { if (o instanceof Mesh && o.geometry.index && o.geometry.getAttribute('skinIndex')) this.armsOnly(o); });
    this.own = true;
  }

  private armsOnly(mesh: Mesh): void {
    const g = mesh.geometry.clone() as BufferGeometry;
    const { arms, chest } = ownFaces(g);
    const all = g.index!;
    g.setIndex([...arms, ...chest]);
    const more = g.index!;
    g.setIndex(arms);
    const outer = mesh.material as Material;
    const inner = outer.clone();
    // A copy leaves out how it is painted.
    inner.onBeforeCompile = outer.onBeforeCompile;
    inner.customProgramCacheKey = outer.customProgramCacheKey;
    inner.side = DoubleSide;
    this.faces.push({ mesh, arms: g.index!, chest: more, all, inner, outer });
    mesh.geometry = g;
  }

  /** From the eyes, or seen by others, with a head. Only for one that may be both. */
  get own(): boolean { return this.inside; }
  set own(on: boolean) {
    this.inside = on;
    this.throws = !on;
    for (const { mesh, arms, all, inner, outer } of this.faces) {
      mesh.geometry.index = on ? arms : all;
      mesh.material = on ? inner : outer;
    }
  }

  /** The own chest too, for a look from further back. */
  set body(on: boolean) { if (this.inside) for (const { mesh, arms, chest } of this.faces) mesh.geometry.index = on ? chest : arms; }

  /** The colour of what they wear. */
  get dye(): string { return `#${this.person.dye.getHexString()}`; }
  set dye(color: string) { this.person.dye.set(color); }

  private throwing: boolean | null = null;
  /** They throw a shadow. */
  set throws(on: boolean) {
    if (on === this.throwing) return;
    this.throwing = on;
    this.person.group.traverse((o) => { if (o instanceof Mesh && o.geometry.getAttribute('skinIndex')) o.castShadow = on; });
  }

  hit(): void { this.speed = HIT.speed; }

  /** As if they had just sat down: nothing is left of what they did before. */
  reset(): void {
    this.back = this.speed = this.slump = this.recoil = this.lean = this.rub = 0;
    this.across = this.turn = this.pushed = 0;
    this.gloved = false;
    this.out = this.drum = this.brace = this.under = this.wing = this.still = this.cuffed = false;
    this.look = null;
    this.mood = 'calm';
    Object.assign(this.pose, STAND);
    for (const S of SIDES) {
      this.goal[S] = rest(S);
      this.now[S] = rest(S);
      this.bent[S] = [0.2, 0.2, 0.1, 0];
    }
    this.mover.reset();
  }

  /** A glove is on the right hand. */
  get gloved(): boolean { return this.glove?.visible ?? this.wants; }
  set gloved(on: boolean) {
    this.wants = on;
    if (on) this.glove ??= gloveOf(this.person);
    if (this.glove) this.glove.visible = on;
  }

  /** Something on the head, from then on. */
  wear(hat: Object3D): void { this.person.bones.head.add(hat); }

  /** Where that hand has been told to hold things by now, in the world. */
  hand(S: Side): Vector3 { return this.root.localToWorld(this.now[S].at.clone()); }

  /** Where a gun rests against the right shoulder, seen from the seat. */
  shoulder(): Vector3 { return this.root.worldToLocal(this.person.group.localToWorld(this.mover.onChest(0.128, 1.345, -0.118))); }

  /** A wrist as it is now, and the way the forearm runs to it, in the world. */
  wrist(S: Side): { at: Vector3; way: Vector3 } {
    const { group, bones } = this.person;
    const at = group.localToWorld(this.mover.wrist[S].clone());
    return { at, way: at.clone().sub(group.localToWorld(bones[`elbow${S}`].position.clone())).normalize() };
  }

  /** The hollow of a hand as it is now, in the world: where it is, the thumb's side, the way the fingers point, and out of the palm. */
  palm(S: Side): { at: Vector3; up: Vector3; fingers: Vector3; out: Vector3 } {
    const palm = this.person.palms[S];
    const turn = palm.getWorldQuaternion(new Quaternion());
    const way = (at: readonly [number, number, number]): Vector3 => v3(...at).applyQuaternion(turn);
    return { at: palm.getWorldPosition(new Vector3()), up: way([0, 0, -1]), fingers: way(armRest(signOf(S))), out: way(palmRest(signOf(S))) };
  }

  /** `t`: a time that goes on, for breathing and blinking. */
  update(t: number, dt: number): void {
    for (let i = 0, h = dt / 4; i < 4; i++) { // in small steps: a spring
      this.speed += (-HIT.pull * this.back - HIT.brake * this.speed) * h;
      this.back += this.speed * h;
    }
    const hurt = Math.max(0, this.back);
    this.rub = Math.max(0, this.rub - dt);
    this.slump += ((this.out ? 1 : 0) - this.slump) * Math.min(1, dt * 2.5);
    this.sit(hurt, 1 - Math.exp(-dt * 9));
    Object.assign(this.pose, LEGS, ELBOWS.usual, this.brace ? ELBOWS.brace : {}, this.under ? ELBOWS.under : {}, this.wing ? ELBOWS.wing : {});

    const p = alive(this.pose, t, 0.22, this.own ? 1 : 0);
    p.cbend -= hurt * 1.15 + this.recoil * 0.16;
    p.hz += hurt * 0.12;
    p.nbend -= hurt * 0.4;
    p.hbend -= hurt * 0.4;
    for (const S of SIDES) this.handTo(S, this.wanted(S, hurt, t), dt);
    p.rg = this.now.R.grip;
    p.lg = this.now.L.grip;
    Object.assign(p, WRISTS, Object.fromEntries(ELBOW_PARTS.map((n) => [n, this.pose[n]])));

    this.root.updateMatrixWorld(true);
    this.mover.trunk(p);
    this.mover.limbs(p, Math.max(dt, 0.001), { R: this.hold('R'), L: this.hold('L') });
    if (this.own && this.across > 0) this.stretch();
    for (const S of SIDES) this.curl(S);
  }

  /** Across the table the own arm gets as long as it has to be: leaning far enough, the player would look into their own sleeves. */
  private stretch(): void {
    const { bones, group } = this.person;
    const more = group.worldToLocal(this.hand('R')).sub(group.worldToLocal(this.palm('R').at));
    for (const [n, k] of LONGER) bones[`${n}R`].position.addScaledVector(more, k);
    bones.handR.updateMatrixWorld(true);
  }

  /** The body, the head and the face. `k`: the part of what is left that is done now. */
  private sit(hurt: number, k: number): void {
    const p = this.pose;
    const face: Part = { ...STAND, ...FACE[hurt > 0.3 || this.rub > 0.2 ? 'hurt' : this.mood] };
    for (const n of FACE_PARTS) p[n] += ((face[n] ?? 0) - p[n]) * k;
    // The further the hands go, the more they lean.
    const far = this.brace ? 0 : Math.max(0, ...SIDES.map((S) => Math.hypot(this.now[S].at.x - signOf(S) * 0.17, this.now[S].at.z) - 0.5));
    p.hy = -0.4 + 0.12 * this.across;
    p.hz += (-Math.min(0.12, far * 0.3) - (this.own ? 0.2 : 0.36) * this.across - p.hz) * k;
    p.cbend += (0.1 + this.lean + Math.min(this.still ? 0 : 0.75, far * 1.7) + this.slump * 0.75 - p.cbend) * k;
    p.hbend = p.cbend * 0.35;
    p.cyaw += ((this.brace ? TURN : 0) - p.cyaw) * k;
    let [yaw, down] = [0, 0.1];
    if (this.look) {
      const to = this.look.clone().sub(v3(0, 1.27, -0.05 - Math.sin(p.cbend) * 0.5));
      yaw = Math.atan2(-to.x, -to.z);
      down = Math.atan2(-to.y, Math.hypot(to.x, to.z));
    }
    p.nyaw += (clamp(yaw, -0.9, 0.9) - p.cyaw - p.nyaw) * k * 0.7;
    p.nbend += (clamp(down, -0.35, 0.75) - p.cbend * 0.35 + this.slump * 0.3 - p.nbend) * k * 0.7;
  }

  /** What a hand does: what it was told, unless its owner has lost their mind over something. */
  private wanted(S: Side, hurt: number, t: number): Hand {
    const s = signOf(S);
    if (hurt > THROWN && this.cuffed) return { at: v3(s * 0.09, 1.2, -0.36), thumb: v3(0, 1, 0.2), grip: 0.2, rate: 22 };
    if (hurt > THROWN) return { at: v3(s * 0.46, 1.32, -0.28), thumb: v3(-s * 0.3, 1, 0.2), grip: 0, rate: 22 };
    if (this.out) return { ...rest(S), at: v3(s * (this.close ? 0.24 : 0.36), TOP + 0.014, -0.5) };
    if (this.rub > 0) {
      const wild = reducedMotion() ? 0 : 0.008;
      return { at: v3(s * (0.062 + wild * Math.sin(t * 19)), 1.262 + wild * Math.cos(t * 19 + s), -0.3), thumb: v3(-s * 0.35, 0.9, 0.25), fingers: v3(-s * 0.75, 0.55, 0.2), grip: 0.5, rate: 14 };
    }
    const goal = this.goal[S];
    if (!this.drum || S !== 'R' || reducedMotion()) return goal;
    const up = Math.max(0, Math.sin(t * 15));
    return { ...goal, at: goal.at.clone().add(v3(0, up * 0.012, 0)), grip: 0.2 + 0.16 * up };
  }

  private handTo(S: Side, g: Hand, dt: number): void {
    const [n, k] = [this.now[S], 1 - Math.exp(-dt * (g.rate ?? 11))];
    n.at.lerp(g.at, k);
    lean(n.thumb, g.thumb, k);
    n.grip += (g.grip - n.grip) * k;
    if (g.fingers) lean(n.fingers ??= g.fingers.clone(), g.fingers, k);
    else delete n.fingers;
    const curl = g.curl ?? [1.35 * g.grip, 1.65 * g.grip, 0.75 * g.grip, 0.35 * g.grip];
    const bent = this.bent[S];
    for (let i = 0; i < 4; i++) bent[i]! += (curl[i]! - bent[i]!) * Math.min(1, k * 1.4);
    if (g.elbow) Object.assign(this.pose, S === 'R' ? { rex: g.elbow.x, rey: g.elbow.y, rez: g.elbow.z } : { lex: g.elbow.x, ley: g.elbow.y, lez: g.elbow.z });
  }

  private hold(S: Side): Hold {
    const { at, thumb, fingers } = this.now[S];
    return { thumb, k: 1, at: () => at.clone(), ...(fingers ? { fingers } : {}) };
  }

  /** The fingers once more, each joint by itself: the pose only knows how firm a grip is. */
  private curl(S: Side): void {
    const { bones, rest: at } = this.person;
    const s = signOf(S);
    const palm = v3(...palmRest(s));
    const across = v3(...armRest(s)).cross(palm).normalize();
    const over = v3(0, 0, -1).cross(palm).normalize();
    const [first, second, thumb, inward] = this.bent[S];
    const [hand, f1, f2] = [bones[`hand${S}`], bones[`f1${S}`], bones[`f2${S}`]];
    f1.position.copy(at[`f1${S}`]).sub(at[`hand${S}`]).applyQuaternion(hand.quaternion).add(hand.position);
    f1.quaternion.copy(hand.quaternion).multiply(about(across, first));
    f2.position.copy(at[`f2${S}`]).sub(at[`f1${S}`]).applyQuaternion(f1.quaternion).add(f1.position);
    f2.quaternion.copy(f1.quaternion).multiply(about(across, second));
    bones[`thumb${S}`].quaternion.copy(hand.quaternion).multiply(about(over, thumb)).multiply(about(across, inward));
  }
}
