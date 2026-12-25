import { Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';
import type { View } from '../../../core/follow.ts';
import type { CameraPose, GameEvent, OwnScene, SoundCue } from '../../../core/game.ts';
import { clamp } from '../../../core/render/figure/pose.ts';
import type { Mood } from '../../../core/render/player.ts';
import { Sparks } from '../../../core/render/sparks.ts';
import { v3 } from '../../../core/vec.ts';
import type { SwordView } from '../match.ts';
import { CHARGE, DECK, reachAt, WATER } from '../rules.ts';
import { glow } from './blade.ts';
import { DuelCamera } from './camera.ts';
import { Deck, SWORD_SKY } from './deck.ts';
import { Fighter } from './fighter.ts';

/** A push is made in one go; the one pushed is seen to slide there, at this much of the way a second. */
const SLIDE = 9;
/** Anything further than this in one frame is a push, m. */
const PUSHED = 0.08;
const UP = new Vector3(0, 1, 0);

const SOUNDS: Record<string, SoundCue> = { hit: 'foam', glance: 'foam', block: 'clack', clash: 'clack', splash: 'splash', creak: 'creak', drop: 'thud', full: { fanfare: 0 }, feint: { whoosh: 0.35 } };
const GOLD = '#ffd34d';
/** The yellow line while a guard that turns there is a perfect block. */
const NOW = '#ffffff';

/** A line in the air that shows a slope: where to swing, or how to hold the sword. */
class Line {
  readonly mesh: Mesh;
  constructor(name: string, color: string) {
    const paint = (c: string, opacity: number): MeshBasicMaterial => new MeshBasicMaterial({ color: c, transparent: true, opacity, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    this.mesh = new Mesh(new PlaneGeometry(1.7, 0.085), paint(color, 0.95));
    const dark = new Mesh(new PlaneGeometry(1.76, 0.145), paint('#16213a', 0.45));
    this.mesh.renderOrder = 6;
    dark.renderOrder = 5;
    this.mesh.add(dark);
    this.mesh.name = name;
    this.mesh.visible = false;
  }

  paint(color: string): void {
    (this.mesh.material as MeshBasicMaterial).color.set(color);
  }

  /** `line`: its slope as the one who looks sees it, or null for none. `size`: 0..1. */
  show(line: number | null, x: number, y: number, z: number, size: number, camera: Matrix4): void {
    this.mesh.visible = line !== null;
    if (line === null) return;
    this.mesh.position.set(x, y, z);
    this.mesh.quaternion.setFromRotationMatrix(camera);
    this.mesh.rotateZ((line * Math.PI) / 180);
    this.mesh.scale.set(0.35 + 0.65 * size, 1, 1);
  }
}

class SwordScene implements OwnScene {
  readonly root = new Group();
  readonly sky = SWORD_SKY;
  readonly sides = true;
  private readonly deck = new Deck();
  private readonly fighters = [new Fighter(0), new Fighter(1)] as const;
  private readonly sparks = new Sparks();
  private readonly open = new Line('open', '#3ddc6a');
  private readonly cover = new Line('cover', '#ffd21f');
  /** One for each picture. */
  private readonly lenses = new Map<string, DuelCamera>();
  /** Where each is in the match, and how far from there they are drawn. */
  private last: [number, number] | null = null;
  private slide: [number, number] = [0, 0];
  private round = 0;
  private time = 0;

  constructor() {
    this.root.add(this.deck.group, this.sparks.points, this.open.mesh, this.cover.mesh, ...this.fighters.flatMap((f) => [f.group, f.trail.mesh]));
  }

  private z(v: SwordView, i: 0 | 1): number { return v.fighters[i].pos.z + this.slide[i]; }

  update(view: unknown, dt: number): void {
    const v = view as SwordView;
    if (v.round !== this.round) {
      this.round = v.round;
      this.last = null;
      for (const f of this.fighters) f.reset();
    }
    this.time += dt;
    const reach = reachAt(v.clock);
    for (const i of [0, 1] as const) {
      const f = v.fighters[i];
      const moved = this.last ? f.pos.z - this.last[i] : 0;
      if (!this.last) this.slide[i] = 0;
      else if (Math.abs(moved) > PUSHED) this.slide[i] -= moved;
      this.slide[i] *= Math.exp(-SLIDE * dt);
      const down = v.fighters.some((q) => q.fallen);
      const mood: Mood | null = down && !f.fallen && (v.phase === 'over' || v.t > 0.5) ? 'cheer' : null;
      const out = Math.abs(f.pos.z);
      this.fighters[i].update(f, new Vector3(f.pos.x, f.pos.y, this.z(v, i)), dt, {
        mood, wet: f.fallen && (v.phase === 'over' || (f.pos.y < WATER && v.t > 0.9)), edge: f.fallen || down ? 0 : clamp((out - reach + 0.6) / 0.6, 0, 1),
      });
    }
    this.fighters.forEach((f, i) => glow(f.group, v.fighters[i as 0 | 1].fallen ? 0 : v.fighters[i as 0 | 1].charge / CHARGE.blocks, this.time));
    this.last = [v.fighters[0].pos.z, v.fighters[1].pos.z];
    this.deck.update(v.clock, dt);
    this.sparks.update(dt);
  }

  /** The side it is seen from: the one asked for, or that of whoever plays, or neither. */
  private side({ fighters: [a, b] }: SwordView, at?: View): 0 | 1 | null {
    if (at && at.camera !== 'broadcast') return at.side;
    return a.human ? 0 : b.human ? 1 : null;
  }

  private lens(at?: View): DuelCamera {
    const key = at ? `${at.camera} ${at.side}` : '';
    let lens = this.lenses.get(key);
    if (!lens) this.lenses.set(key, lens = new DuelCamera(at?.camera === 'half'));
    return lens;
  }

  camera(view: unknown, dt: number, at?: View): CameraPose {
    const v = view as SwordView;
    const z = [this.z(v, 0), this.z(v, 1)] as const;
    const side = this.side(v, at);
    // Whoever still stands says where the middle is: the other one may be on their way into the water.
    const mid = v.fighters[1].fallen ? z[0] - DECK.gap : v.fighters[0].fallen ? z[1] + DECK.gap : (z[0] + z[1]) / 2;
    const pose = this.lens(at).update(v, side, { mid, z }, dt);
    const { pos, look } = pose;
    const facing = new Matrix4().lookAt(new Vector3(pos.x, pos.y, pos.z), new Vector3(look.x, look.y, look.z), UP);
    const { help } = v;
    const s = help?.side === 1 ? -1 : 1;
    const me = help?.side ?? 0;
    this.open.show(help?.open ?? null, 0, 1.2, z[1 - me as 0 | 1] + s * 0.35, 1, facing);
    this.cover.paint(help?.now ? NOW : '#ffd21f');
    this.cover.show(help?.cover ?? null, s * 0.25, 1.25, z[me] - s * 0.75, help?.t ?? 0, facing);
    return pose;
  }

  cut(): void {
    this.lenses.clear();
    this.last = null;
    this.round = 0;
  }

  onEvent(e: GameEvent): void {
    if (e.type !== 'fx' || !e.pos) return;
    const { team = 0, strength = 0.5, full = false, timely = false } = (e.data ?? {}) as { team?: 0 | 1; strength?: number; full?: boolean; timely?: boolean };
    if (e.name === 'hit' || e.name === 'glance') {
      const foe = this.last?.[team === 0 ? 1 : 0] ?? 0; // where they were just before
      this.sparks.burst(v3(0, 1.2, foe), Math.round(10 + 26 * strength) + (full ? 50 : 0), 2.5 + 2 * strength + (full ? 2 : 0), full ? GOLD : '#fff3c0');
    } else if (e.name === 'block' || e.name === 'clash') this.sparks.burst(v3(0, 1.3, e.pos.z), timely ? 60 : 26, timely ? 4.5 : 3, timely ? GOLD : '#ffffff');
    else if (e.name === 'full') this.sparks.burst(v3(0, 1.7, this.last?.[team] ?? 0), 30, 1.8, GOLD);
    else if (e.name === 'splash') this.sparks.burst(e.pos, 90, 2.6, '#e6f8ff', 5);
  }

  sound(e: GameEvent): SoundCue | null {
    if (e.type !== 'fx') return null;
    if (e.name === 'hit' && (e.data as { full: boolean }).full) return { fanfare: 1 };
    if (e.name === 'whoosh') return { whoosh: (e.data as { fast: number }).fast };
    return SOUNDS[e.name] ?? null;
  }
}

export const createSwordScene = (): OwnScene => new SwordScene();
