import { Euler, Group, Quaternion, Vector3, type Object3D } from 'three';
import { clamp, mix, smooth } from '../../../core/render/ease.ts';
import type { TrapKind } from '../rules.ts';
import type { Air } from './air.ts';
import { drape } from './items12.ts';
import { DOLL, waits } from './lying.ts';
import { MAKE } from './made.ts';
import { angleOf, towards, turned, world, type Player } from './seats.ts';
import { TOP } from './sitter.ts';

/** Where a trap is put under its cloth, and where a doll was squeezed, how large it was then: seen from the seat of whoever has it. */
export const NEAR = new Vector3(0, TOP, -0.45);
export const HUGGED = { at: new Vector3(0.02, 0.997, -0.495), size: 1.75 } as const;
/** How long they take to their place, s, and how high they go on the way, m: from above by themselves, or in a hand. */
const COMES = { alone: { sec: 0.35, high: 0.22 }, hand: { sec: 0.5, high: 0.12 } } as const;
/** Where a mirror rises to, seen from its owner, and how large it is there. */
const RISEN = { at: new Vector3(0.2, 1.2, -0.66), size: 3.15 } as const;
/** It is there after so long, and breaks so long after it rose, s. */
const MIRROR = { from: 0.1, sec: 0.45, breaks: 1.05 } as const;
/** A firecracker flies to what somebody holds for so long, s, so high, m. */
export const FUSE = 0.55;
const ARC = 0.25;
/** The doll hops so often, so high, m, and is gone after so long, s. */
const HOPS = { n: 3, high: 0.09, sec: 1.1 } as const;
/** The cloth flies off, s. */
const OFF = 0.5;
const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const facing = (w: Player, more = 0): number => angleOf(w) + more;
const ASKEW = 0.15;
const UP = v3(0, 1, 0);

type What = 'cloth' | 'doll';
interface Part { o: Object3D; k: number; by: 'alone' | 'hand' }
interface Sprung { w: Player; kind: TrapKind | 'doll'; o: Object3D; t: number; at: Vector3; to: Vector3 | null; by: Player | null; broken: boolean }

/** What waits beside the gun: a cloth with something under it, and nobody can see what, and a rag doll; and how they do their work and are gone. */
export class Traps {
  readonly root = new Group();
  /** A cloth and a doll for each, by the order in which they are drawn, and where they sit now. */
  private readonly sides: { cloth: Part; doll: Part }[] = [];
  private players: readonly Player[] = [0, 1];
  /** What does its work now, and the cloths that fly off it. */
  private sprung: Sprung[] = [];
  private flying: { o: Object3D; w: Player; t: number; at: Vector3 }[] = [];

  /** Where that is now, in the room. */
  at(w: Player, what: What): Vector3 { return this.side(this.players.indexOf(w))[what].o.position; }

  private side(i: number): { cloth: Part; doll: Part } {
    return this.sides[i] ??= (() => {
      const [cloth, doll] = [drape(), MAKE.doll()];
      for (const [o, name] of [[cloth, 'cloth'], [doll, 'waiting doll']] as const) {
        o.name = `${name} ${i}`;
        o.visible = false;
        this.root.add(o);
      }
      return { cloth: { o: cloth, k: 0, by: 'alone' }, doll: { o: doll, k: 0, by: 'alone' } };
    })();
  }

  /** `players`: where each of the seats is. `hand`: whose hand lays something down now. */
  update(seats: readonly { cloth: boolean; doll: boolean }[], hand: Player | null, air: Air, dt: number, players: readonly Player[] = [0, 1]): void {
    this.players = players;
    for (const [i, seat] of seats.entries()) for (const what of ['cloth', 'doll'] as const) {
      const [w, part, there] = [players[i]!, this.side(i)[what], seat[what]];
      if (there && !part.o.visible) part.by = hand === w ? 'hand' : 'alone';
      const { sec } = COMES[part.by];
      part.k = there ? clamp(part.o.visible ? part.k + dt / sec : 0, 0, 1) : 0;
      part.o.visible = there;
      if (there) this.lies(w, part, what);
    }
    for (const s of this.sprung) this.works(s, air, dt);
    for (const c of this.flying) {
      c.t += dt;
      const k = Math.min(1, c.t / OFF);
      c.o.position.copy(c.at).add(turned(c.w, v3(0.32 * k, 0.42 * k - 0.5 * k * k + 0.1 * Math.sin(k * Math.PI), 0)));
      c.o.rotation.set(k * 2.4, facing(c.w, ASKEW), k * 1.6);
      c.o.scale.setScalar(1 - 0.7 * k * k);
      if (k >= 1) c.o.removeFromParent();
    }
    this.sprung = this.sprung.filter((s) => s.o.parent);
    this.flying = this.flying.filter((c) => c.o.parent);
  }

