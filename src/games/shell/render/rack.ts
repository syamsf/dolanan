import { CylinderGeometry, Group, Vector3 } from 'three';
import { createRng } from '../../../core/rng.ts';
import type { CharmId } from '../charms.ts';
import { TOP } from './sitter.ts';
import { charmTag } from './charms.ts';
import type { Special } from '../rules.ts';
import { shell, SHELL_SIZE, solid, WOOD } from './things.ts';

interface Tag { id: CharmId; o: Group; swing: number; speed: number; hop: number }
const APART = 0.075;
/** Everything here is drawn so much larger. */
const SIZE = 1.35;
/** Shells of one's own stand before its foot. */
const OWN = { apart: 0.07, z: 0.075 } as const;

/** The rail at the player's left that their charms hang from; the shells of their own stand at its foot. */
export class Rack {
  readonly root = new Group();
  private tags: Tag[] = [];
  private own: Group[] = [];
  private readonly rng = createRng(9);

  constructor() {
    this.root.position.set(-0.5, TOP, 0.3);
    this.root.rotation.y = 0.62;
    this.root.scale.setScalar(SIZE);
    this.root.add(...[-0.19, 0.19].map((x) => solid(new CylinderGeometry(0.006, 0.01, 0.2, 10), WOOD, [x, 0.1, 0])), solid(new CylinderGeometry(0.006, 0.006, 0.42, 10), WOOD, [0, 0.2, 0], [0, 0, Math.PI / 2]));
  }

  hang(ids: readonly CharmId[]): void {
    if (ids.join() === this.tags.map((t) => t.id).join()) return;
    for (const t of this.tags) if (!ids.includes(t.id)) t.o.removeFromParent();
    this.tags = ids.map((id, i) => {
      const t = this.tags.find((x) => x.id === id) ?? { id, o: charmTag(id), swing: 0, speed: 0, hop: 0 };
      t.o.position.set((i - (ids.length - 1) / 2) * APART, 0.195, 0.006);
      t.o.name = `charm ${id}`;
      this.root.add(t.o);
      return t;
    });
  }

  stand(own: readonly Special[]): void {
    if (own.join() === this.own.map((o) => o.userData.kind as string).join()) return;
    for (const o of this.own) o.removeFromParent();
    this.own = own.map((kind, i) => {
      const o = shell(kind);
      o.name = `own shell ${i}`;
      o.userData.kind = kind;
      o.scale.setScalar(SHELL_SIZE / SIZE);
      o.position.set((i - (own.length - 1) / 2) * OWN.apart, (0.047 * SHELL_SIZE) / SIZE, OWN.z);
      this.root.add(o);
      return o;
    });
  }

  /** Where a charm hangs, or would if it came as the next one, in the room. */
  next(id: CharmId): Vector3 {
    const at = this.tags.findIndex((x) => x.id === id);
    const n = at < 0 ? this.tags.length + 1 : this.tags.length;
    this.root.updateWorldMatrix(true, false);
    return this.root.localToWorld(new Vector3(((at < 0 ? n - 1 : at) - (n - 1) / 2) * APART, 0.195, 0.006));
  }
  /** This one is not there yet. */
  without(id: CharmId | null): void { for (const t of this.tags) t.o.visible = t.id !== id; }

  /** This one counts; the mirror together with the one it copies. Returns where it is, if it hangs there. */
  hop(id: CharmId): Vector3 | null {
    const i = this.tags.findIndex((x) => x.id === id);
    const t = this.tags[i];
    if (!t) return null;
    for (const c of [t, ...(id === 'cermin' ? this.tags.slice(i + 1, i + 2) : [])]) {
      c.hop = 1;
      c.speed += 9;
    }
    return t.o.getWorldPosition(new Vector3()).add(new Vector3(0, -0.05, 0.02));
  }

  /** The table jumps. */
  shake(): void { for (const t of this.tags) t.speed += (this.rng() - 0.5) * 12; }

  reset(): void { for (const t of this.tags) t.swing = t.speed = t.hop = 0; }

  update(t: number, dt: number, calm: boolean): void {
    this.tags.forEach((c, i) => {
      for (let left = dt; left > 1e-6; left -= 1 / 120) {
        const h = Math.min(1 / 120, left);
        c.speed += (-c.swing * 60 - c.speed * 3.2) * h;
        c.swing += c.speed * h;
      }
      c.hop = Math.max(0, c.hop - dt * 2.4);
      c.o.rotation.set(c.swing * 0.35 + (calm ? 0 : Math.sin(t * 1.3 + i) * 0.03), 0, c.swing * 0.12);
      c.o.scale.setScalar(1 + Math.sin(c.hop * Math.PI) * 0.45);
    });
  }
}
