import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Group, HemisphereLight, Mesh, MeshBasicMaterial, PlaneGeometry, Points, PointsMaterial, TorusGeometry, Vector3,
} from 'three';
import { addView, skyTexture, type FarView } from '../../../core/render/complex.ts';
import { Crowd } from '../../../core/render/crowd.ts';
import { Grove, type Plant } from '../../../core/render/grove.ts';
import { FONT, canvasTexture, drawIcon, floorPlane, instances, matte, repeat, speckle, surface } from '../../../core/render/kit.ts';
import { sunLight } from '../../../core/render/sun.ts';
import { tribune, type Place } from '../../../core/render/tribune.ts';
import { createRng, type Rng } from '../../../core/rng.ts';
import { BANK, ground } from '../flight.ts';
import { PLACES } from '../kites.ts';
import type { ArcheryView } from '../match.ts';
import { Butterflies } from './butterflies.ts';
import { Flags } from './flags.ts';
import { Grass } from './grass.ts';
import { buildLanterns, glowTexture } from './lanterns.ts';
import { Leaves } from './leaves.ts';
import { lightAt, LIGHTS, type Light } from './light.ts';

const GRASS = '#7cc062';
const WHITE = '#f4f6f8';
/** How wide everything is, m. */
const WIDE = 110;
/** White lines across the grass, at each target's distance, m. */
const LINES = [15, 25, 30, 40] as const;

/** Where people sit and watch: to both sides, further out than the lanterns, and behind the archers for the last picture. So long and with so many rows, m. */
export const TRIBUNES: readonly (Place & { long: number; rows: number })[] = [
  { x: -12.4, y: 0, z: -17, turn: Math.PI / 2, long: 19, rows: 3 },
  { x: 12.4, y: 0, z: -17, turn: -Math.PI / 2, long: 19, rows: 3 },
  { x: 0, y: 0, z: 8.2, turn: Math.PI, long: 17, rows: 3 },
];

/** So far away are the sun and the moon, m: behind the towers. */
const FAR = 150;

/** An outdoor range in the sports complex: grass with a bank behind the targets, another time of day at each. The archer stands at the origin. */
export class Range {
  readonly group = new Group();
  private readonly around = new HemisphereLight();
  private readonly sun = sunLight('#ffffff', 1, [9, 16, 7], { x: 6, z: 6 });
  private readonly view: FarView;
  /** The sun or the moon. */
  private readonly disc = new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
  private readonly night = new Group();
  private readonly grass: Grass;
  private readonly flags = new Flags();
  private readonly leaves: Leaves;
  private readonly butterflies: Butterflies;
  private readonly grove: Grove;
  readonly crowd: Crowd;
  readonly skies = LIGHTS.map((l) => l.sky);
  private light: Light;

  constructor() {
    const rng = createRng(8);
    this.view = buildGround(this.group, rng);
    this.grass = new Grass(rng);
    this.leaves = new Leaves(rng);
    this.butterflies = new Butterflies(rng);
    this.grove = new Grove(plants(rng), rng);
    const seats = TRIBUNES.flatMap(({ long, rows, ...at }) => {
      const t = tribune(at, long, rows, { step: '#dfe5ea', bench: '#4c8fd6', wall: '#f4f6f8' });
      this.group.add(t.group);
      return t.seats;
    });
    this.crowd = new Crowd(seats.filter(() => rng() < 0.8), rng);
    this.night.add(buildLanterns(), stars(rng));
    const map = glowTexture(0.2);
    if (map) this.disc.material.map = map;
    this.group.add(this.around, this.sun, this.disc, this.night, this.grass.mesh, this.flags.group, this.leaves.mesh, this.butterflies.mesh, this.grove.group, this.crowd.mesh);
    this.light = lightAt(0);
    this.paint(this.light);
  }

  get sky(): Light['sky'] { return this.light.sky; }

  private paint(l: Light): void {
    this.light = l;
    this.around.color.set(l.around.above);
    this.around.groundColor.set(l.around.below);
    this.around.intensity = l.around.strong;
    this.sun.color.set(l.sun.color);
    this.sun.intensity = l.sun.strong;
    this.sun.position.set(...l.sun.from);
    const { dome, towers, water } = this.view;
    const map = skyTexture(l.dome);
    if (map) {
      dome.material.map?.dispose();
      dome.material.map = map;
    }
    towers.material.color.set(l.towers);
    water.material.color.set(l.water);
    this.night.visible = l.lanterns;
    this.butterflies.mesh.visible = !l.lanterns;
    this.disc.visible = l.disc !== null;
    if (!l.disc) return;
    this.disc.position.copy(new Vector3(...l.disc.way).setLength(FAR));
    this.disc.lookAt(0, 0, 0);
    this.disc.scale.setScalar((l.disc.size * FAR) / 0.2);
    this.disc.material.color.set(l.disc.color);
    this.disc.material.opacity = l.disc.glow;
  }

