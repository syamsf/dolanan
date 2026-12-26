import { BoxGeometry, Color, CylinderGeometry, Euler, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import type { Sky } from '../../../core/game.ts';
import { addView, COMPLEX_SKY } from '../../../core/render/complex.ts';
import { Crowd } from '../../../core/render/crowd.ts';
import { Grove, type Plant } from '../../../core/render/grove.ts';
import { FONT, canvasTexture, drawIcon, instances, matte, repeat, surface, type Instance } from '../../../core/render/kit.ts';
import { Pinwheel } from '../../../core/render/pinwheel.ts';
import { sunLight } from '../../../core/render/sun.ts';
import { tribune } from '../../../core/render/tribune.ts';
import { createRng, type Rng } from '../../../core/rng.ts';
import type { SwordView } from '../match.ts';
import { DECK, looseAt, reachAt, ringsGone, SHRINK, WATER } from '../rules.ts';
import { Boats, Gulls } from './faraway.ts';
import { Sea } from '../../../core/render/sea.ts';

export const SWORD_SKY: Sky = {
  ...COMPLEX_SKY,
  light: { up: '#5fa8f0', horizon: '#e4f3fb', down: '#4f8f9c', strong: 0.36, glows: [{ way: [7, 15, 6], color: '#fff0d2', wide: 0.5, power: 3 }, { way: [-0.5, 0.4, -1], color: '#ffe9c8', wide: 0.6, power: 1.3 }] },
};
/** The boards go this much further than one can stand, m. */
const RIM = 0.25;
const THICK = 0.2;
const CORE = DECK.reach.at(-1)! + RIM;
/** Boards in a ring. */
const BOARDS = 32;
const WOOD = ['#f4d6a2', '#ecc88d'] as const;
const EDGE = ['#ff6a2b', '#fbf6ea'] as const;
const LOOSE = new Color('#ff5a3c');
/** The boards of a ring let go one after the other, within so many s. */
const APART = 0.7;

const POSTS = { n: 9, r: CORE - 0.3 } as const;
/** The sides of the pool with land, rad; the one behind the first player is open water. */
const SIDES = [0, Math.PI / 2, -Math.PI / 2] as const;
/** The stands on them: how far from the middle, m, and how much of the seats is taken. */
const STANDS = { out: 20, long: 29, rows: 2, full: 0.75 } as const;
/** m/s. */
const BREEZE = 1.6;
/** Whoever is hit and then has less than this left behind them makes the crowd hold its breath, m. */
const CLOSE = 0.9;
/** A fall that is seen later than this is nothing to be glad about any more, s. */
const LATE = 1;

const around = (n: number, r: number, item: (i: number) => Partial<Instance>): Instance[] =>
  Array.from({ length: n }, (_, i) => ({ x: Math.cos((i / n) * 2 * Math.PI) * r, y: 0, z: Math.sin((i / n) * 2 * Math.PI) * r, ...item(i) }));

/** A board of the ring from `inner` to `outer`, narrower on the inside; +z is outwards. */
function boardOf(inner: number, outer: number): BoxGeometry {
  const half = Math.PI / BOARDS;
  const o = new BoxGeometry(2, THICK, 2);
  const at = o.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const r = at.getZ(i) > 0 ? outer : inner;
    at.setX(i, at.getX(i) * (r * Math.sin(half) - 0.003));
    at.setZ(i, r * Math.cos(half) - (inner + outer) / 2);
  }
  o.computeVertexNormals();
  return o;
}

/** One ring of loose boards. */
class Ring {
  readonly mesh: InstancedMesh;
  private readonly late: number[];
  private readonly mid: number;
  private was = NaN;

  constructor(inner: number, outer: number, private readonly paint: readonly [string, string], seed: number) {
    const rng = createRng(seed);
    this.mid = (inner + outer) / 2;
    this.late = Array.from({ length: BOARDS }, () => rng() * APART);
    this.mesh = new InstancedMesh(boardOf(inner, outer), matte('#ffffff', 0.75), BOARDS);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.place(-9);
  }

