import { CircleGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry, type MeshStandardMaterial } from 'three';
import { boxMesh, canvasTexture, matte, speckle, surface } from '../../../core/render/kit.ts';
import { createRng } from '../../../core/rng.ts';
import { T } from '../rules.ts';
import { HOLES } from '../sim.ts';

/** The table: cloth, cushions, rails with their marks, legs, and six pockets with a ring round each that shows when a charm changes them. */
export function poolTable(): { group: Group; rims: Mesh<RingGeometry, MeshBasicMaterial>[] } {
  const group = new Group();
  const rng = createRng(4);
  const H = T.high;
  const cloth = canvasTexture(512, 1024, (g) => {
    g.fillStyle = '#1a7d62';
    g.fillRect(0, 0, 512, 1024);
    speckle(g, 512, 1024, 16000, 0.07, rng);
    g.strokeStyle = 'rgba(255,255,255,.35)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, 768);
    g.lineTo(512, 768);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,.5)';
    for (const y of [768, 300]) { g.beginPath(); g.arc(256, y, 5, 0, 7); g.fill(); }
  });
  const wood = matte('#7a3f22', 0.3);
  const pad: MeshStandardMaterial = matte('#12694f', 0.8);
  const dark = new MeshBasicMaterial({ color: '#07090c', side: DoubleSide });
  const ivory = new MeshBasicMaterial({ color: '#fff4dc' });
  group.add(boxMesh(T.x * 2 + 0.1, 0.06, T.z * 2 + 0.1, [pad, pad, surface(cloth, '#1a7d62', 0.95), pad, pad, pad], 0, H - 0.03, 0));
  for (const s of [-1, 1]) {
    group.add(
      boxMesh(0.16, 0.14, T.z * 2 + 0.5, wood, s * (T.x + 0.16), H - 0.01, 0, true),
      boxMesh(T.x * 2 + 0.2, 0.14, 0.16, wood, 0, H - 0.01, s * (T.z + 0.16), true),
      boxMesh(T.x * 2 - 0.2, 0.05, 0.07, pad, 0, H + 0.022, s * (T.z + 0.045), true),
    );
    for (const q of [-1, 1]) group.add(boxMesh(0.07, 0.05, T.z - 0.2, pad, s * (T.x + 0.045), H + 0.022, (q * T.z) / 2, true));
    for (let i = -3; i <= 3; i++) {
      if (!i) continue;
      const o = new Mesh(new CircleGeometry(0.011, 12).rotateX(-Math.PI / 2), ivory);
      o.position.set(s * (T.x + 0.17), H + 0.062, (i * T.z) / 4);
      group.add(o);
    }
  }
  group.add(boxMesh(T.x * 2 + 0.4, 0.3, T.z * 2 + 0.4, matte('#5e2e18', 0.4), 0, H - 0.22, 0, true));
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const o = new Mesh(new CylinderGeometry(0.1, 0.065, H - 0.3, 20), wood);
    o.position.set(x * 0.66, (H - 0.3) / 2, z * 1.3);
    o.castShadow = true;
    group.add(o);
  }
  const rims = HOLES.map((h) => {
    const [ox, oz] = h.side ? [Math.sign(h.x), 0] : [Math.sign(h.x), Math.sign(h.z)];
    const a = Math.atan2(-oz, ox) - Math.PI / 2;
    const put = <M extends Mesh>(m: M, y: number): M => { m.position.set(h.x, H + y, h.z); group.add(m); return m; };
    put(new Mesh(new CylinderGeometry(T.pot, T.pot, 0.004, 32), dark), 0.001);
    put(new Mesh(new CircleGeometry(T.pot, 24, a, Math.PI).rotateX(-Math.PI / 2), dark), 0.0625);
    put(new Mesh(new RingGeometry(T.pot, T.pot + 0.016, 28, 1, a, Math.PI).rotateX(-Math.PI / 2), matte('#d9b15c', 0.3)), 0.063);
    put(new Mesh(new CylinderGeometry(T.pot, T.pot, 0.06, 24, 1, true, Math.atan2(ox, oz) - Math.PI / 2, Math.PI), dark), 0.032);
    const rim = put(new Mesh(new RingGeometry(T.pot * 0.9, T.pot * 1.42, 40).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ffd21f', transparent: true, opacity: 0.8, depthWrite: false })), 0.066);
    rim.visible = false;
    return rim;
  });
  return { group, rims };
}
