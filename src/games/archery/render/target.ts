import { BoxGeometry, CircleGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { boxMesh, canvasTexture, matte } from '../../../core/render/kit.ts';
import { Pinwheel } from '../../../core/render/pinwheel.ts';
import { PLAYER_COLORS } from '../../../core/render/player.ts';
import type { Vec3 } from '../../../core/vec.ts';
import { ARROWS, BEAM, centreAt, RADIUS, rightOf, type Kind, type Target } from '../course.ts';
import { BANK, ground } from '../flight.ts';
import type { ArcheryView, Lost, Stuck } from '../match.ts';
import { Balloons } from './balloons.ts';
import { ArrowMesh } from './bow.ts';
import { Hedge } from './hedge.ts';

const RAD = Math.PI / 180;
/** From the outer rings to the middle, two rings of each. */
const COLORS = ['#fbfaf4', '#2c313b', '#3d9be3', '#ea4435', '#ffd21f'] as const;
const MOST_ARROWS = PLAYER_COLORS.length * ARROWS;
/** ... and with items: a second one or the rain with some of them. The newest are seen. */
const MOST_STUCK = 32;
/** The points go this deep into the straw, m. */
const DEEP = 0.13;
/** A hit tips the target on its feet, rad: for the worst ring, and so much more for each better one; and it shakes the arrow. So often a second, and so long until little of it is left, s. */
const ROCK = { least: 0.012, ring: 0.0035, hz: 1.7, gone: 0.42 } as const;
const QUIVER = { by: 0.13, hz: 10, gone: 0.2 } as const;
/** The frame of the swinging one: how far its posts are to either side, how thick they and the beam are, and the ropes, to either side of its middle, m. */
const FRAME = { half: 2.65, thick: 0.13, ropes: 0.55 } as const;
/** The pinwheel: how far to the left, m, as the archer's bow is on the right, and higher, m: over the hedge it stands straight above the middle that it hides. */
const WHEEL: Record<Kind, { left: number; up: number }> = { still: { left: 1.65, up: 0 }, slide: { left: 2.85, up: 0 }, swing: { left: 3.7, up: 0 }, balloons: { left: 3.7, up: 0 }, hedge: { left: 0, up: 1.3 } };
const shake = (t: number, { hz, gone }: { hz: number; gone: number }): number => Math.exp(-t / gone) * Math.sin(2 * Math.PI * hz * t);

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

/** The target with what it stands or hangs on, or the balloons; the hedge, the arrows in it and past it, and the pinwheel beside it. */
export class TargetMesh {
  readonly group = new Group();
  /** Under the target's middle, on the grass; what rocks is on it. */
  private readonly foot = new Group();
  private readonly rocks = new Group();
  private readonly board = new Group();
  private readonly leg1 = new Mesh(new BoxGeometry(1, 1, 1), matte('#a9713f', 0.8));
  private readonly leg2: Mesh;
  private readonly rail = boxMesh(1, 0.07, 0.16, matte('#51617a', 0.6), 0, 0.035, -0.2);
  private readonly shade = new Mesh(new CircleGeometry(1, 28).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#12301a', transparent: true, opacity: 0.28, depthWrite: false }));
  /** Where it stands: for a moving one the middle of its rail. */
  private readonly place = new Group();
  private readonly frame = new Group();
  private readonly ropes = [-1, 1].map((side) => {
    const rope = new Mesh(new BoxGeometry(0.03, 1, 0.03).translate(0, -0.5, 0), matte('#e8dcc0', 0.9));
    rope.name = 'rope';
    rope.position.set(side * FRAME.ropes, BEAM, -0.1);
    return rope;
  });
  private readonly wheel = new Pinwheel();
  /** Under the pinwheel where that is higher. */
  private readonly post = boxMesh(0.05, WHEEL.hedge.up, 0.05, matte('#f4f6f8', 0.5), 0, WHEEL.hedge.up / 2, -0.4);
  private readonly balloons = new Balloons();
  private readonly hedge = new Hedge();
  private readonly stuck = arrows(MOST_STUCK);
  private readonly lost = arrows(MOST_ARROWS);
  private spec: Target | null = null;

  constructor() {
    const face = new Mesh(new CircleGeometry(RADIUS, 56), faceMaterial());
    const pad = new Mesh(new CylinderGeometry(RADIUS * 1.07, RADIUS * 1.07, 0.18, 44).rotateX(Math.PI / 2), matte('#dcb873'));
    pad.position.z = -0.095;
    this.leg2 = this.leg1.clone();
    this.board.add(face, pad, this.leg1, this.leg2, ...this.stuck.map((a) => a.group));
    const wood = matte('#a9713f', 0.8);
    this.frame.name = 'frame';
    this.frame.add(
      ...[-1, 1].map((side) => boxMesh(FRAME.thick, BEAM + 0.1, FRAME.thick, wood, side * FRAME.half, (BEAM + 0.1) / 2, -0.1, true)),
      boxMesh(2 * FRAME.half + 0.4, FRAME.thick, FRAME.thick, wood, 0, BEAM + FRAME.thick / 2, -0.1, true), ...this.ropes,
    );
    this.place.add(this.rail, this.frame, this.wheel.group, this.post);
    this.rocks.name = 'rocks';
    this.shade.position.set(0, 0.02, -0.25);
    this.shade.scale.set(1.05, 1, 0.45);
    this.foot.add(this.rocks.add(this.board), this.shade);
    this.group.add(this.foot, this.place, this.balloons.group, this.hedge.group, ...this.lost.map((a) => a.group));
  }

  private stand(t: Target): void {
    this.spec = t;
    const at = centreAt(t, 0); // not aside yet
    this.place.position.set(at.x, 0, at.z);
    this.place.rotation.y = this.foot.rotation.y = -t.yaw * RAD;
    this.rail.visible = t.kind === 'slide';
    this.frame.visible = t.kind === 'swing';
    this.foot.visible = t.kind !== 'balloons';
    this.post.visible = this.wheel.stiff = t.kind === 'hedge';
    this.balloons.stand(t);
    this.hedge.stand(t);
    this.rail.scale.x = 2 * t.sway + 1.4;
    const { left, up } = WHEEL[t.kind];
    this.wheel.group.position.set(-left, up, up > 0 ? -0.4 : 0);
    const high = t.y + 0.35;
    for (const [leg, side] of [[this.leg1, -1], [this.leg2, 1]] as const) {
      leg.visible = t.kind !== 'swing';
      leg.scale.set(0.09, high, 0.09);
      leg.position.set(side * 0.42, high / 2 - t.y, -0.24);
      leg.rotation.z = side * 0.12;
    }
  }

  update(v: ArcheryView, dt: number): void {
    if (v.spec !== this.spec) this.stand(v.spec);
    this.foot.position.set(v.centre.x, 0, v.centre.z);
    // It tips about its feet, or about the beam that it hangs from.
    const hangs = v.spec.kind === 'swing';
    this.rocks.position.y = hangs ? BEAM : 0;
    this.board.position.y = v.centre.y - this.rocks.position.y;
    const struck = v.phase === 'show' && v.result?.stuck ? v.result : null;
    this.rocks.rotation.x = struck ? (hangs ? 1 : -1) * (ROCK.least + ROCK.ring * struck.points) * shake(v.t, ROCK) : 0;
    if (hangs) this.hang(v);
    this.balloons.update(v);
    this.wheel.update(v.coming, dt);
    const from = Math.max(0, v.stuck.length - MOST_STUCK);
    this.stuck.forEach((a, i) => this.stick(a, v.stuck[from + i], struck && from + i === v.stuck.length - 1 ? QUIVER.by * shake(v.t, QUIVER) : 0));
    this.lost.forEach((a, i) => this.drop(a, v.lost[Math.max(0, v.lost.length - MOST_ARROWS) + i]));
  }

  /** The ropes, side by side, so that the board stays level. */
  private hang(v: ArcheryView): void {
    const [r, mid] = [rightOf(v.spec), this.place.position];
    const aside = (v.centre.x - mid.x) * r.x + (v.centre.z - mid.z) * r.z;
    const down = BEAM - v.centre.y;
    for (const rope of this.ropes) {
      rope.scale.y = Math.hypot(aside, down);
      rope.rotation.set(this.rocks.rotation.x, 0, Math.atan2(aside, down));
    }
  }

  /** Where a balloon is now. */
  balloonAt(v: ArcheryView, i: number): Vec3 { return this.balloons.at(v, i); }

  face(eye: Vec3): void { this.balloons.face(eye); }

  private stick(a: ArrowMesh, s: Stuck | undefined, quiver: number): void {
    a.group.visible = s !== undefined;
    if (!s) return;
    a.show(PLAYER_COLORS[s.slot]!, s.golden);
    a.group.position.set(s.dx, s.dy, -DEEP);
    a.group.rotation.set(0.05 + s.dy * 0.05 + quiver, s.dx * 0.06 + quiver * 0.5, 0);
  }

  /** One that was still in the air when it was given up, or came down behind the bank, is not to be seen. */
  private drop(a: ArrowMesh, l: Lost | undefined): void {
    a.group.visible = l !== undefined && (l.hedge || (l.pos.y < ground(l.pos.z) + 0.1 && l.pos.z > -BANK.from - BANK.deep));
    if (!l || !a.group.visible) return;
    a.show(PLAYER_COLORS[l.slot]!, l.golden);
    a.fly(l.pos, l.way);
  }
}

const arrows = (many: number): ArrowMesh[] => Array.from({ length: many }, () => new ArrowMesh());
