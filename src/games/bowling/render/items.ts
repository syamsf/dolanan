import {
  AdditiveBlending, CatmullRomCurve3, CircleGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, TubeGeometry, Vector3, type BufferAttribute,
} from 'three';
import { reducedMotion } from '../../../core/motion.ts';
import { ease } from '../../../core/render/ease.ts';
import { FIRE_COLORS, FLAME, GLUE_COLOR, glow, GOLD, GOLD_COLORS, ItemBox, sprite } from '../../../core/render/itemLooks.ts';
import { EXACT, matte } from '../../../core/render/kit.ts';
import { Sparks } from '../../../core/render/sparks.ts';
import { createRng } from '../../../core/rng.ts';
import type { Vec3 } from '../../../core/vec.ts';
import { GOO, LANE, type Body, type Goo } from '../lane.ts';
import type { BowlingView } from '../match.ts';
import { ballMesh } from './ball.ts';

/** The box: how large, and how high its middle is, m. */
const BOX = { side: 0.44, y: 0.36 } as const;
/** The ball on fire, and the golden one: m, and how many bits fly off it a second. */
const FIRE = { size: 0.62, perSec: 80 } as const;
const GLOW = { size: 0.75, perSec: 60 } as const;
/** The ring that runs out from where it burst: how large, m, and for how long, s. */
const BURST = { size: 2, sec: 0.4 } as const;
/** The flags stand beside the lane, m; they and the strokes of the wind come and go so fast, 1/s; and how fast these go by, m/s. */
const FLAGS = { x: LANE.half + LANE.gutter + 0.17, at: [-3, -7, -11, -15] } as const;
const COMES = 6;
const GUST = { many: 12, speed: 1.7, room: 1.5 } as const;
const TEAL = '#17a39b';

