import {
  BufferAttribute, BufferGeometry, CapsuleGeometry, Color, Euler, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, SphereGeometry, Vector3, type MeshStandardMaterial,
} from 'three';
import type { Rng } from '../rng.ts';
import { reducedMotion } from '../motion.ts';
import { matte } from './kit.ts';

/** Where someone sits: the middle of the seat, and which way they look, rad (0: to +z). */
export interface Seat { x: number; y: number; z: number; turn: number }

const SHIRTS = ['#ff7a45', '#3f8ff5', '#f0b93a', '#ee5f8c', '#3fc095', '#8c70e0', '#fbf3e4', '#5bc4dd'] as const;
const SKINS = ['#f3c7a2', '#94613f', '#f7d8bb', '#cb915f', '#6b4531'] as const;
const HAIRS = ['#2b1d18', '#4d2f1f', '#8a5a34', '#1b1b22', '#b9763a', '#d9b56c'] as const;
const TROUSERS = '#33415e';
/** They are behind the play, so their colours are pulled this far towards this one. */
const HAZE = new Color('#8fa3b8');
const DULL = 0.22;

/** What a point belongs to, for how it moves, and for what it is painted with. */
const LIMB = { trunk: 0, head: 1, right: 2, left: 3, legs: 4 } as const;
const TONE = { shirt: 0, skin: 1, hair: 2, legs: 3, dark: 4, mouth: 5, shoe: 6 } as const;

/** The shoulders, from the seat up, m, and how far the hand is from there. */
const SHOULDER = [0.19, 0.43, 0] as const;
const ARM = 0.4;
const NECK = 0.55;

interface Part { geo: BufferGeometry; limb: number; tone: number | ((y: number) => number); /** where it is when they stand, from where it is when they sit */ up: readonly [number, number, number] | ((x: number, y: number, z: number) => Vector3) }

/** Someone who sits on the seat's middle and looks to +z, 1.3 m from head to foot when they stand. */
function figure(): BufferGeometry {
  const ball = (r: number, x: number, y: number, z: number, scale: readonly [number, number, number] = [1, 1, 1], fine = 1): BufferGeometry =>
    new SphereGeometry(r, Math.round(10 * fine), Math.round(7 * fine)).scale(...scale).translate(x, y, z);
  const rod = (from: Vector3, to: Vector3, r: number): BufferGeometry => {
    const way = to.clone().sub(from);
    return new CapsuleGeometry(r, way.length(), 2, 6).applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), way.clone().normalize())).translate(...from.clone().addScaledVector(way, 0.5).toArray());
  };
  const rise = [0, 0.3, 0.3] as const;
  const parts: Part[] = [
    { geo: ball(0.2, 0, 0.26, 0, [0.98, 1.38, 0.86], 1.1), limb: LIMB.trunk, tone: TONE.shirt, up: rise },
    { geo: ball(0.165, 0, 0.7, 0.01, [1.02, 1, 0.98], 1.2), limb: LIMB.head, tone: TONE.skin, up: rise },
    { geo: ball(0.186, 0, 0.768, -0.022, [1.04, 0.95, 1.06], 1.2), limb: LIMB.head, tone: TONE.hair, up: rise },
    { geo: ball(0.1, 0, 0.62, -0.1, [1.45, 1, 0.8], 0.8), limb: LIMB.head, tone: TONE.hair, up: rise },
    { geo: ball(0.032, 0, 0.555, 0.105, [1.35, 1, 0.5], 0.8).translate(0, 0.065, 0.045), limb: LIMB.head, tone: TONE.mouth, up: rise },
  ];
  for (const s of [-1, 1]) {
    const limb = s > 0 ? LIMB.left : LIMB.right;
    parts.push({ geo: ball(0.021, s * 0.062, 0.7, 0.158, [0.85, 1.25, 0.6], 0.6), limb: LIMB.head, tone: TONE.dark, up: rise });
    // The arm hangs from the shoulder down to -y; the pose turns it.
    parts.push({ geo: new CapsuleGeometry(0.056, ARM - 0.05, 2, 6, 4).translate(0, -(ARM - 0.05) / 2, 0), limb, tone: (y) => (y > -0.17 ? TONE.shirt : TONE.skin), up: rise });
    const [hip, knee, ankle] = [new Vector3(s * 0.09, 0.08, 0.02), new Vector3(s * 0.11, 0.09, 0.36), new Vector3(s * 0.11, -0.36, 0.38)];
    const [tall, middle, low] = [new Vector3(s * 0.09, 0.32, 0.3), new Vector3(s * 0.1, -0.01, 0.31), new Vector3(s * 0.1, -0.36, 0.32)];
    parts.push({ geo: rod(hip, knee, 0.085), limb: LIMB.legs, tone: TONE.legs, up: legs(hip, knee, tall, middle) });
    parts.push({ geo: rod(knee, ankle, 0.07), limb: LIMB.legs, tone: TONE.legs, up: legs(knee, ankle, middle, low) });
    parts.push({ geo: ball(0.085, s * 0.11, -0.37, 0.44, [0.85, 0.65, 1.35], 0.8), limb: LIMB.legs, tone: TONE.shoe, up: [-s * 0.01, 0, -0.06] });
  }
  const [at, normal, up, kind, index]: number[][] = [[], [], [], [], []];
  for (const { geo, limb, tone, up: stands } of parts) {
    const [p, n] = [geo.getAttribute('position'), geo.getAttribute('normal')];
    const first = at!.length / 3;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      at!.push(x, y, z);
      normal!.push(n.getX(i), n.getY(i), n.getZ(i));
      up!.push(...(typeof stands === 'function' ? stands(x, y, z).toArray() : stands));
      kind!.push(limb, typeof tone === 'function' ? tone(y) : tone);
    }
    for (const i of geo.getIndex()!.array) index!.push(first + i);
    geo.dispose();
  }
  const all = new BufferGeometry();
  for (const [name, data, size] of [['position', at, 3], ['normal', normal, 3], ['up', up, 3], ['kind', kind, 2]] as const) all.setAttribute(name, new BufferAttribute(new Float32Array(data!), size));
  return all.setIndex(index!);
}

