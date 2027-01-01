import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { ARM, BODY, BONES, CROWN, SIDES, SKULL, armRest, palmRest, shouldersOf, signOf, type BoneName, type Side } from './bones.ts';
import type { Kit, Who } from './cast.ts';
import { carve, clamp, cone, egg, hoops, hump, melt, mix, rope, skinOf, smooth, upright, within, type Bead, type Clay, type Hoop, type Skin, type V3 } from './clay.ts';
import type { Shape } from './file.ts';
import { hairClay } from './hair.ts';

/** What a point is of; the paint (paint.ts) goes by it. */
export const PART = { skin: 0, face: 1, shirt: 2, shorts: 3, sock: 4, shoe: 5, hair: 6, trim: 7, helmet: 8, vest: 9, strap: 10, band: 11, skirt: 12, glove: 13, belt: 14 } as const;

/** Which bones a place goes with, and how much with each. */
type Pull = [BoneName, number][];
/** One closed shape of a person. `cell`: how fine it is modelled, m. `off`: how far from it its lighter form may be, m. */
interface Piece { part: number; clay: Clay; lo: V3; hi: V3; cell: number; off: number; pull: (x: number, y: number, z: number) => Pull }

/** From bone to bone along a line, softly. */
function chain(x: number, knots: readonly (readonly [at: number, bone: BoneName])[]): Pull {
  if (x <= knots[0]![0]) return [[knots[0]![1], 1]];
  for (let i = 1; i < knots.length; i++) {
    const [[a, from], [b, to]] = [knots[i - 1]!, knots[i]!];
    if (x >= b) continue;
    const k = smooth(a, b, x);
    return from === to ? [[to, 1]] : [[from, 1 - k], [to, k]];
  }
  return [[knots.at(-1)![1], 1]];
}
const both = (a: Pull, b: Pull, k: number): Pull => [...a.map(([n, w]): Pull[0] => [n, w * (1 - k)]), ...b.map(([n, w]): Pull[0] => [n, w * k])];

const trunkPull = (y: number): Pull => chain(y, [[0.88, 'hem'], [0.95, 'pelvis'], [1.03, 'spine'], [1.15, 'chest'], [1.42, 'chest'], [1.46, 'neck'], [1.53, 'head']]);
const legPull = (y: number, S: Side): Pull => chain(-y, [
  [-0.93, 'pelvis'], [-0.865, `hip${S}`], [-0.79, `thigh${S}`], [-0.535, `thigh${S}`], [-0.475, `knee${S}`], [-0.415, `shin${S}`], [-0.125, `shin${S}`], [-0.085, `foot${S}`],
]);
const onHead = (): Pull => [['head', 1]];
const onNeck = (): Pull => [['chest', 0.75], ['neck', 0.25]];

/** The arm's own directions: along it, to the thumb, out of the palm. */
function armSpace(s: number, shoulders: number): (x: number, y: number, z: number) => V3 {
  const [a, p] = [armRest(s), palmRest(s)];
  return (x, y, z) => {
    const [u, v] = [x - s * shoulders, y - BODY.shoulder];
    return [u * a[0] + v * a[1], -z, u * p[0] + v * p[1]];
  };
}
function armPull(S: Side, shoulders: number): Piece['pull'] {
  const to = armSpace(signOf(S), shoulders);
  return (x, y, z) => {
    const [u, v] = to(x, y, z);
    const q = u - ARM;
    if (q > 0.012 && q < 0.11 && v > 0.03 + Math.max(0, q - 0.07) * 0.6) return both([[`hand${S}`, 1]], [[`thumb${S}`, 1]], smooth(0.03, 0.045, v));
    return chain(u, [
      [-0.05, 'chest'], [0.01, `shoulder${S}`], [0.07, `upper${S}`], [BODY.upper - 0.05, `upper${S}`], [BODY.upper, `elbow${S}`], [BODY.upper + 0.05, `fore${S}`],
      [BODY.upper + 0.12, `tw1${S}`], [BODY.upper + 0.2, `tw2${S}`], [ARM - 0.022, `tw2${S}`], [ARM + 0.022, `hand${S}`],
      [ARM + 0.078, `hand${S}`], [ARM + 0.094, `f1${S}`], [ARM + 0.113, `f1${S}`], [ARM + 0.127, `f2${S}`],
    ]);
  };
}

function headClay(): Clay {
  const y = BODY.skull;
  const pair = (f: (s: 1 | -1) => Clay): Clay[] => [f(-1), f(1)];
  const [skull, jaw] = [egg(SKULL, [0.168, 0.178, 0.178]), egg([0, y - 0.052, -0.03], [0.132, 0.13, 0.138])];
  const chin = egg([0, y - 0.14, -0.092], [0.06, 0.036, 0.05]);
  const [bridge, nose] = [cone([0, y, -0.163], [0, y - 0.04, -0.174], 0.008, 0.01), egg([0, y - 0.046, -0.178], [0.0155, 0.0145, 0.019])];
  const cheeks = pair((s) => egg([s * 0.072, y - 0.066, -0.104], [0.05, 0.045, 0.045]));
  const sockets = pair((s) => egg([s * 0.066, y - 0.002, -0.198], [0.05, 0.04, 0.03]));
  const ears = pair((s) => egg([s * 0.17, y - 0.022, 0.014], [0.014, 0.04, 0.029], s * 0.22));
  const dents = pair((s) => egg([s * 0.187, y - 0.018, 0.008], [0.012, 0.024, 0.016], s * 0.22));
  const neck = cone([0, 1.38, 0.014], [0, 1.57, 0.006], 0.06, 0.05);
  return (a, b, c) => {
    let d = melt(skull(a, b, c), jaw(a, b, c), 0.07);
    d = melt(d, chin(a, b, c), 0.09);
    for (const q of cheeks) d = melt(d, q(a, b, c), 0.08);
    for (const q of sockets) d = carve(d, q(a, b, c), 0.03);
    d = melt(melt(d, bridge(a, b, c), 0.02), nose(a, b, c), 0.014);
    for (const q of ears) d = melt(d, q(a, b, c), 0.012);
    for (const q of dents) d = carve(d, q(a, b, c), 0.008);
    return melt(d, neck(a, b, c), 0.03);
  };
}

