import { BoxGeometry, BufferAttribute, Color, ConeGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, OctahedronGeometry, SphereGeometry, type Object3D } from 'three';
import { matte } from '../../../core/render/kit.ts';
import { TEAM_COLORS } from '../../../core/render/player.ts';

/** How tall each opponent of the challenge is, times the usual, in their order: a stilt walker is tall, a little ball is small. */
const TALL = [0.9, 1, 1.13, 0.95, 1.02, 1.1] as const;
/** The top of the helmet above the middle of the head, m. */
const TOP = 0.262;
const GOLD = '#ffd34d';

const part = (m: Mesh, y: number, z = 0): Mesh => { m.position.set(0, y, z); m.castShadow = true; return m; };

/** What each wears on the helmet: the toy they are named after, and a crown for the champion. */
const TOYS: readonly (() => Object3D[])[] = [
  // Bekel: a rubber ball.
  () => [part(new Mesh(new SphereGeometry(0.075, 20, 14), matte('#ff8a3c', 0.4)), 0.06)],
  // Dakon: its board with a row of seeds.
  () => [part(new Mesh(new BoxGeometry(0.34, 0.045, 0.11), matte('#a9713f', 0.6)), 0.03), ...[-0.12, -0.04, 0.04, 0.12].map((x) => {
    const seed = part(new Mesh(new SphereGeometry(0.03, 14, 10), matte('#fff3dc', 0.5)), 0.065);
    seed.position.x = x;
    return seed;
  })],
  // Egrang: two stilts.
  () => [-1, 1].map((s) => {
    const pole = part(new Mesh(new CylinderGeometry(0.016, 0.016, 0.3, 10), matte('#d9a45f', 0.6)), 0.12);
    pole.position.x = s * 0.07;
    pole.rotation.z = -s * 0.16;
    return pole;
  }),
  // Gasing: a spinning top.
  () => [part(new Mesh(new ConeGeometry(0.09, 0.12, 22).rotateX(Math.PI), matte(GOLD, 0.45)), 0.07), part(new Mesh(new CylinderGeometry(0.014, 0.014, 0.09, 10), matte('#ffffff', 0.5)), 0.17)],
  // Layang: a kite.
  () => {
    const kite = part(new Mesh(new OctahedronGeometry(0.12), matte('#ff6b5e', 0.6)), 0.14);
    kite.scale.set(0.85, 1.15, 0.12);
    return [kite];
  },
  // Dalang: a crown.
  () => [part(new Mesh(new CylinderGeometry(0.15, 0.13, 0.06, 26), matte(GOLD, 0.35)), 0.02), ...Array.from({ length: 7 }, (_, i) => {
    const a = (i / 7) * 2 * Math.PI;
    const point = part(new Mesh(new ConeGeometry(0.035, 0.1, 10), matte(GOLD, 0.35)), 0.09);
    point.position.x = 0.13 * Math.sin(a);
    point.position.z = 0.13 * Math.cos(a);
    return point;
  })],
];

/** Changes the one opposite into an opponent of the challenge: their colour in place of the team's, their size, and their toy on the helmet. */
export class Dress {
  private readonly dyed: MeshStandardMaterial[] = [];
  /** Where the body itself, which is painted point by point, has the team's colour. */
  private readonly painted: { paint: BufferAttribute; at: number[] }[] = [];
  private readonly team = new Color(TEAM_COLORS[1]);
  private readonly toy = new Group();
  private no: number | null = null;

  constructor(private readonly figure: Object3D) {
    const seen = new Set<unknown>();
    figure.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const paint: unknown = o.geometry.getAttribute('color');
      if (paint instanceof BufferAttribute && !seen.has(paint)) {
        seen.add(paint);
        const { r, g, b } = this.team;
        const is = (i: number): boolean => Math.abs(paint.getX(i) - r) + Math.abs(paint.getY(i) - g) + Math.abs(paint.getZ(i) - b) < 0.01;
        this.painted.push({ paint, at: Array.from({ length: paint.count }, (_, i) => i).filter(is) });
      }
      for (const m of [o.material].flat() as unknown[]) {
        if (!(m instanceof MeshStandardMaterial) || seen.has(m) || !m.color.equals(this.team)) continue;
        seen.add(m);
        this.dyed.push(m);
      }
    });
    this.toy.name = 'toy';
    this.toy.position.y = TOP;
    figure.getObjectByName('helmet')?.add(this.toy);
  }

  /** `no`: which opponent, from 1, and their colour; null for nobody in particular. */
  wear(who: { no: number; color: string } | null): void {
    if ((who?.no ?? null) === this.no) return;
    this.no = who?.no ?? null;
    const color = who ? new Color(who.color) : this.team;
    for (const m of this.dyed) m.color.copy(color);
    for (const { paint, at } of this.painted) {
      for (const i of at) paint.setXYZ(i, color.r, color.g, color.b);
      paint.needsUpdate = true;
    }
    this.figure.scale.setScalar(who ? TALL[who.no - 1]! : 1);
    this.toy.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      (o.material as MeshStandardMaterial).dispose();
    });
    this.toy.clear();
    if (who) this.toy.add(...TOYS[who.no - 1]!());
  }
}