/** From a rod between `a` and `b` to one between `c` and `d`, for a point on it. */
function legs(a: Vector3, b: Vector3, c: Vector3, d: Vector3): (x: number, y: number, z: number) => Vector3 {
  const way = b.clone().sub(a);
  const turn = new Quaternion().setFromUnitVectors(way.clone().normalize(), d.clone().sub(c).normalize());
  return (x, y, z) => {
    const p = new Vector3(x, y, z);
    const k = p.clone().sub(a).dot(way) / way.lengthSq();
    const off = p.clone().sub(a.clone().addScaledVector(way, k)).applyQuaternion(turn);
    return c.clone().lerp(d, k).add(off).sub(p);
  };
}

const HEAD = /* glsl */ `
attribute vec3 up; attribute vec2 kind;
attribute vec3 shirt, skin, hair;
attribute vec4 who; // where in the swing they are, how keen, which way to be glad: 0 claps, 1 waves, 2 jumps, and 1 for behind the play
uniform float time, joy, claps, oh, moves, hush, play;
varying vec3 vTone;
/** p hangs down from the origin: turned so that it goes to 'way'. */
vec3 hang(vec3 p, vec3 way) {
  vec3 y = -normalize(way), x = normalize(cross(y, vec3(0.0, 0.3, 1.0))), z = cross(x, y);
  return x * p.x + y * p.y + z * p.z;
}
vec3 nod(vec3 p, float turn, float down) {
  float c = cos(down), s = sin(down);
  p = vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c);
  c = cos(turn); s = sin(turn);
  return vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s);
}
`;
/** Both what it does to a point and to its normal, which comes first. */
const pose = (dull: number): string => /* glsl */ `
vec3 objectNormal = normal, posed = position;
{
  float phase = who.x, keen = who.y, late = fract(phase * 1.7) * 0.45;
  float free = 1.0 - max(hush, play * who.w), lively = moves * free;
  float glad = smoothstep(late, late + 0.5, joy * free), sorry = smoothstep(late, late + 0.5, oh * free) * (1.0 - glad);
  float hands = max(smoothstep(1.0 - keen, 1.25 - keen, claps * free), glad * step(who.z, 0.5)) * (1.0 - sorry);
  float waves = glad * step(0.5, who.z), jumps = glad * step(1.5, who.z);
  float t = time + phase;
  int limb = int(kind.x + 0.5);
  if (limb == ${LIMB.head}) {
    vec3 neck = vec3(0.0, ${NECK.toFixed(2)}, 0.0);
    float turn = lively * (0.22 * sin(t * 0.43) * sin(t * 0.19 + 1.0) + sorry * 0.24 * sin(t * 5.0)), down = sorry * 0.16 - glad * 0.12;
    if (int(kind.y + 0.5) == ${TONE.mouth}) posed.y = mix(0.62, posed.y, 0.35 + 0.9 * max(glad, sorry));
    posed = neck + nod(posed - neck, turn, down);
    objectNormal = nod(objectNormal, turn, down);
  } else if (limb == ${LIMB.right} || limb == ${LIMB.left}) {
    float s = limb == ${LIMB.left} ? 1.0 : -1.0;
    float beat = 0.5 + 0.5 * sin(t * 13.0) * lively;
    vec3 way = vec3(-0.1 * s, -0.7, 0.62);
    way = mix(way, vec3((mix(-0.42, -0.1, beat)) * s, 0.05, 0.85), hands);
    way = mix(way, vec3((0.3 + 0.35 * sin(t * 7.0) * lively) * s, 1.0, 0.12), waves);
    way = mix(way, vec3(-0.18 * s, 0.86, 0.42), sorry); // to the head
    posed = vec3(${SHOULDER[0]} * s, ${SHOULDER[1]}, ${SHOULDER[2].toFixed(1)}) + hang(posed, way);
    objectNormal = hang(objectNormal, way);
  }
  posed += up * waves;
  float hop = abs(sin(t * 5.2)) * jumps * lively;
  posed.y += 0.2 * hop * keen;
  if (limb != ${LIMB.legs}) {
    posed.y += 0.006 * sin(t * 1.9) * lively;
    float lean = 0.05 * sin(t * 0.7) * lively * (1.0 - glad) + 0.1 * waves * sin(t * 3.5) * lively;
    posed.x += lean * posed.y;
    posed.z += (0.12 * hands - 0.12 * sorry) * posed.y;
  }
  int tone = int(kind.y + 0.5);
  vTone = tone == ${TONE.shirt} ? shirt : tone == ${TONE.skin} ? skin : tone == ${TONE.hair} ? hair : tone == ${TONE.legs} ? vec3(${new Color(TROUSERS).lerp(HAZE, dull).toArray().map((x) => x.toFixed(4)).join(', ')})
    : tone == ${TONE.dark} ? vec3(0.03, 0.025, 0.03) : tone == ${TONE.mouth} ? mix(skin * 0.45, vec3(0.3, 0.05, 0.06), max(glad, sorry)) : vec3(0.75, 0.75, 0.72);
}
`;

