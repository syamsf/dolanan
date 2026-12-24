import { Bone, Matrix4, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, Skeleton, SkinnedMesh, TorusGeometry, type Group, type MeshStandardMaterial, type Vector3 } from 'three';
import { FONT, canvasTexture, matte } from '../kit.ts';
import { DIM } from './pose.ts';
import { BONES, SkinBuilder, joint, only, type BoneName, type Ring } from './skin.ts';

export interface Look { skin: string; hair: string; bun: boolean; number: number; team: string }
export interface Body { bones: Record<BoneName, Bone>; mouth: Mesh }

const WHITE = '#f8f6f1';
const SHORTS = '#232838';
/** The trunk's depth for its width. */
const FLAT = 0.76;
/** The middle of the head. */
const HEAD = 1.705;
export const MOUTH_Y = { smile: -0.088, frown: -0.113 } as const;
const NUMBER = { size: 0.24, y: 1.25 } as const;

const turnX = (a: number): Matrix4 => new Matrix4().makeRotationX(a);
const turnY = (a: number): Matrix4 => new Matrix4().makeRotationY(a);
const turnZ = (a: number): Matrix4 => new Matrix4().makeRotationZ(a);

/**
 * Models a player into `root`, which must still be at the origin. The bones are not in a chain: each is placed straight
 * in the figure's own space (see pose.ts). `head`, in the head bone, is the middle of the head.
 */
export function buildBody(root: Group, look: Look): Body {
  const skin = new SkinBuilder();
  trunk(skin, look);
  for (const side of [1, -1] as const) {
    leg(skin, look, side);
    arm(skin, look, side);
  }
  face(skin, look);
  hair(skin, look);

  const bones = Object.fromEntries(BONES.map((name) => {
    const b = new Bone();
    root.add(b);
    return [name, b];
  })) as Record<BoneName, Bone>;
  standStraight(bones);
  root.updateMatrixWorld(true);
  const mesh = new SkinnedMesh(skin.geometry(), softEdged(matte('#ffffff', 0.62)));
  mesh.castShadow = true;
  mesh.frustumCulled = false; // its shape changes every frame
  root.add(mesh);
  mesh.bind(new Skeleton(BONES.map((n) => bones[n])), new Matrix4());

  const head = new Object3D();
  head.name = 'head';
  head.position.y = HEAD - DIM.neck;
  bones.head.add(head);
  const band = new Mesh(new TorusGeometry(0.2235, 0.0165, 10, 44), matte(look.bun ? WHITE : look.team, 0.6));
  band.scale.set(1.02, 1.02, 1.7);
  band.rotation.x = Math.PI / 2 - 0.16;
  band.position.set(0, 0.108, 0.004);
  const mouth = new Mesh(new TorusGeometry(0.044, 0.0095, 8, 18, Math.PI), matte('#7a2f2f', 0.6));
  mouth.name = 'mouth';
  mouth.position.set(0, MOUTH_Y.smile, -0.196);
  mouth.rotation.set(0.3, 0, Math.PI);
  head.add(band, mouth);
  addNumber(bones.chest, look.number);
  return { bones, mouth };
}

/** How the skin is modelled: upright, arms down. */
function standStraight(b: Record<BoneName, Bone>): void {
  const [shoulder, hip] = [DIM.chest + DIM.shoulder.y, DIM.pelvis + DIM.hip.y];
  b.pelvis.position.set(0, DIM.pelvis, 0);
  b.chest.position.set(0, DIM.chest, 0);
  b.head.position.set(0, DIM.neck, 0);
  b.eyes.position.set(0, DIM.eyes, -0.2);
  for (const [S, s] of [['R', 1], ['L', -1]] as const) {
    b[`upper${S}`].position.set(s * DIM.shoulder.x, shoulder, 0);
    b[`fore${S}`].position.set(s * DIM.shoulder.x, shoulder - DIM.upperArm, 0);
    b[`hand${S}`].position.set(s * DIM.shoulder.x, shoulder - DIM.upperArm - DIM.foreArm, 0);
    b[`thigh${S}`].position.set(s * DIM.hip.x, hip, 0);
    b[`shin${S}`].position.set(s * DIM.hip.x, hip - DIM.thigh, 0);
    b[`foot${S}`].position.set(s * DIM.hip.x, DIM.ankle, 0);
  }
}

