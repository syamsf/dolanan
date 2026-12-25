import {
  BoxGeometry, CatmullRomCurve3, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PlaneGeometry, SphereGeometry, TubeGeometry, Vector3, type CanvasTexture,
} from 'three';
import { FONT, boxMesh, canvasTexture, drawIcon, floorPlane, instances, matte, repeat, surface, type Instance } from '../../../core/render/kit.ts';
import { createRng } from '../../../core/rng.ts';
import { LANE, SPOTS } from '../lane.ts';
import { lit, SIGN_LEFT } from './lights.ts';
import { NEAR_LANES } from './neighbours.ts';
import { pinMesh } from './pins.ts';

export const HALL_SKY = { background: '#e9dcc6', fogNear: 34, fogFar: 80 } as const;
/** Between two lanes: the strip that covers the gutters' edges, m. */
const CAP = 0.32;
/** From the middle of one lane to that of the next, m. */
export const PITCH = 2 * (LANE.half + LANE.gutter) + CAP;
const LANES = [-3, -2, -1, 0, 1, 2, 3] as const;
const WIDE = PITCH * LANES.length;
/** From the middle to the side walls, m. */
const SIDE = WIDE / 2 + 1.1;
const LONG = -LANE.end;
/** The strips between the lanes and outside them. */
const EDGES = [...LANES.map((l) => l - 0.5), 3.5] as const;
const WHITE = '#f4f6f8';
const BLUE = '#1c6ad6';
const SPARES = ['#1fa8a0', '#ffb31f', '#8a4fd8', '#e2462f'] as const;

const glow = (color: string): MeshBasicMaterial => new MeshBasicMaterial({ color, toneMapped: false });
const cube = (): BoxGeometry => new BoxGeometry(1, 1, 1);

/** The colour of the strips of light between the lanes. */
export const STRIPS = '#7fe0ff';

/** The hall, `strips`, the paint of the lights between the lanes, and `mirror`: whatever is put in it is seen upside down below the lanes, as if they were polished. */
export function buildHall(): { group: Group; mirror: Group; strips: MeshBasicMaterial } {
  const group = new Group();
  const mirror = new Group();
  mirror.scale.y = -1;
  const room = new Group();
  addMachines(room);
  addWalls(room);
  group.add(mirror, room);
  mirror.add(room.clone());
  addFloor(group);
  const strips = addLanes(group);
  addBallReturn(group);

  // Nobody plays on these.
  const spots = LANES.filter((l) => l !== 0 && !NEAR_LANES.some((n) => n === l)).flatMap((l) => SPOTS.map(({ x, z }) => ({ x: l * PITCH + x, y: 0, z })));
  group.add(pinMesh(spots, true));
  mirror.add(pinMesh(spots, true));
  return { group, mirror, strips };
}

/** Boards side by side, each a little different. */
function boards(base: string, dark: string, n: number, long: number): CanvasTexture | null {
  const rng = createRng(7);
  return canvasTexture(512, 1024, (g) => {
    const w = 512 / n;
    const shade = (alpha: number, x: number, y: number, wide: number, high: number): void => {
      g.globalAlpha = alpha;
      g.fillStyle = dark;
      g.fillRect(x, y, wide, high);
      g.globalAlpha = 1;
    };
    for (let i = 0; i < n; i++) {
      for (let y = -rng() * 500, h = 0; y < 1024; y += h) {
        h = long * (0.6 + rng() * 0.8);
        g.fillStyle = base;
        g.fillRect(i * w, y, w, h);
        shade(rng() * 0.28, i * w, y, w, h);
        for (let k = 0; k < 5; k++) shade(0.09, i * w + rng() * w, y, 1, h);
        shade(0.3, i * w, y, 0.8, h);
        shade(0.3, i * w, y, w, 1);
      }
    }
  });
}

/** Where the players run up, with its rows of dots, and the carpet behind. */
function addFloor(group: Group): void {
  group.add(floorPlane(WIDE + 14, 7.5, surface(repeat(boards('#eccb97', '#a8703a', 40, 420), 2, 1), '#e8c793', 0.32), -0.002, 0, 3.75));
  group.add(floorPlane(40, 14, matte('#2f6fb8', 0.9), -0.003, 0, 14.4));
  const dots = LANES.flatMap((l) => [1.2, 3.3].flatMap((z) => [-3, -2, -1, 0, 1, 2, 3].map((i): Instance => ({ x: l * PITCH + i * 0.133, y: 0, z }))));
  group.add(instances(new CylinderGeometry(0.022, 0.022, 0.002, 14), matte('#8a4c22'), dots));
  group.add(boxMesh(WIDE, 0.004, 0.03, matte('#20304e'), 0, 0, 0)); // the foul line
}