/** How long people are glad, clap or are sorry, s, and how fast they begin and stop, per s. */
const LONG = { joy: 2.6, claps: 1.7, oh: 1.3 } as const;
const RATE = { up: 3.2, down: 1.3 } as const;
type Feeling = keyof typeof LONG;
export type Quiet = 'no' | 'behind' | 'all';
/** They fall quiet, and come to life again, in this time, s. */
const HUSH = 0.35;

/** People who sit and watch, all in one draw call, moved by the graphics card. Each has their own way to be glad. */
export class Crowd {
  readonly mesh: InstancedMesh<BufferGeometry, MeshStandardMaterial>;
  private readonly now = { time: { value: 0 }, joy: { value: 0 }, claps: { value: 0 }, oh: { value: 0 }, moves: { value: 1 }, hush: { value: 0 }, play: { value: 0 } };
  private quiet: Quiet = 'no';
  /** How much longer each goes on, s. */
  private readonly left: Record<Feeling, number> = { joy: 0, claps: 0, oh: 0 };

  /** `behind`: who sits behind the play in the picture; `dull`: how far their colours are pulled towards the haze. */
  constructor(seats: readonly Seat[], rng: Rng, { behind = () => false, dull = DULL }: { behind?: (s: Seat) => boolean; dull?: number } = {}) {
    const material = matte('#ffffff', 0.85);
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.now);
      s.vertexShader = (HEAD + s.vertexShader).replace('#include <beginnormal_vertex>', pose(dull)).replace('#include <begin_vertex>', 'vec3 transformed = posed;');
      s.fragmentShader = `varying vec3 vTone;\n${s.fragmentShader}`.replace('#include <color_fragment>', 'diffuseColor.rgb = vTone;');
    };
    material.customProgramCacheKey = () => `crowd ${dull}`;
    const body = figure();
    this.mesh = new InstancedMesh(body, material, seats.length);
    this.mesh.name = 'crowd';
    this.mesh.frustumCulled = false; // all around, and always moving
    const pick = (from: readonly string[]): string => from[Math.floor(rng() * from.length)]!;
    const paint = { shirt: SHIRTS, skin: SKINS, hair: HAIRS };
    const colors = Object.fromEntries(Object.keys(paint).map((k) => [k, new Float32Array(seats.length * 3)])) as Record<keyof typeof paint, Float32Array>;
    const who = new Float32Array(seats.length * 4);
    const [at, color, turn] = [new Matrix4(), new Color(), new Quaternion()];
    seats.forEach((s, i) => {
      const size = 0.92 + rng() * 0.16;
      turn.setFromEuler(new Euler(0, s.turn + (rng() - 0.5) * 0.24, 0));
      this.mesh.setMatrixAt(i, at.compose(new Vector3(s.x, s.y, s.z), turn, new Vector3(size, size, size)));
      for (const k of ['shirt', 'skin', 'hair'] as const) color.set(pick(paint[k])).lerp(HAZE, dull).toArray(colors[k], i * 3);
      who.set([rng() * 6.28, 0.3 + rng() * 0.7, Math.floor(rng() * 3), Number(behind(s))], i * 4);
    });
    for (const [name, data] of Object.entries(colors)) body.setAttribute(name, new InstancedBufferAttribute(data, 3));
    body.setAttribute('who', new InstancedBufferAttribute(who, 4));
  }

  /** Something good: some clap. */
  clap(): void { this.feel('claps'); }
  /** Something great: all are glad, each in their way. */
  cheer(): void { this.feel('joy'); }
  /** "Oh." */
  sigh(): void { this.feel('oh'); }

  private feel(what: Feeling): void {
    this.calm();
    this.left[what] = LONG[what];
  }

  /** Who sits quite still from now on, whatever they feel: nobody, whoever is behind the play, or all. */
  hush(who: Quiet): void { this.quiet = who; }

  /** What they feel ends, softly. */
  calm(): void { this.left.joy = this.left.claps = this.left.oh = 0; }

  /** They sit as if nothing had happened. */
  reset(): void {
    this.calm();
    this.now.joy.value = this.now.claps.value = this.now.oh.value = 0;
  }

  /** How much of each there is, 0..1. */
  get mood(): Record<Feeling, number> { return { joy: this.now.joy.value, claps: this.now.claps.value, oh: this.now.oh.value }; }

  /** How much everyone keeps still, and whoever is behind the play, 0..1. */
  get stillness(): { all: number; behind: number } { return { all: this.now.hush.value, behind: Math.max(this.now.hush.value, this.now.play.value) }; }

  update(dt: number): void {
    this.now.time.value = (this.now.time.value + dt) % 3600;
    this.now.moves.value = reducedMotion() ? 0 : 1;
    for (const [v, on] of [[this.now.hush, this.quiet === 'all'], [this.now.play, this.quiet !== 'no']] as const) v.value = on ? Math.min(1, v.value + dt / HUSH) : Math.max(0, v.value - dt / HUSH);
    for (const k of ['joy', 'claps', 'oh'] as const) {
      this.left[k] = Math.max(0, this.left[k] - dt);
      const v = this.now[k];
      v.value = this.left[k] > 0 ? Math.min(1, v.value + RATE.up * dt) : Math.max(0, v.value - RATE.down * dt);
    }
  }
}
