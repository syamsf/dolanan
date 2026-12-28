import { Group, Vector3 } from 'three';
import { SIDES } from '../../../core/render/person/bones.ts';
import { smooth } from '../../../core/render/ease.ts';
import { cuffLink, cuffRing } from './items.ts';
import { MAKE } from './made.ts';
import type { Sitter } from './sitter.ts';

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const LINKS = 6;
/** How long a link is, and where the chain starts on a ring, m. */
const LONG = 0.0155;
const LOCK = -0.05;
const SIZE = 0.9;
/** A ring flies to its wrist, and shuts, for so long, s. */
const SEC = 0.24;
/** They sit so far up the arm from the wrist, m. */
const UP = 0.022;
/** How long somebody tears at them when their turn is skipped, s. */
const TUG = 0.8;

/** Handcuffs on somebody's wrists. */
export class Cuffs {
  readonly root = new Group();
  private readonly rings = [cuffRing(), cuffRing()] as const;
  private readonly links = Array.from({ length: LINKS }, () => cuffLink());
  /** How far each ring is on its way. */
  private readonly on: [number, number] = [0, 0];
  private shut = 0;
  private from = v3(0, 1, 0);
  private t = 0;
  /** How much they tear at them now, 0..1. */
  tug = 0;

  constructor() {
    for (const r of this.rings) r.scale.setScalar(SIZE);
    this.root.add(...this.rings, ...this.links);
    this.root.visible = false;
  }

  reset(): void {
    this.shut = this.tug = this.on[0] = this.on[1] = 0;
    this.root.visible = false;
  }

  /** Their turn is skipped. */
  tear(): void { if (this.shut === 2) this.tug = 1; }

  /** `shut`: how many are to be on their wrists, 0 to 2; the first one comes `from` a hand. Returns the cuffs as they fall off, along their own y. */
  update(a: Sitter, shut: number, from: Vector3, dt: number): Group | null {
    this.t += dt;
    this.tug = Math.max(0, this.tug - dt / TUG);
    if (this.tug > 0) shut = 2;
    if (shut > 0 && this.shut === 0) this.from.copy(from);
    const off = shut === 0 && this.shut === 2 ? this.fall(a) : null;
    if (shut === 0) this.on[0] = this.on[1] = 0;
    this.shut = shut;
    this.root.visible = shut > 0;
    if (shut > 0) this.wear(a, dt);
    return off;
  }

  private fall(a: Sitter): Group {
    const [p, q] = SIDES.map((S) => a.wrist(S).at) as [Vector3, Vector3];
    const one = MAKE.cuffs();
    one.rotation.z = Math.PI / 2;
    one.scale.setScalar(1.15);
    const o = new Group().add(one);
    o.name = 'cuffs';
    o.position.lerpVectors(p, q, 0.5);
    o.quaternion.setFromUnitVectors(v3(0, 1, 0), q.sub(p).normalize());
    return o;
  }

  private wear(a: Sitter, dt: number): void {
    const at = SIDES.map((S, i) => {
      if (this.shut > i) this.on[i as 0 | 1] = Math.min(1, this.on[i as 0 | 1] + dt / SEC);
      const [k, ring] = [this.on[i as 0 | 1], this.rings[i as 0 | 1]];
      const { at: wrist, way } = a.wrist(S);
      const there = wrist.addScaledVector(way, -UP);
      // The second one hangs from the first until it is shut.
      const start = i === 0 ? this.from.clone() : this.rings[0].position.clone().add(a.root.localToWorld(v3(-0.07 + Math.sin(this.t * 9) * 0.02, -0.03, -0.05)).sub(a.root.position));
      ring.position.copy(start.lerp(there, smooth(k)));
      if (i === 0) ring.position.y += Math.sin(k * Math.PI) * 0.12;
      ring.quaternion.setFromUnitVectors(v3(0, 0, 1), way);
      if (k < 1) ring.rotateX((1 - k) * (i ? 1.5 : 11));
      return ring.position;
    }) as [Vector3, Vector3];
    this.rings.forEach((r, i) => { // their locks face each other
      if (this.on[i as 0 | 1] < 1) return;
      const to = at[(1 - i) as 0 | 1].clone().sub(at[i as 0 | 1]).applyQuaternion(r.quaternion.clone().invert());
      r.rotateZ(Math.atan2(to.x, -to.y));
    });
    const [p, q] = this.rings.map((r) => v3(0, LOCK * SIZE, 0).applyQuaternion(r.quaternion).add(r.position)) as [Vector3, Vector3];
    const far = p.distanceTo(q);
    const sag = Math.max(0.004, 0.03 - far * 0.25);
    const spot = (k: number): Vector3 => p.clone().lerp(q, k).add(v3(0, -sag * 4 * k * (1 - k), 0));
    this.links.forEach((l, i) => {
      const k = (i + 0.5) / LINKS;
      const d = spot(k + 0.05).sub(spot(k - 0.05));
      l.position.copy(spot(k));
      l.quaternion.setFromUnitVectors(v3(1, 0, 0), d.lengthSq() > 1e-9 ? d.normalize() : v3(1, 0, 0));
      l.rotateX(i % 2 ? Math.PI / 2 : 0);
      l.scale.x = Math.max(0.9, (far / LINKS / LONG) * 1.1);
    });
  }
}