/** How much of the hall below the lanes is seen through them: a little from above, and much from low down, as in anything polished. */
const GLOSS = { least: 0.07, most: 0.5, power: 3 } as const;

function polished(m: MeshStandardMaterial): MeshStandardMaterial {
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float flat_ = pow(1.0 - saturate(abs(dot(normalize(vViewPosition), normal))), ${GLOSS.power.toFixed(1)});
      diffuseColor.a = 1.0 - mix(${GLOSS.least.toFixed(3)}, ${GLOSS.most.toFixed(3)}, flat_);
      #include <opaque_fragment>`);
  };
  return m;
}

function addLanes(group: Group): MeshBasicMaterial {
  const map = repeat(boards('#f4d9a8', '#c08a4c', 39, 700), 1, 3);
  const wood = polished(new MeshStandardMaterial({ ...(map ? { map } : { color: '#eccf9c' }), roughness: 0.2, transparent: true }));
  for (const l of LANES) {
    const lane = floorPlane(2 * LANE.half, LONG, wood, 0, l * PITCH, -LONG / 2);
    lane.renderOrder = 1;
    group.add(lane);
  }

  // The end of the boards: without it the pins in the pit would be seen through them.
  group.add(instances(cube(), new MeshBasicMaterial({ color: '#15203a' }), LANES.map((l) => ({ x: l * PITCH, y: -0.52, z: LANE.end, scale: [2 * LANE.half, 1, 0.02] }))));

  const gutter = new CylinderGeometry(LANE.gutter / 2, LANE.gutter / 2, LONG, 16, 1, true, Math.PI / 2, Math.PI).rotateX(-Math.PI / 2);
  group.add(instances(gutter, new MeshStandardMaterial({ color: '#56657d', roughness: 0.45, side: DoubleSide }),
    LANES.flatMap((l) => [-1, 1].map((s): Instance => ({ x: l * PITCH + s * (LANE.half + LANE.gutter / 2), y: 0, z: -LONG / 2 })))));

  const caps = EDGES.map((e): Instance => ({ x: e * PITCH, y: -0.04, z: -LONG / 2, scale: [CAP, 0.14, LONG] }));
  const cap = instances(cube(), matte(WHITE, 0.4), caps);
  cap.receiveShadow = true;
  const strips = glow(STRIPS);
  group.add(cap, instances(cube(), strips, caps.map((c) => ({ ...c, y: 0.034, scale: [0.03, 0.012, LONG] }))));

  const arrow = canvasTexture(64, 128, (g) => {
    g.fillStyle = '#d3401c';
    g.beginPath();
    g.moveTo(32, 0);
    g.lineTo(60, 128);
    g.lineTo(32, 100);
    g.lineTo(4, 128);
    g.fill();
  });
  const arrows = instances(
    new PlaneGeometry(0.05, 0.17).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ ...(arrow ? { map: arrow } : { color: '#d3401c' }), transparent: true, depthWrite: false }),
    LANES.flatMap((l) => [-3, -2, -1, 0, 1, 2, 3].map((i): Instance => ({ x: l * PITCH + i * 0.133, y: 0.003, z: -4.75 + Math.abs(i) * 0.3 }))),
  );
  arrows.renderOrder = 2;
  group.add(arrows);
  return strips;
}

