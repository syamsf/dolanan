import {
  AdditiveBlending, BoxGeometry, CatmullRomCurve3, CylinderGeometry, DoubleSide, Group, HemisphereLight, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry, SpotLight, TorusGeometry, TubeGeometry, Vector3, type BufferGeometry, type Material, type Mesh,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Sky } from '../../../core/game.ts';
import { reducedMotion } from '../../../core/motion.ts';
import { at, dome, many, mesh, palm, sign, stands } from '../../../core/render/around.ts';
import { boxMesh, canvasTexture, drawIcon, floorPlane, instances, matte, repeat, speckle, surface, type Instance } from '../../../core/render/kit.ts';
import { TEAM_COLORS } from '../../../core/render/player.ts';
import { sunLight } from '../../../core/render/sun.ts';
import { createRng, type Rng } from '../../../core/rng.ts';
import type { Place } from '../../../core/stage/scene.ts';
import { ROPES, Ropes } from './ropes.ts';

/** The village square after sunset: what light there is comes from the lamps over the ring. */
export const ARENA_SKY: Sky = {
  background: '#2a2350', fogNear: 30, fogFar: 120,
  light: { up: '#3c4fa8', horizon: '#c07a8c', down: '#5a4a5c', strong: 0.5, glows: [{ way: [0.3, 1, 0.2], color: '#ffe2b0', wide: 0.55, power: 3.4 }, { way: [-1, 0.25, -0.6], color: '#ff9a66', wide: 0.5, power: 1.5 }] },
};

export interface Arena extends Place {
  /** What stays where it is, whichever side the rest is turned to: the corners, each in the colour of whoever rests there, and the ropes. */
  still: Group;
  ropes: Ropes;
  /** No ropes stand before whoever looks from there. */
  clear(x: number, z: number): void;
  /** ... or all of them may be seen. */
  whole(): void;
  /** The lamps grow brighter for a moment, 0..1. */
  flare(k: number): void;
}

/** From the canvas down to the square, m. */
const LOW = 0.82;
/** Four masts carry a square of lamps: how far out from the middle, and how high, m. */
const MAST = 4.3;
const TOP = 5.1;
const LAMP = { power: 105, flare: 0.7 } as const;

const joined = (parts: BufferGeometry[], m: Material, shadow = false): Mesh => mesh(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!, m, 0, 0, 0, shadow);

/** `half`: from the middle of the ring to the ropes, m. */
export function arena(half: number): Arena {
  const group = new Group(), still = new Group(), rng = createRng(4), out = half + 0.62;
  group.add(dome([[0, '#141c4a'], [0.28, '#2f3a86'], [0.42, '#a8567e'], [0.49, '#ff9c66'], [0.52, '#5a3f5e'], [1, '#3a2c48']]));
  stage(group, out, rng);
  corners(still, half);
  const ropes = new Ropes(half);
  still.add(ropes.group);
  const crowd = stands(group, [
    { x: 0, y: -LOW, z: -5.9, turn: 0, long: 13, rows: 4 }, { x: -6.1, y: -LOW, z: 0, turn: Math.PI / 2, long: 10, rows: 4 }, { x: 6.1, y: -LOW, z: 0, turn: -Math.PI / 2, long: 10, rows: 4 }, { x: 0, y: -LOW, z: 6.9, turn: Math.PI, long: 11, rows: 3 },
  ], { step: '#5a4a5c', bench: '#3f5a86', wall: '#473a52' }, 0.9, 0.42);
  const halo = lamps(group);
  square(group, rng);

  // The one that casts shadows is a lamp too: the sun has gone.
  const sun = sunLight('#ffe3ba', 1.1, [-3.5, 9, 6], { x: 4.4, z: 4.4 });
  const lamp = new SpotLight('#ffedcf', LAMP.power, 16, 0.62, 0.55, 1.7), edge = new SpotLight('#8fb0ff', 90, 18, 0.6, 0.6, 1.6);
  lamp.position.set(1.5, 7.2, 2.6);
  edge.position.set(-3, 5.4, -7); // a cold line round them, from behind
  edge.target.position.set(0, 1, 0);
  group.add(new HemisphereLight('#aab4ff', '#8a6a68', 0.85), sun, lamp, lamp.target, edge, edge.target);

  let flare = 0;
  return {
    group, still, crowd, ropes,
    clear: (x, z) => { const near = half - 0.25; [-x, x, -z, z].forEach((d, i) => { ropes.sides[i]!.visible = d < near; }); },
    whole: () => { for (const s of ropes.sides) s.visible = true; },
    flare: (k) => { if (!reducedMotion()) flare = Math.max(flare, k); },
    update: (dt) => {
      flare *= Math.exp(-4 * dt);
      lamp.intensity = LAMP.power * (1 + flare * LAMP.flare);
      halo.opacity = 0.7 + flare * 0.3;
    },
  };
}

