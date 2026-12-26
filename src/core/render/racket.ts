import {
  BufferAttribute, CircleGeometry, Color, CylinderGeometry, DoubleSide, Group, LatheGeometry, Mesh, MeshStandardMaterial, RepeatWrapping, TorusGeometry, Vector2, Vector3, Quaternion,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture } from './kit.ts';

export interface RacketShape {
  color: string;
  /** The second colour, on the sides of the frame. */
  trim: string;
  shaftColor: string;
  gripColor: string;
  /** Radii and lengths, m. The shaft starts where the grip ends. */
  grip: { r: number; length: number };
  shaft: { r: number; length: number };
  /** `deep`: how much deeper the frame is than wide. */
  head: { r: number; rim: number; deep: number };
  /** The shaft parts before the head, as with tennis; this far from it, m. */
  throat?: number;
  /** Strings from side to side. */
  strings: number;
}

const HEAD_STRETCH = 1.24;
const UP = new Vector3(0, 1, 0);

/** All of `g` in one colour, or in two: the second one where `other` says so. */
function dyed(g: BufferGeometry, color: string, second = color, other: (x: number, y: number, z: number) => boolean = () => false): BufferGeometry {
  const [a, b] = [new Color(color), new Color(second)];
  const at = g.attributes.position!;
  const out = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) (other(at.getX(i), at.getY(i), at.getZ(i)) ? b : a).toArray(out, i * 3);
  g.setAttribute('color', new BufferAttribute(out, 3));
  return g;
}

/** The head's frame, narrower towards the throat. It faces along x. */
function frame({ r, rim, deep }: RacketShape['head'], y: number): BufferGeometry {
  const g = new TorusGeometry(r, rim, 12, 56);
  const at = g.attributes.position!;
  for (let i = 0; i < at.count; i++) {
    const [x, up, side] = [at.getX(i), at.getY(i), at.getZ(i)];
    const egg = 1 - 0.1 * Math.max(0, -up / r) ** 2;
    at.setXYZ(i, side * deep, y + up * HEAD_STRETCH, x * egg);
  }
  g.computeVertexNormals();
  return g;
}

/** A grip with a band wound round it, and a wider end. */
function wound(r: number, length: number, top: number): BufferGeometry {
  const steps = 48;
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const k = i / steps;
    const butt = k < 0.09 ? 1.14 - 0.14 * (k / 0.09) ** 2 : 1;
    return new Vector2(i === 0 || i === steps ? 0.001 : r * (1 - 0.08 * k) * butt, top - length + k * length);
  });
  const g = new LatheGeometry(points, 16);
  const at = g.attributes.position!;
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    const turn = (Math.atan2(z, x) / (2 * Math.PI) + (y - top) / 0.03 + 100) % 1;
    const k = 1 - 0.07 * Math.max(0, 1 - turn * 5);
    at.setXYZ(i, x * k, y, z * k);
  }
  g.computeVertexNormals();
  return g;
}

/** Strings: thin lines that blur into a haze from far away instead of flickering. */
function strings(n: number): MeshStandardMaterial {
  const cell = 32;
  const map = canvasTexture(cell, cell, (g) => {
    g.clearRect(0, 0, cell, cell);
    g.fillStyle = '#ffffff';
    g.fillRect(cell / 2 - 3, 0, 6, cell);
    g.fillRect(0, cell / 2 - 3, cell, 6);
  });
  if (map) {
    map.wrapS = map.wrapT = RepeatWrapping;
    map.repeat.set(n, Math.round(n * HEAD_STRETCH));
  }
  return new MeshStandardMaterial({ color: '#fbfaf2', map, transparent: true, opacity: map ? 0.95 : 0.4, roughness: 0.6, side: DoubleSide, depthWrite: false });
}

/** A racket with its origin in the hand and its +y running from the grip to the head; `userData.middle` is how far up the middle of the head is, and `userData.half` how far it is from there to its ends. */
export function racketMesh(s: RacketShape): Group {
  const g = new Group();
  const gripTop = s.grip.length * 0.8; // the hand holds it near the end
  const headY = gripTop + s.shaft.length + s.head.r * HEAD_STRETCH;
  const low = headY - s.head.r * HEAD_STRETCH;
  const { rim, r } = s.head;
  const parts = [dyed(wound(s.grip.r, s.grip.length, gripTop), s.gripColor)];
  if (s.throat) {
    const from = low - s.throat;
    if (from > gripTop) parts.push(dyed(new CylinderGeometry(s.shaft.r, s.shaft.r, from - gripTop + 0.01, 12).translate(0, (from + gripTop) / 2, 0), s.shaftColor));
    for (const side of [1, -1]) {
      const [a, b] = [new Vector3(0, from - 0.01, side * rim * 0.45), new Vector3(0, headY - r * HEAD_STRETCH * 0.72, side * r * 0.62)];
      const way = b.clone().sub(a);
      parts.push(dyed(new CylinderGeometry(rim * 0.85, s.shaft.r * 0.8, way.length(), 10).scale(1.15, 1, 1)
        .applyQuaternion(new Quaternion().setFromUnitVectors(UP, way.clone().normalize())).translate(0, (a.y + b.y) / 2, (a.z + b.z) / 2), s.shaftColor));
    }
  } else {
    parts.push(dyed(new CylinderGeometry(s.shaft.r * 0.85, s.shaft.r, s.shaft.length, 12).translate(0, gripTop + s.shaft.length / 2, 0), s.shaftColor));
    parts.push(dyed(new CylinderGeometry(s.shaft.r * 1.7, s.shaft.r * 1.05, 0.05, 12).translate(0, low - 0.02, 0), s.color));
  }
  parts.push(dyed(frame(s.head, headY), s.color, s.trim, (_x, y, z) => y < headY + r * 0.35 && y > headY - r * 0.55 && Math.abs(z) > r * 0.6));
  const solid = new Mesh(mergeGeometries(parts.map((p) => { p.deleteAttribute('uv'); return p; })), new MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }));
  for (const p of parts) p.dispose();
  solid.castShadow = true;
  const bed = new Mesh(new CircleGeometry(r * 0.97, 40).scale(0.97, HEAD_STRETCH, 1).rotateY(Math.PI / 2).translate(0, headY, 0), strings(s.strings));
  g.add(solid, bed);
  g.userData.middle = headY;
  g.userData.half = r * HEAD_STRETCH;
  return g;
}
