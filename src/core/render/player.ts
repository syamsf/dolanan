import {
  CapsuleGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, SphereGeometry, TorusGeometry,
  type BufferGeometry, type Material, type Object3D,
} from 'three';
import type { CorePlayerView, GameView } from '../game.ts';
import { canvasTexture, matte } from './kit.ts';

export const TEAM_COLORS = ['#ff6a2b', '#2f86ff'] as const;

/** What tells the four players apart, by slot. */
const LOOKS = [
  { skin: '#f0c19a', hair: '#3a2418', bun: false, number: 7 },
  { skin: '#8d5a3a', hair: '#161316', bun: true, number: 12 },
  { skin: '#f5d2b3', hair: '#c9722e', bun: false, number: 9 },
  { skin: '#c68a5e', hair: '#2b2330', bun: true, number: 21 },
] as const;

export type SwingKind = 'over' | 'fore' | 'back' | 'under';

/** A player's next hit as they see it: how long until it, how high, and how far to their +x. */
export interface NextHit { inSec: number; y: number; dx: number }

/** The hit `slot` is about to make, if any. Before serving from the hand it is an underhand one, at no set time. */
export function nextHit(view: GameView, slot: number): NextHit | null {
  const c = view.contact;
  const p = view.players.find((q) => q.slot === slot);
  if (p && c?.slot === slot) return { inSec: c.inSec, y: c.pos.y, dx: c.pos.x - p.pos.x };
  return view.serveWaitSlot === slot ? { inSec: Infinity, y: 0, dx: 0 } : null;
}

/** The swing that suits a contact. Everyone is right-handed; team 1 faces the other way. */
export function swingKind(next: NextHit, team: 0 | 1): SwingKind {
  if (next.y > 1.75) return 'over';
  if (next.y < 0.55) return 'under';
  return (team === 0 ? next.dx : -next.dx) < -0.1 ? 'back' : 'fore';
}

/** Angles, rad: the trunk's turn and lean, the racket arm forward and out to the side, and the wrist. */
interface Pose { yaw: number; armX: number; armZ: number; wrist: number; lean: number }

const READY: Pose = { yaw: 0.15, armX: 0.75, armZ: 0.35, wrist: -1.9, lean: 0.16 };
/** Each swing goes from its wind-up to its follow-through. */
const SWINGS: Record<SwingKind, [Pose, Pose]> = {
  over: [{ yaw: -0.7, armX: 3.7, armZ: 0.35, wrist: -2.0, lean: -0.22 }, { yaw: 0.6, armX: 0.7, armZ: -0.1, wrist: -3.3, lean: 0.38 }],
  fore: [{ yaw: -1.15, armX: 0.1, armZ: 1.45, wrist: -2.7, lean: 0.05 }, { yaw: 1.2, armX: 0.35, armZ: 1.6, wrist: -3.2, lean: 0.12 }],
  back: [{ yaw: 1.5, armX: 0.3, armZ: 1.1, wrist: -2.6, lean: 0.08 }, { yaw: -0.5, armX: 0.2, armZ: 1.7, wrist: -3.2, lean: 0.05 }],
  under: [{ yaw: -0.5, armX: -0.9, armZ: 0.3, wrist: -2.8, lean: 0.3 }, { yaw: 0.4, armX: 2.3, armZ: 0.1, wrist: -3.2, lean: 0.02 }],
};
/** The wind-up starts this long before the hit, s. */
const WINDUP = 0.42;
/** A move of more than this in one frame is a new position, not a run, m. */
const JUMP = 1;

const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const mixPose = (a: Pose, b: Pose, k: number): Pose => ({
  yaw: mix(a.yaw, b.yaw, k), armX: mix(a.armX, b.armX, k), armZ: mix(a.armZ, b.armZ, k), wrist: mix(a.wrist, b.wrist, k), lean: mix(a.lean, b.lean, k),
});
/** The part of a gap closed in `dt` at `rate` per second. */
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

function part(parent: Object3D, geo: BufferGeometry, m: Material, x = 0, y = 0, z = 0, scale: [number, number, number] = [1, 1, 1]): Mesh {
  const o = new Mesh(geo, m);
  o.position.set(x, y, z);
  o.scale.set(...scale);
  o.castShadow = true;
  parent.add(o);
  return o;
}

/** A player: a rounded figure that runs, gets ready, winds up and swings to suit the hit. The mesh's forward is -z. */
export class PlayerMesh {
  readonly group = new Group();
  private readonly body = new Group();
  private readonly upper = new Group();
  private readonly arm = new Group();
  private readonly offArm = new Group();
  private readonly wrist = new Group();
  private readonly legs: Group[] = [];
  private readonly marker: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly team: 0 | 1;
  private pose: Pose = { ...READY };
  private kind: SwingKind = 'fore';
  private placed = false;
  private lastX = 0;
  private lastZ = 0;
  private vx = 0;
  private vz = 0;
  private stride = 0;

