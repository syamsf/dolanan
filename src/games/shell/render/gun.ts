import { BoxGeometry, CapsuleGeometry, CylinderGeometry, ExtrudeGeometry, Group, Mesh, Shape, SphereGeometry, TorusGeometry, Vector2, Vector3, type BufferGeometry, type Material } from 'three';
import { Scrawl } from './scrawl.ts';
import { BRASS, group, paint, solid, STEEL, WOOD } from './things.ts';

/** Where the gun is held, in its own space, its muzzle towards -z: against the shoulder, round the grip, and on the slide when that is `back` so far (0..1); where the barrel ends, and where it is sawn. */
export const GUN = { butt: new Vector3(0, -0.028, 0.3), grip: new Vector3(0, -0.094, 0.153), up: new Vector3(0, 1, -0.3), slide: (back: number): number => -0.21 + 0.075 * back, muzzle: -0.64, cut: -0.43 } as const;
/** The barrel starts here, and a sawn one is so much shorter. */
const BARREL = -0.07;
const SHORTER = 0.36;
/** How thick the barrel is where the saw goes in: its top, and how deep a finished cut is. */
const KERF = { top: 0.0402, deep: 0.036 } as const;

const tube = (r: number, long: number, m: Material, y: number, z: number): Mesh => solid(new CylinderGeometry(r, r, long, 20), m, [0, y, z], [Math.PI / 2, 0, 0]);
/** Cut out of a board: points as z, y. */
function board(points: readonly (readonly [number, number])[], thick: number, m: Material): Mesh {
  const g: BufferGeometry = new ExtrudeGeometry(new Shape(points.map(([z, y]) => new Vector2(-z, y))), { depth: thick - 0.012, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 3 });
  return solid(g.translate(0, 0, -(thick - 0.012) / 2).rotateY(Math.PI / 2), m);
}

/** Where the screw in its side is. */
export const SCREW = new Vector3(0.0215, -0.006, 0.088);

/** A pump gun, short behind the grip, for short arms. */
export class Gun {
  readonly root = new Group();
  /** How deep the saw is in the barrel, 0..1. */
  cut = 0;
  /** The barrel is short. */
  sawn = false;
  /** How far the slide is towards the shooter, 0..1. */
  back = 0;
  /** A word on both its sides. */
  readonly chalk = new Scrawl();
  /** It can be turned out of its side. */
  readonly screw = group(
    solid(new CylinderGeometry(0.0085, 0.0085, 0.004, 18), BRASS, [0, 0, 0], [0, 0, Math.PI / 2]), solid(new BoxGeometry(0.0012, 0.013, 0.0028), paint('#17131f'), [0.0018, 0, 0]),
    solid(new CylinderGeometry(0.0034, 0.0034, 0.016, 10), STEEL, [-0.0085, 0, 0], [0, 0, Math.PI / 2]),
  );
  private readonly barrel = new Group();
  private readonly fore: Mesh;
  private readonly kerf = new Mesh(new BoxGeometry(0.0375, KERF.deep, 0.0045), paint('#050308', 1));

  constructor() {
    this.barrel.position.z = BARREL;
    this.barrel.add(
      tube(0.017, 0.56, STEEL, 0.022, -0.28), tube(0.021, 0.03, STEEL, 0.022, -0.55), solid(new SphereGeometry(0.006, 8, 6), BRASS, [0, 0.045, -0.55]),
      tube(0.0125, 0.012, paint('#05060a', 1), 0.022, -0.56), tube(0.016, 0.33, STEEL, -0.014, -0.175), tube(0.0175, 0.014, STEEL, -0.014, -0.337),
    );
    this.fore = tube(0.029, 0.13, WOOD, -0.014, GUN.slide(0));
    const groove = paint('#4d2715');
    for (let i = -2; i < 3; i++) this.fore.add(solid(new TorusGeometry(0.029, 0.0025, 6, 20), groove, [0, i * 0.024, 0], [Math.PI / 2, 0, 0]));
    this.screw.position.copy(SCREW);
    const tilt = Math.atan(-GUN.up.z);
    const dark = paint('#1a1420', 0.4, 0.6);
    this.root.add(
      this.kerf, this.barrel, this.fore, this.chalk.root, this.screw,
      board([[-0.064, -0.028], [-0.064, 0.031], [0.1, 0.031], [0.128, 0.018], [0.128, -0.028]], 0.042, STEEL),
      solid(new BoxGeometry(0.0435, 0.026, 0.085), dark, [0, 0.012, 0.012]), solid(new BoxGeometry(0.0435, 0.05, 0.012), BRASS, [0, 0, 0.118]), solid(new BoxGeometry(0.036, 0.0015, 0.1), paint('#07050a', 1), [0, -0.0343, 0.005]),
      board([[0.132, 0.014], [0.132, -0.026], [0.2, -0.03], [0.285, -0.078], [0.285, 0.012]], 0.036, WOOD), solid(new BoxGeometry(0.039, 0.108, 0.012), paint('#1a1420', 0.9), [0, -0.032, 0.296]),
      solid(new CapsuleGeometry(0.0185, 0.085, 6, 16), WOOD, [0, -0.082, 0.1495], [-tilt, 0, 0]), solid(new CylinderGeometry(0.0195, 0.0195, 0.006, 16), BRASS, [0, -0.13, 0.164], [-tilt, 0, 0]),
      solid(new TorusGeometry(0.025, 0.0035, 8, 22), STEEL, [0, -0.05, 0.088], [0, Math.PI / 2, 0]), solid(new BoxGeometry(0.006, 0.026, 0.006), BRASS, [0, -0.046, 0.092], [0.25, 0, 0]),
    );
  }

  /** Where the shot comes out, in its own space. */
  get muzzle(): Vector3 { return new Vector3(0, 0.022, this.sawn ? GUN.muzzle + 0.2 : GUN.muzzle - 0.01); }

  /** Whole again at once. */
  reset(): void {
    this.cut = this.back = 0;
    this.sawn = false;
    this.chalk.word = null;
    this.screw.position.copy(SCREW);
    this.screw.rotation.set(0, 0, 0);
    this.update(Infinity);
  }

  /** A barrel is short at once, and grows again slowly. */
  update(dt: number): void {
    this.chalk.update();
    this.fore.position.z = GUN.slide(this.back);
    this.kerf.visible = this.cut > 0.02 && !this.sawn;
    this.kerf.scale.y = Math.max(0.01, this.cut);
    this.kerf.position.set(0, KERF.top - (KERF.deep / 2) * this.cut, GUN.cut);
    if (this.sawn) this.barrel.scale.z = 1 - SHORTER;
    else this.barrel.scale.z += (1 - this.barrel.scale.z) * Math.min(1, dt * 5);
  }
}
