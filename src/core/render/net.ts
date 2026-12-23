import { CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { boxMesh, canvasTexture, matte, repeat } from './kit.ts';

export interface NetOptions {
  width: number;
  /** Top of the net, and how far down from it the mesh hangs, m. */
  top: number;
  depth: number;
  tape: number;
  postHeight: number;
  /** Tennis: the strap that holds the middle down. */
  strap?: boolean;
  /** Badminton: posts stand on the floor on a weighted foot. */
  feet?: boolean;
}

/** A net across the court at z = 0, with white tape and yellow posts. */
export function buildNet(o: NetOptions): Group {
  const g = new Group();
  const map = repeat(canvasTexture(32, 32, (c) => {
    c.strokeStyle = 'rgba(25,28,38,0.95)';
    c.lineWidth = 3;
    c.strokeRect(0, 0, 32, 32);
  }), o.width * 7, o.depth * 7);
  const mesh = new Mesh(
    new PlaneGeometry(o.width, o.depth),
    new MeshBasicMaterial({ ...(map ? { map } : { color: '#191c26' }), transparent: true, opacity: 0.8, side: DoubleSide, depthWrite: false }),
  );
  mesh.position.y = o.top - o.depth / 2;
  const white = matte('#ffffff', 0.7);
  g.add(mesh, boxMesh(o.width, o.tape, 0.035, white, 0, o.top - o.tape / 2, 0, true));
  if (o.strap) g.add(boxMesh(0.06, o.top, 0.03, white, 0, o.top / 2, 0));
  const post = matte('#f3b72f', 0.4);
  const foot = o.feet ? matte('#2a2e38') : null;
  for (const s of [-1, 1]) {
    const p = new Mesh(new CylinderGeometry(0.05, 0.06, o.postHeight, 14), post);
    p.position.set((s * o.width) / 2, o.postHeight / 2, 0);
    p.castShadow = true;
    g.add(p);
    if (!foot) continue;
    const f = new Mesh(new CylinderGeometry(0.2, 0.24, 0.1, 16), foot);
    f.position.set((s * o.width) / 2, 0.05, 0);
    f.castShadow = true;
    g.add(f);
  }
  return g;
}