/** The canvas, and what it lies on. */
function stage(group: Group, out: number, rng: Rng): void {
  const canvas = canvasTexture(1024, 1024, (g) => {
    g.fillStyle = '#c9c6c4';
    g.fillRect(0, 0, 1024, 1024);
    speckle(g, 1024, 1024, 9000, 0.05, rng);
    for (const [wide, color, in_] of [[46, '#d8402c', 92], [8, '#26407e', 140]] as const) {
      g.lineWidth = wide;
      g.strokeStyle = color;
      g.strokeRect(in_, in_, 1024 - 2 * in_, 1024 - 2 * in_);
    }
    g.save();
    g.globalAlpha = 0.9;
    drawIcon(g, 372, 372, 280);
    g.restore();
    for (let i = 0; i < 60; i++) { // where people have stood and fallen
      g.fillStyle = `rgba(90,80,70,${0.02 + rng() * 0.03})`;
      g.beginPath();
      g.ellipse(rng() * 1024, rng() * 1024, 20 + rng() * 60, 8 + rng() * 20, rng() * 3, 0, 7);
      g.fill();
    }
  });
  const paving = canvasTexture(512, 512, (g) => {
    g.fillStyle = '#6d5a5e';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      const c = 92 + rng() * 26;
      g.fillStyle = `rgb(${c + 14},${c - 2},${c})`;
      g.beginPath();
      g.roundRect(i * 64 + 3 + (j % 2) * 32, j * 64 + 3, 58, 58, 8);
      g.fill();
    }
  });
  group.add(floorPlane(90, 90, surface(repeat(paving, 26, 26), '#7a666a', 0.95), -LOW, 0, 0), boxMesh(out * 2, LOW, out * 2, matte('#1f2c58', 0.75), 0, -LOW / 2 - 0.004, 0), floorPlane(out * 2, out * 2, surface(canvas, '#e9e6df', 0.82), 0.001));
  const trim = [-1, 1].flatMap((s) => [new BoxGeometry(out * 2 + 0.05, 0.07, 0.07).translate(0, -0.035, s * out), new BoxGeometry(0.07, 0.07, out * 2 + 0.05).translate(s * out, -0.035, 0)]);
  group.add(joined(trim, matte('#e5392b', 0.5)));
  for (const turn of [0, 1, 2, 3].map((n) => (n * Math.PI) / 2)) group.add(at(sign(5.4, 0.56, 'DOLANAN', '#1f2c58', '#fff6e2'), Math.sin(turn) * (out + 0.01), -LOW / 2, Math.cos(turn) * (out + 0.01), turn));
}

/** The posts with their pads, and the buckles that hold the ropes. */
function corners(still: Group, half: number): void {
  const steel: BufferGeometry[] = [], buckles: BufferGeometry[] = [];
  for (const [x, z, color] of [[1, 1, TEAM_COLORS[0]], [-1, -1, TEAM_COLORS[1]], [1, -1, '#f7f3ea'], [-1, 1, '#f7f3ea']] as const) {
    const turn = Math.atan2(x, z), put = (g: BufferGeometry, k: number, y: number): BufferGeometry => g.translate(x * half * k, y, z * half * k);
    steel.push(put(new CylinderGeometry(0.075, 0.085, 2.3, 16), 1.09, 0.33), put(new SphereGeometry(0.085, 14, 10), 1.09, 1.48));
    for (const y of ROPES) buckles.push(put(new TorusGeometry(0.05, 0.017, 8, 14).rotateY(turn + Math.PI / 2), 1.05, y));
    const pad = boxMesh(0.24, 1.02, 0.2, matte(color, 0.45), x * half * 1.005, 0.86, z * half * 1.005, true);
    pad.rotation.y = turn;
    still.add(pad);
  }
  still.add(joined(steel, matte('#c3c9d4', 0.35), true), joined(buckles, matte('#8f97a5', 0.3)));
}

