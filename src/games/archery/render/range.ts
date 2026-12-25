import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Group, HemisphereLight, Mesh, MeshBasicMaterial, PlaneGeometry, Points, PointsMaterial, TorusGeometry, Vector3,
} from 'three';
import { addTrees, addView, skyTexture, type FarView } from '../../../core/render/complex.ts';
import { FONT, canvasTexture, drawIcon, floorPlane, instances, matte, repeat, speckle, surface } from '../../../core/render/kit.ts';
import { sunLight } from '../../../core/render/sun.ts';
import { createRng, type Rng } from '../../../core/rng.ts';
import { BANK } from '../flight.ts';
import type { ArcheryView } from '../match.ts';
import { Flags } from './flags.ts';
import { Grass } from './grass.ts';
import { buildLanterns, glowTexture } from './lanterns.ts';
import { lightAt, type Light } from './light.ts';

const GRASS = '#7cc062';
const WHITE = '#f4f6f8';
/** How wide everything is, m. */
const WIDE = 110;
/** White lines across the grass, at each target's distance, m. */
const LINES = [15, 25, 30, 40] as const;

/** So far away are the sun and the moon, m: behind the towers. */
const FAR = 150;
/** The wind picks up and dies down in the grass and flags at this rate a second. */
const EASE = 2.5;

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
  private light: Light;
  private wind = 0;

  constructor() {
    const rng = createRng(8);
    this.view = buildGround(this.group, rng);
    this.grass = new Grass(rng);
    this.night.add(buildLanterns(), stars(rng));
    const map = glowTexture(0.2);
    if (map) this.disc.material.map = map;
    this.group.add(this.around, this.sun, this.disc, this.night, this.grass.mesh, this.flags.group);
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
    if (light !== this.light) {
      this.paint(light);
      this.wind = v.wind;
    }
    this.wind += (v.wind - this.wind) * (1 - Math.exp(-EASE * dt));
    this.grass.update(this.wind, dt);
    this.flags.update(this.wind, dt);
  }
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
  addTrees(group, -62, 13, rng);
  const behind = new Group(); // for the picture of the winners
  behind.rotation.y = Math.PI;
  addTrees(behind, -14, 1, rng);
  group.add(behind);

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
