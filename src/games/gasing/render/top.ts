import { Color, CylinderGeometry, DoubleSide, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, RingGeometry, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import { boxMesh } from '../../../core/render/kit.ts';
import { Trail } from '../../../core/stage/trail.ts';
import type { TopView } from '../match.ts';
import { bowl, G, KIND, type Kind } from '../rules.ts';

const UP = new Vector3(0, 1, 0);
const steel = (): MeshStandardMaterial => new MeshStandardMaterial({ color: '#dfe6ee', roughness: 0.22, metalness: 0.75 });
const lathe = (points: readonly (readonly [number, number])[], m: MeshStandardMaterial): Mesh => new Mesh(new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), 40), m);

/** One top of its kind: heavy with a thick ring, wide like a plate, light with blades. It can lie in pieces. */
export class TopModel {
  readonly group = new Group();
  readonly trail: Trail;
  /** Where it left the hand. */
  readonly from = new Vector3();
  private readonly lean = new Group();
  private readonly body = new Group();
  private readonly parts: Mesh[] = [];
  private readonly core: MeshStandardMaterial;
  private readonly mark: Mesh;
  private readonly blur: Mesh<CylinderGeometry, MeshBasicMaterial>;
  private readonly aura: Mesh<SphereGeometry, MeshBasicMaterial>;
  private turn = 0;
  private down = 0;
  private roll = 0;
  private bits: { v: Vector3; w: Vector3 }[] | null = null;

