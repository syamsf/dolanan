import { Bone, Group, Matrix4, Object3D, Skeleton, SkinnedMesh, Vector3, type Color } from 'three';
import { PLAYER_COLORS, TEAM_COLORS } from '../player.ts';
import { BODY, BONES, SIDES, armRest, palmRest, restOf, shouldersOf, signOf, type BoneName, type Side } from './bones.ts';
import { CAST, type Kit, type Who } from './cast.ts';
import { personPaint, type Face } from './paint.ts';
import { surfaceOf } from './people.ts';

/** Heads are drawn this much bigger than they are modelled. */
export const BIG = 1.09;

/** One of the four players in one of the outfits. Without the loaded surface (in a test) there are only bones. */
export class Person {
  /** The person's own space, see bones.ts. It is smaller or larger as the person is. */
  readonly group = new Group();
  /** For what they hold: in here 1 is 1 m whoever they are, so a place in `group` is `outside` in here. */
  readonly props = new Group();
  readonly bones: Record<BoneName, Bone>;
  /** Where each hand holds things: on its bone. */
  readonly palms: Record<Side, Object3D>;
  readonly rest: Record<BoneName | 'tail4', Vector3>;
  readonly face: Face;
  /** The colour of their clothes. */
  readonly dye: Color;
  readonly who: Who;
  readonly shoulders: number;

  /** `look`: what is different about this one only. */
  constructor(readonly slot: number, readonly kit: Kit, look: Partial<Pick<Who, 'skin' | 'hair' | 'eyes' | 'tall'>> = {}) {
    const who = this.who = { ...CAST[slot]!, ...look };
    this.shoulders = shouldersOf(who);
    const rest = restOf(who);
    this.rest = Object.fromEntries(Object.entries(rest).map(([n, at]) => [n, new Vector3(...at)])) as Person['rest'];
    this.bones = Object.fromEntries(BONES.map((n) => {
      const b = new Bone();
      b.name = n;
      b.position.copy(this.rest[n]);
      this.group.add(b);
      return [n, b];
    })) as Person['bones'];
    this.palms = Object.fromEntries(SIDES.map((S) => {
      const o = new Object3D();
      o.position.copy(palmAt(S));
      this.bones[`hand${S}`].add(o);
      return [S, o];
    })) as Person['palms'];
    this.group.updateMatrixWorld(true);

    const { material, face, dye } = personPaint(who, kit, kit === 'court' ? TEAM_COLORS[slot < 2 ? 0 : 1] : PLAYER_COLORS[slot]!);
    this.face = face;
    this.dye = dye;
    const surface = surfaceOf(slot, kit);
    if (surface) {
      const mesh = new SkinnedMesh(surface, material);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false; // its shape changes every frame
      this.group.add(mesh);
      mesh.bind(new Skeleton(BONES.map((n) => this.bones[n])), new Matrix4());
    }
    for (const n of ['head', 'fringe', 'tail1', 'tail2', 'tail3'] as const) this.bones[n].scale.setScalar(BIG);
    this.group.scale.setScalar(who.tall);
    this.props.scale.setScalar(1 / who.tall);
    this.group.add(this.props);
  }

  /** A place in `group`, as `props` has it. */
  outside(at: Vector3): Vector3 { return at.clone().multiplyScalar(this.who.tall); }
  /** And back. */
  inside(at: Vector3): Vector3 { return at.clone().divideScalar(this.who.tall); }
}

/** From the wrist to where a hand holds things, while the body is modelled. */
export function palmAt(S: Side): Vector3 {
  const s = signOf(S);
  return new Vector3(...armRest(s)).multiplyScalar(BODY.grip.along).addScaledVector(new Vector3(...palmRest(s)), BODY.grip.out);
}
