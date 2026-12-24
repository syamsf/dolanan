import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, Vector3 } from 'three';
import type { CameraPose, GameEvent, OwnScene, SoundCue } from '../../../core/game.ts';
import { clamp } from '../../../core/render/figure/pose.ts';
import { EXACT } from '../../../core/render/kit.ts';
import { PLAYER_COLORS, type Mood } from '../../../core/render/player.ts';
import { v3 } from '../../../core/vec.ts';
import type { ArcheryView } from '../match.ts';
import { Archer } from './archer.ts';
import { ArrowMesh, Bow } from './bow.ts';
import { EYES, RangeCamera, wayOf } from './camera.ts';
import { KiteMesh } from './kite.ts';
import { buildRange, RANGE_SKY } from './range.ts';
import { TargetMesh } from './target.ts';

const RAD = Math.PI / 180;
/** Where the others wait, in the order they will shoot: x, z, and their turn towards the targets. */
const WAITING = [[2.6, 0.1, 0.3], [-1.4, -0.3, -0.2], [3.7, -0.4, 0.45]] as const;
/** Once it is over they stand to both sides of the results, m. The first is on the left as the camera sees them. */
const ENDS = [2.15, -1.85, 3.2, -2.9] as const;
/** Nobody is drawn this close to the camera, m. */
const TOO_CLOSE = 1.4;
/** The bow as its archer sees it: to the right and below the eye, and how far off in a picture this wide, m and degrees. */
const HELD = { x: 0.19, y: -0.2, z: -0.95, fov: 50, tilt: -0.35 } as const;
/** It is drawn from beside the archer's jaw, though it leaves from the eye; that is made up for on this much of its way, m. */
const BESIDE = { x: 0.24, y: -0.12, by: 9 } as const;
/** Thick enough in the air to be seen from the bow. */
const FAT = 2.4;

const SOUNDS: Record<string, SoundCue> = { creak: 'creak', loose: 'loose', thud: 'thud', ten: 'cheer' };

class ArcheryScene implements OwnScene {
  readonly root = new Group();
  readonly sky = RANGE_SKY;
  private readonly archers = PLAYER_COLORS.map((_, slot) => new Archer(slot));
  private readonly bows = PLAYER_COLORS.map((c) => new Bow(c));
  /** The bow in the archer's own eyes. */
  private readonly own = new Group();
  private readonly target = new TargetMesh();
  private readonly kite = new KiteMesh();
  private readonly flying = new ArrowMesh();
  private readonly sight = sightMesh();
  private readonly lens = new RangeCamera();
  private turn = '';
  /** Since the arrow left, s. */
  private loosed: number | null = null;

  constructor() {
    this.own.rotation.order = 'YXZ';
    this.own.position.set(EYES.x, EYES.y, EYES.z);
    for (const b of this.bows) {
      b.group.rotation.z = HELD.tilt;
      this.own.add(b.group);
    }
    this.flying.group.scale.set(FAT, FAT, 1);
    this.root.add(buildRange(), this.target.group, this.kite.group, this.flying.group, this.own, this.sight, ...this.archers.map((a) => a.group));
  }

  update(view: unknown, dt: number): void {
    const v = view as ArcheryView;
    const turn = `${v.slot} ${v.target} ${v.arrow}`;
    if (turn !== this.turn) {
      this.turn = turn;
      this.archers[v.slot]!.reset();
    }
    this.loosed = v.phase === 'fly' ? v.t : v.phase === 'show' && this.loosed !== null ? this.loosed + dt : null;
    this.moveArchers(v, dt);
    this.target.update(v, dt);
    this.kite.update(v);
    this.moveArrow(v);
  }

  private moveArchers(v: ArcheryView, dt: number): void {
    const n = v.slots.length;
    const at = v.slots.indexOf(v.slot);
    this.archers.forEach((a, slot) => {
      const place = v.slots.indexOf(slot);
      a.group.visible = place >= 0;
      if (place < 0) return;
      const mood = moodOf(v, slot);
      if (v.phase === 'over') a.wait(ENDS[place]!, 0, 0);
      else if (slot === v.slot) a.shoot(v.aim);
      else {
        const [x, z, y] = WAITING[((place - at + n) % n) - 1]!;
        a.wait(x, z, y);
      }
      const turn = slot === v.slot && v.phase !== 'over';
      a.update(dt, turn ? { aim: v.aim, pull: v.pull, loosed: this.loosed, mood: null, turn } : { aim: v.aim, pull: null, loosed: null, mood, turn });
    });
  }

