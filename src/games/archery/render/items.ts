import { AdditiveBlending, CatmullRomCurve3, CircleGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, TubeGeometry, Vector3, type Sprite } from 'three';
import { reducedMotion } from '../../../core/motion.ts';
import { ease } from '../../../core/render/ease.ts';
import { FIRE_COLORS, FLAME, GLUE_COLOR, glow, GOLD, GOLD_COLORS, ItemBox, sprite } from '../../../core/render/itemLooks.ts';
import { EXACT } from '../../../core/render/kit.ts';
import { PLAYER_COLORS } from '../../../core/render/player.ts';
import { Sparks } from '../../../core/render/sparks.ts';
import { createRng } from '../../../core/rng.ts';
import type { Vec3 } from '../../../core/vec.ts';
import { rightOf } from '../course.ts';
import { ITEMS } from '../items.ts';
import type { ArcheryView } from '../match.ts';
import { ArrowMesh } from './bow.ts';

/** The box: how large, m, and how high the rope goes that it hangs from. */
const BOX = { side: 0.24, rope: 7 } as const;
/** Arrows on fire, and the rain: glows along each of them, so many, over so long, m; m; and how many bits a second fly off. */
const TAIL = { many: 7, long: 1.7, size: 0.34, perSec: 60 } as const;
/** The rain comes down this steep and fast, m/s, and is drawn this much thicker. */
const RAIN = { way: new Vector3(0.06, -0.62, -1).normalize(), speed: 17, from: 9, thick: 1.8 } as const;
/** The hole burnt into the hedge: m, and how many flames are around it. */
const HOLE = { size: 0.3, flames: 14 } as const;
/** The strokes of a strong wind: how many, how far to both sides, m, how fast, m/s, and how fast they come and go, 1/s. */
const GUST = { many: 18, room: 9, speed: 6.5, comes: 5 } as const;

