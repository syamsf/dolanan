import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, type Group } from 'three';
import { canvasTexture } from '../kit.ts';
import type { Channels } from './channels.ts';
import { smooth } from './clay.ts';

const soft = (): CanvasTexture | null => canvasTexture(128, 128, (g) => {
  const r = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  r.addColorStop(0, 'rgba(20,24,40,.95)');
  r.addColorStop(0.45, 'rgba(20,24,40,.45)');
  r.addColorStop(1, 'rgba(20,24,40,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
});

/** Soft dark patches on the floor: one under each foot, and a big faint one under the body. They fade as the foot leaves the floor. */
export class FootShade {
  private readonly patches: Mesh<PlaneGeometry, MeshBasicMaterial>[];

  constructor(group: Group) {
    const map = soft();
    this.patches = ([[0.27, 0.46], [0.27, 0.46], [1, 0.85]] as const).map(([w, d]) => {
      const m = new Mesh(new PlaneGeometry(w, d).rotateX(-Math.PI / 2), new MeshBasicMaterial({ ...(map ? { map } : {}), color: map ? '#ffffff' : '#141828', transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.name = 'shade';
      m.renderOrder = 1;
      group.add(m);
      return m;
    });
  }

  set visible(on: boolean) { for (const p of this.patches) p.visible = on; }

  /** `over`: how high above the floor the whole person is. */
  show(p: Channels, over = 0): void {
    const [right, left, body] = this.patches as [FootShade['patches'][0], FootShade['patches'][0], FootShade['patches'][0]];
    for (const [m, x, y, z, turn] of [[right, p.Rx, p.Ry, p.Rz, p.Rw], [left, p.Lx, p.Ly, p.Lz, p.Lw]] as const) {
      m.position.set(x, 0.005 - over, z - 0.04);
      m.rotation.y = turn;
      m.material.opacity = 0.8 * (1 - smooth(0, 0.16, y + over));
      m.scale.setScalar(1 + (y + over) * 2);
    }
    body.position.set(p.hx, 0.004 - over, p.hz);
    body.material.opacity = 0.42 * (1 - smooth(0, 0.6, p.hy + over));
  }
}
