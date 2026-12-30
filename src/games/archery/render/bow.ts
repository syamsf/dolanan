import {
  BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, Group, Line, LineBasicMaterial, Mesh, Object3D, SphereGeometry, TubeGeometry, Vector3,
  type MeshStandardMaterial,
} from 'three';
import { GLUE_COLOR } from '../../../core/render/itemLooks.ts';
import { matte } from '../../../core/render/kit.ts';

/** The arrow that counts double. */
export const GOLD = '#ffc21a';
const WOOD = '#3a2a20';
/** From the point to the notch, m. */
const LONG = 0.78;
/** The string at rest is this far behind the hand on the bow, and goes that much further back in a full pull, m. */
export const STRING = { rest: 0.2, pull: 0.47 } as const;
/** From the hand to either end of the bow, m. */
const LIMB = 0.62;
/** The arrow lies against the left side of the grip, m. */
const BESIDE = -0.03;

/** How thick the bow is, m. */
const THICK = 0.009;
/** As the arrow leaves, the bow tips forward and turns over in the hand, rad, and jumps ahead, m, and the string swings past its rest, m; to and fro so often a second, and so long until little of it is left, s. */
const KICK = { tip: 0.42, turn: 0.2, ahead: 0.05, in: 0.03, gone: 0.16 } as const;
const SWING = { by: 0.1, hz: 13, gone: 0.1 } as const;
/** How far an arrow bends as it leaves, m. */
const BENDS = 0.02;

/** What of a bow is this close to the way to the target is drawn see-through. `way`: as the camera sees it; `radius`: rad. */
export interface Clearing { way: { value: Vector3 }; radius: { value: number } }
export const clearing = (): Clearing => ({ way: { value: new Vector3(0, 0, -1) }, radius: { value: 0 } });
/** This much of it is still seen there. */
const LEFT = 0.13;