function trunk(b: SkinBuilder, { team }: Look): void {
  const shirt: Ring[] = [[0.05, 1.49], [0.082, 1.468], [0.15, 1.44], [0.205, 1.385], [0.226, 1.29], [0.218, 1.16], [0.2, 1.02], [0.205, 0.92], [0.214, 0.87], [0.19, 0.856], [0.05, 0.86]];
  b.tube(0, 0, shirt.map(([r, y]): Ring => [r, y, r * (y > 1.4 ? 0.86 : FLAT)]), [[1.462, WHITE], [0.905, team], [0, WHITE]], joint('chest', 'pelvis', 1.02, 0.12), 28);
  b.tube(0, 0, [[0.05, 0.96, 0.04], [0.17, 0.94, 0.135], [0.2, 0.86, 0.16], [0.185, 0.78, 0.15], [0.1, 0.73, 0.09], [0, 0.72, 0]], [[0, SHORTS]], only('pelvis'), 24);
}

function leg(b: SkinBuilder, { skin, team }: Look, side: 1 | -1): void {
  const S = side > 0 ? 'R' : 'L';
  const x = side * DIM.hip.x;
  const knee = DIM.pelvis + DIM.hip.y - DIM.thigh;
  b.tube(x, 0, [[0, 0.935], [0.07, 0.92], [0.106, 0.86], [0.114, 0.76], [0.122, 0.655], [0.114, 0.64], [0.075, 0.65]], [[0.672, SHORTS], [0, team]], only(`thigh${S}`));
  b.tube(
    x, 0,
    [[0.05, 0.72], [0.077, 0.68], [0.076, 0.6], [0.064, 0.5], [0.062, knee], [0.064, 0.39], [0.069, 0.33, 0.071, 0.008], [0.058, 0.24, 0.06, 0.006], [0.047, 0.16], [0.049, 0.1], [0.04, 0.06]],
    [[0.21, skin], [0, WHITE]], joint(`thigh${S}`, `shin${S}`, knee, 0.075), 18,
  );
  b.tube( // the shoe, on a sole in the team's colour
    x, 0,
    [[0.042, 0.145, 0.045, 0.02], [0.05, 0.115, 0.06, 0.012], [0.055, 0.082, 0.092, -0.018], [0.059, 0.052, 0.128, -0.045], [0.06, 0.028, 0.142, -0.052], [0.058, 0.01, 0.138, -0.052], [0.04, 0, 0.11, -0.05], [0, 0, 0, -0.05]],
    [[0.034, WHITE], [-1, team]], only(`foot${S}`), 22, 4,
  );
}

function arm(b: SkinBuilder, { skin, team }: Look, side: 1 | -1): void {
  const S = side > 0 ? 'R' : 'L';
  const x = side * DIM.shoulder.x;
  const top = DIM.chest + DIM.shoulder.y;
  const elbow = top - DIM.upperArm;
  const hand = elbow - DIM.foreArm;
  b.tube(x, 0, [[0, top + 0.09], [0.055, top + 0.08], [0.088, top + 0.035], [0.092, top - 0.03], [0.096, top - 0.12], [0.088, top - 0.132], [0.05, top - 0.12]], [[top - 0.102, team], [0, WHITE]], only(`upper${S}`));
  b.tube(x, 0, [[0.03, top - 0.06], [0.056, top - 0.1], [0.054, top - 0.18], [0.049, elbow], [0.053, elbow - 0.06], [0.047, elbow - 0.15], [0.04, elbow - 0.22], [0.036, hand]], [[0, skin]], joint(`upper${S}`, `fore${S}`, elbow, 0.06), 16);
  b.tube(x, 0, [[0.036, elbow - 0.168], [0.052, elbow - 0.176], [0.053, elbow - 0.196], [0.049, elbow - 0.216], [0.034, elbow - 0.222]], [[0, WHITE]], only(`fore${S}`), 16, 3); // wristband
  if (side > 0) {
    // a fist round the grip, which runs along the hand's y
    b.ball([x, hand, 0], [0.056, 0.055, 0.052], skin, 'handR');
    for (let i = 0; i < 4; i++) b.ball([x - 0.026, hand + 0.036 - i * 0.024, -0.026], [0.032, 0.0145, 0.026], skin, 'handR', { seg: 10 });
    b.ball([x + 0.012, hand + 0.03, -0.042], [0.018, 0.036, 0.018], skin, 'handR', { turn: turnZ(0.7), seg: 10 });
  } else {
    // open, fingers down
    b.ball([x, hand - 0.03, 0], [0.034, 0.066, 0.05], skin, 'handL');
    b.ball([x, hand - 0.092, -0.004], [0.026, 0.044, 0.042], skin, 'handL', { turn: turnZ(0.25) });
    b.ball([x + 0.012, hand - 0.026, -0.052], [0.018, 0.04, 0.018], skin, 'handL', { turn: turnX(0.6), seg: 10 });
  }
}

