import { BackSide, BoxGeometry, CapsuleGeometry, Group, HemisphereLight, Mesh, MeshBasicMaterial, SphereGeometry } from 'three';
import { boxMesh, canvasTexture, floorPlane, instances, matte, repeat, speckle, surface, type Instance } from '../../../core/render/kit.ts';
import { Stands } from '../../../core/render/stands.ts';
import { sunLight } from '../../../core/render/sun.ts';
import { createRng } from '../../../core/rng.ts';
import { COURT } from '../court.ts';

const GREEN = '#2f9a72';
const LEAVES = ['#3f9b57', '#58b061', '#2f8450'] as const;
const SKY_R = 85;
/** Hard hitting pushes players up to 23.3 m from the net: they need room before the boards, and a shadow. */
const DEEPEST = 24;

/** An open-air stadium: green surround, stands, trees, blue sky and an umpire. */
export function buildStadium(): { group: Group; stands: Stands } {
  const group = new Group();
  const rng = createRng(11);
  group.add(new HemisphereLight('#e4f1ff', '#6f9a72', 1.7), sunLight('#fff0d2', 3, [9, 15, 7], { x: 15, z: DEEPEST }));

  const ground = repeat(canvasTexture(1024, 1024, (g) => {
    g.fillStyle = GREEN;
    g.fillRect(0, 0, 1024, 1024);
    speckle(g, 1024, 1024, 9000, 0.05, rng);
  }), 6, 6);
  group.add(floorPlane(90, 90, surface(ground, GREEN, 0.95), 0));

  const stands = new Stands({
    boardZ: DEEPEST + 0.5,
    boardX: COURT.doublesHalfWidth + 5.4,
    rows: 6,
    stand: '#e9e3d4',
    seat: '#d8d0bd',
    board: '#174f3e',
    words: 'PHONE TENNIS   •   GAME · SET · MATCH   •   ',
  });
  group.add(stands.group);

  addSky(group, rng);
  addTrees(group, stands, rng);
  addUmpire(group);
  return { group, stands };
}

function addSky(group: Group, rng: () => number): void {
  const map = canvasTexture(4, 256, (g) => {
    const fade = g.createLinearGradient(0, 0, 0, 256);
    fade.addColorStop(0, '#2f7fd6');
    fade.addColorStop(0.38, '#79bdf0');
    fade.addColorStop(0.52, '#e4f3f6');
    fade.addColorStop(1, '#cfe8dc');
    g.fillStyle = fade;
    g.fillRect(0, 0, 4, 256);
  });
  group.add(new Mesh(
    new SphereGeometry(SKY_R, 24, 16),
    new MeshBasicMaterial({ ...(map ? { map } : { color: '#79bdf0' }), side: BackSide, fog: false, depthWrite: false }),
  ));
  const puffs: Instance[] = [];
  for (let i = 0; i < 7; i++) {
    const x = -60 + i * 20 + rng() * 8;
    const y = 19 + rng() * 12;
    for (let k = 0; k < 4; k++) {
      const r = 2 + rng() * 1.8;
      puffs.push({ x: x + k * 2.4, y: y + rng(), z: -62, scale: [r, r * 0.55, r] });
    }
  }
  group.add(instances(new SphereGeometry(1, 12, 8), new MeshBasicMaterial({ color: '#ffffff', fog: false }), puffs));
}

function addTrees(group: Group, { backZ, sideX }: Stands, rng: () => number): void {
  const crowns: Instance[] = [];
  const trunks: Instance[] = [];
  for (let i = 0; i < 34; i++) {
    const side = i < 18 ? 0 : i % 2 ? 1 : -1;
    const x = side ? side * (sideX + 3 + rng() * 4) : -34 + i * 4 + rng() * 2;
    const z = side ? -26 + (i - 18) * 2.6 : backZ - 3 - rng() * 4;
    const h = 4.8 + rng() * 3;
    crowns.push({ x, y: h, z, scale: [1, 1.35, 1], color: LEAVES[i % LEAVES.length]! });
    trunks.push({ x, y: h / 2, z, scale: [0.35, h, 0.35] });
  }
  group.add(instances(new SphereGeometry(1.9, 10, 8), matte('#ffffff'), crowns), instances(new BoxGeometry(1, 1, 1), matte('#7a5337'), trunks));
}

/** The umpire in a high chair beside the net. */
function addUmpire(group: Group): void {
  const x = -COURT.doublesHalfWidth - 1.6;
  const white = matte('#ffffff');
  for (const a of [-0.35, 0.35]) for (const b of [-0.35, 0.35]) group.add(boxMesh(0.07, 1.8, 0.07, white, x + a, 0.9, b, true));
  group.add(boxMesh(0.95, 0.1, 0.95, white, x, 1.8, 0, true), boxMesh(0.1, 0.8, 0.95, matte('#ff6a2b'), x - 0.45, 2.2, 0, true));
  const body = new Mesh(new CapsuleGeometry(0.2, 0.35, 4, 10), matte('#23405e'));
  body.position.set(x - 0.05, 2.2, 0);
  const head = new Mesh(new SphereGeometry(0.17, 12, 10), matte('#f0c19a'));
  head.position.set(x - 0.05, 2.72, 0);
  body.castShadow = head.castShadow = true;
  group.add(body, head);
}