  /** `racket`: its origin is the hand, its +y runs from the grip to the head. */
  constructor(slot: number, racket: Object3D) {
    this.team = slot < 2 ? 0 : 1;
    const look = LOOKS[slot] ?? LOOKS[0];
    const shirt = matte(TEAM_COLORS[this.team], 0.75);
    const white = matte('#f6f4ee', 0.75);
    const shoe = matte('#ffffff', 0.5);
    const skin = matte(look.skin, 0.6);
    const hair = matte(look.hair, 0.9);
    const eye = matte('#20242e', 0.75);

    for (const s of [-1, 1]) {
      const leg = new Group();
      leg.name = `leg-${this.legs.length}`;
      leg.position.set(s * 0.13, 0.78, 0);
      part(leg, new CapsuleGeometry(0.115, 0.16, 4, 10), white, 0, -0.1); // shorts
      part(leg, new CapsuleGeometry(0.07, 0.42, 4, 10), skin, 0, -0.42);
      part(leg, new CapsuleGeometry(0.084, 0.08, 4, 12), white, 0, -0.62); // sock
      part(leg, new SphereGeometry(0.11, 12, 8), shoe, 0, -0.71, -0.05, [0.85, 0.6, 1.5]);
      this.legs.push(leg);
      this.body.add(leg);
    }
    part(this.body, new SphereGeometry(0.23, 16, 12), white, 0, 0.82, 0, [1, 0.7, 0.8]);

    this.upper.position.y = 0.86;
    this.upper.rotation.order = 'YXZ';
    part(this.upper, new CapsuleGeometry(0.225, 0.3, 6, 18), shirt, 0, 0.28, 0, [1.08, 1, 0.82]);
    part(this.upper, new CylinderGeometry(0.247, 0.247, 0.06, 18), white, 0, 0.2, 0, [1, 1, 0.77]); // stripe
    part(this.upper, new CylinderGeometry(0.07, 0.08, 0.12, 10), skin, 0, 0.6);
    this.addNumber(look.number);
    this.addHead(skin, hair, look.bun ? white : shirt, eye, look.bun);
    this.addArm(this.arm, 1, shirt, skin);
    this.addArm(this.offArm, -1, shirt, skin);
    part(this.arm, new CylinderGeometry(0.06, 0.06, 0.07, 12), white, 0, -0.45); // wristband
    this.wrist.name = 'hand';
    this.wrist.position.y = -0.54;
    this.wrist.add(racket);
    this.arm.add(this.wrist);
    this.body.add(this.upper);
    this.body.rotation.y = this.team === 0 ? 0 : Math.PI; // team 0 plays from +z, facing -z
    this.group.add(this.body);

    // on the floor under everyone, brighter under whoever plays the next hit
    this.marker = new Mesh(
      new RingGeometry(0.44, 0.54, 40),
      new MeshBasicMaterial({ color: TEAM_COLORS[this.team], transparent: true, depthWrite: false }),
    );
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.position.y = 0.018;
    this.group.add(this.marker);
  }

  private addNumber(n: number): void {
    const map = canvasTexture(64, 64, (g) => {
      g.fillStyle = '#ffffff';
      g.font = '900 54px "Barlow Condensed", "Arial Narrow", sans-serif';
      g.textAlign = 'center';
      g.fillText(String(n), 32, 51);
    });
    if (!map) return;
    const o = new Mesh(new PlaneGeometry(0.28, 0.28), new MeshBasicMaterial({ map, transparent: true }));
    o.position.set(0, 0.42, 0.196);
    o.rotation.x = -0.12;
    this.upper.add(o);
  }

  private addHead(skin: Material, hair: Material, band: Material, eye: Material, bun: boolean): void {
    const head = new Group();
    head.name = 'head';
    head.position.y = 0.83;
    part(head, new SphereGeometry(0.215, 22, 16), skin);
    part(head, new SphereGeometry(0.228, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), hair, 0, 0.025, 0.03).rotation.x = 0.32;
    if (bun) part(head, new SphereGeometry(0.1, 12, 10), hair, 0, 0.12, 0.22);
    part(head, new TorusGeometry(0.212, 0.026, 8, 28), band, 0, 0.06).rotation.x = Math.PI / 2 + 0.1;
    for (const s of [-1, 1]) part(head, new SphereGeometry(0.026, 8, 6), eye, s * 0.075, 0, -0.2);
    this.upper.add(head);
  }

