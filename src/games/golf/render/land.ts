import { CircleGeometry, CylinderGeometry, DoubleSide, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RingGeometry, SphereGeometry, type BufferAttribute, type DirectionalLight } from 'three';
import type { Sky } from '../../../core/game.ts';
import { cloth, many, mesh, palm, wind } from '../../../core/render/around.ts';
import { SailBoats } from '../../../core/render/boats.ts';
import { addView, COMPLEX_SKY } from '../../../core/render/complex.ts';
import { Grove } from '../../../core/render/grove.ts';
import { boxMesh, matte, surface } from '../../../core/render/kit.ts';
import { Sea } from '../../../core/render/sea.ts';
import { sunLight } from '../../../core/render/sun.ts';
import { createRng } from '../../../core/rng.ts';
import type { Course } from '../course.ts';
import { CUP, SEA } from '../rules.ts';
import { Paint } from './paint.ts';

/** The island of a hole, painted from the same rules the ball follows. */
export const GOLF_SKY: Sky = { ...COMPLEX_SKY, fogNear: 90, fogFar: 260, light: { up: '#6fb4f4', horizon: '#fdf6e4', down: '#8fae6a', strong: 0.46, glows: [{ way: [-7, 12, 7], color: '#fff0d2', wide: 0.5, power: 3 }, { way: [0.4, 0.4, -1], color: '#ffeccc', wide: 0.6, power: 1.2 }] } };
export class Land {
  readonly group = new Group(); readonly paint: Paint; readonly flag = new Group(); private readonly sea: Sea; private readonly boats: SailBoats; private readonly grove: Grove; private readonly sky = new Group(); private readonly sun: DirectionalLight; private readonly cloth: Mesh; blow = { x: 0, z: 0 };
  constructor(readonly c: Course, readonly target = 0) {
    const { box } = c, rng = createRng(31), W = box.x1 - box.x0, D = box.z1 - box.z0; addView(this.sky, -50, rng); this.sky.children[2]!.visible = false;
    this.paint = new Paint(c, target); const paint = this.paint.map; const nx = Math.round(W / 1.15), nz = Math.round(D / 1.15), geo = new PlaneGeometry(W, D, nx, nz).rotateX(-Math.PI / 2).translate((box.x0 + box.x1) / 2, 0, (box.z0 + box.z1) / 2), p = geo.getAttribute('position') as BufferAttribute; for (let i = 0; i < p.count; i++) p.setY(i, c.high(p.getX(i), p.getZ(i))); geo.computeVertexNormals(); const ground = new Mesh(geo, surface(paint, '#84cb5c', 0.95)); ground.receiveShadow = true; ground.frustumCulled = false;
    this.sea = new Sea(null, new PlaneGeometry(420, 420)); this.sea.mesh.position.set((box.x0 + box.x1) / 2, SEA, (box.z0 + box.z1) / 2); this.sun = sunLight('#fff2da', 2.7, [-8, 14, 8], { x: 9, z: 9 }); this.boats = new SailBoats(rng, { y: 0, near: -46, far: -60, side: 60 }); this.sky.add(this.boats.group);
    const trees = c.trees.filter((t) => !t.palm).map((t) => ({ x: t.x, y: c.high(t.x, t.z) - 0.1, z: t.z, size: t.size })), palms = c.trees.filter((t) => t.palm); this.grove = new Grove({ trees, bushes: [] }, rng); this.group.add(new HemisphereLight('#f7fbff', '#a8c078', 0.95), this.sun, this.sun.target, ground, this.sea.mesh, this.grove.group, this.sky); if (palms.length) this.group.add(many(palm(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: DoubleSide }), palms.map((t) => ({ x: t.x, y: c.high(t.x, t.z) - 0.1, z: t.z, turn: rng() * 6, size: t.size * 0.8 }))));
    // Soft round shades under the trees, as the sun only throws real ones near the player.
    for (const t of c.trees) { const o = new Mesh(new CircleGeometry(1.7 * t.size, 20).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#1d3a1c', transparent: true, opacity: 0.2, depthWrite: false })); const g = c.slope(t.x, t.z); o.position.set(t.x + 0.5, c.high(t.x + 0.5, t.z - 0.4) + 0.05, t.z - 0.4); o.rotation.set(Math.atan(g.z), 0, -Math.atan(g.x)); this.group.add(o); }
    const { pin } = c, pole = mesh(new CylinderGeometry(0.018, 0.018, 2.3, 10), matte('#ffffff', 0.4), 0, 1.15, 0); this.cloth = new Mesh(new PlaneGeometry(0.72, 0.46, 12, 5).translate(0.36, 0, 0), cloth({ color: '#e0311f' }, 'x', 0.09)); this.cloth.position.y = 2.05; this.cloth.castShadow = true; this.flag.add(pole, this.cloth, mesh(new SphereGeometry(0.035, 12, 8), matte('#ffd21f', 0.4), 0, 2.32, 0)); this.flag.position.set(pin.x, pin.y, pin.z); const cup = new Mesh(new CircleGeometry(CUP * 0.8, 28).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#10160f' })), rim = new Mesh(new RingGeometry(CUP * 0.8, CUP * 0.94, 32).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ffffff' })); cup.position.set(pin.x, pin.y + 0.012, pin.z); rim.position.copy(cup.position); this.group.add(this.flag, cup, rim);
    for (const x of [-2.6, 2.6]) this.group.add(mesh(new SphereGeometry(0.1, 14, 10), matte('#ffffff', 0.4), x, c.high(x, -1.8) + 0.08, -1.8)); this.group.add(boxMesh(0.02, 0.02, 0.02, matte('#fff'), 0, -9, 0));
  }
  /** `eye`: the camera; `feet`: where the player is, for the real shadows. */
  update(dt: number, eye: { x: number; z: number }, feet: { x: number; y: number; z: number }): void { wind.value += dt * (0.5 + Math.hypot(this.blow.x, this.blow.z) * 0.22); this.sea.update(dt); this.boats.update(dt); this.grove.update(this.blow.x * 1.2, dt); this.sky.position.set(eye.x, SEA + 0.02, eye.z); this.sun.position.set(feet.x - 8, feet.y + 14, feet.z + 8); this.sun.target.position.set(feet.x, feet.y, feet.z); this.cloth.rotation.y = Math.hypot(this.blow.x, this.blow.z) > 0.1 ? Math.atan2(-this.blow.z, this.blow.x) : 0.4; const d = Math.hypot(eye.x - this.flag.position.x, eye.z - this.flag.position.z); this.flag.scale.setScalar(Math.max(1, d / 34)); }
}