/** `g`: how strong the arms are. */
function armClay(s: number, shoulders: number, g: number, bare = false): Clay {
  const to = armSpace(s, shoulders);
  const along = (at: number, rings: readonly Hoop[], square?: number): Clay => hoops([at, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], rings, square);
  const arm = along(0, bare ? [ // a boxer's: the shoulder, the upper arm and the forearm each stand out
    [-0.03, 0.04 * g, 0.042 * g], [0.01, 0.05 * g, 0.05 * g], [0.05, 0.056 * g, 0.055 * g], [0.09, 0.053 * g, 0.051 * g], [0.13, 0.055 * g, 0.05 * g], [0.17, 0.056 * g, 0.051 * g], [0.215, 0.048 * g, 0.046 * g], [0.265, 0.044 * g, 0.042 * g],
    [0.315, 0.053 * g, 0.048 * g], [0.35, 0.053 * g, 0.048 * g], [0.41, 0.045 * g, 0.041 * g], [0.46, 0.037 * g, 0.034 * g], [0.51, 0.034 * g, 0.03 * g], [0.545, 0.032, 0.026],
  ] : [
    [0.1, 0.03 * g, 0.03 * g], [0.125, 0.041 * g, 0.041 * g], [0.15, 0.044 * g, 0.043 * g], [0.21, 0.04 * g, 0.039 * g], [0.265, 0.0385 * g, 0.037 * g],
    [0.32, 0.0425 * g, 0.039 * g], [0.38, 0.039 * g, 0.036 * g], [0.45, 0.031 * g, 0.027 * g], [0.51, 0.029 * g, 0.022 * g], [0.545, 0.03, 0.02],
  ]);
  const palm = along(ARM, [[0, 0.028, 0.019, 0.002], [0.03, 0.036, 0.021, 0.002], [0.06, 0.042, 0.0195, 0.002], [0.088, 0.04, 0.015, 0.002]], 2.6);
  const heel = egg([ARM + 0.035, 0.024, 0.012], [0.032, 0.017, 0.014]);
  const fingers = ([[0.062, 0.0102], [0.07, 0.0105], [0.066, 0.0102], [0.052, 0.0092]] as const).map(([long, r], i) => {
    const v = 0.0295 - i * 0.0197;
    return rope([[ARM + 0.075, v * 0.95, 0.001, r], [ARM + 0.092 + long * 0.45, v, 0.0045, r], [ARM + 0.088 + long, v * 0.97, 0.012, r * 0.86]], 3);
  });
  const thumb = rope([[ARM + 0.018, 0.025, 0.006, 0.015], [ARM + 0.046, 0.05, 0.012, 0.0135], [ARM + 0.077, 0.06, 0.017, 0.0105]], 3);
  return (x, y, z) => {
    const [u, v, w] = to(x, y, z);
    if (bare) return within(arm(u, v, w), u - ARM + 0.03, 0.01); // the hand is in a glove
    let hand = 1;
    for (const f of fingers) hand = melt(hand, f(u, v, w), 0.0035);
    let d = melt(arm(u, v, w), palm(u, v, w), 0.03);
    d = melt(melt(d, heel(u, v, w), 0.014), hand, 0.012);
    return melt(d, thumb(u, v, w), 0.014);
  };
}

/** The trunk under a shirt; `more` m around it. */
function trunkClay(who: Who, kit: Kit, more: number): Clay {
  const [sh, wa, hips] = [who.shoulders, who.waist, who.hips];
  const loose = kit === 'bowler' ? 1.05 : 1;
  const g = who.girth ** 0.6;
  const rings: Hoop[] = [
    [-1.458, 0.058, 0.058, 0.012], [-1.44, 0.076, 0.067, 0.01], [-1.41, 0.115 * sh, 0.082, 0.006], [-1.365, 0.156 * sh, 0.1, 0.002], [-1.31, 0.178 * sh, 0.116, -0.004],
    [-1.23, 0.174 * sh, 0.121, -0.008], [-1.12, 0.158 * wa * loose, 0.112, -0.002], [-1.03, 0.153 * wa * loose, 0.108, 0.002],
    [-0.95, 0.173 * mix(wa, hips, 0.7) * loose, 0.126, 0.007], [-0.85, 0.188 * hips * loose, kit === 'bowler' ? 0.152 : 0.14, kit === 'bowler' ? 0.026 : 0.009], // room to bend over in long trousers
  ];
  return upright(0, rings.map(([y, w, d, b]): Hoop => [y, (w + more) * g, (d + more) * g, b]), 2.25);
}