/** Over and around the pins: the wall with our name, the side walls and the dark pit. */
function addMachines(group: Group): void {
  const wall = canvasTexture(2048, 360, (g) => {
    const fade = g.createLinearGradient(0, 0, 0, 360);
    fade.addColorStop(0, BLUE);
    fade.addColorStop(1, '#3f9bf0');
    g.fillStyle = fade;
    g.fillRect(0, 0, 2048, 360);
    g.fillStyle = 'rgba(255,255,255,0.13)';
    for (let i = 0; i < 9; i++) {
      g.beginPath();
      g.arc(120 + i * 230, i % 2 ? 250 : 120, 90, 0, 2 * Math.PI);
      g.fill();
    }
    g.fillStyle = '#fff';
    g.font = `900 150px ${FONT}`;
    g.textBaseline = 'middle';
    const words = 'DOLANAN BOWLING';
    const w = g.measureText(words).width;
    g.fillText(words, 1024 - w / 2 + 90, 188);
    drawIcon(g, 1024 - w / 2 - 110, 98, 164);
  });
  const front = -LANE.head + 0.55;
  const sign = new Mesh(new PlaneGeometry(WIDE, 2.05), wall ? new MeshBasicMaterial({ map: wall, toneMapped: false }) : glow(BLUE));
  sign.position.set(0, 1.98, front);
  lit(sign, SIGN_LEFT);
  group.add(sign, boxMesh(WIDE, 0.07, 0.1, matte('#ffd21f', 0.4), 0, 0.97, front));
  group.add(instances(cube(), matte('#e6ebf0', 0.6), EDGES.map((e) => ({ x: e * PITCH, y: 0.46, z: LANE.end + 0.25, scale: [CAP, 1.05, 2.5] }))));
  group.add(boxMesh(WIDE, 2.2, 0.1, matte('#15203a', 1), 0, 0.5, LANE.end - 1));
  group.add(instances(cube(), glow('#ffffff'), LANES.map((l) => ({ x: l * PITCH, y: 0.99, z: front - 0.2, scale: [1.3, 0.03, 0.1] }))));
}

/** White arches, long lamps, and windows along the sides. */
function addWalls(group: Group): void {
  const curve = [[-1, 0], [-0.98, 0.55], [-0.7, 0.9], [0, 1], [0.7, 0.9], [0.98, 0.55], [1, 0]] as const;
  const arch = new CatmullRomCurve3(curve.map(([x, y]) => new Vector3(x * SIDE, y * 5.4, 0)));
  group.add(instances(new TubeGeometry(arch, 40, 0.13, 8), matte(WHITE, 0.5), [2.4, -2.2, -6.8, -11.4, -16].map((z) => ({ x: 0, y: 0, z }))));
  const tubes = instances(cube(), glow('#fff6e2'), [-2.4, 0, 2.4].flatMap((x) => [0, -4.6, -9.2, -13.8].map((z): Instance => ({ x, y: 4.75, z, scale: [0.16, 0.05, 3.2] }))));
  lit(tubes);

  const roof = new Mesh(new PlaneGeometry(SIDE * 2.4, 34).rotateX(Math.PI / 2), new MeshBasicMaterial({ color: '#f6e8d2' }));
  roof.position.set(0, 5.5, -9);
  const back = new Mesh(new PlaneGeometry(SIDE * 2.4, 4), new MeshBasicMaterial({ color: '#f3d9b4' }));
  back.position.set(0, 4.9, -LANE.head + 0.5);
  // Behind the players: seen when the camera turns round to them.
  const rear = new Mesh(new PlaneGeometry(SIDE * 2.4, 8).rotateY(Math.PI), new MeshBasicMaterial({ color: '#e9b98a' }));
  rear.position.set(0, 3, 13);
  for (const wall of [roof, back, rear]) lit(wall);
  group.add(tubes, roof, back, rear);

  const view = repeat(canvasTexture(256, 256, (g) => {
    g.fillStyle = '#f7ead6';
    g.fillRect(0, 0, 256, 256);
    const s = g.createLinearGradient(0, 20, 0, 200);
    for (const [at, color] of [[0, '#6db4e6'], [0.7, '#d7f0f6'], [0.72, '#57b872'], [1, '#3fa069']] as const) s.addColorStop(at, color);
    g.fillStyle = s;
    g.beginPath();
    g.roundRect(24, 20, 208, 180, 18);
    g.fill();
  }), 9, 1);
  const sunny = new MeshBasicMaterial(view ? { map: view } : { color: '#dcebf4' });
  for (const s of [-1, 1]) {
    const side = boxMesh(0.2, 4.2, 34, sunny, s * (SIDE + 0.15), 2.1, -4);
    lit(side);
    group.add(side);
  }
}

function addBallReturn(group: Group): void {
  const rack = new Group();
  rack.position.set(PITCH / 2 + 0.02, 0, 2.5);
  rack.add(boxMesh(0.42, 0.5, 1.5, matte(WHITE, 0.4), 0, 0.25, 0, true), boxMesh(0.46, 0.06, 1.56, matte(BLUE, 0.4), 0, 0.53, 0));
  const balls = instances(new SphereGeometry(LANE.ball, 24, 18), new MeshStandardMaterial({ roughness: 0.12 }),
    SPARES.map((color, i) => ({ x: i % 2 ? 0.1 : -0.1, y: 0.66, z: -0.5 + i * 0.25, color })));
  balls.castShadow = true;
  rack.add(balls);
  group.add(rack);
}