  private moveArrow(v: ArcheryView): void {
    const f = v.flying;
    this.flying.group.visible = f !== null;
    if (!f) return;
    this.flying.show(PLAYER_COLORS[v.slot]!);
    const k = 1 - clamp(-f.pos.z / BESIDE.by, 0, 1);
    this.flying.fly({ x: f.pos.x + BESIDE.x * k, y: f.pos.y + BESIDE.y * k, z: f.pos.z }, f.way);
  }

  camera(view: unknown, dt: number): CameraPose {
    const v = view as ArcheryView;
    const pose = this.lens.update(v, dt);
    const eye = new Vector3(pose.pos.x, pose.pos.y, pose.pos.z);
    for (const a of this.archers) if (a.group.visible) a.group.visible = eye.distanceTo(HEAD.clone().add(a.group.position)) > TOO_CLOSE;
    this.moveOwn(v, pose);
    return pose;
  }

  /** What a person sees of their own bow, and the sight. Both keep their size as the picture gets closer. */
  private moveOwn(v: ArcheryView, { fov }: CameraPose): void {
    const shown = v.phase === 'aim' && v.human && v.pull !== null;
    const close = Math.tan((fov / 2) * RAD);
    this.own.visible = shown && this.lens.inEyes > 0.8;
    this.own.rotation.set(v.aim.pitch * RAD, -v.aim.yaw * RAD, 0);
    this.bows.forEach((b, slot) => {
      b.group.visible = slot === v.slot;
      if (!this.own.visible || slot !== v.slot) return;
      b.group.position.set(HELD.x, HELD.y, (HELD.z * Math.tan((HELD.fov / 2) * RAD)) / close);
      b.draw(v.pull);
    });

    this.sight.visible = shown && this.lens.inEyes > 0.5;
    const way = wayOf(v.aim);
    const far = v.spec.dist;
    const at = v3(way.x * far, EYES.y + way.y * far, way.z * far);
    this.sight.position.set(at.x, at.y, at.z);
    this.sight.quaternion.setFromUnitVectors(BACK, new Vector3(-way.x, -way.y, -way.z));
    this.sight.scale.setScalar(far * close * (1.7 - 0.7 * (v.pull ?? 0)));
  }

  cut(): void {
    this.lens.cut();
    this.turn = '';
    this.loosed = null;
  }

  onEvent(): void {}

  sound(e: GameEvent): SoundCue | null {
    return e.type === 'fx' ? SOUNDS[e.name] ?? null : null;
  }
}

const HEAD = new Vector3(0, 1.6, 0);
const BACK = new Vector3(0, 0, 1);

/** Those who wait are glad about a ten; at the end the winner is. */
function moodOf(v: ArcheryView, slot: number): Mood | null {
  if (v.winners) return v.winners.includes(slot) ? 'cheer' : 'droop';
  return v.result?.points === 10 ? 'cheer' : null;
}

/** A ring with a dot in it, in front of everything, for a picture 2 high. */
function sightMesh(): Group {
  const paint = (color: string, order: number): { m: MeshBasicMaterial; order: number } => ({ m: new MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false, ...EXACT }), order });
  const [dark, light] = [paint('#16213a', 8), paint('#ffffff', 9)];
  const part = (geo: PlaneGeometry | RingGeometry, { m, order }: typeof dark): Mesh => Object.assign(new Mesh(geo, m), { renderOrder: order });
  const g = new Group().add(
    part(new RingGeometry(0.04, 0.054, 40), dark), part(new RingGeometry(0.0435, 0.0505, 40), light),
    part(new RingGeometry(0, 0.0075, 16), dark), part(new RingGeometry(0, 0.0045, 16), light),
  );
  g.name = 'sight';
  return g;
}

export const createArcheryScene = (): OwnScene => new ArcheryScene();
