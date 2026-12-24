import { BoxGeometry, CircleGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, Shape, ShapeGeometry } from 'three';
import { boxMesh, canvasTexture, matte } from '../../../core/render/kit.ts';
import { PLAYER_COLORS } from '../../../core/render/player.ts';
import { BLADE, BLADES, FOLD, PIN, TILE } from '../../../shared/logo.ts';
import { ARROWS, centreAt, RADIUS, type Target } from '../course.ts';
import { BANK, ground } from '../flight.ts';
import type { ArcheryView, Lost, Stuck } from '../match.ts';
import { ArrowMesh } from './bow.ts';

const RAD = Math.PI / 180;
/** From the outer rings to the middle, two rings of each. */
const COLORS = ['#fbfaf4', '#2c313b', '#3d9be3', '#ea4435', '#ffd21f'] as const;
const MOST_ARROWS = PLAYER_COLORS.length * ARROWS;
/** The points go this deep into the straw, m. */
const DEEP = 0.13;

function drawFace(g: CanvasRenderingContext2D): void {
  for (let i = 0; i < 10; i++) {
    g.beginPath();
    g.arc(512, 512, 512 * (1 - i / 10), 0, 2 * Math.PI);
    g.fillStyle = COLORS[Math.floor(i / 2)]!;
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = i === 3 ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.45)';
    g.stroke();
  }
  g.fillStyle = 'rgba(0,0,0,0.55)';
  g.fillRect(500, 510, 24, 4);
  g.fillRect(510, 500, 4, 24);
}

/** Its colours are exact: they tell the points. */
function faceMaterial(): MeshBasicMaterial {
  const map = canvasTexture(1024, 1024, drawFace);
  return new MeshBasicMaterial({ ...(map ? { map } : { color: COLORS[4] }), toneMapped: false });
}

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

/** The logo on a pole, for the wind to turn. */
class Pinwheel {
  readonly group = new Group();
  private readonly wheel = new Group();
  private readonly pole = new Group();
  private wind = 0;

  constructor() {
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
    this.pole.rotation.z = -this.wind * 4 * RAD;
  }
}

/** The target with its stand, the arrows in it and past it, and the pinwheel beside it. */
export class TargetMesh {
  readonly group = new Group();
  private readonly board = new Group();
  private readonly leg1 = new Mesh(new BoxGeometry(1, 1, 1), matte('#a9713f', 0.8));
  private readonly leg2: Mesh;
  private readonly rail = boxMesh(1, 0.07, 0.16, matte('#51617a', 0.6), 0, 0.035, -0.2);
  private readonly shade = new Mesh(new CircleGeometry(1, 28).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#12301a', transparent: true, opacity: 0.28, depthWrite: false }));
  /** Where it stands: for a moving one the middle of its rail. */
  private readonly place = new Group();
  private readonly wheel = new Pinwheel();
  private readonly stuck = arrows();
  private readonly lost = arrows();
  private spec: Target | null = null;

  constructor() {
    const face = new Mesh(new CircleGeometry(RADIUS, 56), faceMaterial());
    const pad = new Mesh(new CylinderGeometry(RADIUS * 1.07, RADIUS * 1.07, 0.18, 44).rotateX(Math.PI / 2), matte('#dcb873'));
    pad.position.z = -0.095;
    this.leg2 = this.leg1.clone();
    this.board.add(face, pad, this.leg1, this.leg2, this.shade, ...this.stuck.map((a) => a.group));
    this.place.add(this.rail, this.wheel.group);
    this.group.add(this.board, this.place, ...this.lost.map((a) => a.group));
  }

  private stand(t: Target): void {
    this.spec = t;
    const at = centreAt(t, 0); // not aside yet
    this.place.position.set(at.x, 0, at.z);
    this.place.rotation.y = this.board.rotation.y = -t.yaw * RAD;
    this.rail.visible = t.sway > 0;
    this.rail.scale.x = 2 * t.sway + 1.4;
    this.wheel.group.position.set(-t.sway - 1.65, 0, 0); // on the left: the archer's bow is on the right
    const high = t.y + 0.35;
    for (const [leg, side] of [[this.leg1, -1], [this.leg2, 1]] as const) {
      leg.scale.set(0.09, high, 0.09);
      leg.position.set(side * 0.42, high / 2 - t.y, -0.24);
      leg.rotation.z = side * 0.12;
    }
    this.shade.position.set(0, 0.02 - t.y, -0.25);
    this.shade.scale.set(1.05, 1, 0.45);
  }

  update(v: ArcheryView, dt: number): void {
    if (v.spec !== this.spec) this.stand(v.spec);
    this.board.position.set(v.centre.x, v.centre.y, v.centre.z);
    this.wheel.update(v.wind, dt);
    this.stuck.forEach((a, i) => this.stick(a, v.stuck[i]));
    this.lost.forEach((a, i) => this.drop(a, v.lost[i]));
  }

  private stick(a: ArrowMesh, s: Stuck | undefined): void {
    a.group.visible = s !== undefined;
    if (!s) return;
    a.show(PLAYER_COLORS[s.slot]!);
    a.group.position.set(s.dx, s.dy, -DEEP);
    a.group.rotation.set(0.05 + s.dy * 0.05, s.dx * 0.06, 0);
  }

  /** One that was still in the air when it was given up, or came down behind the bank, is not to be seen. */
  private drop(a: ArrowMesh, l: Lost | undefined): void {
    a.group.visible = l !== undefined && l.pos.y < ground(l.pos.z) + 0.1 && l.pos.z > -BANK.from - BANK.deep;
    if (!l || !a.group.visible) return;
    a.show(PLAYER_COLORS[l.slot]!);
    a.fly(l.pos, l.way);
  }
}

const arrows = (): ArrowMesh[] => Array.from({ length: MOST_ARROWS }, () => new ArrowMesh());
