import {
  BoxGeometry, CircleGeometry, Color, CylinderGeometry, Euler, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import { addTrees, addView, COMPLEX_SKY } from '../../../core/render/complex.ts';
import { FONT, canvasTexture, drawIcon, instances, matte, repeat, surface, type Instance } from '../../../core/render/kit.ts';
import { Pinwheel } from '../../../core/render/pinwheel.ts';
import { sunLight } from '../../../core/render/sun.ts';
import { createRng } from '../../../core/rng.ts';
import { DECK, looseAt, ringsGone, SHRINK, WATER } from '../rules.ts';

export const SWORD_SKY = COMPLEX_SKY;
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
  private time = 0;

  constructor() {
    const rng = createRng(8);
    this.rings = DECK.reach.slice(0, -1).map((r, i) => new Ring(DECK.reach[i + 1]! + RIM, r + RIM, i === 0 ? EDGE : WOOD, i + 1));
    this.group.add(new HemisphereLight('#f2f8ff', '#9ccfe0', 2), sunLight('#fff4e0', 2.7, [7, 15, 6], { x: 6, z: 6 }), core(), ...this.rings.map((r) => r.mesh));

    const post = matte('#c08e58');
    this.group.add(
      instances(new CylinderGeometry(0.13, 0.13, 3, 12), post, around(9, CORE - 0.3, () => ({ y: -1.6 }))),
      instances(new CylinderGeometry(0.16, 0.16, 0.12, 12), matte('#fbf6ea'), around(9, CORE - 0.3, () => ({ y: WATER + 0.12 }))),
    );
    this.addWater();
    addView(this.group, -46, rng);
    const land = (turn: number): void => {
      const side = new Group();
      side.rotation.y = turn;
      side.position.y = WATER;
      addTrees(side, -26, 4, rng);
      this.group.add(side, quay(turn));
    };
    for (const turn of [0, Math.PI / 2, -Math.PI / 2]) land(turn);
    this.group.add(instances(new TorusGeometry(19, 0.34, 10, 56, Math.PI), matte('#f4f6f8', 0.5), [-24, -36, -48].map((z) => ({ x: 0, y: -4, z }))));
    this.wheels.forEach((w, i) => {
      w.group.position.set(i ? 10.5 : -10.5, WATER - 0.6, -9); // never between the fallen one and the camera
      w.group.scale.setScalar(2);
      this.group.add(w.group);
    });
  }

  private addWater(): void {
    const map = repeat(canvasTexture(256, 256, (g) => {
      g.fillStyle = '#3fb4d8';
      g.fillRect(0, 0, 256, 256);
      const rng = createRng(3);
      g.lineWidth = 5;
      g.lineCap = 'round';
      for (let i = 0; i < 26; i++) {
        const [x, y, w] = [rng() * 256, rng() * 256, 18 + rng() * 34];
        g.strokeStyle = `rgba(255,255,255,${0.1 + rng() * 0.16})`;
        for (const [dx, dy] of [[0, 0], [256, 0], [-256, 0], [0, 256], [0, -256]] as const) { // so that it goes on without a seam
          g.beginPath();
          g.moveTo(x - w / 2 + dx, y + dy);
          g.quadraticCurveTo(x + dx, y - 7 + dy, x + w / 2 + dx, y + dy);
          g.stroke();
        }
      }
    }), 34, 34);
    const water = new Mesh(new CircleGeometry(70, 48).rotateX(-Math.PI / 2), surface(map, '#3fb4d8', 0.25));
    water.position.y = WATER;
    water.receiveShadow = true;
    const foam = new Mesh(new RingGeometry(CORE - 0.55, CORE + 0.2, 56).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#dff5fb', transparent: true, opacity: 0.35, depthWrite: false }));
    foam.position.y = WATER + 0.01;
    // A rope of floats around the pool.
    this.floats.add(instances(new SphereGeometry(0.16, 12, 9), matte('#ffffff', 0.5), around(72, 8.4, (i) => ({ color: i % 6 < 3 ? '#ff6a2b' : '#ffffff' }))));
    this.floats.position.y = WATER;
    this.group.add(water, foam, this.floats);
  }

  /** `clock`: s into the round. */
  update(clock: number, dt: number): void {
    this.time += dt;
    this.floats.position.y = WATER + 0.03 * Math.sin(this.time * 1.4);
    this.wheels.forEach((w, i) => w.update(1.3 + 0.5 * Math.sin(this.time * 0.4 + i), dt));
    const gone = ringsGone(clock);
    const left = looseAt(clock);
    this.rings.forEach((r, i) => r.place(i < gone ? clock - SHRINK.from - i * SHRINK.every : i === gone && left !== null ? -left : -9));
  }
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
