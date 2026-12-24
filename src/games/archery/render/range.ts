import { BoxGeometry, Group, HemisphereLight, Mesh, PlaneGeometry, TorusGeometry } from 'three';
import { addTrees, addView, COMPLEX_SKY } from '../../../core/render/complex.ts';
import { FONT, canvasTexture, drawIcon, floorPlane, instances, matte, repeat, speckle, surface } from '../../../core/render/kit.ts';
import { sunLight } from '../../../core/render/sun.ts';
import { createRng } from '../../../core/rng.ts';
import { BANK } from '../flight.ts';

export const RANGE_SKY = COMPLEX_SKY;
const GRASS = '#7cc062';
const WHITE = '#f4f6f8';
/** How far the bank goes back, and how wide everything is, m. */
const DEEP = 15;
const WIDE = 110;
/** White lines across the grass, at each target's distance, m. */
const LINES = [15, 25, 30, 40] as const;

/** An outdoor range in the sports complex: grass with a bank behind the targets. The archer stands at the origin. */
export function buildRange(): Group {
  const group = new Group();
  const rng = createRng(8);
  group.add(new HemisphereLight('#f2f8ff', '#b9d3a6', 2), sunLight('#fff4e0', 2.7, [9, 16, 7], { x: 6, z: 6 }));

  const lawn = canvasTexture(256, 256, (g) => {
    g.fillStyle = GRASS;
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = 'rgba(255,255,220,0.13)'; // mown up and down
    g.fillRect(0, 0, 128, 256);
    speckle(g, 256, 256, 2600, 0.05, rng);
  });
  group.add(floorPlane(WIDE, 100, surface(repeat(lawn, WIDE / 5, 20), GRASS, 1), 0, 0, 50 - BANK.from));

  const bank = new Mesh(new PlaneGeometry(WIDE, Math.hypot(DEEP, DEEP * BANK.rise)), matte('#6bb158', 1));
  bank.rotation.x = Math.atan(BANK.rise) - Math.PI / 2;
  bank.position.set(0, (DEEP * BANK.rise) / 2, -BANK.from - DEEP / 2);
  group.add(bank);

  addView(group, -46, rng);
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
  return group;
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