/** What items bring to the range. */
export class RangeItems {
  readonly group = new Group();
  private readonly box = new ItemBox(BOX.side);
  private readonly rope = new Mesh(new CylinderGeometry(0.006, 0.006, 1, 6).translate(0, 0.5, 0), new MeshBasicMaterial({ color: '#f4f0e6', ...EXACT }));
  private readonly beside = [0, 1].map(() => new ArrowMesh());
  private readonly tails: Sprite[][];
  private readonly rain = Array.from({ length: ITEMS.rain.many }, () => new ArrowMesh());
  private readonly rainTails: Sprite[][];
  private readonly hole = new Group();
  private readonly gust = new Group();
  private readonly strokes: { mesh: Mesh; at: number; x: number }[];
  private readonly paints = ['#ffffff', '#8fe9e2'].map((color) => new MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, ...EXACT }));
  private readonly bow = sprite(glow(GOLD));
  private readonly bits = new Sparks(0.05);
  private k = 0;
  private blows = 1;
  private time = 0;
  private due = 0;
  private landed = 0;

  constructor() {
    this.group.name = 'items';
    const [flame, gold] = [glow(FLAME), glow(GOLD)];
    const tail = (map: typeof flame, more: object): Sprite[] => Array.from({ length: TAIL.many }, (_, i) => {
      const s = sprite(map, more);
      s.scale.setScalar(TAIL.size * (1 - (0.7 * i) / TAIL.many));
      s.material.opacity = 1 - (0.75 * i) / TAIL.many;
      return s;
    });
    this.tails = [0, 1, 2].map(() => tail(flame, { blending: AdditiveBlending }));
    this.rainTails = this.rain.map(() => tail(gold, {}));
    this.hole.name = 'hole';
    this.hole.add(new Mesh(new CircleGeometry(HOLE.size, 28), new MeshBasicMaterial({ color: '#241505', side: 2, ...EXACT })));
    for (let i = 0; i < HOLE.flames; i++) {
      const a = (i / HOLE.flames) * 2 * Math.PI;
      const f = sprite(flame, { blending: AdditiveBlending });
      f.position.set(Math.cos(a) * HOLE.size, Math.sin(a) * HOLE.size, 0.02);
      f.scale.setScalar(0.2 + 0.08 * Math.sin(i * 5));
      this.hole.add(f);
    }
    const rng = createRng(8);
    this.gust.name = 'gust';
    this.strokes = Array.from({ length: GUST.many }, (_, i) => {
      const z = -4 - rng() * 20;
      const [y, long] = [0.5 + rng() * (2.4 - z * 0.1), 0.9 + rng() * 1.6 - z * 0.05];
      const way = [0, 1, 2, 3, 4].map((n) => new Vector3((n * long) / 4, 0.1 * Math.sin(n * 1.3 + i), 0));
      const [end, r] = [way[4]!, 0.13 - z * 0.008];
      if (i % 3 === 0) for (let a = 1; a < 6; a++) way.push(new Vector3(end.x + Math.sin(a) * r, end.y + (1 - Math.cos(a)) * r, 0)); // it curls
      const mesh = new Mesh(new TubeGeometry(new CatmullRomCurve3(way), 40, 0.006 - z * 0.0012, 5), this.paints[i % 2]!);
      mesh.position.set(0, y, z);
      this.gust.add(mesh);
      return { mesh, at: rng(), x: 1 - z * 0.06 };
    });
    this.group.add(this.box.group, this.rope, this.hole, this.gust, this.bow, this.bits.points, ...this.beside.map((a) => a.group), ...this.rain.map((a) => a.group), ...this.tails.flat(), ...this.rainTails.flat());
    this.hide();
  }

  private hide(): void {
    for (const o of [this.rope, this.hole, this.gust, this.bow, ...this.beside.map((a) => a.group), ...this.rain.map((a) => a.group), ...this.tails.flat(), ...this.rainTails.flat()]) o.visible = false;
  }

  /** `first`: the first arrow as it is drawn; `bow`: where the hand on the bow is, for all to see. */
  update(v: ArcheryView, first: { pos: Vec3; way: Vec3 } | null, dt: number): void {
    this.time += dt;
    const { items } = v;
    this.box.update(items?.box ?? null, dt);
    this.rope.visible = items?.box != null;
    if (items?.box) {
      this.rope.position.set(items.box.x, items.box.y + BOX.side / 2, items.box.z);
      this.rope.scale.y = BOX.rope;
    }
    const color = PLAYER_COLORS[v.slot]!;
    const flies = v.phase === 'fly';
    this.beside.forEach((a, i) => {
      const b = flies ? items?.beside[i] : undefined;
      a.group.visible = b !== undefined;
      if (!b) return;
      a.show(color, v.golden);
      a.fly(b.pos, b.way);
      a.group.scale.set(1.6, 1.6, 1);
    });
    const burning = items?.burns && flies && first ? [first, ...items.beside] : [];
    this.tails.forEach((t, i) => this.follow(t, burning[i]));
    for (this.due += burning.length > 0 ? dt * TAIL.perSec : 0; this.due >= 1; this.due--) for (const { pos } of burning) this.bits.burst(pos, 1, 0.5, FIRE_COLORS[Math.floor(this.time * 97) % 3]!, 0.6);
    this.hole.visible = items?.hole != null;
    if (items?.hole) {
      this.hole.position.set(items.hole.x, items.hole.y, items.hole.z + 0.06);
      this.hole.rotation.y = (-v.spec.yaw * Math.PI) / 180;
      if (!reducedMotion()) this.hole.scale.setScalar(1 + 0.05 * Math.sin(this.time * 23));
    }
    this.moveRain(v);
    this.blow(items?.gusty ? v.wind : 0, dt);
    this.bits.update(dt);
  }

  private follow(tail: readonly Sprite[], a: { pos: Vec3; way: Vec3 } | undefined): void {
    const back = a && new Vector3(a.way.x, a.way.y, a.way.z).normalize().multiplyScalar(-TAIL.long / TAIL.many);
    tail.forEach((s, i) => {
      s.visible = a !== undefined;
      if (a) s.position.set(a.pos.x + back!.x * i, a.pos.y + back!.y * i, a.pos.z + back!.z * i);
    });
  }

  private moveRain(v: ArcheryView): void {
    const rain = v.items?.rain;
    if (!rain) this.landed = 0;
    const r = rightOf(v.spec);
    let down = 0;
    this.rain.forEach((a, i) => {
      const d = rain?.drops[i];
      const left = d ? d.at - rain!.sec : 0;
      const far = Math.max(0, left) * RAIN.speed;
      a.group.visible = d !== undefined && far < RAIN.from;
      if (!d) return this.follow(this.rainTails[i]!, undefined);
      if (left <= 0) down++;
      const at = new Vector3(v.centre.x + r.x * d.dx, v.centre.y + d.dy, v.centre.z + r.z * d.dx).addScaledVector(RAIN.way, -far);
      if (left <= 0 && !d.hits) { // on, into the grass behind it
        at.addScaledVector(RAIN.way, -left * RAIN.speed);
        a.group.visible = at.y > 0;
      }
      a.show(PLAYER_COLORS[v.slot]!, true);
      a.fly(at, RAIN.way);
      a.group.scale.set(RAIN.thick, RAIN.thick, 1);
      this.follow(this.rainTails[i]!, left > 0 && a.group.visible ? { pos: at, way: RAIN.way } : undefined);
      if (i >= this.landed && left <= 0 && d.hits) this.bits.burst({ x: at.x, y: at.y, z: at.z + 0.06 }, 10, 1.6, GOLD_COLORS[i % 3]!, 0.9);
    });
    this.landed = Math.max(this.landed, down);
  }

  /** How many of the rain have come down, to be heard. */
  get down(): number { return this.landed; }

  private blow(wind: number, dt: number): void {
    if (wind) this.blows = Math.sign(wind);
    this.k += ((wind ? 1 : 0) - this.k) * ease(GUST.comes, dt);
    this.gust.visible = this.k > 0.02;
    if (!this.gust.visible) return;
    for (const p of this.paints) p.opacity = 0.8 * this.k;
    const t = reducedMotion() ? 0 : this.time;
    for (const { mesh, at, x } of this.strokes) {
      const k = ((at + (t * GUST.speed) / (2 * GUST.room * x)) % 1) * 2 - 1;
      mesh.scale.x = this.blows;
      mesh.position.x = this.blows * k * GUST.room * x;
    }
  }

  /** The glow at the bow of whoever has the rain next. `at`: its middle, null when that is not to be seen. */
  shine(at: Vec3 | null, size: number): void {
    this.bow.visible = at !== null;
    if (!at) return;
    this.bow.position.set(at.x, at.y, at.z);
    this.bow.scale.setScalar(size * (reducedMotion() ? 1 : 1 + 0.1 * Math.sin(this.time * 9)));
  }

  taken(at: Vec3): void {
    this.box.taken(at);
    this.bits.burst(at, 24, 2, '#ffd21f', 0.8);
  }

  burnt(at: Vec3): void { for (const c of FIRE_COLORS) this.bits.burst(at, 12, 1.6, c, 1); }
  stick(at: Vec3): void { this.bits.burst(at, 1, 0.3, GLUE_COLOR, -0.5); }

  cut(): void {
    this.box.cut();
    this.bits.clear();
    this.k = 0;
    this.landed = 0;
    this.hide();
  }
}