function shirt(who: Who, kit: Kit): Piece {
  const [sx, G] = [shouldersOf(who), who.girth];
  // Under the vest the sleeves are narrower and leave the trunk alone, or a raised arm pulls the shirt out through it.
  const [hem, cuff, wide, soft, reach] = ({ bowler: [0.856, 0.185, 1.12, 0.05, 0.022], archer: [0.872, 0.17, 1, 0.05, 0.022], fighter: [0.872, 0.17, 0.92, 0.028, 0.002], court: [0.868, 0.158, 1.04, 0.05, 0.022], boxer: [0.905, 0.034, 1.02, 0.04, 0.016] } as const)[kit];
  const trunk = trunkClay(who, kit, 0);
  const sleeves = ([1, -1] as const).map((s) => {
    const a = armRest(s);
    const at = (u: number, y = 0): V3 => [s * sx + a[0] * u, BODY.shoulder + a[1] * u + y, 0];
    return {
      out: cone(at(-0.02, -0.008), at(cuff + 0.04), 0.053 * G * wide, 0.066 * G * wide),
      hole: cone(at(cuff - 0.012), at(cuff + 0.06), 0.047 * G * wide, 0.051 * G * wide),
      to: armSpace(s, sx), pull: armPull(s > 0 ? 'R' : 'L', sx),
    };
  });
  const sleeveAt = (x: number): (typeof sleeves)[number] => sleeves[x > 0 ? 0 : 1]!;
  const clay: Clay = (x, y, z) => {
    const [S, d, ax] = [sleeveAt(x), trunk(x, y, z), Math.abs(x)];
    const u = S.to(x, y, z)[0];
    const sleeve = carve(within(S.out(x, y, z), u - cuff, 0.006), S.hole(x, y, z), 0.006);
    // Folds: from the armpits to the middle, at the waist, and in the sleeves.
    const pit = Math.sin((ax * 0.9 + (1.3 - y) * 1.15) * 62 + z * 9) * 0.0018 * hump(Math.hypot(ax - 0.15, y - 1.24), 0, 0.085);
    const waist = Math.sin(y * 74 + x * 26 * Math.sign(z) + Math.sin(x * 30) * 1.2) * 0.0026 * hump(y, 1, 0.06) * smooth(0.03, 0.13, ax);
    const arm = Math.sin(u * 95 + z * 30) * 0.0025 * smooth(0.02, 0.06, u) * smooth(cuff, cuff - 0.06, u) * smooth(0.04, -0.03, y - 1.375 + ax * 0.3);
    return within(melt(d, sleeve, soft), hem - y, 0.008) + pit + waist + arm;
  };
  return {
    part: PART.shirt, clay, lo: [-0.4, 0.84, -0.17], hi: [0.4, 1.48, 0.23], cell: 0.0086, off: 0.00066,
    pull: (x, y, z) => both(trunkPull(Math.min(y, 1.44)), sleeveAt(x).pull(x, y, z), smooth(-reach, 0.03, trunk(x, y, z) - sleeveAt(x).out(x, y, z))),
  };
}

function collar(kit: Kit): Piece {
  if (kit !== 'bowler') {
    const ring = Array.from({ length: 13 }, (_, i): Bead => {
      const a = (i / 12) * 2 * Math.PI;
      return [Math.sin(a) * 0.066, 1.452 - 0.012 * Math.cos(a), 0.012 - Math.cos(a) * 0.065, 0.0085];
    });
    return { part: PART.trim, clay: rope(ring, 3), lo: [-0.1, 1.42, -0.09], hi: [0.1, 1.49, 0.1], cell: 0.0055, off: 0.00036, pull: onNeck };
  }
  const around = (rings: readonly Hoop[]): Clay => hoops([0, 1.462, 0.012], [0, -1, 0], [1, 0, 0], [0, 0, 1], rings);
  const [band, hole] = [around([[-0.022, 0.067, 0.067], [0.012, 0.086, 0.079]]), around([[-0.05, 0.047, 0.046], [0.03, 0.076, 0.069]])];
  const open = egg([0, 1.44, -0.12], [0.028, 0.07, 0.1]);
  const flaps = [-1, 1].map((s) => rope([[s * 0.074, 1.45, -0.025, 0.015], [s * 0.058, 1.412, -0.086, 0.0165], [s * 0.064, 1.368, -0.112, 0.013], [s * 0.071, 1.345, -0.118, 0.004]]));
  return {
    part: PART.trim, lo: [-0.12, 1.33, -0.15], hi: [0.12, 1.5, 0.11], cell: 0.006, off: 0.00036, pull: onNeck,
    clay: (x, y, z) => {
      let d = Math.max(carve(band(x, y, z), hole(x, y, z), 0.006), -open(x, y, z));
      for (const f of flaps) d = melt(d, f(x, y, z), 0.014);
      return d;
    },
  };
}

