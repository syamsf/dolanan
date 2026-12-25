import { CylinderGeometry, DoubleSide, Group, Mesh, SphereGeometry, Vector3 } from 'three';
import { MOUTH_Y, buildBody, type Body } from '../../../core/render/figure/body.ts';
import { idle } from '../../../core/render/figure/idle.ts';
import { AT, ease, gripTurn, mix, trunkOf, turned } from '../../../core/render/figure/pose.ts';
import { setArm, setHead, setLeg, setTrunk } from '../../../core/render/figure/rig.ts';
import { matte } from '../../../core/render/kit.ts';
import { LOOKS, TEAM_COLORS, type Mood } from '../../../core/render/player.ts';
import type { FighterView } from '../match.ts';
import { foamSword, Trail } from './blade.ts';

const BACK = new Vector3(0, 0, 1);
/** How fast the drawn sword gets to where it is: holding it, and in a swing. */
const FOLLOW = { hold: 15, swing: 60 } as const;

/** `edge`: how close to the edge of the deck, 0..1. `wet`: in the water, having come up again. */
export interface Around { mood: Mood | null; edge: number; wet: boolean }

/** A player with a soft helmet and vest and both hands on a foam sword. */
export class Fighter {
  readonly group = new Group();
  readonly trail = new Trail();
  private readonly body: Body;
  private readonly sword: Group;
  private readonly blade = new Vector3(0, 0.4, -0.9);
  private time: number;
  private moodAge = 0;
  private stab = 0;
  /** How much of a fall can be seen: turning over, 0..1. */
  private tumble = 0;

  constructor(private readonly side: 0 | 1) {
    const color = TEAM_COLORS[side];
    this.time = side * 1.7;
    this.body = buildBody(this.group, { ...LOOKS[side * 2]!, team: color });
    this.sword = foamSword(color);
    this.group.add(this.sword);
    this.pad(color);
    this.group.rotation.y = side === 0 ? 0 : Math.PI;
    this.group.rotation.order = 'YXZ';
  }

  /** The helmet leaves the face free, which is at -z. */
  private pad(color: string): void {
    const { head, chest } = this.body.bones;
    const soft = matte(color, 0.75);
    soft.side = DoubleSide;
    const face = 0.92;
    const [shell, top] = [
      new SphereGeometry(0.262, 30, 18, 1.5 * Math.PI + face, 2 * (Math.PI - face), 0.75, 1.5),
      new SphereGeometry(0.262, 30, 10, 0, 2 * Math.PI, 0, 0.95),
    ];
    const ridge = new Mesh(new CylinderGeometry(0.268, 0.268, 0.05, 30, 1, true, -0.4, 2.85), matte('#ffffff', 0.7));
    ridge.material.side = DoubleSide;
    ridge.rotation.z = Math.PI / 2; // from the neck over the top to the forehead
    const helmet = new Group().add(new Mesh(shell, soft), new Mesh(top, soft), ridge);
    helmet.name = 'helmet';
    helmet.position.set(0, 0.243, 0.004);
    helmet.scale.set(1.02, 1.05, 1.02);
    const vest = new Mesh(new CylinderGeometry(0.226, 0.236, 0.34, 32), soft);
    vest.scale.z = 0.84;
    vest.position.set(0, 0.13, 0);
    const belt = new Mesh(new CylinderGeometry(0.24, 0.24, 0.05, 32, 1, true), matte('#ffffff', 0.7));
    belt.scale.z = 0.84;
    belt.position.set(0, 0.03, 0);
    for (const m of [...helmet.children, vest, belt]) m.castShadow = true;
    head.add(helmet);
    chest.add(vest, belt);
  }

  /** As if they had stood there all along. */
  reset(): void {
    this.trail.reset();
    this.tumble = this.stab = 0;
    this.blade.set(0, 0.4, -0.9).normalize();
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
    const { want, bob } = idle(this.time, mood, this.moodAge);
    const pose = [...want];
    const dizzy = v.stun > 0 ? Math.sin(this.time * 14) * 0.16 * Math.min(1, v.stun * 2) : 0;
    const teeter = edge * Math.sin(this.time * 11) * 0.13;
    if (!loose) {
      pose[AT.yaw] = -blade.x * 0.45 + dizzy - this.stab * 0.3;
      pose[AT.pitch] = 0.1 - blade.z * 0.08 + this.stab * 0.22 - v.hurt * 1.6 - edge * 0.12;
      pose[AT.roll] = -blade.x * 0.08 + dizzy + teeter;
      pose[AT.drop] = 0.07 + this.stab * 0.05;
    } else if (falling) {
      pose[AT.pitch] = -0.35;
      pose[AT.drop] = 0;
    }
    const trunk = trunkOf(pose, bob);
    const { bones, mouth } = this.body;
    setTrunk(bones, trunk);
    // Arms go round and round on the way down, and up in the air for joy or out of the water.
    const spin = this.time * 13;
    const wave = (s: 1 | -1): Vector3 => falling ? new Vector3(s * 0.45, 1.5 + 0.3 * Math.sin(spin + s), 0.3 * Math.cos(spin + s))
      : wet ? new Vector3(s * 0.55, 1.5 + 0.12 * Math.sin(this.time * 5 + s), -0.25)
      : new Vector3(s * 0.36, mood === 'cheer' ? 1.75 : 0.86, -0.1);
    const hand = loose ? wave(1) : new Vector3(0.2 + blade.x * 0.24, 1.14 + blade.y * 0.2, -0.38 + Math.min(0, blade.z) * 0.16 - this.stab * 0.16);
    const along = !loose ? blade : falling || wet || mood === 'cheer' ? new Vector3(0.15, 1, -0.3).normalize() : new Vector3(0.1, -0.8, -0.5).normalize();
    setArm(bones, 'R', trunk, hand, new Vector3(0.8, -0.8, 0.3));
    this.sword.position.copy(bones.handR.position);
    this.sword.quaternion.copy(gripTurn(along, BACK));
    bones.handR.quaternion.copy(this.sword.quaternion);
    const second = loose ? wave(-1) : this.sword.position.clone().addScaledVector(along, -0.13);
    setArm(bones, 'L', trunk, second, new Vector3(-0.8, -0.8, 0.2));
    ([[0.16, -0.17 - this.stab * 0.2], [-0.15, 0.16]] as const).forEach(([x, z], i) => setLeg(
      bones, i as 0 | 1, trunk,
      { at: { x, y: 0, z: z + (falling ? 0.25 * Math.sin(spin + i * 3) : 0) }, lift: falling ? 0.25 + 0.1 * Math.sin(spin + i * 3) : 0, yaw: i ? 0.35 : 0, planted: !falling },
      { hop: mood === 'cheer' ? bob : 0, jump: 0, run: 0 },
    ));
    const sad = !wet && (mood === 'droop' || v.stun > 0 || v.hurt > 0 || falling);
    setHead(bones, trunk, turned(dizzy * 1.5, sad ? -0.25 : 0), falling ? 1.25 : Math.sin(this.time * 1.7) > 0.995 ? 0.12 : 1);
    mouth.position.y = sad ? MOUTH_Y.frown : MOUTH_Y.smile;
    mouth.rotation.z = sad ? 0 : Math.PI;
    this.group.updateMatrixWorld(true);
    this.trail.update(this.sword, v.fast, dt);
  }
}