  private lies(w: Player, { o, k, by }: Part, what: What): void {
    const [there, e, askew] = [waits(w, what), smooth(k), what === 'cloth' ? ASKEW : 0];
    const { high } = COMES[by];
    o.rotation.y = facing(w, askew);
    if (by === 'alone') {
      o.position.copy(there).y += high * (1 - e);
      if (what === 'cloth') o.scale.set(0.7 + 0.3 * e, 2.5 - 1.5 * e, 0.7 + 0.3 * e);
      else o.scale.setScalar(DOLL);
      return;
    }
    const [from, size] = what === 'cloth' ? [NEAR, 1] : [HUGGED.at, HUGGED.size];
    o.position.lerpVectors(world(w, from), there, e).y += high * Math.sin(e * Math.PI);
    o.scale.setScalar(mix(size, what === 'cloth' ? 1 : DOLL, e));
    if (what === 'cloth') o.rotation.y = facing(w, askew * e);
    else o.quaternion.setFromEuler(new Euler(0, w > 3 ? facing(w) + Math.PI : Math.PI, 0)) // she looked at whoever has her, and now away from them
     .slerp(new Quaternion().setFromEuler(new Euler(0, facing(w), 0)), e);
  }

  /** It does its work: the cloth flies off, and a mirror rises, a firecracker flies to what is in somebody's hand (`to`), a doll hops. `by`: who fired at the mirror. */
  spring(w: Player, kind: Sprung['kind'], to: Vector3 | null = null, by: Player | null = null): void {
    const what: What = kind === 'doll' ? 'doll' : 'cloth';
    const at = waits(w, what);
    const o = MAKE[kind]();
    o.name = `sprung ${kind}`;
    o.position.copy(at);
    o.rotation.y = facing(w);
    this.sprung.push({ w, kind, o, t: 0, at, to, by, broken: false });
    this.root.add(o);
    if (kind === 'doll') return;
    const cover = drape();
    this.flying.push({ o: cover, w, t: 0, at: at.clone() });
    this.root.add(cover);
  }

  /** Where the mirror of `w` throws the shot of `by` back from: between the two. */
  risen(w: Player, by: Player | null): Vector3 { return world(w, RISEN.at.clone().applyAxisAngle(UP, this.turns(w, by))); }
  private turns(w: Player, by: Player | null): number { return by === null || w < 4 ? 0 : towards(w, by).turn; }

  private works(s: Sprung, air: Air, dt: number): void {
    const { o, w, at } = s;
    s.t += dt;
    const { t } = s;
    if (s.kind === 'mirror') {
      const k = smooth((t - MIRROR.from) / MIRROR.sec);
      o.position.lerpVectors(at, this.risen(w, s.by), k);
      o.quaternion.setFromEuler(new Euler(0, facing(w, k * this.turns(w, s.by)), 0)).multiply(new Quaternion().setFromEuler(new Euler((-k * Math.PI) / 2, 0, (1 - k) * 7)))
        .multiply(new Quaternion().setFromAxisAngle(v3(0, 1, 0), k * Math.PI)); // its glass to the one who fired, its handle down
      o.scale.setScalar(mix(1.05, RISEN.size, k));
      if (t < MIRROR.breaks) return;
      air.sparks(o.position, 26, 1.6, '#dff3ff', 0.6);
      air.puff(o.position, 3, 0.05, 0.3, '#dff3ff');
    } else if (s.kind === 'doll') {
      const k = Math.min(1, t / HOPS.sec);
      o.position.copy(at).y += Math.abs(Math.sin(k * Math.PI * HOPS.n)) * HOPS.high;
      o.rotation.y = facing(w) + k * Math.PI * 4;
      const q = 0.14 * Math.sin(k * Math.PI * 2 * HOPS.n);
      o.scale.set(DOLL * (1 - q), DOLL * (1 + q), DOLL * (1 - q));
      if (k < 1) return;
      air.puff(at.clone().add(v3(0, 0.08, 0)), 5, 0.05, 0.4, '#ffe2b8');
    } else {
      const k = Math.min(1, t / FUSE);
      o.position.lerpVectors(at, s.to ?? at, smooth(k)).y += ARC * Math.sin(k * Math.PI);
      o.rotation.set(k * 5, facing(w), k * 3);
      if (Math.floor(t / 0.06) !== Math.floor((t - dt) / 0.06)) air.sparks(o.position, 2, 0.5, '#ffe08a');
      if (k < 1) return;
    }
    o.removeFromParent();
  }

  /** Nothing waits any more. */
  reset(): void {
    for (const { cloth, doll } of this.sides.filter(Boolean)) for (const part of [cloth, doll]) {
      part.k = 0;
      part.o.visible = false;
    }
    for (const { o } of [...this.sprung, ...this.flying]) o.removeFromParent();
    this.sprung = [];
    this.flying = [];
  }
}