/** Shorts, the bowler's long trousers, or what is worn under a skirt: `up` m shorter. */
/** `wide`: how much more room there is for the thighs. */
function trousers(who: Who, long: boolean, up = 0, wide = 0): Piece {
  const [G, H] = [who.girth, who.hips];
  const seat = upright(0, [[-0.955, 0.1 * H, 0.07, 0.004], [-0.93, 0.146 * H, 0.1, 0.006], [-0.87, 0.17 * H, 0.122, 0.01], [-0.8, 0.165 * H, 0.112, 0.012], [-0.765, 0.13 * H, 0.09, 0.01]], 2.3);
  const legs = [1, -1].map((s) => upright(s * BODY.hipX, long ? [
    [-0.88, 0.075, 0.09, 0.006], [-0.78, 0.087 * G, 0.099 * G, 0.006], [-0.62, 0.08 * G, 0.087 * G, 0.002], [-0.475, 0.068 * G, 0.072 * G, -0.002],
    [-0.32, 0.066 * G, 0.071 * G, 0.01], [-0.17, 0.062, 0.067, 0.008], [-0.09, 0.063, 0.074], [-0.06, 0.063, 0.076],
  ] : [[-0.88, 0.075, 0.09, 0.006], [-0.78, 0.087 * G, 0.1 * G, 0.006], [-0.66, 0.09 * G + wide, 0.099 * G + wide, 0.002], [-0.56, 0.093 * G + wide * 1.3, 0.1 * G + wide * 1.3], [-0.5, 0.095 * G + wide * 1.4, 0.102 * G + wide * 1.4]]));
  const holes = [1, -1].map((s) => cone([s * (BODY.hipX + 0.008), 0.6 + up, 0], [s * (BODY.hipX + 0.01), 0.5 + up, 0], 0.062 * G + wide, 0.07 * G + wide * 1.3));
  const clay: Clay = (x, y, z) => {
    const i = x > 0 ? 0 : 1;
    const leg = long ? within(legs[i]!(x, y, z), 0.075 - y, 0.008) : carve(within(legs[i]!(x, y, z), 0.565 + up - y, 0.006), holes[i]!(x, y, z), 0.006);
    const apart = long ? 0.005 + 0.012 * smooth(0.7, 0.5, y) : mix(0.003, 0.012, smooth(0.72, 0.58, y));
    const folds = long ? Math.sin(y * 78 + z * 20) * 0.003 * (hump(y, 0.13, 0.06) + 0.6 * hump(y, 0.46, 0.05) * smooth(-0.02, 0.05, z)) : Math.sin(y * 50 + x * 40) * 0.002 * smooth(0.8, 0.7, y);
    return melt(within(leg, apart - Math.abs(x), 0.012), seat(x, y, z), 0.03) + folds;
  };
  return {
    part: PART.shorts, clay, lo: [-0.24, 0.05, -0.15], hi: [0.24, 1.02, 0.16], cell: 0.0098, off: 0.00084,
    pull: (x, y) => both([['pelvis', 1]], legPull(y, x > 0 ? 'R' : 'L'), y < 0.74 ? 1 : smooth(0, 0.055, Math.abs(x))),
  };
}

/** The leg and its sock, for shorts. */
function bareLeg(who: Who, kit: Kit, S: Side): Piece[] {
  const [X, G] = [signOf(S) * BODY.hipX, who.girth];
  const pull = (_x: number, y: number): Pull => legPull(y, S);
  const leg = upright(X, kit === 'boxer' ? [ // thighs and calves that carry someone
    [-0.7, 0.083 * G, 0.086 * G], [-0.6, 0.075 * G, 0.08 * G], [-0.53, 0.063 * G, 0.067 * G, -0.003], [-0.475, 0.061 * G, 0.065 * G, -0.007], [-0.42, 0.058 * G, 0.062 * G, 0.003],
    [-0.345, 0.065 * G, 0.073 * G, 0.014], [-0.26, 0.055 * G, 0.061 * G, 0.011], [-0.17, 0.041, 0.045, 0.004], [-0.1, 0.036, 0.04, 0.002],
  ] : [
    [-0.7, 0.074 * G, 0.077 * G], [-0.6, 0.066 * G, 0.07 * G], [-0.52, 0.055 * G, 0.059 * G, -0.002], [-0.475, 0.054 * G, 0.058 * G, -0.006], [-0.42, 0.051 * G, 0.054 * G, 0.002],
    [-0.34, 0.056 * G, 0.063 * G, 0.012], [-0.26, 0.048 * G, 0.053 * G, 0.01], [-0.17, 0.036, 0.04, 0.004], [-0.1, 0.034, 0.038, 0.002],
  ]);
  const top = kit === 'fighter' ? 0.3 : kit === 'boxer' ? 0.27 : 0.205;
  const more = kit === 'boxer' ? 0.018 * G : (top - 0.2) * 0.1;
  const sock = upright(X, [[-top, 0.044 + more, 0.048 + more, 0.007], [-top + 0.02, 0.045 + more, 0.05 + more, 0.007], [-0.15, kit === 'boxer' ? 0.047 : 0.04, kit === 'boxer' ? 0.051 : 0.044, 0.004], [-0.09, 0.041, 0.047, 0.004], [-0.06, 0.04, 0.05]]);
  return [
    { part: PART.skin, clay: kit === 'boxer' ? (x, y, z) => within(leg(x, y, z), (0.026 - signOf(S) * x) * smooth(0.5, 0.56, y) - 0.03 * (1 - smooth(0.5, 0.56, y)), 0.012) : leg, ...(kit === 'boxer' ? { lo: [X - 0.11, 0.1, -0.11] as V3, hi: [X + 0.11, 0.72, 0.11] as V3 } : { lo: [X - 0.1, 0.1, -0.1] as V3, hi: [X + 0.1, 0.72, 0.1] as V3 }), cell: 0.012, off: 0.0006, pull },
    { part: PART.sock, clay: sock, ...(kit === 'boxer' ? { lo: [X - 0.09, 0.05, -0.09] as V3, hi: [X + 0.09, 0.33, 0.11] as V3 } : { lo: [X - 0.08, 0.05, -0.08] as V3, hi: [X + 0.08, 0.33, 0.1] as V3 }), cell: 0.008, off: 0.00054, pull },
  ];
}

