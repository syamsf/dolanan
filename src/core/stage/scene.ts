import { Vector3, Group } from 'three';
import type { View } from '../follow.ts';
import type { CameraPose, GameEvent, OwnScene, Sky, SoundCue } from '../game.ts';
import { reducedMotion } from '../motion.ts';
import type { Crowd } from '../render/crowd.ts';
import { Effects } from '../render/effects.ts';
import { Sparks } from '../render/sparks.ts';
import { v3, type Vec3 } from '../vec.ts';

/** Where the camera should be, and how quickly it gets there, 1/s; `now`: at once. */
export interface Aim extends CameraPose { rate: number; now?: boolean }
/** What stands around: built to be seen from side 0. */
export interface Place { group: Group; crowd: Crowd | null; update(dt: number): void }

const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const between = (a: Vec3, b: Vec3, k: number): Vec3 => v3(mix(a.x, b.x, k), mix(a.y, b.y, k), mix(a.z, b.z, k));

/** What the new games' scenes have in common: a place, sparks, and a camera for each picture that eases to where it should be. */
export abstract class StageScene<V> implements OwnScene {
  readonly root = new Group();
  abstract readonly sky: Sky;
  readonly sides: true | undefined = true;
  protected readonly sparks = new Sparks(0.07);
  protected readonly fx = new Effects();
  protected time = 0;
  private readonly poses = new Map<string, CameraPose>();

  constructor(protected readonly place: Place) { this.root.add(place.group, this.sparks.points, this.fx.group); }

  /** The match as it is now. */
  protected abstract draw(v: V, dt: number): void;
  /** For whoever looks from there. */
  protected abstract aim(v: V, from: View): Aim;
  protected sounds: Readonly<Record<string, SoundCue>> = {};

  update(view: unknown, dt: number): void {
    this.time += dt;
    this.place.update(dt);
    this.place.crowd?.update(dt);
    this.sparks.update(dt);
    this.draw(view as V, dt);
  }

  onEvent(_e: GameEvent): void {}
  sound(e: GameEvent): SoundCue | null { return e.type === 'fx' ? this.sounds[e.name] ?? null : null; }
  cut(): void { this.poses.clear(); this.fx.clear(); }

  camera(view: unknown, dt: number, at: View = { side: 0, camera: 'broadcast' }): CameraPose {
    this.place.group.rotation.y = at.side ? Math.PI : 0; // what is far away, and the sun, are behind the others for both
    const key = `${at.side} ${at.camera} ${at.slot ?? ''}`;
    const to = this.aim(view as V, at);
    const was = this.poses.get(key);
    const k = !was || to.now || reducedMotion() ? 1 : 1 - Math.exp(-to.rate * dt);
    const pose: CameraPose = was ? { pos: between(was.pos, to.pos, k), look: between(was.look, to.look, k), fov: mix(was.fov, to.fov, k) } : { pos: to.pos, look: to.look, fov: to.fov };
    this.poses.set(key, pose);
    this.fx.face(new Vector3(pose.pos.x, pose.pos.y, pose.pos.z));
    return pose;
  }
}
