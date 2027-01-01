import { CapsuleGeometry, Color, DoubleSide, Group, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry } from 'three';
import { mesh } from '../../../core/render/around.ts';

/** Spoon and marble are so much larger than real ones, or nobody would see them. */
export const BIG = 1.9;
/** The marble, as large as it is drawn, m. */
export const R = 0.034 * BIG;

function marbleOf(color: string): Mesh {
  const glass = mesh(new SphereGeometry(0.034, 20, 14), new MeshStandardMaterial({ color: new Color(color).lerp(new Color('#ffffff'), 0.15), roughness: 0.08, metalness: 0.05 }));
  const twist = mesh(new TorusGeometry(0.0335, 0.0045, 6, 20), new MeshStandardMaterial({ color: '#ffffff', roughness: 0.1 }), 0, 0, 0, false);
  twist.rotation.set(0.6, 0.5, 0);
  return glass.add(twist);
}
/** A spoon that is held in the mouth: its handle goes in at the origin, and it lies along -z. */
export class Spoon {
  readonly group = new Group();
  readonly marble: Mesh;
  /** The same marble, on its own. */
  readonly loose: Mesh;

  constructor(color: string) {
    const steel = new MeshStandardMaterial({ color: '#dfe5ea', roughness: 0.25, metalness: 0.55, side: DoubleSide });
    const handle = mesh(new CapsuleGeometry(0.0085, 0.17, 3, 8).rotateX(Math.PI / 2).scale(1.5, 0.7, 1), steel, 0, 0, -0.075);
    const cup = mesh(new SphereGeometry(0.056, 20, 10, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45).scale(0.86, 0.62, 1.12), steel, 0, 0.012, 0);
    this.marble = marbleOf(color);
    this.loose = marbleOf(color);
    this.loose.scale.setScalar(BIG);
    this.loose.visible = false;
    const bowl = new Group().add(cup, this.marble);
    bowl.position.z = -0.215;
    this.group.add(handle, bowl);
    this.group.scale.setScalar(BIG);
    this.group.rotation.order = 'YXZ';
  }
  /** Where the marble is: in measures of the bowl, and how high it is off it. */
  put(x: number, y: number, h: number): void {
    this.marble.position.set(x * 0.04, 0.008 + (x * x + y * y) * 0.017 + h * 0.05, -y * 0.05);
    this.marble.rotation.set(y * 2, 0, -x * 2);
  }
}