/** A sports skirt with pleats, open below. It goes with the thighs, and swings like a shirt's hem. */
function skirt(who: Who): Piece {
  const [G, H] = [who.girth ** 0.6, who.hips];
  const cloth = (off: number): Clay => upright(0, [
    [-0.99, 0.145 * H * G - off, 0.1 * G - off, 0.006], [-0.9, 0.158 * H * G - off, 0.113 * G - off, 0.009], [-0.85, 0.176 * H * G - off, 0.13 * G - off, 0.01],
    [-0.76, 0.212 * H * G - off, 0.167 * G - off, 0.01], [-0.66, 0.245 * H * G - off, 0.202 * G - off, 0.01],
  ], 2.15);
  const [out, inside] = [cloth(0), cloth(0.017)];
  return {
    part: PART.skirt, lo: [-0.3, 0.62, -0.26], hi: [0.3, 1.01, 0.28], cell: 0.0105, off: 0.0013,
    clay: (x, y, z) => {
      const pleats = Math.sin(Math.atan2(x, -z) * 26) * 0.0052 * smooth(0.9, 0.7, y);
      const wall = Math.max(out(x, y, z) + pleats, -(inside(x, y, z) + pleats));
      return within(within(wall, 0.668 - y, 0.005), y - 0.965, 0.006);
    },
    pull: (x, y) => {
      const low = smooth(0.9, 0.72, y);
      const right = smooth(-0.075, 0.075, x);
      return both([['pelvis', 1 - 0.45 * low], ['hem', 0.45 * low]], [['thighR', right], ['thighL', 1 - right]], 0.62 * low);
    },
  };
}

