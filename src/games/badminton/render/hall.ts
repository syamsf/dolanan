import { Color, ConeGeometry, Group, HemisphereLight, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { boxMesh, canvasTexture, floorPlane, instances, matte, repeat, surface, type Instance } from '../../../core/render/kit.ts';
import { Stands } from '../../../core/render/stands.ts';
import { sunLight } from '../../../core/render/sun.ts';
import { createRng } from '../../../core/rng.ts';
import { BCOURT } from '../court.ts';

const WOOD = '#d99f62';
const WALL = '#f1dfc2';
const WALL_H = 11;
const WINDOW = 3.6;
const FLAGS = ['#ff6a2b', '#2f86ff', '#ffd23f', '#e4487a', '#39b88a'] as const;

/** A sunny sports hall: wooden floor, stands, tall windows and bunting. */
export function buildHall(): { group: Group; stands: Stands } {
  const group = new Group();
  const rng = createRng(11);
  group.add(new HemisphereLight('#e4f1ff', '#e8c79a', 2.3), sunLight('#fff0d2', 3, [9, 15, 7], { x: 9.5, z: 11 }));

  const boards = repeat(canvasTexture(1024, 1024, (g) => {
    for (let x = 0; x < 16; x++) {
      for (let y = -1; y < 5; y++) {
        g.fillStyle = `#${new Color(WOOD).offsetHSL(0, 0, (rng() - 0.5) * 0.075).getHexString()}`;
        g.fillRect(x * 64, y * 256 + (x % 3) * 90, 63, 255);
      }
    }
  }), 4, 4);
  group.add(floorPlane(90, 90, surface(boards, WOOD, 0.55), 0));

  const stands = new Stands({
    boardZ: BCOURT.halfLength + 3.6,
    boardX: BCOURT.doublesHalfWidth + 3.7,
    rows: 5,
    stand: '#e3d2b2',
    seat: '#3b76b8',
    board: '#c8452f',
    words: 'PHONE BADMINTON   •   SMASH IT   •   ',
  });
  group.add(stands.group);

  const { backZ, sideX } = stands;
  const wall = matte(WALL);
  group.add(boxMesh(2 * sideX + 6, WALL_H, 0.4, wall, 0, WALL_H / 2, backZ - 1.6));
  for (const s of [-1, 1]) group.add(boxMesh(0.4, WALL_H, 60, wall, s * (sideX + 2.4), WALL_H / 2, 0));

  const view = canvasTexture(256, 256, drawWindow);
  const glass = new MeshBasicMaterial(view ? { map: view } : { color: '#9fd0ee' });
  const pane = new PlaneGeometry(WINDOW, WINDOW);
  const window = (x: number, z: number, turn: number): void => {
    const o = new Mesh(pane, glass);
    o.position.set(x, 7, z);
    o.rotation.y = turn;
    group.add(o);
  };
  for (let i = -3; i <= 3; i++) window(i * 4.3, backZ - 1.38, 0);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) window(s * (sideX + 2.18), -11 + i * 4.6, (-s * Math.PI) / 2);

  const flags: Instance[] = Array.from({ length: 44 }, (_, i) => {
    const k = i / 43;
    const sag = Math.sin(((k * 4) % 1) * Math.PI) * 0.65;
    return { x: (k - 0.5) * 2 * sideX, y: 5.15 - sag, z: backZ - 0.6, scale: [1, 1, 0.12], spinX: Math.PI, color: FLAGS[i % FLAGS.length]! };
  });
  group.add(instances(new ConeGeometry(0.24, 0.5, 3), matte('#ffffff'), flags));
  return { group, stands };
}

/** Sky, clouds and a hill behind a white window frame. */
function drawWindow(g: CanvasRenderingContext2D): void {
  const sky = g.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, '#6fb6e6');
  sky.addColorStop(1, '#bfe2f4');
  g.fillStyle = sky;
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(255,255,255,0.6)';
  for (const [x, y, r] of [[60, 120, 26], [92, 112, 34], [128, 122, 24], [190, 70, 18], [212, 66, 24]] as const) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#6ab377';
  g.beginPath();
  g.ellipse(120, 262, 190, 46, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#fffdf6';
  g.lineWidth = 12;
  g.strokeRect(0, 0, 256, 256);
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(128, 0);
  g.lineTo(128, 256);
  g.stroke();
}