function face(b: SkinBuilder, { skin, hair: brow }: Look): void {
  b.tube(0, 0, [[0.06, 1.58], [0.062, 1.52], [0.07, 1.46], [0.05, 1.42]], [[0, skin]], only('head'), 16, 3); // neck
  b.ball([0, HEAD, 0], [0.222, 0.232, 0.218], skin, 'head', {
    seg: 30,
    shape: (v) => { // full cheeks, a soft chin
      const jaw = Math.max(0, -v.y);
      v.x *= 1 + 0.05 * jaw - 0.16 * jaw * jaw;
      v.z *= 1 - 0.07 * jaw;
    },
  });
  b.ball([0, HEAD - 0.035, -0.216], [0.021, 0.017, 0.02], skin, 'head', { seg: 12 }); // nose
  for (const s of [-1, 1]) {
    b.ball([s * 0.216, HEAD - 0.015, 0.012], [0.028, 0.05, 0.038], skin, 'head', { seg: 12 }); // ear
    b.ball([s * 0.076, HEAD + 0.012, -0.199], [0.0245, 0.037, 0.014], '#1d2230', 'eyes', { turn: turnY(s * -0.34), seg: 14 });
    b.ball([s * 0.076 - 0.007, HEAD + 0.026, -0.2125], [0.0075, 0.009, 0.004], '#ffffff', 'eyes', { seg: 8 });
    b.ball([s * 0.08, HEAD + 0.074, -0.199], [0.034, 0.0085, 0.01], brow, 'head', { turn: turnZ(s * -0.14).premultiply(turnY(s * -0.36)), seg: 10 });
    b.ball([s * 0.128, HEAD - 0.058, -0.158], [0.032, 0.021, 0.018], '#f3937c', 'head', { turn: turnY(s * -0.7), seg: 12 }); // cheek
  }
}

/** A cap of hair down to a hairline: over the brow in front, to the neck behind, with a soft wave in it. */
function hair(b: SkinBuilder, look: Look): void {
  b.ball([0, HEAD, 0], [0.243, 0.252, 0.241], look.hair, 'head', {
    seg: 40,
    shape: (v: Vector3) => {
      const out = Math.max(1e-4, Math.hypot(v.x, v.z));
      const front = Math.max(0, -v.z / out);
      const round = Math.atan2(v.x, -v.z);
      const down = Math.acos(Math.min(1, Math.max(-1, v.y)));
      const line = 1.95 - 1.02 * front ** 0.7 + 0.05 * Math.sin(round * 7) + 0.1 * Math.sin(round + 0.6) * front;
      const to = (down / Math.PI) * line * 1.1;
      const rim = Math.min(1, Math.max(0, (to - line * 0.9) / (line * 0.2)));
      const wave = 1 + (0.035 * Math.sin(round * 5 + down * 3) + 0.04 * front) * Math.sin(to);
      const r = wave * (1 - 0.13 * rim * rim); // the edge turns in to the skin
      v.set((v.x / out) * Math.sin(to) * r, Math.cos(to) * r, (v.z / out) * Math.sin(to) * r);
    },
  });
  if (!look.bun) return;
  b.ball([0, HEAD + 0.11, 0.255], [0.088, 0.088, 0.085], look.hair, 'head');
  b.ball([0, HEAD + 0.09, 0.2], [0.05, 0.05, 0.05], look.team, 'head', { seg: 12 });
}

/** The skin's own colours, with a light edge that sets the figure off from the court. */
function softEdged(m: MeshStandardMaterial): MeshStandardMaterial {
  m.vertexColors = true;
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float edge = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 3.0);
      outgoingLight += (diffuseColor.rgb * 0.3 + 0.055) * edge;
      #include <opaque_fragment>`);
  };
  return m;
}

/** The number, bent round the back. */
function addNumber(chest: Bone, n: number): void {
  const map = canvasTexture(128, 128, (g) => {
    g.fillStyle = '#ffffff';
    g.font = `900 104px ${FONT}`;
    g.textAlign = 'center';
    g.fillText(String(n), 64, 100);
  });
  if (!map) return;
  const geo = new PlaneGeometry(NUMBER.size, NUMBER.size, 12, 6);
  const p = geo.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) + NUMBER.y;
    const r = 0.232 - (y > 1.32 ? (y - 1.32) * 0.2 : (1.32 - y) * 0.05);
    const a = p.getX(i) / r;
    p.setXYZ(i, Math.sin(a) * r, y - DIM.chest, Math.cos(a) * r * FLAT + 0.003);
  }
  chest.add(new Mesh(geo, new MeshBasicMaterial({ map, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 })));
}