/** What items bring onto the lane. */
export class LaneItems {
  readonly group = new Group();
  private readonly box = new ItemBox(BOX.side);
  private readonly balls = [0, 1].map(() => ballMesh('#ffffff'));
  private readonly flames = ((map) => [0, 1, 2].map(() => sprite(map, { blending: AdditiveBlending })))(glow(FLAME));
  private readonly gold = sprite(glow(GOLD));
  private readonly ring = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: glow([[0, 'rgba(255,140,30,0)'], [0.62, 'rgba(255,120,20,.25)'], [0.88, 'rgba(255,170,50,1)'], [1, 'rgba(255,170,50,0)']]), transparent: true, depthWrite: false, ...EXACT }));
  private readonly puddle = puddleMesh();
  private readonly wind = new Wind();
  private readonly bits = new Sparks(0.05);
  private burstAge: number = BURST.sec;
  private time = 0;
  private due = 0;

  constructor() {
    this.group.name = 'items';
    this.gold.name = 'gold';
    this.puddle.name = 'glue';
    this.flames.forEach((f, i) => { f.name = `flame-${i}`; });
    this.ring.visible = this.puddle.visible = this.gold.visible = false;
    for (const f of this.flames) f.visible = false;
    // Over the lanes, which are seen through a little.
    this.puddle.renderOrder = 4;
    this.ring.renderOrder = 4;
    this.group.add(this.box.group, this.puddle, this.ring, this.gold, this.wind.group, this.bits.points, ...this.flames, ...this.balls.map((b) => b.group));
  }

  /** `v`: as it is seen, also when it is shown once more. */
  update(v: BowlingView, color: string, dt: number): void {
    this.time += dt;
    const { items } = v;
    this.box.update(items?.box ? { x: items.box.x, y: BOX.y, z: items.box.z } : null, dt);
    const rolls = v.rolling ? [v.rolling, ...(items?.beside ?? [])] : [];
    this.balls.forEach(({ group, paint }, i) => {
      const b: Body | undefined = rolls[i + 1];
      group.visible = b !== undefined;
      if (!b) return;
      group.position.set(b.pos.x, b.pos.y, b.pos.z);
      group.quaternion.set(...b.turn);
      paint.color.set(color);
    });
    const flicker = reducedMotion() ? 1 : 1 + 0.14 * Math.sin(this.time * 41);
    const burns = (items?.fire ?? 0) > 0;
    this.flames.forEach((f, i) => {
      const b = burns ? rolls[i] : undefined;
      f.visible = b !== undefined && b.pos.y > 0;
      if (!b) return;
      // A little behind it and higher, so that the ball itself is seen.
      f.position.set(b.pos.x, b.pos.y + 0.05, b.pos.z + 0.04);
      f.scale.setScalar(FIRE.size * (items!.fire > 1 ? 1.4 : 1) * flicker);
    });
    const golden = items?.golden === true && v.rolling !== null;
    this.gold.visible = golden;
    if (golden) {
      this.gold.position.set(v.rolling!.pos.x, v.rolling!.pos.y, v.rolling!.pos.z - 0.12);
      this.gold.scale.setScalar(GLOW.size * flicker);
    }
    if ((burns || golden) && v.phase === 'roll') {
      const [colors, perSec] = burns ? [FIRE_COLORS, FIRE.perSec] : [GOLD_COLORS, GLOW.perSec];
      for (this.due += dt * perSec; this.due >= 1; this.due--) for (const { pos } of rolls) if (pos.y > 0) this.bits.burst(pos, 1, 0.4, colors[Math.floor(this.time * 97) % 3]!, burns ? 0.9 : 0.4);
    }
    this.lay(items?.goo[0]);
    this.wind.update(items?.wind ?? 0, dt);
    this.burstAge += dt;
    const k = this.burstAge / BURST.sec;
    this.ring.visible = k < 1;
    if (k < 1) {
      this.ring.scale.setScalar(BURST.size * (0.25 + 0.75 * (1 - (1 - k) ** 2)));
      this.ring.material.opacity = 1 - k;
    }
    this.bits.update(dt);
  }

  private lay(goo: Goo | undefined): void {
    this.puddle.visible = goo !== undefined;
    if (!goo) return;
    this.puddle.position.set(goo.x, 0, goo.z);
    this.puddle.scale.set(GOO.wide * goo.size, 1, GOO.long * goo.size);
  }

  burst(at: Vec3): void {
    if (reducedMotion()) return;
    this.ring.position.set(at.x, 0.012, at.z);
    this.burstAge = 0;
    for (const c of FIRE_COLORS) this.bits.burst({ ...at, y: 0.15 }, 22, 2.6, c, 1);
  }

  stuck(at: Vec3): void { this.bits.burst({ ...at, y: 0.08 }, 24, 1.1, GLUE_COLOR, 1); }

  taken(at: Vec3): void {
    this.box.taken({ ...at, y: BOX.y });
    this.bits.burst({ ...at, y: BOX.y }, 26, 2.2, '#ffd21f', 1);
  }

  cut(): void {
    this.box.cut();
    this.wind.cut();
    this.bits.clear();
    this.burstAge = BURST.sec;
  }
}

/** A flat patch of glue about its middle, half its size 1 to all sides, with bubbles. */
function puddleMesh(): Group {
  const blob = (size: number, color: string, y: number): Mesh => {
    const geo = new CircleGeometry(size, 48);
    const p = geo.attributes.position as BufferAttribute;
    for (let i = 1; i < p.count; i++) {
      const a = Math.atan2(p.getY(i), p.getX(i));
      const k = 1 + 0.1 * Math.sin(a * 5) + 0.07 * Math.sin(a * 3 + 1);
      p.setXY(i, p.getX(i) * k, p.getY(i) * k);
    }
    const m = new Mesh(geo.rotateX(-Math.PI / 2), new MeshBasicMaterial({ color, transparent: true, opacity: 0.96, depthWrite: false, ...EXACT }));
    m.position.y = y;
    m.renderOrder = 4 + y * 100;
    return m;
  };
  const g = new Group().add(blob(1.02, '#4f8f16', 0.014), blob(0.87, GLUE_COLOR, 0.018));
  for (const [x, z, size] of [[-0.4, -0.3, 0.16], [0.35, 0.2, 0.2], [0.05, -0.45, 0.1], [-0.15, 0.4, 0.12]] as const) {
    const b = blob(size, '#c6f27a', 0.022);
    b.position.set(x, 0.022, z);
    g.add(b);
  }
  return g;
}