function seeThrough(m: MeshStandardMaterial, { way, radius }: Clearing): MeshStandardMaterial {
  m.transparent = true;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { clearWay: way, clearRadius: radius });
    shader.fragmentShader = `uniform vec3 clearWay;\nuniform float clearRadius;\n${shader.fragmentShader}`.replace('#include <opaque_fragment>', `
      float off = acos(clamp(dot(normalize(-vViewPosition), clearWay), -1.0, 1.0));
      diffuseColor.a *= mix(${LEFT}, 1.0, smoothstep(clearRadius, clearRadius * 1.3 + 0.002, off));
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'clearing';
  return m;
}

/** The same shape bent sideways, its ends the other way than its middle. */
function bendable(g: BufferGeometry): BufferGeometry {
  const p = g.attributes.position!;
  const by = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = Math.sin((Math.PI * p.getZ(i)) / LONG) - 0.6;
    by.set([k, k * 0.35, 0], i * 3);
  }
  g.morphAttributes.position = [new BufferAttribute(by, 3)];
  g.morphTargetsRelative = true;
  return g;
}

/** Three feathers around the shaft, as one shape. Turned so that none is seen edge-on, from the bow or in front of the target. */
function feathers(): BufferGeometry {
  const at: number[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * Math.PI) / 3;
    const out = (r: number, z: number): [number, number, number] => [Math.cos(a) * r, Math.sin(a) * r, z];
    const [p, q, r, s] = [out(0.006, LONG - 0.2), out(0.055, LONG - 0.13), out(0.055, LONG - 0.03), out(0.006, LONG - 0.03)];
    at.push(...p, ...q, ...r, ...p, ...r, ...s, ...r, ...q, ...p, ...s, ...r, ...p); // both sides
  }
  const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.computeVertexNormals();
  return g;
}

/** An arrow with its point at the origin, on its way to -z. */
export class ArrowMesh {
  readonly group = new Group();
  private readonly paint: MeshStandardMaterial = matte('#ffffff', 0.7);
  private readonly wood: MeshStandardMaterial = matte(WOOD, 0.6);
  private readonly parts: Mesh[];

  constructor({ bends = false, clear }: { bends?: boolean; clear?: Clearing } = {}) {
    const shaft = new CylinderGeometry(0.0085, 0.0085, LONG, 8, bends ? 14 : 1).rotateX(Math.PI / 2).translate(0, 0, LONG / 2);
    this.parts = ([[shaft, this.wood], [feathers(), this.paint]] as const).map(([g, m]) => new Mesh(bends ? bendable(g) : g, clear ? seeThrough(m, clear) : m));
    this.group.add(...this.parts);
  }

  /** One that `bends`, as it left so long ago, s. */
  bend(since: number): void {
    const by = BENDS * Math.exp(-since / 0.3) * Math.cos(2 * Math.PI * 12 * since);
    for (const p of this.parts) if (p.morphTargetInfluences) p.morphTargetInfluences[0] = by;
  }

  /** `color`: of its feathers. */
  show(color: string, golden = false): void {
    this.group.visible = true;
    this.paint.color.set(color);
    this.wood.color.set(golden ? GOLD : WOOD);
  }

  /** Its point at `at`, on its way along `way`. */
  fly(at: { x: number; y: number; z: number }, way: { x: number; y: number; z: number }): void {
    this.group.position.set(at.x, at.y, at.z);
    this.group.quaternion.setFromUnitVectors(AHEAD, new Vector3(way.x, way.y, way.z).normalize());
  }
}
const AHEAD = new Vector3(0, 0, -1);

/** A bow with the hand on it at the origin, shooting to -z. */
export class Bow {
  readonly group = new Group();
  /** Where the string is held. */
  readonly nock = new Object3D();
  private readonly string: Line;
  private readonly arrow: ArrowMesh;
  private readonly glue = new Group();
  private readonly drips: Mesh[];
  private readonly blob: Mesh;
  /** All of it, tipped by the kick. */
  private readonly all = new Group();

  constructor(private readonly color: string, clear?: Clearing) {
    this.arrow = new ArrowMesh({ clear });
    const paint = (c: string, rough: number): MeshStandardMaterial => (clear ? seeThrough(matte(c, rough), clear) : matte(c, rough));
    const wood = new CatmullRomCurve3(([[LIMB, STRING.rest], [0.42, 0.04], [0.14, -0.015], [0, 0.01], [-0.14, -0.015], [-0.42, 0.04], [-LIMB, STRING.rest]] as const).map(([y, z]) => new Vector3(0, y, z)));
    const frame = new Mesh(new TubeGeometry(wood, 44, THICK, 8), paint(color, 0.45));
    const grip = new Mesh(new BoxGeometry(0.03, 0.14, 0.04), paint('#2b2f3a', 0.7));
    frame.castShadow = true;
    this.string = new Line(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(9), 3)), new LineBasicMaterial({ color: '#ffffff' }));
    this.string.frustumCulled = false; // it moves
    this.nock.name = 'nock';
    for (const s of [-1, 1]) {
      const tip = new Mesh(new SphereGeometry(0.014, 12, 9), grip.material);
      tip.position.set(0, s * LIMB, STRING.rest);
      this.all.add(tip);
    }
    const goo = matte(GLUE_COLOR, 0.2);
    this.drips = [0, 1].map(() => new Mesh(new CylinderGeometry(0.003, 0.009, 1, 8).translate(0, 0.5, 0), goo));
    this.blob = new Mesh(new SphereGeometry(0.02, 14, 10), goo);
    this.glue.name = 'glue';
    this.glue.visible = false;
    this.glue.add(...this.drips, this.blob);
    this.all.add(frame, grip, this.string, this.nock, this.arrow.group, this.glue);
    this.group.add(this.all);
    this.draw(null);
  }

  /** With glue on it the string is green and thick, or as ever. */
  stick(on: boolean): void {
    this.glue.visible = on;
    if (!on) return;
    // Along both halves of the string.
    const { z } = this.nock.position;
    this.drips.forEach((d, i) => {
      const s = i % 2 ? -1 : 1;
      const from = new Vector3(0, 0, z);
      const to = new Vector3(0, s * LIMB * 0.8, z + (STRING.rest - z) * 0.8);
      d.position.copy(from);
      d.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), to.clone().sub(from).normalize());
      d.scale.y = to.distanceTo(from);
    });
    this.blob.position.set(0, 0, z);
  }

  /** `pull` null: no arrow on the string. `since`: how long ago one left it, s. */
  draw(pull: number | null, since: number | null = null, golden = false): void {
    const free = pull === null && since !== null;
    const swing = free ? SWING.by * Math.exp(-since / SWING.gone) * Math.sin(2 * Math.PI * SWING.hz * since) : 0;
    const back = STRING.rest + (pull ?? 0) * STRING.pull - swing;
    const kick = free ? (1 - Math.exp(-since / KICK.in)) * Math.exp(-since / KICK.gone) : 0;
    this.all.rotation.set(-KICK.tip * kick, 0, KICK.turn * kick);
    this.all.position.z = -KICK.ahead * kick;
    const at = this.string.geometry.attributes.position!;
    at.setXYZ(0, 0, LIMB, STRING.rest);
    at.setXYZ(1, 0, 0, back);
    at.setXYZ(2, 0, -LIMB, STRING.rest);
    at.needsUpdate = true;
    this.nock.position.z = back;
    this.arrow.show(golden ? GOLD : this.color, golden);
    this.arrow.group.visible = pull !== null;
    // From the middle of the string past the side of the grip.
    this.arrow.fly({ x: (BESIDE * LONG) / back, y: 0, z: back - LONG }, { x: BESIDE, y: 0, z: -back });
  }
}
