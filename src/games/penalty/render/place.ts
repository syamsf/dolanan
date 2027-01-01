import { BoxGeometry, CapsuleGeometry, CircleGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, SphereGeometry, type BufferAttribute } from 'three';
import { at, mesh, sign, stands } from '../../../core/render/around.ts';
import { canvasTexture, instances, matte, type Instance } from '../../../core/render/kit.ts';
import { ground, lawn, lines, trees } from '../../../core/render/sportsGround.ts';
import { createRng } from '../../../core/rng.ts';
import type { Place } from '../../../core/stage/scene.ts';
import { LINE, P } from '../rules.ts';

/** The net: it bulges where the ball goes in, swings back, and is thin for whoever looks through it. */
export class Net {
  readonly parts: Mesh<PlaneGeometry, MeshBasicMaterial>[];
  private readonly flat: Float32Array;
  private bulge = { x: 0, y: 1, k: 0 };
  private since = 0;

  constructor() {
    const web = (w: number, h: number): MeshBasicMaterial => {
      const map = canvasTexture(Math.round(w * 48), Math.round(h * 48), (g) => {
        g.strokeStyle = 'rgba(255,255,255,.85)';
        g.lineWidth = 1.6;
        for (let x = 0; x <= w * 48; x += 6.8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h * 48); g.stroke(); }
        for (let y = 0; y <= h * 48; y += 6.8) { g.beginPath(); g.moveTo(0, y); g.lineTo(w * 48, y); g.stroke(); }
      });
      return new MeshBasicMaterial({ ...(map ? { map } : { color: '#ffffff' }), transparent: true, side: DoubleSide, depthWrite: false });
    };
    const { post, bar, deep } = P;
    const back = new Mesh(new PlaneGeometry(post * 2, bar, 20, 10), web(post * 2, bar));
    back.position.set(0, bar / 2, LINE - deep);
    const top = new Mesh(new PlaneGeometry(post * 2, deep), web(post * 2, deep));
    top.rotation.x = Math.PI / 2;
    top.position.set(0, bar, LINE - deep / 2);
    const sides = [-1, 1].map((s) => {
      const side = new Mesh(new PlaneGeometry(deep, bar), web(deep, bar));
      side.rotation.y = Math.PI / 2;
      side.position.set(s * post, bar / 2, LINE - deep / 2);
      return side;
    });
    this.parts = [back, top, ...sides];
    this.flat = Float32Array.from(back.geometry.getAttribute('position').array);
  }
  through(on: boolean): void { for (const n of this.parts) n.material.opacity = on ? 0.2 : 1; }
  hit(x: number, y: number, speed: number): void { this.bulge = { x: Math.min(P.post, Math.max(-P.post, x)), y, k: Math.min(1, Math.max(0.25, speed / 16)) }; this.since = 0; }
  still(): void { if (this.bulge.k) { this.bulge.k = 1e-3; this.update(0); this.bulge.k = 0; } }
  update(dt: number): void {
    const b = this.bulge;
    if (b.k <= 0) return;
    this.since += dt;
    b.k *= Math.exp(-3.2 * dt * 0.35);
    if (b.k < 0.004) b.k = 0;
    const k = b.k * (0.55 + 0.45 * Math.cos(this.since * 11) * Math.exp(-this.since * 1.5)) * Math.min(1, this.since / 0.05);
    const pos = this.parts[0]!.geometry.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const [x, y] = [this.flat[i * 3]!, this.flat[i * 3 + 1]! + P.bar / 2];
      const edge = Math.min(1, (P.post - Math.abs(x)) * 2, (P.bar - y) * 2.5);
      pos.setZ(i, -0.75 * k * Math.exp(-((x - b.x) ** 2 + (y - b.y) ** 2) * 1.1) * Math.max(0, edge));
    }
    pos.needsUpdate = true;
  }
}

