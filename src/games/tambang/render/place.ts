import { CircleGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry } from 'three';
import { cloth, mesh } from '../../../core/render/around.ts';
import { chalk, kampung } from '../../../core/render/kampung.ts';
import { boxMesh, matte } from '../../../core/render/kit.ts';
import { TEAM_COLORS } from '../../../core/render/player.ts';
import { createRng } from '../../../core/rng.ts';
import type { Place } from '../../../core/stage/scene.ts';
import { T } from '../rules.ts';

/** The field of the kampung, with people on benches behind the rope. */
export const field = (): Place => kampung([{ x: 0, z: -5.2, turn: 0, long: 12, rows: 3 }]);

/** The pit of mud and the line of each side, with its flag. `own`: who stands on the left; its group is turned for that. */
export class Pit {
  readonly group = new Group();
  private readonly lines: { o: Group; side: number }[];

  constructor() {
    const rng = createRng(1708);
    const mud = new CircleGeometry(1, 48);
    const p = mud.getAttribute('position');
    for (let i = 1; i < p.count; i++) {
      const a = Math.atan2(p.getY(i), p.getX(i));
      const k = 1 + 0.06 * Math.sin(a * 5) + 0.05 * Math.sin(a * 3 + 1);
      p.setXY(i, p.getX(i) * k, p.getY(i) * k);
    }
    const pit = new Mesh(mud.scale(1.28, 1.35, 1).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: '#5e3d20', roughness: 0.5 }));
    pit.position.y = 0.007; // under the chalk
    pit.receiveShadow = true;
    const lump = new MeshStandardMaterial({ color: '#5f3f24', roughness: 0.35 });
    const lumps = Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2 + rng() * 0.3;
      return mesh(new SphereGeometry(0.05 + rng() * 0.08, 10, 6).scale(1.5, 0.5, 1), lump, Math.cos(a) * 1.3, 0.01, Math.sin(a) * 1.38);
    });
    this.lines = TEAM_COLORS.map((color, side) => {
      const o = new Group();
      const white = matte('#f4f6f8');
      o.add(
        boxMesh(0.14, 0.014, 3.4, matte(color, 0.8), 0, 0.01, 0), boxMesh(0.06, 1.5, 0.06, white, 0, 0.75, -1.75, true), boxMesh(0.16, 0.12, 0.16, white, 0, 0.06, 1.7, true),
        mesh(new PlaneGeometry(0.55, 0.36, 6, 2).translate(0.275, 0, 0), cloth({ color }, 'x', 0.08), 0.03, 1.3, -1.75),
      );
      return { o, side };
    });
    this.group.add(pit, chalk([[0, 0, 0.06, 3.2]]), ...lumps, ...this.lines.map((l) => l.o));
    this.home(0);
  }
  /** Side `own` is on the left of the picture. */
  home(own: number): void { for (const l of this.lines) l.o.position.x = l.side === own ? -T.line : T.line; }
}

/** Where feet have gone through the dirt: they fade. */
export class Scratches {
  readonly group = new Group();
  private readonly all = Array.from({ length: 46 }, () => {
    const o = new Mesh(new PlaneGeometry(0.16, 0.085).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#8a5f34', transparent: true, opacity: 0, depthWrite: false }));
    o.position.y = 0.009;
    this.group.add(o);
    return o;
  });
  private next = 0;
  add(x: number, z: number): void {
    const o = this.all[this.next++ % this.all.length]!;
    o.position.x = x;
    o.position.z = z;
    o.material.opacity = 0.7;
  }
  update(dt: number): void { for (const o of this.all) { o.material.opacity = Math.max(0, o.material.opacity - dt * 0.09); o.visible = o.material.opacity > 0; } }
  clear(): void { for (const o of this.all) o.material.opacity = 0; }
}