/** Round the wrists, and round the head over the hair; for one of them with a peak against the sun. */
function bands(who: Who): Piece[] {
  const sx = shouldersOf(who);
  const wrists = SIDES.map((S): Piece => {
    const s = signOf(S);
    const [to, a, g] = [armSpace(s, sx), armRest(s), who.girth];
    const ring = hoops([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [[0.428, 0.034 * g, 0.031 * g], [0.436, 0.039 * g, 0.036 * g], [0.476, 0.037 * g, 0.034 * g], [0.484, 0.031 * g, 0.027 * g]]);
    const [x, y] = [s * sx + a[0] * 0.456, BODY.shoulder + a[1] * 0.456];
    return { part: PART.band, clay: (p, q, r) => ring(...to(p, q, r)), lo: [x - 0.07, y - 0.07, -0.06], hi: [x + 0.07, y + 0.07, 0.06], cell: 0.0062, off: 0.0004, pull: armPull(S, sx) };
  });
  /** How far off the skull it lies in front, and round the back, m: over the hair, but for a fringe that falls over it. */
  const [near, far] = ({ swept: [0, 0.036], tail: [0, 0.012], curls: [0, 0.03], bob: [0.052, 0.062] } as const)[who.style];
  const [skull, cap] = [near, far].map((off) => egg(SKULL, [0.168 + off, 0.178 + off, 0.178 + off])) as [Clay, Clay];
  /** Up, against the band, which is higher in front. */
  const above = (y: number, z: number): number => y - (BODY.skull + 0.083) + 0.2 * (z + 0.17);
  const under = (x: number, y: number, z: number): number => mix(skull(x, y, z), cap(x, y, z), smooth(-0.13, -0.02, z));
  const head: Clay = (x, y, z) => within(Math.abs(under(x, y, z) - 0.008) - 0.0075, Math.abs(above(y, z)) - 0.0175, 0.006);
  const peak: Clay = (x, y, z) => {
    const round = Math.hypot(x / 0.165, (z + 0.075) / 0.195) - 1;
    const bend = above(y, z) + 0.001 + 1.3 * x * x + 0.38 * Math.max(0, -z - 0.17);
    return within(within(round * 0.17, Math.abs(bend) - 0.0055, 0.005), z + 0.12, 0.004);
  };
  const visor = who.style === 'tail';
  const band: Piece = {
    part: PART.band, clay: visor ? (x, y, z) => melt(head(x, y, z), peak(x, y, z), 0.008) : head,
    lo: [-0.26, 1.6, visor ? -0.34 : -0.26], hi: [0.26, 1.84, 0.29], cell: 0.0072, off: 0.0006, pull: onHead,
  };
  return [...wrists, band];
}

function shoe(S: Side): Piece {
  const s = signOf(S);
  const X = s * BODY.hipX;
  const [heel, toe] = [egg([X, 0.052, 0.004], [0.046, 0.05, 0.078]), egg([X + s * 0.003, 0.034, -0.112], [0.05, 0.036, 0.074])];
  const neck = hoops([X, 0, 0.012], [0, -1, 0], [1, 0, 0], [0, 0, 1], [[-0.118, 0.045, 0.054, -0.004], [-0.08, 0.044, 0.056], [-0.03, 0.045, 0.064]]);
  const hole = egg([X, 0.137, 0.004], [0.041, 0.034, 0.052]);
  const tongue = rope([[X, 0.128, -0.05, 0.013], [X, 0.095, -0.076, 0.02], [X, 0.07, -0.12, 0.018]]);
  const laces = [0, 1, 2].map((i) => cone([X - 0.021, 0.106 - i * 0.0165, -0.072 - i * 0.02], [X + 0.021, 0.106 - i * 0.0165, -0.072 - i * 0.02], 0.0052, 0.0052));
  const clay: Clay = (x, y, z) => {
    const k = clamp((0.045 - z) / 0.165, 0, 1);
    const flat = Math.hypot(x - X - s * 0.004 * k, z - (0.045 - 0.165 * k)) - mix(0.041, 0.0515, k);
    const high = Math.abs(y - 0.016 - 0.012 * smooth(-0.12, -0.18, z)); // the sole comes up at the toe
    const sole = Math.max(flat, high - 0.016, Math.hypot(Math.max(flat + 0.006, 0), Math.max(high - 0.01, 0)) - 0.006);
    let d = melt(melt(heel(x, y, z), toe(x, y, z), 0.05), neck(x, y, z), 0.03);
    d = melt(carve(d, hole(x, y, z), 0.008), tongue(x, y, z), 0.01);
    for (const l of laces) d = melt(d, l(x, y, z), 0.003);
    return melt(Math.max(d, 0.02 - y), sole, 0.004);
  };
  return {
    part: PART.shoe, clay, lo: [X - 0.075, -0.01, -0.2], hi: [X + 0.075, 0.16, 0.1], cell: 0.0072, off: 0.00048,
    pull: (_x, _y, z) => both([[`foot${S}`, 1]], [[`toe${S}`, 1]], smooth(BODY.ball + 0.018, BODY.ball - 0.018, z)),
  };
}

function hair(who: Who, helmet: boolean): Piece[] {
  const { style } = who;
  const [, y0, z0] = CROWN;
  const skull = egg(SKULL, [0.168, 0.178, 0.178]);
  const locks: Piece = {
    part: PART.hair, clay: hairClay(style, helmet), lo: [-0.29, 1.42, -0.29], hi: [0.29, 1.97, 0.4], cell: 0.0092, off: 0.00066,
    pull: (x, y, z) => {
      if (style === 'tail' && z > z0 + 0.012 && Math.abs(x) < 0.08 && skull(x, y, z) > 0.035) { // not the back of the head beside it
        return chain(Math.hypot(y - y0, z - z0), [[0.03, 'head'], [0.07, 'tail1'], [0.1, 'tail1'], [0.15, 'tail2'], [0.22, 'tail2'], [0.29, 'tail3']]);
      }
      const free = 0.75 * smooth(0.03, 0.085, skull(x, y, z)) + (style === 'bob' ? 0.6 * smooth(BODY.skull - 0.06, BODY.skull - 0.16, y) : 0);
      return both([['head', 1]], [['fringe', 1]], Math.min(1, free));
    },
  };
  if (style !== 'tail') return [locks];
  const band = Array.from({ length: 9 }, (_, i): Bead => {
    const a = (i / 8) * 2 * Math.PI;
    return [Math.cos(a) * 0.03, y0 + 0.006 + Math.sin(a) * 0.03, z0 + 0.012, 0.012];
  });
  return [locks, { part: PART.trim, clay: rope(band, 3), lo: [-0.06, y0 - 0.06, z0 - 0.03], hi: [0.06, y0 + 0.07, z0 + 0.05], cell: 0.006, off: 0.00042, pull: onHead }];
}

/** The soft helmet, vest and knee pads for the sword. */
function pads(who: Who): Piece[] {
  const [sx, G, y0] = [shouldersOf(who), who.girth, BODY.skull + 0.012];
  const [out, inside] = [egg([0, y0, 0.012], [0.222, 0.232, 0.232]), egg([0, y0 - 0.006, 0.008], [0.192, 0.204, 0.204])];
  const face = hoops([0, y0 - 0.042, 0], [0, 0, -1], [1, 0, 0], [0, 1, 0], [[0.03, 0.13, 0.112], [0.3, 0.152, 0.128]], 3.2);
  const ridge = hoops([0, y0, 0.012], [1, 0, 0], [0, 1, 0], [0, 0, 1], [[-0.03, 0.238, 0.238], [0.03, 0.238, 0.238]]);
  const ears = [-1, 1].map((s) => egg([s * 0.205, y0 - 0.035, 0.012], [0.03, 0.062, 0.058]));
  const helmet: Piece = {
    part: PART.helmet, lo: [-0.26, 1.46, -0.26], hi: [0.26, 1.94, 0.28], cell: 0.0105, off: 0.00048, pull: onHead,
    clay: (x, y, z) => {
      let d = melt(out(x, y, z), ridge(x, y, z), 0.012);
      for (const e of ears) d = melt(d, e(x, y, z), 0.02);
      d = carve(carve(d, inside(x, y, z), 0.006), face(x, y, z), 0.014);
      return within(d, y0 - 0.15 - 0.03 * smooth(-0.1, 0.12, z) - y, 0.016);
    },
  };
  const trunk = trunkClay(who, 'fighter', 0.024);
  const arms = [1, -1].map((s) => cone([s * (sx + 0.03), 1.375, 0], [s * (sx + 0.085), 1.2, 0], 0.09, 0.09));
  const neck = cone([0, 1.36, -0.03], [0, 1.55, 0], 0.09, 0.13);
  const vest: Piece = {
    part: PART.vest, lo: [-0.25, 0.94, -0.18], hi: [0.25, 1.46, 0.18], cell: 0.0105, off: 0.00066, pull: (_x, y) => trunkPull(Math.min(y, 1.4)),
    clay: (x, y, z) => {
      let d = within(trunk(x, y, z), 0.965 - y, 0.024);
      d = carve(carve(d, arms[x > 0 ? 0 : 1]!(x, y, z), 0.022), neck(x, y, z), 0.022);
      for (const seam of [1.06, 1.155, 1.25]) d += 0.0075 * hump(y, seam, 0.007);
      return d;
    },
  };
  const knees = SIDES.map((S): Piece => {
    const X = signOf(S) * BODY.hipX;
    const pad = upright(X, [[-0.545, 0.063 * G, 0.066 * G, -0.004], [-0.475, 0.066 * G, 0.076 * G, -0.012], [-0.41, 0.06 * G, 0.063 * G, -0.002]]);
    return {
      part: PART.vest, lo: [X - 0.1, 0.4, -0.11], hi: [X + 0.1, 0.56, 0.08], cell: 0.0075, off: 0.00054, pull: (_x, y) => legPull(y, S),
      clay: (x, y, z) => pad(x, y, z) + 0.004 * hump(y, 0.476, 0.006),
    };
  });
  return [helmet, vest, ...knees];
}

/** Padded gloves, with the thumb beside the fist, and a broad belt. The glove goes with the hand alone, so that it can be squeezed by it. */
function boxing(who: Who): Piece[] {
  const sx = shouldersOf(who);
  const gloves = SIDES.map((S): Piece => {
    const s = signOf(S);
    const [to, a] = [armSpace(s, sx), armRest(s)];
    const [fist, knuckles, back] = [egg([ARM + 0.07, -0.008, 0.004], [0.088, 0.084, 0.078]), egg([ARM + 0.118, -0.006, -0.008], [0.072, 0.088, 0.08]), egg([ARM + 0.06, -0.004, -0.03], [0.085, 0.07, 0.056])];
    const thumb = rope([[ARM + 0.012, 0.05, 0.016, 0.03], [ARM + 0.06, 0.083, 0.03, 0.033], [ARM + 0.108, 0.078, 0.036, 0.029]], 3);
    const cuff = hoops([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [[ARM - 0.092, 0.05, 0.047], [ARM - 0.08, 0.057, 0.054], [ARM - 0.03, 0.055, 0.052], [ARM + 0.015, 0.058, 0.054], [ARM + 0.03, 0.05, 0.05]]);
    const clay: Clay = (x, y, z) => {
      const [u, v, w] = to(x, y, z);
      let d = melt(melt(fist(u, v, w), knuckles(u, v, w), 0.05), back(u, v, w), 0.03);
      // The fold of the fist, on the side of the palm.
      d += 0.011 * hump(u, ARM + 0.085, 0.011) * smooth(0.03, 0.06, w);
      d = melt(d, thumb(u, v, w), 0.007);
      return melt(d, cuff(u, v, w), 0.012) + 0.004 * hump(u, ARM - 0.02, 0.005);
    };
    const [x, y] = [s * sx + a[0] * (ARM + 0.05), BODY.shoulder + a[1] * (ARM + 0.05)];
    return { part: PART.glove, clay, lo: [x - 0.19, y - 0.19, -0.14], hi: [x + 0.19, y + 0.19, 0.12], cell: 0.0068, off: 0.00036, pull: (p, q, r) => chain(to(p, q, r)[0], [[ARM - 0.1, `tw2${S}`], [ARM - 0.02, `hand${S}`], [ARM, `hand${S}`]]) };
  });
  const trunk = trunkClay(who, 'boxer', 0.012);
  return [...gloves, { part: PART.belt, lo: [-0.26, 0.86, -0.19], hi: [0.26, 1, 0.2], cell: 0.0088, off: 0.0005, pull: () => [['pelvis', 1]], clay: (x, y, z) => within(trunk(x, y, z), Math.abs(y - 0.933) - 0.036, 0.016) + 0.0015 * hump(y, 0.933, 0.004) }];
}

/** The guard on the bow arm, and the quiver. */
function straps(who: Who): Piece[] {
  const [sx, G, H] = [shouldersOf(who), who.girth, who.hips];
  const to = armSpace(-1, sx);
  const guard = hoops([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [[0.315, 0.0475 * G, 0.046 * G], [0.33, 0.05 * G, 0.048 * G], [0.4, 0.045 * G, 0.043 * G], [0.462, 0.037 * G, 0.034 * G], [0.476, 0.034 * G, 0.031 * G]]);
  const tube = (rings: readonly Hoop[]): Clay => hoops([0.205 * H, 0.93, 0.05], [0.1, -0.93, 0.36], [1, 0, 0], [0, 0.36, 0.93], rings);
  const [quiver, hole] = [tube([[0, 0.043, 0.043], [0.03, 0.045, 0.045], [0.3, 0.036, 0.036], [0.33, 0.03, 0.03]]), tube([[-0.05, 0.036, 0.036], [0.05, 0.036, 0.036]])];
  return [
    {
      part: PART.strap, lo: [-0.6, 0.98, -0.08], hi: [-0.34, 1.24, 0.08], cell: 0.006, off: 0.00042, pull: armPull('L', sx),
      clay: (x, y, z) => {
        const p = to(x, y, z);
        let d = guard(...p);
        for (const u of [0.35, 0.4, 0.445]) d -= 0.0035 * smooth(0.0085, 0.005, Math.abs(p[0] - u));
        return d;
      },
    },
    { part: PART.strap, clay: (x, y, z) => carve(quiver(x, y, z), hole(x, y, z), 0.004), lo: [0.1, 0.56, -0.02], hi: [0.3, 0.98, 0.26], cell: 0.0075, off: 0.00054, pull: () => [['pelvis', 0.7], ['hipR', 0.3]] },
  ];
}

export function piecesOf(who: Who, kit: Kit): Piece[] {
  const sx = shouldersOf(who);
  const long = kit === 'bowler';
  const skirted = kit === 'court' && who.lash > 0;
  const arms = SIDES.map((S): Piece => {
    const s = signOf(S);
    const [near, far] = [s * 0.17, s * sx + armRest(s)[0] * (ARM + 0.18)];
    return { part: PART.skin, clay: armClay(s, sx, who.girth, kit === 'boxer'), lo: [Math.min(near, far) - 0.05, 0.86, -0.085], hi: [Math.max(near, far) + 0.05, kit === 'boxer' ? 1.46 : 1.4, kit === 'boxer' ? 0.085 : 0.06], cell: 0.006, off: 0.00036, pull: armPull(S, sx) };
  });
  return [
    { part: PART.face, clay: headClay(), lo: [-0.21, 1.36, -0.22], hi: [0.21, 1.87, 0.21], cell: 0.0095, off: 0.0003, pull: (_x, y) => trunkPull(Math.max(y, 1.38)) },
    shirt(who, kit), collar(kit), ...arms, trousers(who, long, skirted ? 0.105 : 0, kit === 'boxer' ? 0.012 : 0), ...(skirted ? [skirt(who)] : []),
    ...SIDES.flatMap((S) => [...(long ? [] : bareLeg(who, kit, S)), shoe(S)]),
    ...hair(who, kit === 'fighter'),
    ...(kit === 'fighter' ? pads(who) : kit === 'archer' ? straps(who) : kit === 'court' ? bands(who) : kit === 'boxer' ? boxing(who) : []),
  ];
}

/** Fewer points where the surface is nearly flat. Points stay where bones share the work, so that it bends as well as before. */
async function lighter(skin: Skin, p: Piece): Promise<{ skin: Skin; pulls: Pull[] }> {
  await MeshoptSimplifier.ready;
  const n = skin.at.length / 3;
  const pulls = Array.from({ length: n }, (_, i) => p.pull(skin.at[i * 3]!, skin.at[i * 3 + 1]!, skin.at[i * 3 + 2]!));
  const used = [...new Set(pulls.flatMap((q) => q.map(([b]) => b)))];
  const stride = 3 + used.length;
  const more = new Float32Array(n * stride);
  for (let i = 0; i < n; i++) {
    more.set(skin.normal.slice(i * 3, i * 3 + 3), i * stride);
    for (const [b, w] of pulls[i]!) more[i * stride + 3 + used.indexOf(b)]! += w;
  }
  const weights = new Array<number>(stride).fill(TURN);
  const [index] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(skin.index), Float32Array.from(skin.at), 3, more, stride, weights, null, 0, p.off, ['ErrorAbsolute']);
  const [to, count] = MeshoptSimplifier.compactMesh(index);
  const out: Skin = { at: new Array<number>(count * 3), normal: new Array<number>(count * 3), index: [...index] };
  const kept = new Array<Pull>(count);
  for (let i = 0; i < n; i++) {
    const j = to[i]!;
    if (j >= count) continue;
    kept[j] = pulls[i]!;
    for (let q = 0; q < 3; q++) [out.at[j * 3 + q], out.normal[j * 3 + q]] = [skin.at[i * 3 + q]!, skin.normal[i * 3 + q]!];
  }
  return { skin: out, pulls: kept };
}
/** How much another direction or other bones count against another place. */
const TURN = 0.2;

/** How far out a point looks for something that takes its light, m, and how much that takes. */
const SHADE = [[0.012, 0.44], [0.03, 0.352], [0.065, 0.242]] as const;

/** The whole surface. It takes seconds. */
export async function modelPerson(who: Who, kit: Kit): Promise<Shape> {
  const pieces = piecesOf(who, kit);
  const near = (x: number, y: number, z: number): number => {
    let d = 1;
    for (const { lo, hi, clay } of pieces) {
      if (x > lo[0] - 0.02 && x < hi[0] + 0.02 && y > lo[1] - 0.02 && y < hi[1] + 0.02 && z > lo[2] - 0.02 && z < hi[2] + 0.02) d = Math.min(d, clay(x, y, z));
    }
    return d;
  };
  const all = { at: [] as number[], normal: [] as number[], part: [] as number[], shut: [] as number[], bones: [] as number[], weights: [] as number[], index: [] as number[] };
  for (const p of pieces) {
    const { skin, pulls } = await lighter(skinOf(p.clay, p.lo, p.hi, p.cell), p);
    const base = all.part.length;
    for (const i of skin.index) all.index.push(base + i);
    pulls.forEach((pull, i) => {
      const [x, y, z, nx, ny, nz] = [...skin.at.slice(i * 3, i * 3 + 3), ...skin.normal.slice(i * 3, i * 3 + 3)] as [number, number, number, number, number, number];
      all.at.push(x, y, z);
      all.normal.push(nx, ny, nz);
      all.part.push(p.part);
      const taken = SHADE.reduce((sum, [far, k]) => sum + k * clamp(1 - near(x + nx * far, y + ny * far, z + nz * far) / far, 0, 1), 0);
      all.shut.push(Math.round(255 * clamp(1 - taken, 0.12, 1)));
      const [bones, weights] = fourOf(pull);
      all.bones.push(...bones);
      all.weights.push(...weights);
    });
  }
  if (all.part.length > 65_535) throw new Error(`a player of ${all.part.length} points does not fit in a file`);
  return {
    at: Float32Array.from(all.at), normal: Float32Array.from(all.normal), index: Uint16Array.from(all.index),
    part: Uint8Array.from(all.part), shut: Uint8Array.from(all.shut), bones: Uint8Array.from(all.bones), weights: Uint8Array.from(all.weights),
  };
}

/** The four bones that matter most, their weights together 255. */
export function fourOf(pull: Pull): [bones: number[], weights: number[]] {
  const sum = new Map<BoneName, number>();
  for (const [b, w] of pull) sum.set(b, (sum.get(b) ?? 0) + w);
  const top = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const whole = top.reduce((s, [, w]) => s + w, 0);
  const weights = [0, 1, 2, 3].map((i) => Math.round((255 * (top[i]?.[1] ?? 0)) / whole));
  weights[0]! += 255 - weights.reduce((a, b) => a + b, 0);
  return [[0, 1, 2, 3].map((i) => (top[i] ? BONES.indexOf(top[i][0]) : 0)), weights];
}