  constructor(readonly color: string, readonly kind: Kind) {
    const s = KIND[kind].size;
    const tall = { heavy: 0.36, wide: 0.26, light: 0.32 }[kind];
    const wood = new MeshStandardMaterial({ color: '#a9672f', roughness: 0.35 });
    const white = new MeshStandardMaterial({ color: '#fff6e6', roughness: 0.35 });
    this.core = new MeshStandardMaterial({ color, roughness: 0.3 });
    const ring = new Mesh(new TorusGeometry(s * 0.94, kind === 'heavy' ? 0.034 : 0.022, 12, 48).rotateX(Math.PI / 2), steel());
    ring.position.y = tall * 0.5;
    this.parts.push(
      lathe([[0.001, 0], [0.012, 0.01], [0.02, 0.05], [s * 0.42, tall * 0.26], [s * 0.5, tall * 0.34], [0.001, tall * 0.34]], steel()),
      lathe([[0.001, tall * 0.3], [s * 0.6, tall * 0.32], [s * 0.94, tall * 0.44], [s * 0.96, tall * 0.56], [s * 0.7, tall * 0.68], [s * 0.3, tall * 0.76], [0.001, tall * 0.76]], this.core),
      lathe([[0.001, tall * 0.7], [s * 0.34, tall * 0.74], [s * 0.24, tall * 0.82], [0.03, tall * 0.86], [0.03, tall], [0.02, tall + 0.02], [0.001, tall + 0.02]], wood), ring,
    );
    const n = { light: 6, heavy: 3, wide: 8 }[kind];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const light = kind === 'light';
      const o = light ? boxMesh(0.075, 0.03, 0.03, steel(), 0, 0, 0) : boxMesh(s * (kind === 'wide' ? 0.3 : 0.4), 0.02, 0.05, white, 0, 0, 0);
      const r = light ? s * 1.02 : s * 0.62;
      o.position.set(Math.cos(a) * r, tall * (light ? 0.5 : 0.655), Math.sin(a) * r);
      o.rotation.y = -a + (light ? 0.7 : 0);
      if (!light) o.rotation.z = -0.24;
      this.parts.push(o);
    }
    for (const o of this.parts) { o.castShadow = true; this.body.add(o); }
    this.blur = new Mesh(new CylinderGeometry(s * 1.05, s * 1.05, tall * 0.16, 40, 1, true), new MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false, side: DoubleSide }));
    this.blur.position.y = tall * 0.5;
    this.aura = new Mesh(new SphereGeometry(s * 1.5, 24, 16), new MeshBasicMaterial({ color: '#ffd21f', transparent: true, opacity: 0, depthWrite: false }));
    this.aura.position.y = tall * 0.5;
    this.lean.add(this.body, this.blur);
    this.mark = new Mesh(new RingGeometry(s * 1.28, s * 1.55, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false }));
    this.group.add(this.lean, this.mark, this.aura);
    this.trail = new Trail(s * 0.55, 14);
  }

  held(at: Vector3): void {
    this.group.position.copy(at);
    this.from.copy(at);
    this.mark.visible = this.blur.visible = false;
    this.group.scale.setScalar(0.7);
    this.lean.rotation.set(0, 0, 0);
  }
  fly(at: Vector3, spin: number, dt: number): void {
    this.group.position.copy(at);
    this.group.scale.setScalar(Math.min(1, this.group.scale.x + dt * 1.2));
    this.turn += dt * 30 * spin;
    this.body.rotation.y = this.turn;
    this.lean.rotation.set(0.25, 0, 0.2);
  }
  burst(rng: () => number): void {
    if (this.bits) return;
    this.bits = this.parts.map((o) => ({ v: new Vector3(o.position.x * 8 + (rng() - 0.5) * 2, 1.8 + rng() * 2, o.position.z * 8 + (rng() - 0.5) * 2), w: new Vector3(rng() * 14 - 7, rng() * 14 - 7, rng() * 14 - 7) }));
    this.mark.visible = this.blur.visible = false;
  }
  still(): void { this.trail.put(null, '#ffffff'); this.aura.material.opacity = 0; }

  /** In the bowl, as the match has it. */
  play(p: TopView, t: number, dt: number): void {
    const r = Math.hypot(p.x, p.z);
    const live = p.out === null;
    const quick = p.fast > 0 || p.ride;
    this.group.scale.setScalar(1);
    this.group.position.set(p.x, r > G.r ? Math.max(0.015, bowl(G.r) - (r - G.r) * 0.5) : bowl(r), p.z);
    this.trail.put(live && (p.dash > 0 || quick) ? this.group.position.clone().add(new Vector3(0, 0.12, 0)) : null, quick ? '#ffd21f' : this.color, quick ? 1.8 : 1);
    this.aura.material.opacity = live && p.fury >= 100 ? 0.18 + 0.1 * Math.sin(t * 14) : 0;
    this.aura.scale.setScalar(1 + 0.08 * Math.sin(t * 14));
    if (this.bits) return this.fall(dt);

    const [ux, uz] = [p.x / (r || 1), p.z / (r || 1)];
    const steep = 0.48 * Math.min(1, r / G.r) ** 1.4;
    this.mark.quaternion.setFromUnitVectors(UP, new Vector3((-ux * steep) / G.r, 1, (-uz * steep) / G.r).normalize());
    this.mark.position.y = 0.03;
    this.mark.visible = live;
    this.turn += dt * (live ? 10 + 28 * p.spin : 14 * p.spin);
    this.body.rotation.y = this.turn;
    this.blur.visible = live && p.spin > 0.15;
    this.blur.material.opacity = 0.16 + 0.3 * p.spin;
    this.core.color.set(this.color).lerp(new Color('#2a1c18'), Math.min(0.55, p.crack * 0.0055));
    this.down = live ? 0 : Math.min(1, this.down + dt * 2.6);
    if (this.down > 0) {
      this.roll += dt * 6 * Math.max(0, p.spin);
      this.lean.rotation.order = 'YXZ';
      this.lean.rotation.set(0, this.roll + p.slot, this.down * this.down * 1.25 + 0.25 * (1 - this.down));
      return;
    }
    // The slower, the more it sways.
    const loose = Math.max(0, 1 - p.spin / 0.45);
    const w = loose * loose * 0.5 + 0.03 + p.crack * 0.0006;
    const q = t * (9 - 4 * loose) + p.slot * 2;
    const slope = steep * (p.ride ? 1.5 : 1) * 0.5;
    this.lean.rotation.order = 'XYZ';
    this.lean.rotation.set(p.tz * 0.2 + p.vz * 0.07 + Math.cos(q) * w - uz * slope, 0, -p.tx * 0.2 - p.vx * 0.07 - Math.sin(q) * w + ux * slope);
  }
  private fall(dt: number): void {
    this.parts.forEach((o, i) => {
      const b = this.bits![i]!;
      b.v.y -= 9.8 * dt;
      o.position.addScaledVector(b.v, dt);
      o.rotation.x += b.w.x * dt;
      o.rotation.z += b.w.z * dt;
      if (o.position.y >= 0.02) return;
      o.position.y = 0.02;
      b.v.set(b.v.x * 0.6, b.v.y * -0.4, b.v.z * 0.6);
      b.w.multiplyScalar(0.5);
    });
  }
}
