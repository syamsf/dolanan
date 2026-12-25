import { CircleGeometry, Group, Mesh, MeshBasicMaterial, Shape, ShapeGeometry } from 'three';
import { BLADE, BLADES, FOLD, PIN, TILE } from '../../shared/logo.ts';
import { boxMesh, matte } from './kit.ts';

const RAD = Math.PI / 180;

/** A blade of the logo as a flat shape 1 m long, pointing up. The logo's paths have only M, V, C and Z, with y down. */
function bladeShape(path: string): Shape {
  const shape = new Shape();
  let x = 0;
  for (const [, kind, rest] of path.matchAll(/([MVC])([^MVCZ]*)/g)) {
    const n = (rest!.match(/-?[\d.]+/g) ?? []).map((s) => Number(s) / 178);
    if (kind === 'M') { x = n[0]!; shape.moveTo(x, -n[1]!); }
    if (kind === 'V') shape.lineTo(x, -n[0]!);
    if (kind === 'C') for (let i = 0; i < n.length; i += 6) shape.bezierCurveTo(n[i]!, -n[i + 1]!, n[i + 2]!, -n[i + 3]!, x = n[i + 4]!, -n[i + 5]!);
  }
  return shape;
}

/** The logo on a pole, for the wind to turn. `stiff`: the pole does not lean with it. */
export class Pinwheel {
  readonly group = new Group();
  private readonly wheel = new Group();
  private readonly pole = new Group();
  stiff = false;
  private wind = 0;

  constructor() {
    this.group.name = 'pinwheel';
    this.wheel.name = 'wheel';
    for (const [path, part, z] of [[BLADE, 'color', 0], [FOLD, 'fold', 0.004]] as const) {
      const shape = new ShapeGeometry(bladeShape(path), 8);
      for (const b of BLADES) {
        const blade = new Mesh(shape, new MeshBasicMaterial({ color: b[part] }));
        blade.rotation.z = -b.turn * RAD;
        blade.position.z = z;
        this.wheel.add(blade);
      }
    }
    const pin = new Mesh(new CircleGeometry(PIN / 178, 20), new MeshBasicMaterial({ color: TILE }));
    pin.position.z = 0.01;
    this.wheel.add(pin);
    this.wheel.scale.setScalar(0.5);
    this.wheel.position.set(0, 2.35, 0.06);
    this.pole.add(this.wheel, boxMesh(0.05, 2.4, 0.05, matte('#f4f6f8', 0.5), 0, 1.2, 0));
    this.group.add(this.pole);
  }

  /** `wind`: m/s, + = to the right. */
  update(wind: number, dt: number): void {
    this.wind += (wind - this.wind) * (1 - Math.exp(-3 * dt));
    this.wheel.rotation.z -= this.wind * 2.4 * dt;
    this.pole.rotation.z = this.stiff ? 0 : -this.wind * 4 * RAD;
  }
}