/** What a keeper wears on that hand: thick fingers, a broad back, and a strap. Its origin is the palm, the fingers go to -y. */
export function keeperGlove(S: 'R' | 'L'): Group {
  const s = S === 'R' ? -1 : 1; // the palm looks that way
  const [back, palm, strap] = [matte('#ffd21f', 0.6), matte('#fbfaf6', 0.9), matte('#1d2b45', 0.6)];
  const pad = ([x, y, z]: readonly number[], [a, b, c]: readonly number[], m = back): Mesh => mesh(new SphereGeometry(1, 14, 10).scale(a!, b!, c!), m, x, y, z);
  const o = new Group().add(pad([0, 0.01, 0], [0.042, 0.075, 0.07]), pad([s * 0.016, 0.0, 0], [0.036, 0.064, 0.06], palm), mesh(new CylinderGeometry(0.046, 0.05, 0.055, 14).translate(0, 0.085, 0), strap));
  for (const [i, z] of [-0.05, -0.017, 0.017, 0.05].entries()) o.add(mesh(new CapsuleGeometry(0.0205, 0.07, 4, 10).translate(s * 0.004, -0.095 + Math.abs(i - 1.4) * 0.011, z), back));
  const thumb = mesh(new CapsuleGeometry(0.021, 0.045, 4, 10), back, s * 0.012, -0.03, -0.08);
  thumb.rotation.x = 0.7;
  return o.add(thumb);
}
/** A small football field with its goal, and people on all sides. */
export function pitch(): { place: Place; net: Net } {
  const rng = createRng(21);
  const group = ground(lawn('#63b04c', '#6cbb54', 12, 5), [140, 110], -10, { x: 12, z: 14 });
  group.add(lines([[0, LINE, 44, 0.12], [-20.15, LINE + 8.25, 0.12, 16.5], [20.15, LINE + 8.25, 0.12, 16.5], [0, LINE + 16.5, 40.3, 0.12], [-9.16, LINE + 2.75, 0.12, 5.5], [9.16, LINE + 2.75, 0.12, 5.5], [0, LINE + 5.5, 18.32, 0.12]]));
  const white = matte('#ffffff', 1);
  const flat = (g: CircleGeometry | RingGeometry): Mesh => { const o = new Mesh(g.rotateX(-Math.PI / 2), white); o.position.y = 0.007; return o; };
  group.add(flat(new CircleGeometry(0.13, 20)), flat(new RingGeometry(9.09, 9.21, 48, 1, Math.PI * 1.2, Math.PI * 0.6)));
  const wood = matte('#fbfaf6', 0.35);
  const { post, bar, deep, tube: r } = P;
  for (const s of [-1, 1]) group.add(mesh(new CylinderGeometry(r, r, bar + r, 14), wood, s * post, (bar + r) / 2, LINE), mesh(new CylinderGeometry(0.03, 0.03, bar * 0.98, 8), matte('#cfd6df'), s * post, bar * 0.49, LINE - deep));
  group.add(mesh(new CylinderGeometry(r, r, post * 2 + r * 2, 14).rotateZ(Math.PI / 2), wood, 0, bar, LINE));
  const net = new Net();
  group.add(...net.parts);
  const colors = { step: '#e6e0d2', wall: '#f7efe0' };
  const crowd = stands(group, [{ x: 0, y: 0, z: LINE - 6.5, turn: 0, long: 26, rows: 6 }, { x: -19, y: 0, z: LINE + 1, turn: 0.5, long: 12, rows: 5 }, { x: 19, y: 0, z: LINE + 1, turn: -0.5, long: 12, rows: 5 }], { ...colors, bench: '#2f8f4e' }, 0.88, 0.3);
  // Behind whoever shoots: seen by the keeper.
  const away = stands(group, [{ x: 0, y: 0, z: 15, turn: Math.PI, long: 30, rows: 5 }, { x: -20, y: 0, z: 9, turn: Math.PI * 0.75, long: 12, rows: 5 }, { x: 20, y: 0, z: 9, turn: -Math.PI * 0.75, long: 12, rows: 5 }], { ...colors, bench: '#c8420e' }, 0.85, 0.3);
  const boards: Instance[] = Array.from({ length: 12 }, (_, i) => ({ x: -16.5 + i * 3, y: 0.45, z: LINE - 5.6, scale: [2.9, 0.9, 0.08], color: ['#1c6ad6', '#ffd21f', '#c8420e', '#fbfaf6'][i % 4]! }));
  group.add(instances(new BoxGeometry(1, 1, 1), matte('#ffffff', 0.6), boards), at(sign(5.6, 0.8, 'DOLANAN', '#1d2b45', '#ffd21f'), 0, 0.46, LINE - 5.54));
  const groves = [trees(LINE - 16, 40, rng), trees(27, 44, rng)];
  group.add(...groves.map((g) => g.group));
  return { place: { group, crowd, update(dt) { for (const g of groves) g.update(1.4, dt); away.update(dt); } }, net };
}