/** Flags beside the lane, and strokes in the air that go by with the wind. */
class Wind {
  readonly group = new Group();
  private readonly flags: { pole: Group; cloth: Mesh; rest: Float32Array }[];
  private readonly strokes: { mesh: Mesh; at: number }[];
  private readonly paint = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, ...EXACT });
  private readonly tint = new MeshBasicMaterial({ color: TEAL, transparent: true, opacity: 0, depthWrite: false, ...EXACT });
  private k = 0;
  private blows = 0;
  private time = 0;

  constructor() {
    this.group.name = 'wind';
    this.group.visible = false;
    const [wood, cloth] = [matte('#f4f0e6'), new MeshBasicMaterial({ color: TEAL, side: 2, ...EXACT })];
    this.flags = FLAGS.at.map((z) => {
      const geo = new PlaneGeometry(0.55, 0.3, 14, 1).translate(0.275, 0, 0);
      const mesh = new Mesh(geo, cloth);
      mesh.position.y = 1.06;
      const stick = new Mesh(new CylinderGeometry(0.018, 0.018, 1.25, 8), wood);
      stick.position.y = 0.62;
      const pole = new Group().add(stick, mesh);
      pole.position.set(-FLAGS.x, 0, z);
      this.group.add(pole);
      return { pole, cloth: mesh, rest: (geo.attributes.position as BufferAttribute).array.slice() as Float32Array };
    });
    const rng = createRng(5);
    this.strokes = Array.from({ length: GUST.many }, (_, i) => {
      const [y, long] = [0.35 + rng() * 0.75, 0.7 + rng() * 0.7];
      const way = [0, 1, 2, 3, 4].map((k) => new Vector3((k * long) / 4, 0.05 * Math.sin(k * 1.3 + i), 0));
      const end = way[4]!;
      if (i % 2 === 0) for (let a = 1; a < 6; a++) way.push(new Vector3(end.x + Math.sin(a) * 0.1, end.y + (1 - Math.cos(a)) * 0.1, 0)); // it curls
      const mesh = new Mesh(new TubeGeometry(new CatmullRomCurve3(way), 40, 0.01, 5), i % 3 ? this.tint : this.paint);
      mesh.position.set(0, y, -1.5 - i * 1.15);
      this.group.add(mesh);
      return { mesh, at: rng() };
    });
  }

  update(wind: number, dt: number): void {
    this.time += dt;
    if (wind) this.blows = wind;
    this.k += ((wind ? 1 : 0) - this.k) * ease(COMES, dt);
    this.group.visible = this.k > 0.02;
    if (!this.group.visible) return;
    const side = Math.sign(this.blows);
    const t = reducedMotion() ? 0 : this.time;
    for (const { pole, cloth, rest } of this.flags) {
      pole.scale.y = Math.max(0.01, this.k);
      cloth.scale.x = side;
      const p = (cloth.geometry as PlaneGeometry).attributes.position as BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = rest[i * 3]! / 0.55;
        p.setY(i, rest[i * 3 + 1]! * (1 - 0.45 * x) + Math.sin(x * 6 - t * 11) * 0.035 * x);
        p.setZ(i, Math.sin(x * 7 - t * 13) * 0.05 * x);
      }
      p.needsUpdate = true;
    }
    this.paint.opacity = this.tint.opacity = 0.9 * this.k;
    for (const { mesh, at } of this.strokes) {
      const x = ((at + (t * GUST.speed) / (2 * GUST.room)) % 1) * 2 - 1;
      mesh.scale.x = side;
      mesh.position.x = side * (x * GUST.room - 0.5);
    }
  }

  cut(): void { this.k = 0; }
}
