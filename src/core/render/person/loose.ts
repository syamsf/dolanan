import { Quaternion, Vector3 } from 'three';
import { BODY, type BoneName } from './bones.ts';
import { clamp } from './clay.ts';
import { BIG, type Person } from './person.ts';

/** A place that is pulled along on a spring. */
class Spring {
  readonly at = new Vector3();
  private readonly speed = new Vector3();
  constructor(private readonly pull: number, private readonly drag: number) {}

  put(at: Vector3): void {
    this.at.copy(at);
    this.speed.set(0, 0, 0);
  }
  step(to: Vector3, dt: number): Vector3 {
    const n = Math.max(1, Math.ceil(dt / 0.006));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.speed.addScaledVector(to.clone().sub(this.at), this.pull * h).multiplyScalar(Math.exp(-this.drag * h));
      this.at.addScaledVector(this.speed, h);
    }
    return this.at;
  }
}

/** Further than this in one picture is not a movement but another place, m. */
const JUMP = 0.6;
const LINKS = [0, 1, 2] as const;
/** How stiffly each part of a tail of hair keeps its shape, from the head down. */
const STIFF = [60, 12, 5] as const;
/** The tail stays this far off the middle of the head, and of the back, m. */
const CLEAR = { head: 0.262, back: 0.19 } as const;

/** Hair and shirt come after the body. It is worked out in the world, so that walking and jumping move them too. */
export class Loose {
  private readonly top = new Spring(210, 9);
  private readonly hem = new Spring(150, 10);
  private readonly tail: { at: Vector3; speed: Vector3 }[] = [];
  private last: Vector3 | null = null;
  /** Nothing swings. */
  still = false;

  constructor(private readonly who: Person) {}

  reset(): void { this.last = null; }

  /** A place on a bone, as it was modelled, in the world now. */
  private world(bone: BoneName, at: Vector3): Vector3 {
    const { bones, rest, group } = this.who;
    const b = bones[bone];
    return group.localToWorld(at.clone().sub(rest[bone]).multiplyScalar(b.scale.x).applyQuaternion(b.quaternion).add(b.position));
  }

  private put(n: BoneName, at: Vector3, turn: Quaternion): void {
    this.who.bones[n].position.copy(at);
    this.who.bones[n].quaternion.copy(turn);
  }

  update(dt: number): void {
    const { bones, rest, group, who: { style, tall } } = this.who;
    group.updateWorldMatrix(true, false);
    const turn = group.getWorldQuaternion(new Quaternion());
    const back = turn.clone().invert();
    const [top, seat] = [this.world('head', rest.fringe), this.world('pelvis', new Vector3(0, 0.86, 0))];
    const fresh = this.still || !this.last || top.distanceTo(this.last) > JUMP;
    if (fresh) {
      this.top.put(top);
      this.hem.put(seat);
    }
    this.last = top.clone();

    const behind = (s: Spring, to: Vector3, most: number): Vector3 => s.step(to, dt).clone().sub(to).clampLength(0, most).applyQuaternion(back);
    const lean = (v: Vector3, k: number): Quaternion => {
      const axis = new Vector3(v.z, 0, -v.x);
      return new Quaternion().setFromAxisAngle(axis.lengthSq() > 1e-12 ? axis.normalize() : axis.set(1, 0, 0), Math.hypot(v.x, v.z) * k);
    };
    const { head, pelvis } = bones;
    const hair = behind(this.top, top, 0.06);
    const onHead = rest.fringe.clone().sub(rest.head).multiplyScalar(BIG).applyQuaternion(head.quaternion).add(head.position);
    this.put('fringe', onHead.add(new Vector3(0, hair.y * 0.35, 0)), lean(hair, 3.2).multiply(head.quaternion));
    const shirt = behind(this.hem, seat, 0.07);
    const onHips = rest.hem.clone().sub(rest.pelvis).applyQuaternion(pelvis.quaternion).add(pelvis.position);
    this.put('hem', onHips.add(new Vector3(0, clamp(shirt.y, -0.01, 0.04) * 0.5, 0)), lean(shirt.negate(), -2.6).multiply(pelvis.quaternion));

    if (style === 'tail') this.swing(dt, fresh, turn, back, tall);
    else for (const i of LINKS) this.put(`tail${i + 1}` as BoneName, head.position, head.quaternion);
  }

  /** Three links that hang, swing, and stay off the head and the back. */
  private swing(dt: number, fresh: boolean, turn: Quaternion, back: Quaternion, tall: number): void {
    const { bones: { head }, rest, group } = this.who;
    const root = this.world('head', rest.tail1);
    const on = turn.clone().multiply(head.quaternion);
    /** Each link as it would be if it were stiff. */
    const links = LINKS.map((i) => rest[`tail${i + 2}` as 'tail4'].clone().sub(rest[`tail${i + 1}` as 'tail1']));
    const stiff = links.map((l) => l.clone().multiplyScalar(BIG * tall).applyQuaternion(on));
    if (fresh || !this.tail.length) {
      let at = root;
      LINKS.forEach((i) => { at = at.clone().add(stiff[i]!); this.tail[i] = { at, speed: new Vector3() }; });
    }
    const [skull, spine] = [this.world('head', new Vector3(0, BODY.skull, 0)), this.world('chest', new Vector3(0, 1.3, 0.02))];
    const behind = new Vector3(0, 0, 1).applyQuaternion(on);
    const n = Math.max(1, Math.ceil(dt / 0.005));
    const h = dt / n;
    for (let k = 0; k < n; k++) {
      let from = root;
      this.tail.forEach((l, i) => {
        const was = l.at.clone();
        l.speed.y -= 9.8 * h;
        l.speed.multiplyScalar(Math.exp(-3.2 * h));
        l.at.addScaledVector(l.speed, h).lerp(from.clone().add(stiff[i]!), 1 - Math.exp(-STIFF[i]! * h));
        const off = l.at.clone().sub(skull);
        if (off.length() < CLEAR.head) l.at.addScaledVector(off.clone().normalize(), CLEAR.head - off.length());
        const near = l.at.clone().sub(spine);
        near.y *= 0.4;
        if (near.length() < CLEAR.back) l.at.addScaledVector(behind, CLEAR.back - near.length());
        l.at.sub(from).setLength(stiff[i]!.length()).add(from);
        if (h > 0) l.speed.copy(l.at).sub(was).divideScalar(h).clampLength(0, 6);
        from = l.at;
      });
    }
    let from = root;
    this.tail.forEach((l, i) => {
      const now = l.at.clone().sub(from).applyQuaternion(back).normalize();
      const then = links[i]!.clone().normalize().applyQuaternion(head.quaternion);
      this.put(`tail${i + 1}` as BoneName, group.worldToLocal(from.clone()), new Quaternion().setFromUnitVectors(then, now).multiply(head.quaternion));
      from = l.at;
    });
  }
}
