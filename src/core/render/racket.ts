import { CircleGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, TorusGeometry, type BufferGeometry, type Material } from 'three';
import { matte } from './kit.ts';

export interface RacketShape {
  color: string;
  shaftColor: string;
  /** Radii and lengths, m. The shaft starts where the grip ends. */
  grip: { r: number; length: number };
  shaft: { r: number; length: number };
  head: { r: number; rim: number };
}

const HEAD_STRETCH = 1.24;

/** A racket with its origin in the hand and its +y running from the grip to the head; `userData.middle` is how far up the middle of the head is. */
export function racketMesh(s: RacketShape): Group {
  const g = new Group();
  const add = (geo: BufferGeometry, m: Material, y: number, castShadow = true): Mesh => {
    const o = new Mesh(geo, m);
    o.position.y = y;
    o.castShadow = castShadow;
    g.add(o);
    return o;
  };
  const gripTop = s.grip.length * 0.8; // the hand holds it near the end
  const headY = gripTop + s.shaft.length + s.head.r * HEAD_STRETCH;
  add(new CylinderGeometry(s.grip.r * 0.94, s.grip.r, s.grip.length, 10), matte('#23262f'), gripTop - s.grip.length / 2);
  add(new CylinderGeometry(s.shaft.r * 0.85, s.shaft.r, s.shaft.length, 8), matte(s.shaftColor, 0.4), gripTop + s.shaft.length / 2);
  const rim = add(new TorusGeometry(s.head.r, s.head.rim, 8, 34), matte(s.color, 0.4), headY);
  const strings = add(
    new CircleGeometry(s.head.r * 0.97, 28),
    new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.42, side: DoubleSide, depthWrite: false }),
    headY,
    false,
  );
  for (const o of [rim, strings]) {
    o.scale.y = HEAD_STRETCH;
    o.rotation.y = Math.PI / 2; // the face looks along the swing
  }
  g.userData.middle = headY;
  return g;
}