/** The lamps over the ring, and those on strings out over the people. What it returns shines round them. */
function lamps(group: Group): MeshBasicMaterial {
  const frame: BufferGeometry[] = [], L = MAST;
  for (const x of [-L, L]) for (const z of [-L, L]) frame.push(new CylinderGeometry(0.07, 0.09, TOP + LOW, 10).translate(x, (TOP - LOW) / 2, z));
  for (const s of [-1, 1]) {
    for (const d of [0, 0.34]) frame.push(new BoxGeometry(L * 2, 0.06, 0.06).translate(0, TOP + d, s * L), new BoxGeometry(0.06, 0.06, L * 2).translate(s * L, TOP + d, 0));
    for (let i = 0; i < 20; i++) {
      const a = -L + (i / 19) * 2 * L, lean = i % 2 ? 0.75 : -0.75, bar = (): BufferGeometry => new BoxGeometry(0.03, 0.5, 0.03);
      frame.push(bar().rotateZ(lean).translate(a, TOP + 0.17, s * L), bar().rotateX(lean).translate(s * L, TOP + 0.17, a));
    }
  }
  const glow = canvasTexture(128, 128, (g) => {
    const f = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    f.addColorStop(0, 'rgba(255,240,205,1)');
    f.addColorStop(0.25, 'rgba(255,214,140,.5)');
    f.addColorStop(1, 'rgba(255,190,110,0)');
    g.fillStyle = f;
    g.fillRect(0, 0, 128, 128);
  });
  const halo = new MeshBasicMaterial({ ...(glow ? { map: glow } : {}), transparent: true, opacity: 0.7, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false, toneMapped: false });
  const lit = new MeshBasicMaterial({ color: '#ffffff', toneMapped: false, fog: false });
  const boxes: Instance[] = [], halos: BufferGeometry[] = [];
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) for (const turned of [false, true]) {
    const a = -L * 0.8 + (i / 4) * L * 1.6, [x, z] = turned ? [s * L, a] : [a, s * L];
    boxes.push({ x, y: TOP - 0.13, z, scale: [0.3, 0.2, 0.3], color: '#fff3d4' });
    halos.push(new PlaneGeometry(1.5, 1.5).rotateY(Math.atan2(-x, -z)).translate(x * 0.98, TOP - 0.2, z * 0.98));
  }
  const bulbs: Instance[] = [];
  for (const [x0, z0, x1, z1] of [[-L, -L, -12, -11], [L, -L, 12, -11], [-L, -L, L, -13], [L, L, 13, 7], [-L, L, -13, 7], [L, -L, -L, -13]] as const) {
    const line = new CatmullRomCurve3([new Vector3(x0, TOP, z0), new Vector3((x0 + x1) / 2, TOP - 0.9, (z0 + z1) / 2), new Vector3(x1, 4.6, z1)]);
    frame.push(new TubeGeometry(line, 30, 0.012, 4));
    for (let i = 1; i < 16; i++) { const p = line.getPoint(i / 16); bulbs.push({ x: p.x, y: p.y - 0.08, z: p.z, scale: [0.11, 0.13, 0.11], color: i % 3 ? '#ffd98a' : '#ffb066' }); }
  }
  const shine = joined(halos, halo);
  shine.receiveShadow = false;
  group.add(joined(frame, matte('#39405a', 0.5)), instances(new BoxGeometry(1, 1, 1), lit, boxes), shine, instances(new SphereGeometry(0.5, 10, 8), lit, bulbs));
  return halo;
}

/** Palms and houses round the square, with light in their windows. */
function square(group: Group, rng: Rng): void {
  const leaves = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: DoubleSide });
  group.add(many(palm(), leaves, Array.from({ length: 16 }, (_, i) => { const a = -2.9 + (i / 15) * 5.8, r = 15 + rng() * 5; return { x: Math.sin(a) * r, y: -LOW, z: -Math.cos(a) * r, turn: rng() * 6, size: 0.95 + rng() * 0.5 }; })));
  const walls: Instance[] = [], panes: Instance[] = [];
  for (let i = 0; i < 26; i++) {
    const a = -1.9 + (i / 25) * 3.8, r = 27 + rng() * 7, h = 2.6 + rng() * 3.4, [x, z] = [Math.sin(a) * r, -Math.cos(a) * r];
    walls.push({ x, y: h / 2 - LOW, z, scale: [3.4 + rng() * 2, h, 3], color: ['#4a3b63', '#3d3a66', '#573f5f'][i % 3]! });
    // The houses all stand square to the ring: the windows are on whichever wall looks at it.
    const side = Math.abs(x) > Math.abs(z), w = (side ? 3 : walls[i]!.scale![0]) / 2, deep = (side ? walls[i]!.scale![0] : 3) / 2 + 0.03, toward = -Math.sign(side ? x : z);
    for (const o of [-0.55, 0, 0.55]) panes.push({ x: side ? x + toward * deep : x + o * w, y: 0.3 + rng() * 1.3, z: side ? z + o * w : z + toward * deep, scale: side ? [0.04, 0.6, 0.5] : [0.5, 0.6, 0.04], color: rng() < 0.75 ? '#ffc878' : '#57486e' });
  }
  group.add(instances(new BoxGeometry(1, 1, 1), matte('#ffffff', 0.9), walls), instances(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: '#ffffff' }), panes));
}