  update(v: ArcheryView, dt: number): void {
    const light = lightAt(v.spec.dist);
    if (light !== this.light) this.paint(light);
    for (const o of [this.grass, this.flags, this.leaves, this.butterflies, this.grove]) o.update(v.coming, dt);
    this.crowd.update(dt);
  }
}

/** Kites that hide high up on the bank have a tree right behind them. */
const IN_TREES = PLACES.filter((k) => k.z < -60 && k.y > 7.5);

/** Trees and bushes along the top of the bank, all behind the kites there, and to the sides and behind the archers. */
export function plants(rng: Rng): { trees: Plant[]; bushes: Plant[] } {
  const [trees, bushes]: Plant[][] = [[], []];
  const top = -BANK.from - BANK.deep;
  const put = (to: Plant[], x: number, z: number, size: number): void => { to.push({ x, y: ground(Math.max(z, top)) - 0.05, z, size }); };
  for (const k of IN_TREES) trees!.push({ x: k.x + (rng() - 0.5) * 0.5, y: k.y - 3.4, z: k.z - 3.4, size: 1.1 }); // its foot is behind the edge of the bank
  for (let x = -46; x <= 46; x += 3.9) {
    const at = x + rng() * 1.6;
    if (IN_TREES.every((k) => Math.abs(k.x - at) > 2)) put(trees!, at, top - 3.9 - rng() * 1.5, 0.95 + rng() * 0.45);
  }
  for (let x = -45; x <= 45; x += 2.5) put(bushes!, x + rng() * 1.4, top - 2.3 - rng() * 0.8, 1.2 + rng() * 0.7);
  for (const s of [-1, 1]) {
    for (let z = 4; z > -48; z -= 6.5) {
      put(trees!, s * (20 + rng() * 3.5), z - rng() * 2, 0.95 + rng() * 0.4);
      put(bushes!, s * (17.8 + rng() * 1.2), z - 2.5 - rng() * 2, 1 + rng() * 0.6);
    }
  }
  for (let x = -17; x <= 17; x += 4.3) put(trees!, x + rng(), 14.5 + rng() * 2.5, 0.9 + rng() * 0.35);
  return { trees: trees!, bushes: bushes! };
}

function stars(rng: Rng): Points {
  const at = Array.from({ length: 170 }, () => {
    const turn = rng() * 2 * Math.PI;
    const up = 0.12 + rng() * 0.8;
    return new Vector3(Math.cos(turn) * Math.cos(up), Math.sin(up), Math.sin(turn) * Math.cos(up)).setLength(FAR).toArray();
  }).flat();
  const o = new Points(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(at), 3)), new PointsMaterial({ color: '#dfe7ff', size: 2.2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8, depthWrite: false }));
  o.name = 'stars';
  return o;
}

/** What stands there at any time of day. */
function buildGround(group: Group, rng: Rng): FarView {
  const lawn = canvasTexture(256, 256, (g) => {
    g.fillStyle = GRASS;
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = 'rgba(255,255,220,0.13)'; // mown up and down
    g.fillRect(0, 0, 128, 256);
    speckle(g, 256, 256, 2600, 0.05, rng);
  });
  group.add(floorPlane(WIDE, 100, surface(repeat(lawn, WIDE / 5, 20), GRASS, 1), 0, 0, 50 - BANK.from));

  const bank = new Mesh(new PlaneGeometry(WIDE, Math.hypot(BANK.deep, BANK.deep * BANK.rise)), matte('#6bb158', 1));
  bank.rotation.x = Math.atan(BANK.rise) - Math.PI / 2;
  bank.position.set(0, (BANK.deep * BANK.rise) / 2, -BANK.from - BANK.deep / 2);
  group.add(bank);

  const view = addView(group, -46, rng);

  group.add(instances(new TorusGeometry(19, 0.34, 10, 56, Math.PI), matte(WHITE, 0.5), [-21, -34, -47].map((z) => ({ x: 0, y: -4, z }))));
  const paint = matte(WHITE, 0.8);
  group.add(instances(new BoxGeometry(1, 1, 1), paint, [
    { x: 0, y: 0.01, z: -0.75, scale: [9, 0.02, 0.08] },
    ...LINES.map((d) => ({ x: 0, y: 0.01, z: -d, scale: [26, 0.02, 0.12] as [number, number, number] })),
  ]));
  addBoards(group);
  return view;
}

/** Blue boards with the name, along the foot of the bank. */
function addBoards(group: Group): void {
  const blue = '#1c5fc4';
  const words = canvasTexture(1024, 128, (g) => {
    g.fillStyle = blue;
    g.fillRect(0, 0, 1024, 128);
    g.fillStyle = '#ffffff';
    g.font = `800 84px ${FONT}`;
    g.textBaseline = 'middle';
    drawIcon(g, 40, 20, 88);
    g.fillText('DOLANAN ARCHERY', 160, 68);
  });
  const front = surface(repeat(words, 7, 1), blue, 0.7);
  const side = matte('#174fa5', 0.7);
  const board = new Mesh(new BoxGeometry(56, 1, 0.12), [side, side, side, side, front, side]);
  board.position.set(0, 0.5, -BANK.from + 0.6);
  group.add(board);
}
