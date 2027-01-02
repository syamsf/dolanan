import { BackSide, BufferGeometry, CapsuleGeometry, CircleGeometry, Color, DoubleSide, Float32BufferAttribute, FrontSide, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, SphereGeometry, Vector2, type Side } from 'three';
import { mesh } from '../../../core/render/around.ts';

/** Spoon and marble are so much larger than real ones, or nobody would see them. */
export const BIG = 2.05;
/** The marble in the measure of the spoon, and as large as it is drawn, m. */
const BALL = 0.031;
export const R = BALL * BIG;
/** The bowl: half as wide, half as long, and how deep. It is as round as a dish, so that a marble touches it at one place only. */
const BOWL = { x: 0.056, z: 0.07, deep: 0.021 } as const;
/** At the rim the middle of the marble is still so far inside, or nothing would hold it. */
const INSIDE = 0.007;

/** Places on the bowl, and how high it is there. */
const DISH = Array.from({ length: 13 }, (_, i) => i / 12).flatMap((k) => Array.from({ length: k ? 36 : 1 }, (_, j) => {
  const a = (j / 36) * Math.PI * 2;
  return { x: Math.sin(a) * k * BOWL.x, z: Math.cos(a) * k * BOWL.z, y: BOWL.deep * k * k };
}));
/** How high the middle of a marble is that lies in the bowl, when it is over that place. */
export function restsAt(x: number, z: number): number {
  let high = 0;
  for (const p of DISH) {
    const off = BALL * BALL - (p.x - x) ** 2 - (p.z - z) ** 2;
    if (off > 0) high = Math.max(high, p.y + Math.sqrt(off));
  }
  return high;
}

/** Blades of colour round one line in the middle, which turn on the way from one end to the other, as in a glass marble. */
function ribbons(color: string): Group {
  const all = new Group();
  const [rows, over] = [20, 5];
  for (let n = 0; n < 4; n++) {
    const [at, index]: [number[], number[]] = [[], []];
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= over; j++) {
      const [k, q] = [i / rows, j / over];
      const wide = BALL * 0.86 * Math.sin(Math.PI * k) ** 0.6 * q;
      const a = (n * Math.PI) / 2 + (k - 0.5) * 2.4 + q * 0.9; // bent like the blade of a fan: from no side is it only a line
      at.push(Math.cos(a) * wide, (k - 0.5) * 1.76 * BALL, Math.sin(a) * wide);
      if (i && j) { const o = i * (over + 1) + j; index.push(o - over - 2, o - over - 1, o - 1, o - over - 1, o, o - 1); }
    }
    const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(at, 3)).setIndex(index);
    g.computeVertexNormals();
    const c = n % 2 ? '#ffffff' : color;
    all.add(mesh(g, new MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: n % 2 ? 0.25 : 0.45, roughness: 0.5, side: DoubleSide }), 0, 0, 0, false));
  }
  all.children.forEach((o) => { o.receiveShadow = false; });
  all.rotation.set(0.5, 0, 0.9);
  return all;
}
/** A glass marble: one sees through it, to the ribbons in its middle. */
function marbleOf(color: string): Mesh {
  const tint = new Color(color).lerp(new Color('#ffffff'), 0.35);
  const shell = (side: Side, opacity: number): MeshPhysicalMaterial => new MeshPhysicalMaterial({ color: tint, emissive: tint, emissiveIntensity: 0.12, transparent: true, opacity, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.03, side, depthWrite: false });
  const ball = new SphereGeometry(BALL, 28, 20);
  const o = mesh(ball, shell(FrontSide, 0.3));
  const back = mesh(ball, shell(BackSide, 0.8), 0, 0, 0, false);
  const shine = mesh(new SphereGeometry(BALL * 1.004, 12, 8, 0.9, 0.62, 0.55, 0.42), new MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.9, transparent: true, opacity: 0.75, depthWrite: false }), 0, 0, 0, false);
  back.renderOrder = 1;
  o.renderOrder = 2;
  shine.renderOrder = 3;
  shine.name = 'shine';
  for (const x of [o, back, shine]) x.receiveShadow = false;
  return o.add(ribbons(color), back, shine);
}
/** A spoon that is held in the mouth: its handle goes in at the origin, and it lies along -z. */
export class Spoon {
  readonly group = new Group();
  readonly marble: Mesh;
  /** The same marble, on its own. */
  readonly loose: Mesh;
  /** Where it touches the bowl. */
  private readonly under = new Mesh(new CircleGeometry(BALL * 0.62, 20).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#1a222c', transparent: true, opacity: 0.38, depthWrite: false }));

  constructor(color: string) {
    const steel = new MeshStandardMaterial({ color: '#f1f5f8', roughness: 0.2, metalness: 0.5, side: DoubleSide });
    const handle = mesh(new CapsuleGeometry(0.0085, 0.15, 3, 8).rotateX(Math.PI / 2).scale(1.5, 0.7, 1), steel, 0, 0, -0.07);
    const line = [...Array.from({ length: 13 }, (_, i) => new Vector2(i / 12, (i / 12) ** 2)), new Vector2(1.03, 1), new Vector2(1.03, 0.9), new Vector2(1, 0.86)];
    const cup = mesh(new LatheGeometry(line, 36).scale(BOWL.x, BOWL.deep, BOWL.z), steel);
    cup.receiveShadow = false; // so thin a thing throws one on itself
    this.marble = marbleOf(color);
    this.loose = marbleOf(color);
    this.loose.scale.setScalar(BIG);
    this.loose.visible = false;
    const bowl = new Group().add(cup, this.under, this.marble);
    bowl.position.set(0, -BOWL.deep * 0.85, -0.222);
    this.group.add(handle, bowl);
    this.group.scale.setScalar(BIG);
    this.group.rotation.order = 'YXZ';
  }
  /** Where the marble is: in measures of the bowl, and how high it is off it. It rolls as far as it goes. */
  put(x: number, y: number, h: number): void {
    const [to, ahead] = [x * (BOWL.x - INSIDE), -y * (BOWL.z - INSIDE)];
    this.marble.position.set(to, restsAt(to, ahead) + h * 0.05, ahead);
    this.marble.rotation.set(ahead / BALL, 0, -to / BALL);
    const [a, b] = [to / BOWL.x, ahead / BOWL.z];
    this.under.visible = this.marble.visible && h < 0.3;
    this.under.position.set(to, BOWL.deep * (a * a + b * b) + 0.002, ahead);
    this.under.rotation.set(-Math.atan((2 * BOWL.deep * b) / BOWL.z), 0, Math.atan((2 * BOWL.deep * a) / BOWL.x));
  }
}
