import { Color, CylinderGeometry, DoubleSide, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, RingGeometry, Shape, ShapeGeometry, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import type { Object3D } from 'three';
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
  /** Since it lies, s. */
  private lain = 0;
  private roll = 0;
  private bits: { o: Object3D; v: Vector3; w: Vector3; flat: number }[] | null = null;

  private get tall(): number { return { heavy: 0.36, wide: 0.26, light: 0.32 }[this.kind]; }

  constructor(readonly color: string, readonly kind: Kind) {
    const s = KIND[kind].size;
    const { tall } = this;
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
  /**
   * It splits, as wood does: the body along its grain into wedges with raw sides, the ring into bent ends, and the tip and the handle come off whole. All of it goes on
   * the way it was turning, low over the floor, and little of it up.
   */
  burst(rng: () => number, spin = 0.4): void {
    if (this.bits) return;
    const { size: s } = KIND[this.kind];
    const { tall } = this;
    const raw = new MeshStandardMaterial({ color: '#d9a866', roughness: 0.85, side: DoubleSide });
    const [tip, , handle] = this.parts;
    const all: Object3D[] = [tip!, handle!];
    for (const o of this.parts) if (o !== tip && o !== handle) o.visible = false;
    const outline = [[0.001, 0.3], [0.6, 0.32], [0.94, 0.44], [0.96, 0.56], [0.7, 0.68], [0.3, 0.76], [0.001, 0.76]].map(([x, y]) => new Vector2(x! * s, (y! - 0.53) * tall));
    let from = rng() * 6;
    const wide = [0.9, 1.35, 0.7, 1.15, 1.05].map((w) => w * (0.85 + rng() * 0.3));
    const sum = wide.reduce((a, b) => a + b, 0);
    const middles: number[] = [];
    for (const w of wide) {
      const arc = (w / sum) * Math.PI * 2;
      const piece = new Group();
      piece.add(new Mesh(new LatheGeometry(outline, 8, from, arc), this.core));
      for (const a of [from, from + arc]) piece.add(new Mesh(new ShapeGeometry(new Shape(outline)).rotateY(a - Math.PI / 2), raw)); // where it broke
      piece.position.y = tall * 0.53;
      middles.push(from + arc / 2);
      all.push(piece);
      if (rng() < 0.75) {
        const end = new Mesh(new TorusGeometry(s * 0.94, 0.02, 8, 12, arc * 0.8).rotateX(Math.PI / 2).rotateY(from - Math.PI / 2), steel());
        end.position.y = tall * 0.5;
        middles.push(from + arc / 2);
        all.push(end);
      }
      from += arc;
    }
    for (let i = 0; i < 9; i++) {
      const chip = boxMesh(0.012 + rng() * 0.03, 0.006, 0.008 + rng() * 0.012, i % 3 ? raw : this.core, 0, tall * 0.5, 0);
      middles.push(rng() * 7);
      all.push(chip);
    }
    this.bits = all.map((o, i) => {
      if (!o.parent) this.body.add(o);
      o.traverse((q) => { q.castShadow = true; });
      const a = i < 2 ? rng() * 7 : middles[i - 2]!;
      const out = new Vector3(Math.sin(a), 0, Math.cos(a));
      const quick = (0.5 + 1.5 * spin) * (0.6 + rng() * 0.6) * (i < 2 ? 0.25 : 1);
      const v = out.clone().multiplyScalar(0.7 * quick).add(new Vector3(out.z, 0, -out.x).multiplyScalar(quick)).setY(0.5 + rng() * 0.9);
      return { o, v, w: new Vector3(rng() * 10 - 5, (rng() - 0.3) * 12, rng() * 10 - 5), flat: 0.012 + rng() * 0.02 };
    });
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
      this.roll += dt * 9 * Math.max(0, p.spin);
      // It comes to rest on its tip and its rim, and rocks a little before it does.
      const rest = Math.atan2(this.tall * 0.5, KIND[this.kind].size * 0.96);
      const rocks = this.down >= 1 ? Math.abs(Math.sin((this.lain += dt) * 13)) * 0.22 * Math.exp(-this.lain * 4) : 0;
      this.lean.rotation.order = 'YXZ';
      this.lean.rotation.set(0, this.roll + p.slot, rest * (0.35 + 0.65 * this.down * this.down) - rest * rocks);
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
    const { x: gx, y: gy, z: gz } = this.group.position;
    const [c, n] = [Math.cos(this.turn), Math.sin(this.turn)];
    this.lean.rotation.set(0, 0, 0);
    this.body.rotation.y = this.turn;
    for (const b of this.bits!) {
      const { position: p, rotation: r } = b.o;
      b.v.y -= 9.8 * dt;
      p.addScaledVector(b.v, dt);
      r.x += b.w.x * dt;
      r.y += b.w.y * dt;
      r.z += b.w.z * dt;
      // The floor is a bowl: it stands higher further out, and what lies there slides back a little.
      const [wx, wz] = [gx + p.x * c + p.z * n, gz - p.x * n + p.z * c];
      const far = Math.min(G.r, Math.hypot(wx, wz));
      const floor = bowl(far) - gy + b.flat;
      if (p.y > floor) continue;
      p.y = floor;
      const hard = -b.v.y;
      b.v.y = hard > 0.5 ? hard * 0.28 : 0;
      const rub = Math.exp(-(hard > 0.5 ? 14 : 5) * dt);
      b.v.x *= rub;
      b.v.z *= rub;
      b.w.multiplyScalar(hard > 0.5 ? 0.55 : Math.exp(-9 * dt));
      if (hard > 0.5) continue;
      // It comes to lie on its side.
      const lie = Math.round(r.z / (Math.PI / 2)) * (Math.PI / 2);
      r.z += (lie - r.z) * Math.min(1, dt * 7);
      r.x += (Math.round(r.x / Math.PI) * Math.PI - r.x) * Math.min(1, dt * 7);
    }
  }
}