  /** `since`: s since it let go; negative before that. */
  place(since: number): void {
    const still = Math.max(since, -SHRINK.warn);
    if (still === this.was) return;
    this.was = still;
    const warned = still > -SHRINK.warn && still < 0;
    const [m, color] = [new Matrix4(), new Color()];
    for (let i = 0; i < BOARDS; i++) {
      const a = (i / BOARDS) * 2 * Math.PI;
      const t = Math.max(0, still - this.late[i]!);
      const shake = warned ? Math.sin(still * 38 + i * 2.1) * 0.018 : 0;
      const y = -THICK / 2 + shake - 4.9 * t * t;
      const turn = new Quaternion().setFromEuler(new Euler(t * 1.6, Math.PI / 2 - a, 0, 'YXZ'));
      this.mesh.setMatrixAt(i, m.compose(new Vector3(Math.cos(a) * this.mid, y, Math.sin(a) * this.mid), turn, new Vector3(1, 1, y < WATER - 1 ? 0 : 1)));
      this.mesh.setColorAt(i, color.set(this.paint[i % 2]!).lerp(LOOSE, warned ? 0.5 + 0.5 * Math.sin(still * 14) : still >= 0 ? 0.6 : 0));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}

/** The round deck in the water, its outer boards that fall away, and all that is around it. */
export class Deck {
  readonly group = new Group();
  private readonly rings: Ring[];
  private readonly wheels = [new Pinwheel(), new Pinwheel()];
  private readonly floats = new Group();
  private readonly sea = new Sea(POSTS);
  private readonly grove: Grove;
  private readonly boats: Boats;
  private readonly gulls: Gulls;
  readonly crowd: Crowd;
  private time = 0;
  /** What the crowd has seen: whether someone was down, and hurt; null before it has seen anything of this match. */
  private seen: { down: boolean; hurt: boolean } | null = null;

  constructor() {
    const rng = createRng(8);
    this.rings = DECK.reach.slice(0, -1).map((r, i) => new Ring(DECK.reach[i + 1]! + RIM, r + RIM, i === 0 ? EDGE : WOOD, i + 1));
    this.group.add(new HemisphereLight('#f2f8ff', '#9ccfe0', 0.8), sunLight('#fff4e0', 2.7, [7, 15, 6], { x: 6, z: 6 }), core(), ...this.rings.map((r) => r.mesh));

    const post = matte('#c08e58');
    this.group.add(
      instances(new CylinderGeometry(0.13, 0.13, 3, 12), post, around(POSTS.n, POSTS.r, () => ({ y: -1.6 }))),
      instances(new CylinderGeometry(0.16, 0.16, 0.12, 12), matte('#fbf6ea'), around(POSTS.n, POSTS.r, () => ({ y: WATER + 0.12 }))),
    );
    this.addFloats();
    this.sea.mesh.position.y = WATER;
    addView(this.group, -46, rng);
    const seats = SIDES.flatMap((turn) => {
      const t = tribune({ x: -STANDS.out * Math.sin(turn), y: WATER + 1.05, z: -STANDS.out * Math.cos(turn), turn }, STANDS.long, STANDS.rows, { step: '#dfe5ea', bench: '#ff8a5c', wall: '#f4f6f8' });
      this.group.add(quay(turn), t.group);
      return t.seats;
    });
    this.crowd = new Crowd(seats.filter(() => rng() < STANDS.full), rng);
    this.grove = new Grove(plants(rng), rng);
    this.boats = new Boats(rng);
    this.gulls = new Gulls(rng);
    this.group.add(this.sea.mesh, this.crowd.mesh, this.grove.group, this.boats.group, this.gulls.mesh);
    this.group.add(instances(new TorusGeometry(19, 0.34, 10, 56, Math.PI), matte('#f4f6f8', 0.5), [-24, -36, -48].map((z) => ({ x: 0, y: -4, z }))));
    this.wheels.forEach((w, i) => {
      w.group.position.set(i ? 10.5 : -10.5, WATER - 0.6, -9); // never between the fallen one and the camera
      w.group.scale.setScalar(2);
      this.group.add(w.group);
    });
  }

  /** A rope of floats around the pool. */
  private addFloats(): void {
    this.floats.add(instances(new SphereGeometry(0.16, 12, 9), matte('#ffffff', 0.5), around(72, 8.4, (i) => ({ color: i % 6 < 3 ? '#ff6a2b' : '#ffffff' }))));
    this.floats.position.y = WATER;
    this.group.add(this.floats);
  }

  /** Glad when someone has won a round, frightened when someone is nearly in the water. */
  private watch(v: SwordView): void {
    const down = v.fighters.some((f) => f.fallen);
    this.seen ??= { down: v.phase === 'over', hurt: false };
    if (down && !this.seen.down && (v.phase === 'over' || v.t < LATE)) this.crowd.cheer();
    const hurt = v.fighters.find((f) => f.hurt > 0);
    if (hurt && !this.seen.hurt && !down && reachAt(v.clock) - Math.abs(hurt.pos.z) < CLOSE) this.crowd.sigh();
    this.seen = { down, hurt: hurt !== undefined };
  }

  /** Another match. */
  cut(): void {
    this.crowd.reset();
    this.seen = null;
  }

  update(v: SwordView, dt: number): void {
    const { clock } = v;
    this.time += dt;
    this.watch(v);
    for (const o of [this.sea, this.boats, this.gulls, this.crowd]) o.update(dt);
    this.grove.update(BREEZE * (1 + 0.5 * Math.sin(this.time * 0.23)), dt);
    this.floats.position.y = WATER + 0.03 * Math.sin(this.time * 1.4);
    this.wheels.forEach((w, i) => w.update(1.3 + 0.5 * Math.sin(this.time * 0.4 + i), dt));
    const gone = ringsGone(clock);
    const left = looseAt(clock);
    this.rings.forEach((r, i) => r.place(i < gone ? clock - SHRINK.from - i * SHRINK.every : i === gone && left !== null ? -left : -9));
  }
}

/** Trees and bushes on the three sides of the pool, behind the stands. */
function plants(rng: Rng): { trees: Plant[]; bushes: Plant[] } {
  const [trees, bushes]: Plant[][] = [[], []];
  for (const turn of SIDES) {
    const put = (to: Plant[], along: number, out: number, size: number): void => { to.push({ x: along * Math.cos(turn) - out * Math.sin(turn), y: WATER + 0.4, z: -along * Math.sin(turn) - out * Math.cos(turn), size }); };
    for (let x = -26; x <= 26; x += 4.2) put(trees!, x + rng() * 1.4, 27.5 + rng() * 3, 0.95 + rng() * 0.4);
    for (let x = -28; x <= 28; x += 3.6) put(bushes!, x + rng() * 1.5, 24.6 + rng() * 0.8, 1 + rng() * 0.7);
  }
  return { trees: trees!, bushes: bushes! };
}

/** The part of the deck that always stays, with the logo in its middle. */
function core(): Mesh {
  const map = canvasTexture(1024, 1024, (g) => {
    g.fillStyle = WOOD[0];
    g.fillRect(0, 0, 1024, 1024);
    const rng = createRng(12);
    for (let i = 0; i < 16; i++) {
      g.fillStyle = `rgba(150,100,40,${0.03 + rng() * 0.11})`;
      g.fillRect(i * 64, 0, 64, 1024);
      g.fillStyle = 'rgba(110,70,30,0.35)';
      g.fillRect(i * 64, 0, 3, 1024);
      g.fillRect(i * 64, rng() * 1024, 64, 3);
    }
    g.strokeStyle = '#ffffff';
    g.lineWidth = 16;
    g.beginPath();
    g.arc(512, 512, 330, 0, 2 * Math.PI);
    g.stroke();
    drawIcon(g, 512 - 90, 512 - 90, 180);
  });
  const o = new Mesh(new CylinderGeometry(CORE, CORE, THICK, BOARDS, 1, false, Math.PI / BOARDS), [matte('#c9a064'), surface(map, WOOD[0], 0.8), matte('#b98d54')]);
  o.position.y = -THICK / 2;
  o.castShadow = o.receiveShadow = true;
  return o;
}

/** The far side of the pool, with blue boards that say what is played. `turn`: to which side it is, rad. */
function quay(turn: number): Group {
  const group = new Group();
  group.rotation.y = turn;
  const blue = '#1c5fc4';
  const words = canvasTexture(1024, 128, (g) => {
    g.fillStyle = blue;
    g.fillRect(0, 0, 1024, 128);
    g.fillStyle = '#ffffff';
    g.font = `800 84px ${FONT}`;
    g.textBaseline = 'middle';
    drawIcon(g, 40, 20, 88);
    g.fillText('DOLANAN SWORD', 160, 68);
  });
  const side = matte('#174fa5', 0.7);
  const board = new Mesh(new BoxGeometry(38, 1.2, 0.14), [side, side, side, side, surface(repeat(words, 4, 1), blue, 0.7), side]);
  board.position.set(0, WATER + 1.15, -18.6);
  const [stone, grass] = [new Mesh(new BoxGeometry(40, 1, 3), matte('#dfe5e8', 0.8)), new Mesh(new BoxGeometry(60, 0.9, 16), matte('#7cc062', 1))];
  stone.position.set(0, WATER, -20);
  grass.position.set(0, WATER, -29);
  group.add(board, stone, grass);
  return group;
}