  private addArm(arm: Group, side: 1 | -1, shirt: Material, skin: Material): void {
    arm.position.set(side * 0.29, 0.5, 0);
    arm.rotation.order = 'YXZ';
    part(arm, new SphereGeometry(0.1, 12, 10), shirt);
    part(arm, new CapsuleGeometry(0.07, 0.12, 4, 10), shirt, 0, -0.09);
    part(arm, new CapsuleGeometry(0.052, 0.34, 4, 10), skin, 0, -0.32);
    part(arm, new SphereGeometry(0.07, 10, 8), skin, 0, -0.54);
    this.upper.add(arm);
  }

  /** Forget motion state (called while the slot is hidden) so a reshown player starts neutral. */
  reset(): void {
    this.placed = false;
    this.vx = this.vz = this.stride = 0;
    this.pose = { ...READY };
    this.kind = 'fore';
  }

  update(p: CorePlayerView, next: NextHit | null, dt: number): void {
    this.move(p, dt);
    const speed = Math.hypot(this.vx, this.vz);
    const face = this.team === 0 ? 1 : -1;
    const forward = -this.vz * face;
    const sideways = this.vx * face;
    /** How much of a run this is, 0..1. */
    const run = Math.min(speed / 4, 1);
    this.stride += dt * (5 + Math.min(speed, 7) * 2.4);

    const crouch = p.owner && speed < 1 ? 0.06 : 0.035;
    this.body.position.y = -crouch + Math.abs(Math.sin(this.stride)) * 0.07 * run + (1 - run) * Math.sin(this.stride * 0.9) * 0.012;
    this.body.rotation.z = -this.vx * 0.028;
    this.legs.forEach((leg, i) => {
      const s = i === 0 ? -1 : 1;
      const step = Math.sin(this.stride) * s * run;
      leg.rotation.x = step * 0.85 * Math.sign(forward || 1) * Math.min(1, Math.abs(forward) / 2 + 0.25);
      leg.rotation.z = s * (0.13 - 0.05 * run) + step * 0.45 * Math.min(1, Math.abs(sideways) / 3);
    });

    const windingUp = next !== null && next.inSec < WINDUP;
    // Once swinging, the hit is made and `next` moves on to someone else's: finish the swing it began.
    if (next && p.swinging === 0) this.kind = swingKind(next, this.team);
    const [from, to] = SWINGS[this.kind];
    if (p.swinging > 0) {
      const k = Math.min(1, p.swinging * 1.5);
      this.pose = mixPose(this.pose, mixPose(from, to, 1 - (1 - k) ** 3), ease(45, dt));
    } else {
      this.pose = mixPose(this.pose, windingUp ? from : READY, ease(windingUp ? 14 : 9, dt));
    }
    this.upper.rotation.set(-this.pose.lean - forward * 0.03, this.pose.yaw, 0);
    this.arm.rotation.set(this.pose.armX, 0, this.pose.armZ);
    this.wrist.rotation.x = this.pose.wrist;
    // the free arm points at an overhead ball, else swings with the run
    this.offArm.rotation.set(this.kind === 'over' && windingUp ? 2.6 : 0.8 + Math.sin(this.stride) * 0.5 * run, 0, -0.35);

    this.stumble(p.stumble ?? 0);

    this.marker.material.opacity = p.owner ? 0.95 : 0.35;
    this.marker.scale.setScalar(p.owner ? 1.12 + Math.sin(this.stride * 1.2) * 0.05 : 1);
  }

  /** Off balance: `k`, 1 falling to 0, sways the body forward and side to side, arms out and legs apart, over the pose. */
  private stumble(k: number): void {
    this.body.rotation.x = (this.team === 0 ? -0.32 : 0.32) * k; // about the court's axis, not the turned body's
    if (k <= 0) return;
    const sway = Math.sin((1 - k) * 14) * k;
    this.body.rotation.z += sway * 0.3;
    this.body.position.y -= 0.1 * k;
    const out = Math.min(1, k * 2);
    this.arm.rotation.set(mix(this.arm.rotation.x, 1.2 + sway, out), 0, mix(this.arm.rotation.z, 1.6, out));
    this.offArm.rotation.set(mix(this.offArm.rotation.x, 1.2 - sway, out), 0, mix(this.offArm.rotation.z, -1.6, out));
    this.legs.forEach((leg, i) => {
      const s = i === 0 ? -1 : 1;
      leg.rotation.z += s * 0.35 * k;
      leg.rotation.x += s * sway * 0.7;
    });
  }

  private move(p: CorePlayerView, dt: number): void {
    const { x, z } = p.pos;
    if (!this.placed || Math.hypot(x - this.lastX, z - this.lastZ) > JUMP) {
      this.vx = this.vz = 0;
      this.placed = true;
    } else if (dt > 0) {
      this.vx = mix(this.vx, (x - this.lastX) / dt, ease(12, dt));
      this.vz = mix(this.vz, (z - this.lastZ) / dt, ease(12, dt));
    }
    this.lastX = x;
    this.lastZ = z;
    this.group.position.set(x, 0, z);
  }
}
